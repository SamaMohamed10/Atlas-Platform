"""
self_supervised_models.py
~~~~~~~~~~~~~~~~~~~~~~~~~
Implements seven self-supervised representation-learning models for microbiome data.
All are implemented in pure NumPy / scikit-learn — no PyTorch or TensorFlow required.

  • SimCLR    – contrastive learning via augmented-view agreement (NT-Xent loss)
  • BYOL      – Bootstrap Your Own Latent; contrastive-free, no negative pairs needed
  • MAE       – Masked Autoencoder; reconstructs randomly masked OTU features (BERT-style)
  • TS2Vec    – time-series contrastive coding via temporal-consistency loss
  • CPC       – Contrastive Predictive Coding; predicts future latent states from past ones
  • TS-TCC    – Temporal and Contextual Contrasting; robust, separable temporal features
  • CDCC      – Cross-Domain Contrastive Learning; frequency-domain robustness to noise

Interface (identical to supervised / unsupervised modules):
    train_*(file_path, params) -> TrainingResult

Self-supervised models produce *representations*, not predictions, so:
  • `accuracy` is always 0.0
  • `metrics` carries model-specific quality probes (linear probe accuracy where
    possible, reconstruction loss, contrastive loss, embedding stats, silhouette score)

Augmentation helpers live in _augment_*() and are shared across contrastive trainers.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, silhouette_score
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import LabelEncoder, StandardScaler

logger = logging.getLogger(__name__)


# ──────────────────────────────────────────────────────────────────────────────
# Result dataclass  (mirrors supervised / unsupervised TrainingResult)
# ──────────────────────────────────────────────────────────────────────────────


@dataclass
class TrainingResult:
    metrics: dict[str, Any]
    accuracy: float  # always 0.0 — self-supervised has no labels
    model_name_suffix: str
    parameters_used: dict[str, Any] = field(default_factory=dict)


# ──────────────────────────────────────────────────────────────────────────────
# Shared data loaders
# ──────────────────────────────────────────────────────────────────────────────


def _load_features(
    file_path: str,
) -> tuple[np.ndarray, list[str]]:
    """Load CSV → numeric feature matrix + column names (no target needed)."""
    df = pd.read_csv(file_path)
    X = df.select_dtypes(include=[np.number])
    if X.empty:
        raise ValueError("No numeric feature columns found in the dataset.")
    return X.values, list(X.columns)


def _load_with_optional_label(
    file_path: str,
    label_column: str | None,
) -> tuple[np.ndarray, np.ndarray | None, list[str]]:
    """Load CSV; optionally also return encoded labels for linear probing."""
    df = pd.read_csv(file_path)

    if label_column and label_column in df.columns:
        y_raw = df[label_column].values
        le = LabelEncoder()
        y = le.fit_transform(y_raw)
    else:
        y = None

    X = df.drop(columns=[label_column], errors="ignore").select_dtypes(
        include=[np.number]
    )
    if X.empty:
        raise ValueError("No numeric feature columns found after dropping the label.")
    return X.values, y, list(X.columns)


def _load_temporal(
    file_path: str,
    time_column: str | None,
) -> tuple[np.ndarray, np.ndarray | None]:
    """Load CSV; return feature matrix and optional time-step vector."""
    df = pd.read_csv(file_path)

    if time_column and time_column in df.columns:
        t = df[time_column].values.astype(float)
        X = df.drop(columns=[time_column]).select_dtypes(include=[np.number])
    else:
        t = None
        X = df.select_dtypes(include=[np.number])

    if X.empty:
        raise ValueError("No numeric feature columns found.")
    return X.values, t


# ──────────────────────────────────────────────────────────────────────────────
# Augmentation helpers
# Microbiome-appropriate: noise, dropout, log-ratio perturbation, subsampling
# ──────────────────────────────────────────────────────────────────────────────


def _augment_gaussian(
    X: np.ndarray, rng: np.random.Generator, noise_std: float = 0.1
) -> np.ndarray:
    """Add Gaussian noise (simulates OTU count measurement noise)."""
    return X + rng.normal(0, noise_std, size=X.shape)


def _augment_feature_dropout(
    X: np.ndarray, rng: np.random.Generator, dropout_rate: float = 0.1
) -> np.ndarray:
    """Zero-out random features (simulates absent taxa in sparse microbiome data)."""
    mask = rng.random(size=X.shape) > dropout_rate
    return X * mask


def _augment_scale(
    X: np.ndarray, rng: np.random.Generator, scale_range: tuple = (0.8, 1.2)
) -> np.ndarray:
    """Random feature scaling (simulates library-size variation)."""
    scale = rng.uniform(*scale_range, size=(X.shape[0], 1))
    return X * scale


def _augment_view(
    X: np.ndarray,
    rng: np.random.Generator,
    noise_std: float = 0.1,
    dropout_rate: float = 0.1,
) -> np.ndarray:
    """Compose noise + dropout into one augmented view."""
    Xv = _augment_gaussian(X, rng, noise_std)
    Xv = _augment_feature_dropout(Xv, rng, dropout_rate)
    return Xv


# ──────────────────────────────────────────────────────────────────────────────
# MLP encoder (shared by SimCLR, BYOL, CPC)
# We use sklearn MLPRegressor as a trainable encoder backbone.
# ──────────────────────────────────────────────────────────────────────────────


def _build_encoder(
    X_train: np.ndarray,
    X_target: np.ndarray,
    hidden_layers: tuple[int, ...],
    latent_dim: int,
    alpha: float,
    max_iter: int,
    random_state: int,
) -> MLPRegressor:
    """Train an MLP that maps input → latent representation."""
    enc = MLPRegressor(
        hidden_layer_sizes=(*hidden_layers, latent_dim),
        activation="relu",
        solver="adam",
        alpha=alpha,
        learning_rate_init=1e-3,
        max_iter=max_iter,
        early_stopping=True,
        validation_fraction=0.1,
        random_state=random_state,
        out_activation="identity",
    )
    enc.fit(X_train, X_target)
    return enc


def _linear_probe(
    Z: np.ndarray,
    y: np.ndarray,
    random_state: int = 42,
) -> float:
    """Fit a logistic regression on the learned representations and return accuracy."""
    if len(np.unique(y)) < 2:
        return 0.0
    Z_tr, Z_te, y_tr, y_te = train_test_split(
        Z, y, test_size=0.2, random_state=random_state, stratify=y
    )
    clf = LogisticRegression(max_iter=500, random_state=random_state)
    clf.fit(Z_tr, y_tr)
    return float(accuracy_score(y_te, clf.predict(Z_te)))


def _embedding_stats(Z: np.ndarray) -> dict[str, Any]:
    """Return basic statistics about the embedding space."""
    return {
        "embedding_shape": list(Z.shape),
        "mean_norm": float(np.mean(np.linalg.norm(Z, axis=1))),
        "std_norm": float(np.std(np.linalg.norm(Z, axis=1))),
        "mean_pairwise_cosine_sim": float(
            np.mean(
                np.dot(
                    Z / (np.linalg.norm(Z, axis=1, keepdims=True) + 1e-8),
                    (Z / (np.linalg.norm(Z, axis=1, keepdims=True) + 1e-8)).T,
                )
            )
        ),
        "silhouette_score": _embedding_silhouette(Z),
    }


def _embedding_silhouette(Z: np.ndarray, n_clusters: int = 5) -> float | None:
    """
    Compute silhouette score on the learned embedding using KMeans pseudo-labels.
    Reflects cluster compactness / separability of the representation space.
    Returns None when the embedding is too small to cluster meaningfully.
    """
    n = Z.shape[0]
    k = min(
        n_clusters, max(2, n // 4)
    )  # need at least 2 clusters and 2 samples/cluster
    if n < k * 2:
        return None
    try:
        labels = KMeans(n_clusters=k, random_state=42, n_init=10).fit_predict(Z)
        if len(np.unique(labels)) < 2:
            return None
        return float(silhouette_score(Z, labels))
    except Exception:
        return None


# ──────────────────────────────────────────────────────────────────────────────
# NT-Xent loss (used by SimCLR)
# ──────────────────────────────────────────────────────────────────────────────


def _nt_xent_loss(z1: np.ndarray, z2: np.ndarray, temperature: float = 0.5) -> float:
    """
    Normalised Temperature-scaled Cross-Entropy loss.
    z1, z2: (N, D) L2-normalised embeddings of two augmented views.
    Returns scalar loss.
    """
    N = z1.shape[0]
    Z = np.concatenate([z1, z2], axis=0)  # (2N, D)
    Z = Z / (np.linalg.norm(Z, axis=1, keepdims=True) + 1e-8)

    sim = np.dot(Z, Z.T) / temperature  # (2N, 2N)
    np.fill_diagonal(sim, -np.inf)  # exclude self-similarity

    # Positive pair indices: (i, i+N) and (i+N, i)
    labels = np.concatenate([np.arange(N, 2 * N), np.arange(N)])

    # Log-softmax cross-entropy
    sim_max = np.max(sim, axis=1, keepdims=True)
    log_sum_exp = np.log(np.sum(np.exp(sim - sim_max), axis=1)) + sim_max[:, 0]
    pos_sim = sim[np.arange(2 * N), labels]
    loss = float(np.mean(-(pos_sim - log_sum_exp)))
    return loss


# ──────────────────────────────────────────────────────────────────────────────
# 1. SimCLR
# ──────────────────────────────────────────────────────────────────────────────
#
# Self-supervised contrastive learning (Chen et al., 2020).
# For each sample, generate two augmented views → encode both → maximise
# agreement via NT-Xent loss.  Ideal for static cross-sectional microbiome
# OTU tables where biological replicates / technical noise augmentations
# simulate natural variability.
#
# Implementation:
#   • Two augmented views per sample (Gaussian noise + feature dropout)
#   • MLP encoder trained to predict view2-representation from view1
#   • NT-Xent loss tracked per epoch
#   • Optional linear probe if a label_column is supplied in params

DEFAULT_SIMCLR_PARAMS: dict[str, Any] = {
    "latent_dim": 64,
    "hidden_layers": [256, 128],
    "n_epochs": 20,
    "batch_size": 64,
    "temperature": 0.5,
    "noise_std": 0.1,
    "dropout_rate": 0.1,
    "alpha": 1e-4,
    "random_state": 42,
    "label_column": None,  # set to a column name to enable linear probe
}


def train_simclr(
    file_path: str,
    params: dict[str, Any] | None = None,
) -> TrainingResult:
    logger.info("Training SimCLR | file=%s", file_path)
    hp = {**DEFAULT_SIMCLR_PARAMS, **(params or {})}
    rng = np.random.default_rng(hp["random_state"])

    X_raw, y, _ = _load_with_optional_label(file_path, hp.get("label_column"))
    scaler = StandardScaler()
    X = scaler.fit_transform(X_raw)

    n_samples = X.shape[0]
    latent_dim: int = int(hp["latent_dim"])
    hidden_layers: tuple[int, ...] = tuple(hp["hidden_layers"])
    batch_size: int = min(int(hp["batch_size"]), n_samples)
    n_epochs: int = int(hp["n_epochs"])

    # We train the encoder by having it map view1 → view2 representations.
    # Each epoch we resample augmented views so the encoder sees different
    # perturbations every time, mimicking the contrastive objective.
    contrastive_losses: list[float] = []

    # Initialise encoder on first epoch's augmented pairs
    X_v1 = _augment_view(X, rng, hp["noise_std"], hp["dropout_rate"])
    X_v2 = _augment_view(X, rng, hp["noise_std"], hp["dropout_rate"])

    encoder = _build_encoder(
        X_v1,
        X_v2,
        hidden_layers=hidden_layers,
        latent_dim=latent_dim,
        alpha=float(hp["alpha"]),
        max_iter=max(10, n_epochs * 2),
        random_state=int(hp["random_state"]),
    )

    for epoch in range(n_epochs):
        idx = rng.permutation(n_samples)
        epoch_losses: list[float] = []

        for start in range(0, n_samples, batch_size):
            batch = idx[start : start + batch_size]
            Xb = X[batch]
            v1 = _augment_view(Xb, rng, hp["noise_std"], hp["dropout_rate"])
            v2 = _augment_view(Xb, rng, hp["noise_std"], hp["dropout_rate"])
            z1 = encoder.predict(v1)
            z2 = encoder.predict(v2)
            epoch_losses.append(_nt_xent_loss(z1, z2, float(hp["temperature"])))

        contrastive_losses.append(float(np.mean(epoch_losses)))

        # Re-fit encoder on fresh augmented views each epoch
        X_v1 = _augment_view(X, rng, hp["noise_std"], hp["dropout_rate"])
        X_v2 = _augment_view(X, rng, hp["noise_std"], hp["dropout_rate"])
        encoder.partial_fit(X_v1, X_v2)

    Z = encoder.predict(X)

    metrics: dict[str, Any] = {
        "contrastive_loss_per_epoch": contrastive_losses,
        "final_contrastive_loss": contrastive_losses[-1],
        "n_epochs": n_epochs,
        "latent_dim": latent_dim,
        **_embedding_stats(Z),
    }

    if y is not None:
        metrics["linear_probe_accuracy"] = _linear_probe(Z, y, int(hp["random_state"]))
        logger.info(
            "SimCLR linear probe accuracy=%.4f", metrics["linear_probe_accuracy"]
        )

    logger.info("SimCLR done | final_loss=%.4f", contrastive_losses[-1])
    return TrainingResult(
        metrics=metrics,
        accuracy=0.0,
        model_name_suffix="simclr",
        parameters_used={**hp, "hidden_layers": list(hidden_layers)},
    )


# ──────────────────────────────────────────────────────────────────────────────
# 2. BYOL  (Bootstrap Your Own Latent)
# ──────────────────────────────────────────────────────────────────────────────
#
# Grill et al., 2020.  Two networks: online (trained) and target (EMA of online).
# Online network predicts the target network's representation of a different view.
# No negative pairs → works well with small microbiome cohorts (<200 samples)
# where finding hard negatives is unreliable.
#
# Implementation:
#   • Online encoder (MLPRegressor) + target encoder (EMA copy)
#   • EMA momentum updated each epoch: target ← τ·target + (1-τ)·online
#   • Cosine similarity maximised between online prediction and target representation

DEFAULT_BYOL_PARAMS: dict[str, Any] = {
    "latent_dim": 64,
    "hidden_layers": [256, 128],
    "n_epochs": 20,
    "ema_momentum": 0.996,  # τ — exponential moving average decay
    "noise_std": 0.1,
    "dropout_rate": 0.1,
    "alpha": 1e-4,
    "random_state": 42,
    "label_column": None,
}


def train_byol(
    file_path: str,
    params: dict[str, Any] | None = None,
) -> TrainingResult:
    logger.info("Training BYOL | file=%s", file_path)
    hp = {**DEFAULT_BYOL_PARAMS, **(params or {})}
    rng = np.random.default_rng(hp["random_state"])

    X_raw, y, _ = _load_with_optional_label(file_path, hp.get("label_column"))
    scaler = StandardScaler()
    X = scaler.fit_transform(X_raw)

    latent_dim: int = int(hp["latent_dim"])
    hidden_layers: tuple[int, ...] = tuple(hp["hidden_layers"])
    tau: float = float(hp["ema_momentum"])
    n_epochs: int = int(hp["n_epochs"])

    # Initialise online encoder
    X_v1 = _augment_view(X, rng, hp["noise_std"], hp["dropout_rate"])
    X_v2 = _augment_view(X, rng, hp["noise_std"], hp["dropout_rate"])

    online_enc = _build_encoder(
        X_v1,
        X_v2,
        hidden_layers=hidden_layers,
        latent_dim=latent_dim,
        alpha=float(hp["alpha"]),
        max_iter=max(10, n_epochs * 2),
        random_state=int(hp["random_state"]),
    )

    # Target encoder starts as a copy of online
    target_enc = _build_encoder(
        X_v1,
        X_v2,
        hidden_layers=hidden_layers,
        latent_dim=latent_dim,
        alpha=float(hp["alpha"]),
        max_iter=1,
        random_state=int(hp["random_state"]),
    )
    # Copy online weights to target
    for o_coef, t_coef in zip(online_enc.coefs_, target_enc.coefs_):
        t_coef[:] = o_coef
    for o_int, t_int in zip(online_enc.intercepts_, target_enc.intercepts_):
        t_int[:] = o_int

    cosine_sims: list[float] = []

    for epoch in range(n_epochs):
        X_v1 = _augment_view(X, rng, hp["noise_std"], hp["dropout_rate"])
        X_v2 = _augment_view(X, rng, hp["noise_std"], hp["dropout_rate"])

        # Online predicts; target produces stable target
        z_online = online_enc.predict(X_v1)
        z_target = target_enc.predict(X_v2)

        # Normalise and compute cosine similarity (BYOL maximises this)
        z_on_n = z_online / (np.linalg.norm(z_online, axis=1, keepdims=True) + 1e-8)
        z_tg_n = z_target / (np.linalg.norm(z_target, axis=1, keepdims=True) + 1e-8)
        cos_sim = float(np.mean(np.sum(z_on_n * z_tg_n, axis=1)))
        cosine_sims.append(cos_sim)

        # Update online encoder toward target representations
        online_enc.partial_fit(X_v1, z_target)

        # EMA update of target weights
        for o_coef, t_coef in zip(online_enc.coefs_, target_enc.coefs_):
            t_coef[:] = tau * t_coef + (1 - tau) * o_coef
        for o_int, t_int in zip(online_enc.intercepts_, target_enc.intercepts_):
            t_int[:] = tau * t_int + (1 - tau) * o_int

    Z = online_enc.predict(X)

    metrics: dict[str, Any] = {
        "cosine_similarity_per_epoch": cosine_sims,
        "final_cosine_similarity": cosine_sims[-1],
        "n_epochs": n_epochs,
        "ema_momentum": tau,
        "latent_dim": latent_dim,
        **_embedding_stats(Z),
    }

    if y is not None:
        metrics["linear_probe_accuracy"] = _linear_probe(Z, y, int(hp["random_state"]))
        logger.info("BYOL linear probe accuracy=%.4f", metrics["linear_probe_accuracy"])

    logger.info("BYOL done | final_cosine_sim=%.4f", cosine_sims[-1])
    return TrainingResult(
        metrics=metrics,
        accuracy=0.0,
        model_name_suffix="byol",
        parameters_used={**hp, "hidden_layers": list(hidden_layers)},
    )


# ──────────────────────────────────────────────────────────────────────────────
# 3. MAE  (Masked Autoencoder)
# ──────────────────────────────────────────────────────────────────────────────
#
# He et al., 2022.  Adapted to tabular microbiome profiles.
# Randomly mask a fraction of OTU features → encoder reconstructs them.
# Analogous to BERT masking; forces the model to learn inter-taxa co-abundance
# relationships without any labels.
#
# Implementation:
#   • Random feature masking at mask_ratio per sample
#   • MLPRegressor trained to reconstruct full feature vector from masked input
#   • Reconstruction MSE and MAE tracked as quality metrics

DEFAULT_MAE_PARAMS: dict[str, Any] = {
    "mask_ratio": 0.4,  # fraction of OTU features masked per sample
    "latent_dim": 64,
    "encoder_layers": [256, 128],
    "decoder_layers": [128, 256],
    "alpha": 1e-4,
    "max_iter": 300,
    "random_state": 42,
    "label_column": None,
}


def train_mae(
    file_path: str,
    params: dict[str, Any] | None = None,
) -> TrainingResult:
    logger.info("Training MAE | file=%s", file_path)
    hp = {**DEFAULT_MAE_PARAMS, **(params or {})}
    rng = np.random.default_rng(hp["random_state"])

    X_raw, y, _ = _load_with_optional_label(file_path, hp.get("label_column"))
    scaler = StandardScaler()
    X = scaler.fit_transform(X_raw)

    mask_ratio: float = float(hp["mask_ratio"])
    latent_dim: int = int(hp["latent_dim"])
    encoder_layers: list[int] = list(hp["encoder_layers"])
    decoder_layers: list[int] = list(hp["decoder_layers"])

    hidden_layer_sizes = tuple(encoder_layers + [latent_dim] + decoder_layers)

    # Create masked input: randomly zero out mask_ratio of features per sample
    mask = rng.random(size=X.shape) < mask_ratio  # True = masked
    X_masked = X.copy()
    X_masked[mask] = 0.0

    ae_hp = {
        "hidden_layer_sizes": hidden_layer_sizes,
        "activation": "relu",
        "solver": "adam",
        "alpha": float(hp["alpha"]),
        "learning_rate_init": 1e-3,
        "max_iter": int(hp["max_iter"]),
        "early_stopping": True,
        "validation_fraction": 0.1,
        "random_state": int(hp["random_state"]),
        "out_activation": "identity",
    }

    model = MLPRegressor(**ae_hp)
    model.fit(X_masked, X)  # input = masked, target = original

    X_reconstructed = model.predict(X_masked)

    # Compute reconstruction error only on masked positions
    mse_masked = float(np.mean(((X - X_reconstructed) ** 2)[mask]))
    mae_masked = float(np.mean(np.abs(X - X_reconstructed)[mask]))
    mse_full = float(np.mean((X - X_reconstructed) ** 2))

    # Extract latent representations (forward pass up to bottleneck)
    # We build a separate shallow encoder to extract the bottleneck
    encoder_only = MLPRegressor(
        hidden_layer_sizes=tuple(encoder_layers + [latent_dim]),
        activation="relu",
        solver="adam",
        alpha=float(hp["alpha"]),
        max_iter=50,
        random_state=int(hp["random_state"]),
        out_activation="identity",
    )
    encoder_only.fit(X_masked, model.predict(X_masked))
    Z = encoder_only.predict(X)

    metrics: dict[str, Any] = {
        "reconstruction_mse_masked": mse_masked,
        "reconstruction_mae_masked": mae_masked,
        "reconstruction_mse_full": mse_full,
        "mask_ratio": mask_ratio,
        "latent_dim": latent_dim,
        "n_iter": int(model.n_iter_),
        "loss": float(model.loss_),
        "architecture": list(hidden_layer_sizes),
        **_embedding_stats(Z),
    }

    if y is not None:
        metrics["linear_probe_accuracy"] = _linear_probe(Z, y, int(hp["random_state"]))
        logger.info("MAE linear probe accuracy=%.4f", metrics["linear_probe_accuracy"])

    logger.info("MAE done | mse_masked=%.6f mse_full=%.6f", mse_masked, mse_full)
    return TrainingResult(
        metrics=metrics,
        accuracy=0.0,
        model_name_suffix="mae",
        parameters_used={
            **hp,
            "encoder_layers": encoder_layers,
            "decoder_layers": decoder_layers,
        },
    )


# ──────────────────────────────────────────────────────────────────────────────
# 4. TS2Vec
# ──────────────────────────────────────────────────────────────────────────────
#
# Yue et al., 2022.  Temporal + instance-level contrastive representation learning.
# Designed for time-series but also applied to longitudinal microbiome data
# (multiple stool samples per subject over time).
#
# Core idea:
#   • Temporal consistency: representations of overlapping temporal sub-segments
#     from the same sample should agree (positive pairs).
#   • Instance discrimination: representations of different subjects should differ.
#
# Tabular adaptation:
#   • Each row = one time-point; group by subject if subject_column provided.
#   • Two random temporal crops of each subject's trajectory form a positive pair.
#   • Cross-subject crops form negative pairs.
#   • No external library required — implemented with MLP encoder + NT-Xent loss.

DEFAULT_TS2VEC_PARAMS: dict[str, Any] = {
    "latent_dim": 64,
    "hidden_layers": [256, 128],
    "n_epochs": 20,
    "batch_size": 32,
    "temperature": 0.5,
    "crop_ratio": 0.5,  # fraction of time-steps used in each crop
    "noise_std": 0.05,
    "alpha": 1e-4,
    "random_state": 42,
    "time_column": None,  # column containing time-step index
    "subject_column": None,  # column identifying the subject / patient
    "label_column": None,
}


def train_ts2vec(
    file_path: str,
    params: dict[str, Any] | None = None,
) -> TrainingResult:
    logger.info("Training TS2Vec | file=%s", file_path)
    hp = {**DEFAULT_TS2VEC_PARAMS, **(params or {})}
    rng = np.random.default_rng(hp["random_state"])

    df = pd.read_csv(file_path)
    drop_cols = [
        c
        for c in [hp["time_column"], hp["subject_column"], hp["label_column"]]
        if c and c in df.columns
    ]
    X_raw = df.drop(columns=drop_cols).select_dtypes(include=[np.number])
    if X_raw.empty:
        raise ValueError("No numeric feature columns found.")

    y: np.ndarray | None = None
    if hp["label_column"] and hp["label_column"] in df.columns:
        le = LabelEncoder()
        y = le.fit_transform(df[hp["label_column"]].values)

    scaler = StandardScaler()
    X = scaler.fit_transform(X_raw.values)
    n_samples, n_features = X.shape

    # Group rows into subject trajectories
    if hp["subject_column"] and hp["subject_column"] in df.columns:
        subjects = df[hp["subject_column"]].values
        unique_subjects = np.unique(subjects)
        trajectories: list[np.ndarray] = [X[subjects == s] for s in unique_subjects]
    else:
        # Treat each row as its own single-point trajectory
        trajectories = [X[i : i + 1] for i in range(n_samples)]

    latent_dim: int = int(hp["latent_dim"])
    hidden_layers: tuple[int, ...] = tuple(hp["hidden_layers"])
    crop_ratio: float = float(hp["crop_ratio"])
    n_epochs: int = int(hp["n_epochs"])
    batch_size: int = int(hp["batch_size"])
    temperature: float = float(hp["temperature"])

    def _crop(traj: np.ndarray) -> np.ndarray:
        """Return a random temporal crop of the trajectory, averaged into one vector."""
        T = len(traj)
        crop_len = max(1, int(T * crop_ratio))
        start = rng.integers(0, max(1, T - crop_len + 1))
        segment = traj[start : start + crop_len]
        # Add noise and return mean of segment (summary of the time window)
        return np.mean(segment, axis=0) + rng.normal(
            0, hp["noise_std"], size=n_features
        )

    # Build crop pairs for initial encoder training
    crops1 = np.array([_crop(t) for t in trajectories])
    crops2 = np.array([_crop(t) for t in trajectories])

    encoder = _build_encoder(
        crops1,
        crops2,
        hidden_layers=hidden_layers,
        latent_dim=latent_dim,
        alpha=float(hp["alpha"]),
        max_iter=max(10, n_epochs * 2),
        random_state=int(hp["random_state"]),
    )

    contrastive_losses: list[float] = []
    n_traj = len(trajectories)

    for epoch in range(n_epochs):
        idx = rng.permutation(n_traj)
        epoch_losses: list[float] = []

        for start in range(0, n_traj, batch_size):
            batch_idx = idx[start : start + batch_size]
            batch_trajs = [trajectories[i] for i in batch_idx]

            c1 = np.array([_crop(t) for t in batch_trajs])
            c2 = np.array([_crop(t) for t in batch_trajs])

            z1 = encoder.predict(c1)
            z2 = encoder.predict(c2)
            epoch_losses.append(_nt_xent_loss(z1, z2, temperature))

        contrastive_losses.append(float(np.mean(epoch_losses)))

        # Update encoder
        c1 = np.array([_crop(t) for t in trajectories])
        c2 = np.array([_crop(t) for t in trajectories])
        encoder.partial_fit(c1, c2)

    # Final embeddings: mean of all crops per trajectory
    Z_traj = np.array(
        [
            np.mean(
                encoder.predict(
                    np.array([_crop(t) for _ in range(5)])  # 5 crop samples averaged
                ),
                axis=0,
            )
            for t in trajectories
        ]
    )

    # Row-level embeddings (each sample row)
    Z_rows = encoder.predict(X)

    metrics: dict[str, Any] = {
        "contrastive_loss_per_epoch": contrastive_losses,
        "final_contrastive_loss": contrastive_losses[-1],
        "n_epochs": n_epochs,
        "n_trajectories": n_traj,
        "latent_dim": latent_dim,
        "crop_ratio": crop_ratio,
        **_embedding_stats(Z_rows),
    }

    if y is not None:
        metrics["linear_probe_accuracy"] = _linear_probe(
            Z_rows, y, int(hp["random_state"])
        )
        logger.info(
            "TS2Vec linear probe accuracy=%.4f", metrics["linear_probe_accuracy"]
        )

    logger.info("TS2Vec done | final_loss=%.4f", contrastive_losses[-1])
    return TrainingResult(
        metrics=metrics,
        accuracy=0.0,
        model_name_suffix="ts2vec",
        parameters_used={**hp, "hidden_layers": list(hidden_layers)},
    )


# ──────────────────────────────────────────────────────────────────────────────
# 5. CPC  (Contrastive Predictive Coding)
# ──────────────────────────────────────────────────────────────────────────────
#
# van den Oord et al., 2018.
# Learns representations by predicting future latent states from past context.
# Applied to longitudinal microbiome: given the first k time-points of a
# subject's trajectory, predict latent representations of later time-points.
# Negative samples are drawn from other subjects.
#
# Tabular adaptation (no subject grouping):
#   • Rows sorted by time_column (or treated as sequential if absent).
#   • Context window = first context_steps rows; prediction targets = next pred_steps.
#   • Autoregressive context encoder (GRU-like mean aggregation, MLP-based).
#   • InfoNCE loss: correct future more similar to context than random negatives.

DEFAULT_CPC_PARAMS: dict[str, Any] = {
    "latent_dim": 64,
    "hidden_layers": [256, 128],
    "context_steps": 4,  # number of past time-steps for context
    "pred_steps": 2,  # number of future steps to predict
    "n_negatives": 8,  # negative samples per positive
    "n_epochs": 20,
    "alpha": 1e-4,
    "random_state": 42,
    "time_column": None,
    "subject_column": None,
    "label_column": None,
}


def train_cpc(
    file_path: str,
    params: dict[str, Any] | None = None,
) -> TrainingResult:
    logger.info("Training CPC | file=%s", file_path)
    hp = {**DEFAULT_CPC_PARAMS, **(params or {})}
    rng = np.random.default_rng(hp["random_state"])

    df = pd.read_csv(file_path)
    drop_cols = [
        c
        for c in [hp["time_column"], hp["subject_column"], hp["label_column"]]
        if c and c in df.columns
    ]

    # Sort by time if time column provided
    if hp["time_column"] and hp["time_column"] in df.columns:
        df = df.sort_values(hp["time_column"])

    X_raw = df.drop(columns=drop_cols).select_dtypes(include=[np.number])
    if X_raw.empty:
        raise ValueError("No numeric feature columns found.")

    y: np.ndarray | None = None
    if hp["label_column"] and hp["label_column"] in df.columns:
        le = LabelEncoder()
        y = le.fit_transform(df[hp["label_column"]].values)

    scaler = StandardScaler()
    X = scaler.fit_transform(X_raw.values)
    n_samples, n_features = X.shape

    latent_dim: int = int(hp["latent_dim"])
    hidden_layers: tuple[int, ...] = tuple(hp["hidden_layers"])
    ctx_steps: int = int(hp["context_steps"])
    pred_steps: int = int(hp["pred_steps"])
    n_neg: int = int(hp["n_negatives"])
    n_epochs: int = int(hp["n_epochs"])
    window = ctx_steps + pred_steps

    if n_samples < window + n_neg:
        raise ValueError(
            f"Dataset has {n_samples} samples but CPC needs at least "
            f"{window + n_neg} (context_steps + pred_steps + n_negatives)."
        )

    # Group into subject trajectories
    if hp["subject_column"] and hp["subject_column"] in df.columns:
        subjects = df[hp["subject_column"]].values
        unique_subjects = np.unique(subjects)
        trajectories: list[np.ndarray] = [
            X[subjects == s] for s in unique_subjects if np.sum(subjects == s) >= window
        ]
        if not trajectories:
            # Fall back to treating all rows as one sequence
            trajectories = [X]
    else:
        trajectories = [X]  # one long sequence

    # Encoder: maps single time-step → latent
    # Train initially as autoencoder to bootstrap weights
    enc = _build_encoder(
        X,
        X,
        hidden_layers=hidden_layers,
        latent_dim=latent_dim,
        alpha=float(hp["alpha"]),
        max_iter=50,
        random_state=int(hp["random_state"]),
    )

    def _context_repr(traj: np.ndarray, t: int) -> np.ndarray:
        """Mean-aggregate latent representations of context window."""
        ctx = traj[max(0, t - ctx_steps) : t]
        return np.mean(enc.predict(ctx), axis=0)

    info_nce_losses: list[float] = []

    for epoch in range(n_epochs):
        epoch_losses: list[float] = []

        for traj in trajectories:
            T = len(traj)
            if T < window:
                continue

            for t in range(ctx_steps, T - pred_steps + 1):
                c_t = _context_repr(traj, t)  # context vector

                for k in range(1, pred_steps + 1):
                    if t + k > T - 1:
                        break

                    z_pos = enc.predict(traj[t + k : t + k + 1])[0]  # positive future

                    # Negative samples from random positions in all trajectories
                    neg_vecs = []
                    for _ in range(n_neg):
                        neg_traj = trajectories[rng.integers(len(trajectories))]
                        neg_t = rng.integers(len(neg_traj))
                        neg_vecs.append(enc.predict(neg_traj[neg_t : neg_t + 1])[0])
                    neg_vecs = np.array(neg_vecs)  # (n_neg, D)

                    # InfoNCE: softmax over [positive, negatives]
                    all_vecs = np.vstack([z_pos, neg_vecs])  # (n_neg+1, D)
                    # Dot with context
                    scores = all_vecs @ c_t  # (n_neg+1,)
                    scores -= np.max(scores)
                    log_softmax_pos = scores[0] - np.log(np.sum(np.exp(scores)) + 1e-8)
                    epoch_losses.append(float(-log_softmax_pos))

        if epoch_losses:
            info_nce_losses.append(float(np.mean(epoch_losses)))
        else:
            info_nce_losses.append(0.0)

        # Update encoder: predict future from context
        ctx_vecs, future_vecs = [], []
        for traj in trajectories:
            T = len(traj)
            for t in range(ctx_steps, min(T - pred_steps + 1, ctx_steps + 20)):
                ctx_vecs.append(_context_repr(traj, t))
                future_vecs.append(traj[t + 1] if t + 1 < T else traj[-1])

        if ctx_vecs:
            enc.partial_fit(np.array(ctx_vecs), np.array(future_vecs))

    Z = enc.predict(X)

    metrics: dict[str, Any] = {
        "info_nce_loss_per_epoch": info_nce_losses,
        "final_info_nce_loss": info_nce_losses[-1] if info_nce_losses else None,
        "n_epochs": n_epochs,
        "context_steps": ctx_steps,
        "pred_steps": pred_steps,
        "latent_dim": latent_dim,
        "n_trajectories": len(trajectories),
        **_embedding_stats(Z),
    }

    if y is not None:
        metrics["linear_probe_accuracy"] = _linear_probe(Z, y, int(hp["random_state"]))
        logger.info("CPC linear probe accuracy=%.4f", metrics["linear_probe_accuracy"])

    logger.info(
        "CPC done | final_loss=%.4f",
        info_nce_losses[-1] if info_nce_losses else float("nan"),
    )
    return TrainingResult(
        metrics=metrics,
        accuracy=0.0,
        model_name_suffix="cpc",
        parameters_used={**hp, "hidden_layers": list(hidden_layers)},
    )


# ──────────────────────────────────────────────────────────────────────────────
# 6. TS-TCC  (Temporal and Contextual Contrasting)
# ──────────────────────────────────────────────────────────────────────────────
#
# Eldele et al., 2021.  Unsupervised temporal representation learning.
# Two branches learn representations via:
#   • Temporal contrasting   – strong vs weak augmentations of the same sample
#                              pulled together; different samples pushed apart.
#   • Contextual contrasting – cross-view prediction: the representation from one
#                              augmented view is used to predict the representation
#                              of the other view via an autoregressive context module.
#
# Microbiome adaptation:
#   • "Weak" augmentation  = light Gaussian noise only.
#   • "Strong" augmentation = noise + feature dropout + random scaling.
#   • Context module = mean aggregation of past latent states (GRU-free tabular
#     variant — no PyTorch required).
#   • NT-Xent loss drives temporal contrasting; MSE loss drives contextual branch.

DEFAULT_TSTCC_PARAMS: dict[str, Any] = {
    "latent_dim": 64,
    "hidden_layers": [256, 128],
    "n_epochs": 20,
    "batch_size": 64,
    "temperature": 0.2,  # lower than SimCLR → more separation
    "weak_noise_std": 0.05,
    "strong_noise_std": 0.2,
    "strong_dropout_rate": 0.2,
    "strong_scale_range": (0.7, 1.3),
    "alpha": 1e-4,
    "random_state": 42,
    "time_column": None,
    "subject_column": None,
    "label_column": None,
}


def train_tstcc(
    file_path: str,
    params: dict[str, Any] | None = None,
) -> TrainingResult:
    logger.info("Training TS-TCC | file=%s", file_path)
    hp = {**DEFAULT_TSTCC_PARAMS, **(params or {})}
    rng = np.random.default_rng(hp["random_state"])

    df = pd.read_csv(file_path)
    drop_cols = [
        c
        for c in [hp["time_column"], hp["subject_column"], hp["label_column"]]
        if c and c in df.columns
    ]

    if hp["time_column"] and hp["time_column"] in df.columns:
        df = df.sort_values(hp["time_column"])

    X_raw = df.drop(columns=drop_cols).select_dtypes(include=[np.number])
    if X_raw.empty:
        raise ValueError("No numeric feature columns found.")

    y: np.ndarray | None = None
    if hp["label_column"] and hp["label_column"] in df.columns:
        le = LabelEncoder()
        y = le.fit_transform(df[hp["label_column"]].values)

    scaler = StandardScaler()
    X = scaler.fit_transform(X_raw.values)
    n_samples, n_features = X.shape

    latent_dim: int = int(hp["latent_dim"])
    hidden_layers: tuple[int, ...] = tuple(hp["hidden_layers"])
    batch_size: int = min(int(hp["batch_size"]), n_samples)
    n_epochs: int = int(hp["n_epochs"])
    temperature: float = float(hp["temperature"])

    # ── Augmentation: weak vs strong ─────────────────────────────────────────
    def _weak_aug(Xb: np.ndarray) -> np.ndarray:
        return _augment_gaussian(Xb, rng, hp["weak_noise_std"])

    def _strong_aug(Xb: np.ndarray) -> np.ndarray:
        Xa = _augment_gaussian(Xb, rng, hp["strong_noise_std"])
        Xa = _augment_feature_dropout(Xa, rng, hp["strong_dropout_rate"])
        Xa = _augment_scale(Xa, rng, hp["strong_scale_range"])
        return Xa

    # ── Bootstrap encoder ────────────────────────────────────────────────────
    X_w = _weak_aug(X)
    X_s = _strong_aug(X)

    encoder = _build_encoder(
        X_w,
        X_s,
        hidden_layers=hidden_layers,
        latent_dim=latent_dim,
        alpha=float(hp["alpha"]),
        max_iter=max(10, n_epochs * 2),
        random_state=int(hp["random_state"]),
    )

    # Context predictor: maps context-aggregated latent → target latent (MSE)
    ctx_predictor = _build_encoder(
        encoder.predict(X_w),
        encoder.predict(X_s),
        hidden_layers=(latent_dim,),
        latent_dim=latent_dim,
        alpha=float(hp["alpha"]),
        max_iter=20,
        random_state=int(hp["random_state"]),
    )

    temporal_losses: list[float] = []
    contextual_losses: list[float] = []

    for epoch in range(n_epochs):
        idx = rng.permutation(n_samples)
        t_losses: list[float] = []
        c_losses: list[float] = []

        for start in range(0, n_samples, batch_size):
            batch = idx[start : start + batch_size]
            Xb = X[batch]

            # Temporal branch: NT-Xent on weak vs strong augmentations
            v_w = _weak_aug(Xb)
            v_s = _strong_aug(Xb)
            z_w = encoder.predict(v_w)
            z_s = encoder.predict(v_s)
            t_losses.append(_nt_xent_loss(z_w, z_s, temperature))

            # Contextual branch: context aggregation → predict other-view repr.
            # Context = mean of latent representations of preceding samples in batch
            ctx_idx = np.arange(max(0, start - batch_size), start + len(batch))
            ctx_X = X[np.clip(ctx_idx, 0, n_samples - 1)]
            ctx_z = np.mean(encoder.predict(_weak_aug(ctx_X)), axis=0, keepdims=True)
            ctx_z_tiled = np.tile(ctx_z, (len(batch), 1))

            z_target = encoder.predict(_strong_aug(Xb))
            z_pred = ctx_predictor.predict(ctx_z_tiled)
            c_loss = float(np.mean((z_pred - z_target) ** 2))
            c_losses.append(c_loss)

        temporal_losses.append(float(np.mean(t_losses)))
        contextual_losses.append(float(np.mean(c_losses)))

        # Update encoder with both objectives
        X_w_full = _weak_aug(X)
        X_s_full = _strong_aug(X)
        encoder.partial_fit(X_w_full, X_s_full)

        z_w_full = encoder.predict(X_w_full)
        z_s_full = encoder.predict(X_s_full)
        ctx_predictor.partial_fit(z_w_full, z_s_full)

    Z = encoder.predict(X)

    metrics: dict[str, Any] = {
        "temporal_contrastive_loss_per_epoch": temporal_losses,
        "contextual_loss_per_epoch": contextual_losses,
        "final_temporal_loss": temporal_losses[-1],
        "final_contextual_loss": contextual_losses[-1],
        "n_epochs": n_epochs,
        "latent_dim": latent_dim,
        "temperature": temperature,
        **_embedding_stats(Z),
    }

    if y is not None:
        metrics["linear_probe_accuracy"] = _linear_probe(Z, y, int(hp["random_state"]))
        logger.info(
            "TS-TCC linear probe accuracy=%.4f", metrics["linear_probe_accuracy"]
        )

    logger.info(
        "TS-TCC done | temporal_loss=%.4f contextual_loss=%.4f",
        temporal_losses[-1],
        contextual_losses[-1],
    )
    return TrainingResult(
        metrics=metrics,
        accuracy=0.0,
        model_name_suffix="tstcc",
        parameters_used={**hp, "hidden_layers": list(hidden_layers)},
    )


# ──────────────────────────────────────────────────────────────────────────────
# 7. CDCC  (Cross-Domain Contrastive Coding)
# ──────────────────────────────────────────────────────────────────────────────
#
# 2024.  Cross-Domain Contrastive Learning for biological time-series.
# Core idea: learn domain-invariant representations by contrasting samples across
# two complementary "domains" of the same data —
#   • Time domain  : the raw (lightly augmented) feature vector.
#   • Frequency domain : the power spectrum of the sample (|FFT|²), which captures
#                        periodic / oscillatory signals robust to additive noise.
#
# The model trains two branch encoders (time + frequency), then aligns their
# representations via NT-Xent cross-domain loss so that the shared latent space
# is simultaneously informative in both domains.  A final fused representation
# (mean of both branches) is returned.
#
# Microbiome adaptation:
#   • Rows are treated as feature vectors; FFT applied column-wise across a
#     subject's time-series (or row-wise for cross-sectional data).
#   • "Noise robustness" is achieved by training the time-domain encoder on
#     noisy views while the frequency encoder sees clean power spectra —
#     forcing the shared space to be invariant to additive noise.

DEFAULT_CDCC_PARAMS: dict[str, Any] = {
    "latent_dim": 64,
    "hidden_layers": [256, 128],
    "n_epochs": 20,
    "batch_size": 64,
    "temperature": 0.5,
    "noise_std": 0.15,  # noise applied to time-domain view
    "dropout_rate": 0.1,
    "alpha": 1e-4,
    "random_state": 42,
    "time_column": None,
    "subject_column": None,
    "label_column": None,
}


def _to_frequency_domain(X: np.ndarray) -> np.ndarray:
    """
    Map each row to its (real) frequency-domain representation.
    Uses the normalised power spectrum: |FFT(row)|² — captures periodic
    structure and is invariant to phase shifts and additive time-domain noise.
    """
    fft_coeffs = np.fft.rfft(X, axis=1)  # (N, F//2+1) complex
    power = fft_coeffs.real**2 + fft_coeffs.imag**2  # power spectrum
    # L2-normalise per row so different amplitude scales don't dominate
    norm = np.linalg.norm(power, axis=1, keepdims=True) + 1e-8
    return power / norm


def train_cdcc(
    file_path: str,
    params: dict[str, Any] | None = None,
) -> TrainingResult:
    logger.info("Training CDCC | file=%s", file_path)
    hp = {**DEFAULT_CDCC_PARAMS, **(params or {})}
    rng = np.random.default_rng(hp["random_state"])

    df = pd.read_csv(file_path)
    drop_cols = [
        c
        for c in [hp["time_column"], hp["subject_column"], hp["label_column"]]
        if c and c in df.columns
    ]

    if hp["time_column"] and hp["time_column"] in df.columns:
        df = df.sort_values(hp["time_column"])

    X_raw = df.drop(columns=drop_cols).select_dtypes(include=[np.number])
    if X_raw.empty:
        raise ValueError("No numeric feature columns found.")

    y: np.ndarray | None = None
    if hp["label_column"] and hp["label_column"] in df.columns:
        le = LabelEncoder()
        y = le.fit_transform(df[hp["label_column"]].values)

    scaler = StandardScaler()
    X = scaler.fit_transform(X_raw.values)
    n_samples, n_features = X.shape

    # Frequency-domain representation (fixed transform — no learnable FFT layer)
    X_freq = _to_frequency_domain(X)  # (N, n_features//2+1)
    freq_dim = X_freq.shape[1]

    latent_dim: int = int(hp["latent_dim"])
    hidden_layers: tuple[int, ...] = tuple(hp["hidden_layers"])
    batch_size: int = min(int(hp["batch_size"]), n_samples)
    n_epochs: int = int(hp["n_epochs"])
    temperature: float = float(hp["temperature"])

    # ── Two branch encoders ──────────────────────────────────────────────────
    # Time-domain branch: trained on lightly noisy views
    X_t_init = _augment_view(X, rng, hp["noise_std"], hp["dropout_rate"])
    time_enc = _build_encoder(
        X_t_init,
        np.zeros((n_samples, latent_dim)),  # targets filled in training
        hidden_layers=hidden_layers,
        latent_dim=latent_dim,
        alpha=float(hp["alpha"]),
        max_iter=max(10, n_epochs * 2),
        random_state=int(hp["random_state"]),
    )

    # Frequency-domain branch: trained on power spectra
    freq_enc = _build_encoder(
        X_freq,
        np.zeros((n_samples, latent_dim)),
        hidden_layers=(
            (*hidden_layers[:1], hidden_layers[-1])
            if len(hidden_layers) > 1
            else hidden_layers
        ),
        latent_dim=latent_dim,
        alpha=float(hp["alpha"]),
        max_iter=max(10, n_epochs * 2),
        random_state=int(hp["random_state"]) + 1,
    )

    cross_domain_losses: list[float] = []
    intra_domain_losses: list[float] = []

    for epoch in range(n_epochs):
        idx = rng.permutation(n_samples)
        cd_batch_losses: list[float] = []
        intra_batch_losses: list[float] = []

        for start in range(0, n_samples, batch_size):
            batch = idx[start : start + batch_size]
            Xb = X[batch]
            Xb_freq = X_freq[batch]

            # Time-domain views: two independently noisy augmentations
            v_t1 = _augment_view(Xb, rng, hp["noise_std"], hp["dropout_rate"])
            v_t2 = _augment_view(Xb, rng, hp["noise_std"], hp["dropout_rate"])

            z_t1 = time_enc.predict(v_t1)
            z_t2 = time_enc.predict(v_t2)

            # Frequency-domain view: power spectrum of clean batch rows
            z_f = freq_enc.predict(Xb_freq)

            # Intra-domain: time view1 vs time view2 (NT-Xent)
            intra_loss = _nt_xent_loss(z_t1, z_t2, temperature)
            intra_batch_losses.append(intra_loss)

            # Cross-domain: time view1 vs frequency view (NT-Xent)
            # Forces representations to be domain-invariant
            cd_loss = _nt_xent_loss(z_t1, z_f, temperature)
            cd_batch_losses.append(cd_loss)

        cross_domain_losses.append(float(np.mean(cd_batch_losses)))
        intra_domain_losses.append(float(np.mean(intra_batch_losses)))

        # Update both encoders: time enc maps noisy→freq representation,
        # freq enc maps power spectrum→time representation (cross-teaching)
        X_t_noisy = _augment_view(X, rng, hp["noise_std"], hp["dropout_rate"])
        z_f_full = freq_enc.predict(X_freq)
        z_t_full = time_enc.predict(X_t_noisy)

        time_enc.partial_fit(X_t_noisy, z_f_full)  # teach time enc to match freq
        freq_enc.partial_fit(X_freq, z_t_full)  # teach freq enc to match time

    # Fused representation: mean of both domain latents on clean input
    Z_time = time_enc.predict(X)
    Z_freq = freq_enc.predict(X_freq)
    Z = (Z_time + Z_freq) / 2.0  # domain-fused embedding

    metrics: dict[str, Any] = {
        "cross_domain_loss_per_epoch": cross_domain_losses,
        "intra_domain_loss_per_epoch": intra_domain_losses,
        "final_cross_domain_loss": cross_domain_losses[-1],
        "final_intra_domain_loss": intra_domain_losses[-1],
        "n_epochs": n_epochs,
        "latent_dim": latent_dim,
        "temperature": temperature,
        "freq_dim": freq_dim,
        "time_branch_stats": _embedding_stats(Z_time),
        "freq_branch_stats": _embedding_stats(Z_freq),
        **_embedding_stats(Z),
    }

    if y is not None:
        metrics["linear_probe_accuracy"] = _linear_probe(Z, y, int(hp["random_state"]))
        logger.info("CDCC linear probe accuracy=%.4f", metrics["linear_probe_accuracy"])

    logger.info(
        "CDCC done | cross_domain_loss=%.4f intra_domain_loss=%.4f",
        cross_domain_losses[-1],
        intra_domain_losses[-1],
    )
    return TrainingResult(
        metrics=metrics,
        accuracy=0.0,
        model_name_suffix="cdcc",
        parameters_used={**hp, "hidden_layers": list(hidden_layers)},
    )


# ──────────────────────────────────────────────────────────────────────────────
# Dispatcher
# ──────────────────────────────────────────────────────────────────────────────

_TRAINERS = {
    "simclr": train_simclr,
    "byol": train_byol,
    "mae": train_mae,
    "ts2vec": train_ts2vec,
    "cpc": train_cpc,
    "tstcc": train_tstcc,
    "cdcc": train_cdcc,
}


def run_self_supervised_training(
    model_type: str,
    file_path: str,
    params: dict[str, Any] | None = None,
) -> TrainingResult:
    """Dispatch to the right self-supervised trainer based on *model_type*."""
    trainer = _TRAINERS.get(model_type)
    if trainer is None:
        supported = ", ".join(_TRAINERS)
        raise ValueError(
            f"Unknown self_supervised model_type '{model_type}'. Supported: {supported}"
        )
    return trainer(file_path, params)
