"""
unsupervised_models.py
~~~~~~~~~~~~~~~~~~~~~~
Implements six unsupervised learning models for microbiome data:

  • K-Means Clustering      – group samples by microbial composition similarity
  • DBSCAN                  – density-based clustering; surfaces outlier samples
  • Hierarchical Clustering – agglomerative clustering / dendrogram relationships
  • PCA                     – linear dimensionality reduction; major OTU variance axes
  • UMAP                    – non-linear embedding; preserves local neighbourhood structure
  • Autoencoder             – MLP-based bottleneck; learns compressed latent representations

Each trainer follows the same interface as supervised_models.py:
    train_*(file_path, params) -> TrainingResult

Unsupervised models have no ground-truth labels, so `accuracy` is set to 0.0
and `metrics` carries algorithm-specific quality scores instead.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd
from sklearn.cluster import DBSCAN, AgglomerativeClustering, KMeans
from sklearn.decomposition import PCA
from sklearn.metrics import (
    calinski_harabasz_score,
    davies_bouldin_score,
    silhouette_score,
    adjusted_rand_score,
    normalized_mutual_info_score,
    pairwise_distances,
)
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler

logger = logging.getLogger(__name__)

# Optional UMAP import – gracefully degrade if the package is absent
try:
    import umap  # type: ignore

    _UMAP_AVAILABLE = True
except ImportError:  # pragma: no cover
    _UMAP_AVAILABLE = False
    logger.warning("umap-learn not installed; UMAP model will raise at runtime.")


# ──────────────────────────────────────────────────────────────────────────────
# Result dataclass  (mirrors supervised_models.TrainingResult)
# ──────────────────────────────────────────────────────────────────────────────


@dataclass
class TrainingResult:
    metrics: dict[str, Any]
    accuracy: float  # always 0.0 for unsupervised
    model_name_suffix: str
    parameters_used: dict[str, Any] = field(default_factory=dict)


# ──────────────────────────────────────────────────────────────────────────────
# Shared helpers
# ──────────────────────────────────────────────────────────────────────────────


def _load_features(file_path: str) -> tuple[np.ndarray, list[str]]:
    """Load CSV and return numeric feature matrix + column names.
    
    NaN values are imputed with the column median so that sklearn models
    (KMeans, DBSCAN, PCA, etc.) do not raise ValueError on missing data.
    """
    df = pd.read_csv(file_path)
    X = df.select_dtypes(include=[np.number])
    if X.empty:
        raise ValueError("No numeric feature columns found in the dataset.")
    # Drop columns that are entirely NaN
    X = X.dropna(axis=1, how="all")
    # Impute remaining NaNs with column medians
    if X.isnull().any().any():
        X = X.fillna(X.median(numeric_only=True))
    # Drop rows that are still all-NaN (edge case after median fill)
    X = X.dropna(axis=0, how="all")
    if X.empty:
        raise ValueError("All rows are NaN after preprocessing. Check your preprocessing steps.")
    return X.values, list(X.columns)


def _dunn_index(X: np.ndarray, labels: np.ndarray) -> float:
    """Compute the Dunn Index.
    
    Dunn Index = min(inter-cluster distance) / max(intra-cluster distance)
    A higher Dunn index indicates better clustering (dense and well-separated).
    """
    try:
        clusters = set(labels)
        if len(clusters) < 2:
            return 0.0
            
        max_intra = 0.0
        # Calculate max intra-cluster distance
        for c in clusters:
            pts = X[labels == c]
            if len(pts) > 1:
                # To avoid OOM, if a cluster has > 1000 points, take a random sample
                if len(pts) > 1000:
                    pts = pts[np.random.choice(len(pts), 1000, replace=False)]
                dists = pairwise_distances(pts)
                max_intra = max(max_intra, dists.max())
                
        if max_intra == 0:
            return 0.0
            
        # Calculate min inter-cluster distance
        min_inter = float('inf')
        cluster_list = list(clusters)
        for i in range(len(cluster_list)):
            pts_i = X[labels == cluster_list[i]]
            if len(pts_i) > 1000:
                pts_i = pts_i[np.random.choice(len(pts_i), 1000, replace=False)]
            for j in range(i + 1, len(cluster_list)):
                pts_j = X[labels == cluster_list[j]]
                if len(pts_j) > 1000:
                    pts_j = pts_j[np.random.choice(len(pts_j), 1000, replace=False)]
                
                # Minimum distance between any point in i and any point in j
                dists = pairwise_distances(pts_i, pts_j)
                min_inter = min(min_inter, dists.min())
                
        return float(min_inter / max_intra)
    except Exception as e:
        logger.warning(f"Failed to calculate Dunn Index: {e}")
        return 0.0


def _cluster_quality(X_scaled: np.ndarray, labels: np.ndarray, y_true: np.ndarray | None = None) -> dict[str, Any]:
    """Return cluster-quality metrics; gracefully skip when undefined."""
    unique = set(labels) - {-1}  # DBSCAN marks noise as -1
    n_clusters = len(unique)
    metrics: dict[str, Any] = {"n_clusters_found": n_clusters}

    if n_clusters < 2:
        metrics["note"] = "Need ≥2 clusters for quality scores."
        return metrics

    # Mask noise points for scoring
    mask = labels != -1
    X_valid, y_valid = X_scaled[mask], labels[mask]
    if len(set(y_valid)) < 2:
        return metrics

    try:
        metrics["silhouette_score"] = float(silhouette_score(X_valid, y_valid))
    except Exception:
        pass
    try:
        metrics["calinski_harabasz_score"] = float(
            calinski_harabasz_score(X_valid, y_valid)
        )
    except Exception:
        pass
    try:
        metrics["davies_bouldin_score"] = float(davies_bouldin_score(X_valid, y_valid))
    except Exception:
        pass
    try:
        metrics["dunn_index"] = _dunn_index(X_valid, y_valid)
    except Exception:
        pass

    if y_true is not None:
        y_true_valid = y_true[mask]
        # Filter out NaN/Unknowns from ground truth if needed
        valid_idx = pd.notna(y_true_valid) & (y_true_valid != 'Unknown')
        if valid_idx.sum() > 0:
            yt_clean = y_true_valid[valid_idx]
            yp_clean = y_valid[valid_idx]
            if len(set(yt_clean)) >= 2:
                try:
                    metrics["ari"] = float(adjusted_rand_score(yt_clean, yp_clean))
                    metrics["nmi"] = float(normalized_mutual_info_score(yt_clean, yp_clean))
                except Exception:
                    pass

    noise_count = int(np.sum(labels == -1))
    if noise_count:
        metrics["noise_points"] = noise_count

    return metrics


def _generate_scatter_data(embedding: np.ndarray, y_true: np.ndarray | None = None) -> list[dict[str, Any]]:
    """Helper to generate downsampled 2D scatter data for PCA and UMAP."""
    n_samples = embedding.shape[0]
    if n_samples == 0:
        return []

    max_pts = 1000
    if n_samples > max_pts:
        rng = np.random.RandomState(42)
        indices = rng.choice(n_samples, max_pts, replace=False)
    else:
        indices = np.arange(n_samples)

    scatter_data = []
    for idx in indices:
        x_val = float(embedding[idx, 0])
        y_val = float(embedding[idx, 1]) if embedding.shape[1] > 1 else 0.0
        label_val = "Unknown"
        if y_true is not None and idx < len(y_true):
            raw_lbl = y_true[idx]
            if pd.isna(raw_lbl):
                label_val = "Unknown"
            else:
                if isinstance(raw_lbl, (int, float, np.integer, np.floating)):
                    if isinstance(raw_lbl, (float, np.floating)) and np.isnan(raw_lbl):
                        label_val = "Unknown"
                    else:
                        label_val = str(raw_lbl)
                else:
                    label_val = str(raw_lbl)
        scatter_data.append({"x": x_val, "y": y_val, "label": label_val})

    return scatter_data


# ──────────────────────────────────────────────────────────────────────────────
# 1. K-Means Clustering
# ──────────────────────────────────────────────────────────────────────────────

DEFAULT_KMEANS_PARAMS: dict[str, Any] = {
    "n_clusters": 5,
    "init": "k-means++",
    "n_init": 10,
    "max_iter": 300,
    "random_state": 42,
}


def train_kmeans(
    file_path: str,
    params: dict[str, Any] | None = None,
    y_true: np.ndarray | None = None,
) -> TrainingResult:
    logger.info("Training K-Means | file=%s", file_path)
    hp = {**DEFAULT_KMEANS_PARAMS, **(params or {})}

    X_raw, _ = _load_features(file_path)
    scaler = StandardScaler()
    X = scaler.fit_transform(X_raw)

    model = KMeans(**hp)
    labels = model.fit_predict(X)

    metrics = _cluster_quality(X, labels, y_true)
    metrics["inertia"] = float(model.inertia_)
    metrics["n_iter"] = int(model.n_iter_)

    logger.info(
        "K-Means done | clusters=%d inertia=%.4f", hp["n_clusters"], model.inertia_
    )
    return TrainingResult(
        metrics=metrics,
        accuracy=0.0,
        model_name_suffix="kmeans",
        parameters_used=hp,
    )


# ──────────────────────────────────────────────────────────────────────────────
# 2. DBSCAN
# ──────────────────────────────────────────────────────────────────────────────

DEFAULT_DBSCAN_PARAMS: dict[str, Any] = {
    "eps": 0.5,
    "min_samples": 5,
    "metric": "euclidean",
    "algorithm": "auto",
    "n_jobs": -1,
}


def train_dbscan(
    file_path: str,
    params: dict[str, Any] | None = None,
    y_true: np.ndarray | None = None,
) -> TrainingResult:
    logger.info("Training DBSCAN | file=%s", file_path)
    hp = {**DEFAULT_DBSCAN_PARAMS, **(params or {})}

    X_raw, _ = _load_features(file_path)
    scaler = StandardScaler()
    X = scaler.fit_transform(X_raw)

    model = DBSCAN(**hp)
    labels = model.fit_predict(X)

    metrics = _cluster_quality(X, labels, y_true)

    logger.info("DBSCAN done | clusters=%d", metrics.get("n_clusters_found", 0))
    return TrainingResult(
        metrics=metrics,
        accuracy=0.0,
        model_name_suffix="dbscan",
        parameters_used=hp,
    )


# ──────────────────────────────────────────────────────────────────────────────
# 3. Hierarchical (Agglomerative) Clustering
# ──────────────────────────────────────────────────────────────────────────────

DEFAULT_HIERARCHICAL_PARAMS: dict[str, Any] = {
    "n_clusters": 5,
    "linkage": "ward",
    "metric": "euclidean",
}


def train_hierarchical(
    file_path: str,
    params: dict[str, Any] | None = None,
    y_true: np.ndarray | None = None,
) -> TrainingResult:
    logger.info("Training Hierarchical Clustering | file=%s", file_path)
    hp = {**DEFAULT_HIERARCHICAL_PARAMS, **(params or {})}

    X_raw, _ = _load_features(file_path)
    scaler = StandardScaler()
    X = scaler.fit_transform(X_raw)

    model = AgglomerativeClustering(**hp)
    labels = model.fit_predict(X)

    metrics = _cluster_quality(X, labels, y_true)
    metrics["n_leaves"] = int(model.n_leaves_)
    metrics["n_connected_components"] = int(model.n_connected_components_)

    logger.info("Hierarchical done | clusters=%d", hp["n_clusters"])
    return TrainingResult(
        metrics=metrics,
        accuracy=0.0,
        model_name_suffix="hierarchical",
        parameters_used=hp,
    )


# ──────────────────────────────────────────────────────────────────────────────
# 4. PCA
# ──────────────────────────────────────────────────────────────────────────────

DEFAULT_PCA_PARAMS: dict[str, Any] = {
    "n_components": 10,
    "random_state": 42,
}


def train_pca(
    file_path: str,
    params: dict[str, Any] | None = None,
    y_true: np.ndarray | None = None,
) -> TrainingResult:
    logger.info("Training PCA | file=%s", file_path)
    hp = {**DEFAULT_PCA_PARAMS, **(params or {})}

    X_raw, _ = _load_features(file_path)
    scaler = StandardScaler()
    X = scaler.fit_transform(X_raw)

    model = PCA(**hp)
    embedding = model.fit_transform(X)

    explained = model.explained_variance_ratio_
    metrics: dict[str, Any] = {
        "n_components": int(model.n_components_),
        "explained_variance_ratio": [float(v) for v in explained],
        "cumulative_variance_explained": float(explained.sum()),
        "embedding_shape": list(embedding.shape),
        "scatter_data": _generate_scatter_data(embedding, y_true),
    }

    logger.info(
        "PCA done | components=%d cumulative_variance=%.4f",
        model.n_components_,
        explained.sum(),
    )
    return TrainingResult(
        metrics=metrics,
        accuracy=0.0,
        model_name_suffix="pca",
        parameters_used=hp,
    )


# ──────────────────────────────────────────────────────────────────────────────
# 5. UMAP
# ──────────────────────────────────────────────────────────────────────────────

DEFAULT_UMAP_PARAMS: dict[str, Any] = {
    "n_components": 2,
    "n_neighbors": 15,
    "min_dist": 0.1,
    "metric": "euclidean",
    "random_state": 42,
}


def train_umap(
    file_path: str,
    params: dict[str, Any] | None = None,
    y_true: np.ndarray | None = None,
) -> TrainingResult:
    if not _UMAP_AVAILABLE:
        raise RuntimeError("umap-learn is not installed. Run: pip install umap-learn")

    logger.info("Training UMAP | file=%s", file_path)
    hp = {**DEFAULT_UMAP_PARAMS, **(params or {})}

    X_raw, _ = _load_features(file_path)
    scaler = StandardScaler()
    X = scaler.fit_transform(X_raw)

    model = umap.UMAP(**hp)
    embedding = model.fit_transform(X)

    metrics: dict[str, Any] = {
        "n_components": hp["n_components"],
        "n_neighbors": hp["n_neighbors"],
        "min_dist": hp["min_dist"],
        "embedding_shape": list(embedding.shape),
        "scatter_data": _generate_scatter_data(embedding, y_true),
    }

    logger.info("UMAP done | embedding shape=%s", embedding.shape)
    return TrainingResult(
        metrics=metrics,
        accuracy=0.0,
        model_name_suffix="umap",
        parameters_used=hp,
    )


# ──────────────────────────────────────────────────────────────────────────────
# 6. Autoencoder  (sklearn MLPRegressor bottleneck)
# ──────────────────────────────────────────────────────────────────────────────

DEFAULT_AE_PARAMS: dict[str, Any] = {
    "latent_dim": 32,
    "encoder_layers": [256, 128],  # hidden layers before bottleneck
    "decoder_layers": [128, 256],  # hidden layers after bottleneck
    "activation": "relu",
    "solver": "adam",
    "alpha": 1e-4,
    "learning_rate_init": 1e-3,
    "max_iter": 300,
    "early_stopping": True,
    "validation_fraction": 0.1,
    "random_state": 42,
}


def train_autoencoder(
    file_path: str,
    params: dict[str, Any] | None = None,
    y_true: np.ndarray | None = None,
) -> TrainingResult:
    logger.info("Training Autoencoder | file=%s", file_path)
    hp = {**DEFAULT_AE_PARAMS, **(params or {})}

    X_raw, _ = _load_features(file_path)
    scaler = StandardScaler()
    X = scaler.fit_transform(X_raw)

    n_features = X.shape[1]
    latent_dim: int = int(hp["latent_dim"])
    encoder_layers: list[int] = list(hp["encoder_layers"])
    decoder_layers: list[int] = list(hp["decoder_layers"])

    # Build symmetric hidden_layer_sizes: encoder → bottleneck → decoder
    hidden_layer_sizes = tuple(encoder_layers + [latent_dim] + decoder_layers)

    ae_hp = {
        "hidden_layer_sizes": hidden_layer_sizes,
        "activation": hp["activation"],
        "solver": hp["solver"],
        "alpha": hp["alpha"],
        "learning_rate_init": hp["learning_rate_init"],
        "max_iter": hp["max_iter"],
        "early_stopping": hp["early_stopping"],
        "validation_fraction": hp["validation_fraction"],
        "random_state": hp["random_state"],
        "out_activation": "identity",  # linear output for reconstruction
    }

    # pyrefly: ignore [unexpected-keyword]
    model = MLPRegressor(**ae_hp)
    model.fit(X, X)  # target == input

    X_reconstructed = model.predict(X)
    mse = float(np.mean((X - X_reconstructed) ** 2))
    mae = float(np.mean(np.abs(X - X_reconstructed)))

    metrics: dict[str, Any] = {
        "reconstruction_mse": mse,
        "reconstruction_mae": mae,
        "latent_dim": latent_dim,
        "n_features": n_features,
        "n_iterations": int(model.n_iter_),
        "loss": float(model.loss_),
        "loss_curve": [float(x) for x in model.loss_curve_],
        "architecture": list(hidden_layer_sizes),
    }

    logger.info("Autoencoder done | mse=%.6f latent_dim=%d", mse, latent_dim)
    return TrainingResult(
        metrics=metrics,
        accuracy=0.0,
        model_name_suffix="ae",
        parameters_used={
            **hp,
            "encoder_layers": encoder_layers,
            "decoder_layers": decoder_layers,
        },
    )


# ──────────────────────────────────────────────────────────────────────────────
# Dispatcher
# ──────────────────────────────────────────────────────────────────────────────

_TRAINERS = {
    "kmeans": train_kmeans,
    "dbscan": train_dbscan,
    "hierarchical": train_hierarchical,
    "pca": train_pca,
    "umap": train_umap,
    "autoencoder": train_autoencoder,
}


def run_unsupervised_training(
    model_type: str,
    file_path: str,
    params: dict[str, Any] | None = None,
    y_true: np.ndarray | None = None,
) -> TrainingResult:
    """Dispatch to the right unsupervised trainer based on *model_type*."""
    trainer = _TRAINERS.get(model_type)
    if trainer is None:
        supported = ", ".join(_TRAINERS)
        raise ValueError(
            f"Unknown unsupervised model_type '{model_type}'. Supported: {supported}"
        )
    return trainer(file_path, params, y_true)
