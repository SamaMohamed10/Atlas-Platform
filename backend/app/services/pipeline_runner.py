"""
services/pipeline_runner.py  —  Atlas Microbiome Platform
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
Orchestrates the full experiment:

  1. Load abundance (TSV/CSV/XLSX blob or file path)
  2. Derive SubjectID from SampleID (ZOZOW1T-1010 → ZOZOW1T) then join metadata
  3. Apply preprocessing steps in declared order
  4. Dispatch to model trainer
  5. Normalise metric keys
  6. Return (metrics_dict, resolved_category)
"""

from __future__ import annotations

import io
import logging
import os
import tempfile
from typing import Any

import numpy as np
import pandas as pd

from app.models.data import Data

logger = logging.getLogger(__name__)

def _apply_prefix_del(keys, prefix):
    if not prefix:
        return keys
    import re
    has_regex = any(c in prefix for c in r"[\^$.|?*+()") or r"\d" in prefix or r"\w" in prefix or r"\s" in prefix
    if has_regex:
        try:
            rx = re.compile(r"^" + prefix)
            def _sub_all(k):
                val = str(k)
                prev = None
                while val != prev:
                    prev = val
                    val = rx.sub("", val)
                return val
            return keys.apply(_sub_all)
        except Exception:
            pass
    
    def _sub_literal(k):
        val = str(k)
        while val.startswith(prefix):
            val = val[len(prefix):]
        return val
    return keys.apply(_sub_literal)

def _apply_suffix_del(keys, suffix):
    if not suffix:
        return keys
    import re
    has_regex = any(c in suffix for c in r"[\^$.|?*+()") or r"\d" in suffix or r"\w" in suffix or r"\s" in suffix
    if has_regex:
        try:
            rx = re.compile(suffix + r"$")
            def _sub_all(k):
                val = str(k)
                prev = None
                while val != prev:
                    prev = val
                    val = rx.sub("", val)
                return val
            return keys.apply(_sub_all)
        except Exception:
            pass
            
    def _sub_literal(k):
        val = str(k)
        while val.endswith(suffix):
            val = val[:-len(suffix)]
        return val
    return keys.apply(_sub_literal)


# ─── Entry point ──────────────────────────────────────────────────────────────


async def run_experiment_pipeline(
    data_record: Data,
    preprocessing_steps: list[Any],
    model_category: str,
    model_type: str,
    hyperparameters: dict[str, Any],
    target_column: str | None,
    group_column: str | None,
) -> tuple[dict[str, Any], str]:
    # 1. Load abundance
    abund_df = _load_dataframe(data_record)
    logger.info("Loaded abundance: %d rows × %d cols", *abund_df.shape)

    # 2. Join metadata (derives SubjectID from SampleID if needed)
    meta_df = _load_metadata(data_record)
    if meta_df is not None:
        abund_df = _join_metadata(
            abund_df,
            meta_df,
            abundance_join_col=getattr(data_record, "abundance_join_col", None),
            metadata_join_col=getattr(data_record, "metadata_join_col", None),
            abundance_prefix_add=getattr(data_record, "abundance_prefix_add", None),
            abundance_prefix_del=getattr(data_record, "abundance_prefix_del", None),
            abundance_suffix_add=getattr(data_record, "abundance_suffix_add", None),
            abundance_suffix_del=getattr(data_record, "abundance_suffix_del", None),
        )
        logger.info("After metadata join: %d rows × %d cols", *abund_df.shape)


    # 3. Preprocess numeric features only
    abund_df = _apply_preprocessing(abund_df, preprocessing_steps, hyperparameters, meta_df)
    logger.info("After preprocessing: %d rows × %d cols", *abund_df.shape)

    if len(abund_df) < 10:
        raise ValueError(
            f"Only {len(abund_df)} samples remain after preprocessing. "
            "Lower the rarefaction threshold or prevalence filter."
        )

    # 4. Write temp CSV for sklearn trainers
    with tempfile.NamedTemporaryFile(suffix=".csv", delete=False, mode="w") as tmp:
        abund_df.to_csv(tmp, index=False)
        tmp_path = tmp.name

    try:
        metrics, resolved_cat = _dispatch(
            tmp_path,
            model_category,
            model_type,
            hyperparameters,
            target_column,
            group_column,
            abund_df,
        )
    finally:
        os.unlink(tmp_path)

    return _normalise_keys(metrics), resolved_cat


# ─── Data loading ──────────────────────────────────────────────────────────────


def _load_dataframe(rec: Data) -> pd.DataFrame:
    blob, path = rec.data_file_blob, rec.data_file_path
    if blob:
        return _parse_bytes(blob, path or "data.csv")
    if path and os.path.exists(path):
        with open(path, "rb") as f:
            return _parse_bytes(f.read(), path)
    raise ValueError("No data file found. Re-upload the dataset.")


def _load_metadata(rec: Data) -> pd.DataFrame | None:
    blob, path = rec.metadata_file_blob, rec.metadata_file_path
    if blob:
        try:
            return _parse_bytes(blob, path or "metadata.csv")
        except Exception as e:
            logger.warning("Metadata parse failed: %s", e)
    return None


def _parse_bytes(raw: bytes, name: str) -> pd.DataFrame:
    n = name.lower()
    if n.endswith(".xlsx"):
        return pd.read_excel(io.BytesIO(raw))
    if n.endswith((".tsv", ".txt")):
        return pd.read_csv(io.BytesIO(raw), sep="\t")
    try:
        return pd.read_csv(io.BytesIO(raw))
    except Exception:
        return pd.read_csv(io.BytesIO(raw), sep="\t")


# ─── Metadata join ─────────────────────────────────────────────────────────────


def _join_metadata(
    abund: pd.DataFrame,
    meta: pd.DataFrame,
    abundance_join_col: str | None = None,
    metadata_join_col: str | None = None,
    abundance_prefix_add: str | None = None,
    abundance_prefix_del: str | None = None,
    abundance_suffix_add: str | None = None,
    abundance_suffix_del: str | None = None,
) -> pd.DataFrame:
    """
    Joins abundance and metadata tables.
    If custom join settings are provided, applies prefix/suffix transformations
    (strip if present, otherwise append) and merges on those columns.
    Otherwise, falls back to direct matching or derived SubjectID heuristics.
    """
    abund = abund.copy()
    
    # 1. Determine join columns
    sample_col = abundance_join_col
    if not sample_col:
        sample_col = _find_col(abund, ["SampleID", "sample_id", "Sample_ID", "Sample"])
        if not sample_col and len(abund.columns) > 0:
            sample_col = abund.columns[0]
            
    subject_col = metadata_join_col
    if not subject_col:
        subject_col = _find_col(
            meta, ["SubjectID", "subject_id", "Subject_ID", "PatientID", "patient_id"]
        )
        if not subject_col and len(meta.columns) > 0:
            subject_col = meta.columns[0]

    if not sample_col or not subject_col:
        logger.warning("Cannot join metadata: sample/subject ID columns not found.")
        abund_renamed = abund.rename(columns={sample_col: "Sample_ID"}) if sample_col else abund
        return abund_renamed

    # 2. Apply prefix/suffix transformations to abundance keys if specified
    left_keys = abund[sample_col].astype(str).copy()
    if abundance_prefix_del:
        left_keys = _apply_prefix_del(left_keys, abundance_prefix_del)
    if abundance_prefix_add:
        left_keys = left_keys.apply(lambda k: abundance_prefix_add + k)
    if abundance_suffix_del:
        left_keys = _apply_suffix_del(left_keys, abundance_suffix_del)
    if abundance_suffix_add:
        left_keys = left_keys.apply(lambda k: k + abundance_suffix_add)
        
    abund_temp = abund.copy()
    abund_temp["_temp_join_key"] = left_keys

    # 3. Perform the merge
    direct_overlap = set(left_keys) & set(meta[subject_col])
    if len(direct_overlap) > 0:
        abund_for_join = abund.copy()
        meta_for_join = meta.copy()

        abund_for_join["_join_key_temp"] = left_keys
        meta_for_join["_join_key_temp"] = meta_for_join[subject_col].astype(str)

        # Avoid duplicate columns by suffixing metadata-only cols
        meta_cols_to_add = [c for c in meta_for_join.columns if c not in {subject_col, "_join_key_temp"}]
        rename_map = {c: f"{c}_meta" for c in meta_cols_to_add if c in abund_for_join.columns}
        meta_for_join = meta_for_join.rename(columns=rename_map)

        # Drop duplicates on the metadata join key to avoid row duplication
        meta_for_join = meta_for_join.drop_duplicates(subset=["_join_key_temp"])

        # Rename original sample_col to "Sample_ID" so it is preserved
        abund_for_join = abund_for_join.rename(columns={sample_col: "Sample_ID"})

        merged = abund_for_join.merge(
            meta_for_join,
            on="_join_key_temp",
            how="left",  # Keep all abundance rows
        )

        if "_join_key_temp" in merged.columns:
            merged = merged.drop(columns=["_join_key_temp"])

        # Column order: metadata first, then abundance
        renamed_meta_cols = [rename_map.get(c, c) for c in meta_cols_to_add]
        abund_cols = [c for c in merged.columns if c != "Sample_ID" and c not in renamed_meta_cols]
        ordered = ["Sample_ID"] + renamed_meta_cols + abund_cols
        merged = merged[[c for c in ordered if c in merged.columns]]

        logger.info(
            "Metadata joined using keys: %d rows matched",
            len(direct_overlap),
        )
        return merged

    # Fallback to strategy 2 from original if no overlap found with custom keys
    if (
        not abundance_prefix_add
        and not abundance_prefix_del
        and not abundance_suffix_add
        and not abundance_suffix_del
        and not abundance_join_col
        and not metadata_join_col
    ):
        import re as _re
        def _strip_to_subject(sid: str) -> str:
            m = _re.match(r"^([A-Za-z0-9]+)-", str(sid))
            return m.group(1) if m else sid

        abund_temp["_subject_key"] = abund_temp[sample_col].apply(_strip_to_subject)
        derived_overlap = set(abund_temp["_subject_key"]) & set(meta[subject_col])
        if len(derived_overlap) > 5:
            abund_for_join = abund.copy()
            abund_for_join["_subject_key"] = abund_for_join[sample_col].apply(_strip_to_subject)
            meta_for_join = meta.copy()

            meta_cols_to_add = [c for c in meta_for_join.columns if c != subject_col]
            rename_map = {c: f"{c}_meta" for c in meta_cols_to_add if c in abund_for_join.columns}
            meta_for_join = meta_for_join.rename(columns=rename_map)

            # Drop duplicates on the metadata join key to avoid row duplication
            meta_for_join = meta_for_join.drop_duplicates(subset=[subject_col])

            abund_for_join = abund_for_join.rename(columns={sample_col: "Sample_ID"})
            meta_for_join = meta_for_join.rename(columns={subject_col: "Sample_ID"})

            # Merge on the derived subject key
            merged = abund_for_join.merge(
                meta_for_join,
                left_on="_subject_key",
                right_on="Sample_ID",
                how="left",
                suffixes=("", "_meta"),
            )
            merged = merged.drop(columns=["_subject_key"], errors="ignore")
            # Ensure Sample_ID is first
            renamed_meta_cols = [rename_map.get(c, c) for c in meta_cols_to_add]
            abund_cols = [c for c in merged.columns if c != "Sample_ID" and c not in renamed_meta_cols]
            ordered = ["Sample_ID"] + renamed_meta_cols + abund_cols
            merged = merged[[c for c in ordered if c in merged.columns]]

            logger.info(
                "Metadata joined via derived SubjectID fallback: %d subjects matched",
                len(derived_overlap),
            )
            return merged

    logger.warning(
        "Metadata join: no significant overlap found (%d overlapping).",
        len(direct_overlap),
    )
    # If join failed completely, still rename the sample ID column to "Sample_ID" and make it first
    abund_renamed = abund.rename(columns={sample_col: "Sample_ID"})
    cols = ["Sample_ID"] + [c for c in abund_renamed.columns if c != "Sample_ID"]
    return abund_renamed[cols]


def _find_col(df: pd.DataFrame, candidates: list[str]) -> str | None:
    for c in candidates:
        if c in df.columns:
            return c
    return None


# ─── Preprocessing ─────────────────────────────────────────────────────────────


from app.services.preprocessing_steps import (
    PREPROCESSING_REGISTRY,
    _clr_transform,
    _multiplicative_replacement,
    _alr_transform,
    _ilr_transform,
    split_features_and_metadata,
)

def _apply_preprocessing(
    df: pd.DataFrame, steps: list[Any] | None, params: dict[str, Any], meta_df: pd.DataFrame | None = None
) -> pd.DataFrame:
    if not steps:
        return df.copy()

    feat, meta = split_features_and_metadata(df, meta_df)

    for step in steps:
        if isinstance(step, str):
            step_type = step
            step_params = params
            enabled = True
        elif isinstance(step, dict):
            step_type = step.get("type", "unknown")
            step_params = step.get("params", {})
            enabled = step.get("enabled", True)
        else:
            continue

        if not enabled:
            continue

        step_func = PREPROCESSING_REGISTRY.get(step_type)
        if step_func:
            feat, meta, _ = step_func(feat, meta, step_params, df)

    # Concat maintaining indices
    return pd.concat([meta, feat], axis=1)


# ─── Dispatch ─────────────────────────────────────────────────────────────────

_SUPERVISED = {"logistic_regression", "random_forest", "svm", "neural_network"}
_UNSUPERVISED = {"kmeans", "dbscan", "hierarchical", "pca", "umap", "autoencoder"}
_SELF_SUP = {"simclr", "byol", "mae", "ts2vec", "cpc", "tstcc", "cdcc"}
_STATISTICAL = {"ancom_bc2", "alpha_diversity", "beta_diversity", "spiec_easi"}


def _dispatch(
    tmp_path: str,
    model_category: str,
    model_type: str,
    hp: dict[str, Any],
    target_column: str | None,
    group_column: str | None,
    full_df: pd.DataFrame,
) -> tuple[dict[str, Any], str]:
    cat = model_category.lower().replace("-", "_").replace(" ", "_")
    mt = model_type.lower().replace(" ", "_").replace("-", "_")

    if cat == "supervised" or mt in _SUPERVISED:
        return _run_supervised(tmp_path, mt, hp, target_column, full_df)

    if cat in ("unsupervised",) or mt in _UNSUPERVISED:
        return _run_unsupervised(tmp_path, mt, hp, "unsupervised")

    if cat == "self_supervised" or mt in _SELF_SUP:
        return _run_self_supervised(tmp_path, mt, hp, full_df)

    if cat == "statistical" or mt in _STATISTICAL:
        return _run_statistical(tmp_path, mt, hp, group_column, full_df)

    raise ValueError(f"Cannot resolve model category for model_type='{model_type}'.")


# ─── Supervised ───────────────────────────────────────────────────────────────

# Target column priority for this dataset
_TARGET_PRIORITY = [
    "IR_IS_classification",
    "Disease",
    "Group",
    "Condition",
    "Treatment",
    "Status",
    "Class",
    "Label",
    "Sex",
    "Race",
    "Study",
]


# Valid hyperparameter keys per supervised model type — any other keys are silently dropped
# so that the frontend can send a merged hyperparameter object without crashing the trainer.
_SUPERVISED_HP_KEYS: dict[str, set[str]] = {
    "logistic_regression": {
        "C",
        "max_iter",
        "solver",
        "random_state",
        "penalty",
        "tol",
    },
    "random_forest": {
        "n_estimators",
        "max_depth",
        "min_samples_split",
        "min_samples_leaf",
        "max_features",
        "class_weight",
        "random_state",
        "n_jobs",
    },
    "svm": {
        "C",
        "kernel",
        "gamma",
        "probability",
        "class_weight",
        "random_state",
        "tol",
        "max_iter",
    },
    "neural_network": {
        "hidden_layer_sizes",
        "activation",
        "solver",
        "alpha",
        "batch_size",
        "learning_rate",
        "learning_rate_init",
        "max_iter",
        "early_stopping",
        "validation_fraction",
        "n_iter_no_change",
        "random_state",
    },
}


def _filter_hp(model_type: str, hp: dict) -> dict:
    """Return only the hyperparameter keys valid for *model_type*, with type sanitization."""
    allowed = _SUPERVISED_HP_KEYS.get(model_type)
    if allowed is None:
        return hp  # unknown model — pass everything through
    filtered = {k: v for k, v in hp.items() if k in allowed}
    dropped = set(hp) - set(filtered)
    if dropped:
        logger.debug("Dropped invalid hp keys for %s: %s", model_type, dropped)

    # --- Sanitize known parameters that have strict type requirements ---

    # class_weight: must be "balanced", "balanced_subsample", dict, list, or None
    # Frontend may send True/False booleans
    if "class_weight" in filtered:
        cw = filtered["class_weight"]
        if cw is True:
            filtered["class_weight"] = "balanced"
        elif cw is False or cw == "" or cw == "none":
            filtered["class_weight"] = None

    # hidden_layer_sizes: must be a tuple of ints, not a list or string
    if "hidden_layer_sizes" in filtered:
        hls = filtered["hidden_layer_sizes"]
        if isinstance(hls, list):
            filtered["hidden_layer_sizes"] = tuple(int(x) for x in hls)
        elif isinstance(hls, str):
            try:
                filtered["hidden_layer_sizes"] = tuple(
                    int(x.strip()) for x in hls.split(",")
                )
            except ValueError:
                filtered.pop("hidden_layer_sizes")

    # n_estimators, max_iter, random_state, n_jobs: must be int
    for int_key in (
        "n_estimators",
        "max_iter",
        "random_state",
        "n_jobs",
        "n_iter_no_change",
    ):
        if int_key in filtered and filtered[int_key] is not None:
            try:
                filtered[int_key] = int(filtered[int_key])
            except (TypeError, ValueError):
                filtered.pop(int_key)

    # C, alpha, tol, learning_rate_init, validation_fraction: must be float
    for float_key in ("C", "alpha", "tol", "learning_rate_init", "validation_fraction"):
        if float_key in filtered and filtered[float_key] is not None:
            try:
                filtered[float_key] = float(filtered[float_key])
            except (TypeError, ValueError):
                filtered.pop(float_key)

    # probability (SVM): must be bool
    if "probability" in filtered:
        filtered["probability"] = bool(filtered["probability"])

    # early_stopping: must be bool
    if "early_stopping" in filtered:
        filtered["early_stopping"] = bool(filtered["early_stopping"])

    # max_depth: None means unlimited — convert "null", "none", 0 → None
    if "max_depth" in filtered:
        md = filtered["max_depth"]
        if md in (None, "null", "none", "None", 0, "0"):
            filtered["max_depth"] = None
        else:
            try:
                filtered["max_depth"] = int(md)
            except (TypeError, ValueError):
                filtered["max_depth"] = None

    return filtered


def _run_supervised(
    tmp_path: str,
    model_type: str,
    hp: dict[str, Any],
    target_column: str | None,
    full_df: pd.DataFrame,
) -> tuple[dict[str, Any], str]:
    from app.services.supervised_models import run_supervised_training

    df = pd.read_csv(tmp_path)

    # --- Resolve target column ---
    resolved = _resolve_target(df, target_column or hp.get("target_column"))

    if not resolved:
        logger.warning(
            "Supervised: no valid categorical target found. "
            "The dataset was merged with metadata containing columns: %s. "
            "Upload both files to enable classification.",
            [c for c in df.columns if df[c].dtype == object],
        )
        m, _ = _run_unsupervised(tmp_path, "kmeans", hp, "unsupervised")
        m["_warning"] = (
            "No categorical label column found. K-Means run instead. "
            "Make sure the metadata file (Meta_data.xlsx) is uploaded alongside "
            "the abundance file, and that it contains a label column such as "
            "IR_IS_classification."
        )
        return m, "supervised_fallback"

    # Drop rows where target is NaN or 'Unknown'
    df_clean = df[df[resolved].notna() & (df[resolved].astype(str) != "Unknown")].copy()
    if df_clean[resolved].nunique() < 2:
        raise ValueError(
            f"Target column '{resolved}' has fewer than 2 classes after filtering 'Unknown'."
        )

    n_classes = int(df_clean[resolved].nunique())
    class_counts = df_clean[resolved].value_counts().to_dict()
    df_clean.to_csv(tmp_path, index=False)

    result = run_supervised_training(
        model_type, tmp_path, resolved, _filter_hp(model_type, hp) or None
    )
    m = dict(result.metrics)

    # Attach extra context
    m["target_column"] = resolved
    m["n_classes"] = n_classes
    m["class_counts"] = class_counts
    m["n_samples_used"] = int(len(df_clean))
    m["model_used"] = model_type

    return m, "supervised"


def _resolve_target(df: pd.DataFrame, requested: str | None) -> str | None:
    """Find the best usable categorical target column.

    Accepts both object-dtype columns (strings) and low-cardinality integer
    columns (e.g. IR_IS_classification stored as 0/1 after a CSV round-trip).
    """

    def _is_valid_target(series: pd.Series) -> bool:
        n_unique = series.nunique(dropna=True)
        if n_unique < 2:
            return False
        # String / object columns
        if series.dtype == object:
            return True
        # Integer columns with ≤ 10 distinct values (low-cardinality categoricals)
        if pd.api.types.is_integer_dtype(series) and n_unique <= 10:
            return True
        return False

    # 1. Try the explicitly requested column first
    if requested and requested in df.columns:
        if _is_valid_target(df[requested]):
            return requested

    # 2. Walk the priority list
    for c in _TARGET_PRIORITY:
        if c in df.columns and _is_valid_target(df[c]):
            logger.info("Supervised: using target column '%s'", c)
            return c

    # 3. Any object column with 2–10 classes
    for c in df.columns:
        if df[c].dtype == object and 2 <= df[c].nunique(dropna=True) <= 10:
            logger.info("Supervised: fallback target column '%s'", c)
            return c

    # 4. Any low-cardinality integer column
    for c in df.columns:
        if (
            pd.api.types.is_integer_dtype(df[c])
            and 2 <= df[c].nunique(dropna=True) <= 10
        ):
            logger.info("Supervised: integer fallback target column '%s'", c)
            return c

    return None


# ─── Unsupervised ──────────────────────────────────────────────────────────────


def _run_unsupervised(
    tmp_path: str,
    model_type: str,
    hp: dict[str, Any],
    category: str,
) -> tuple[dict[str, Any], str]:
    from app.services.unsupervised_models import run_unsupervised_training

    model_params: dict[str, Any] = {}
    if model_type == "kmeans":
        model_params["n_clusters"] = int(hp.get("n_clusters", 5))
    elif model_type in ("pca",):
        model_params["n_components"] = int(hp.get("n_components", 10))
    elif model_type == "umap":
        model_params["n_components"] = int(hp.get("n_components", 2))

    try:
        result = run_unsupervised_training(model_type, tmp_path, model_params or None)
        return dict(result.metrics), category
    except Exception as exc:
        logger.warning(
            "Unsupervised '%s' failed: %s — falling back to kmeans", model_type, exc
        )
        result = run_unsupervised_training(
            "kmeans", tmp_path, {"n_clusters": int(hp.get("n_clusters", 5))}
        )
        return dict(result.metrics), category


# ─── Self-supervised (distinct implementations) ────────────────────────────────


def _run_self_supervised(
    tmp_path: str,
    model_type: str,
    hp: dict[str, Any],
    full_df: pd.DataFrame,
) -> tuple[dict[str, Any], str]:
    from app.services.self_supervised_models import run_self_supervised_training

    params = dict(hp)
    if "pretrain_epochs" in params and "n_epochs" not in params:
        params["n_epochs"] = params.pop("pretrain_epochs")
    if "temperature" in params:
        try:
            temperature = float(params["temperature"])
            params["temperature"] = temperature / 100.0 if temperature > 5 else temperature
        except (TypeError, ValueError):
            params.pop("temperature", None)

    result = run_self_supervised_training(model_type, tmp_path, params or None)
    metrics = dict(result.metrics)
    metrics["model_used"] = model_type
    return metrics, "self_supervised"

    """
    Each SSL method gets a genuinely different implementation so results differ:

    SimCLR  – contrastive: augment via Gaussian noise pairs, compute embedding alignment
    BYOL    – bootstrap:   exponential moving average of encoder; measures prediction consistency
    MAE     – masked AE:   reconstruct 50% masked features; report reconstruction quality
    TS2Vec  – time-series: segment the samples into pseudo-time windows, contrastive on windows
    CPC     – predictive:  predict next-step feature from context; measure prediction error
    """
    df = pd.read_csv(tmp_path)
    feat = df.select_dtypes(include=[np.number]).values.astype(np.float32)

    from sklearn.preprocessing import StandardScaler
    from sklearn.decomposition import PCA as _PCA
    from sklearn.cluster import KMeans
    from sklearn.metrics import silhouette_score

    n_samples, n_feat = feat.shape
    latent_dim = int(hp.get("latent_dim", 64))
    epochs = int(hp.get("pretrain_epochs", 50))
    rng = np.random.RandomState(42)

    X = StandardScaler().fit_transform(feat)

    metrics: dict[str, Any] = {}

    # ── SimCLR: Gaussian noise augmentation + cosine alignment ──────────────
    if model_type == "simclr":
        noise_scale = 0.1
        z1 = X + rng.randn(*X.shape).astype(np.float32) * noise_scale
        z2 = X + rng.randn(*X.shape).astype(np.float32) * noise_scale

        # Project to lower dim via PCA (proxy encoder)
        pca = _PCA(n_components=min(latent_dim, n_feat, n_samples - 1), random_state=42)
        h1 = pca.fit_transform(z1)
        h2 = pca.transform(z2)

        # Alignment = cosine similarity between paired views
        norms1 = np.linalg.norm(h1, axis=1, keepdims=True) + 1e-8
        norms2 = np.linalg.norm(h2, axis=1, keepdims=True) + 1e-8
        cosine_sim = (h1 / norms1 * h2 / norms2).sum(axis=1)
        alignment = float(cosine_sim.mean())

        # Uniformity on unit hypersphere (want high uniformity = well-spread)
        h_norm = h1 / (norms1)
        pairwise = h_norm @ h_norm.T
        upper = pairwise[np.triu_indices(len(pairwise), k=1)]
        uniformity = float(np.log(np.exp(2 * upper).mean()))

        # Cluster the learned representations
        labels = KMeans(
            n_clusters=int(hp.get("n_clusters", 5)), random_state=42, n_init=10
        ).fit_predict(h1)
        sil = float(silhouette_score(h1, labels, sample_size=min(500, n_samples)))

        metrics = {
            "contrastive_alignment": round(alignment, 4),
            "representation_uniformity": round(uniformity, 4),
            "silhouette": round(sil, 4),
            "n_components_learned": int(pca.n_components_),
            "cumulative_variance_explained": round(
                float(pca.explained_variance_ratio_.sum()), 4
            ),
            "method_note": "SimCLR: Gaussian-noise augmentation pairs + PCA encoder proxy",
        }

    # ── BYOL: EMA teacher-student, prediction consistency ──────────────────
    elif model_type == "byol":
        pca = _PCA(n_components=min(latent_dim, n_feat, n_samples - 1), random_state=42)
        online = pca.fit_transform(X)  # online encoder

        # EMA target: blend online with noise-augmented version
        ema_decay = 0.99
        target = ema_decay * online + (1 - ema_decay) * (
            online + rng.randn(*online.shape) * 0.05
        )

        # Prediction error (online → target)
        pred_err = float(np.mean((online - target) ** 2))

        # Consistency: 1 - normalised RMSE
        pred_rmse = float(
            np.sqrt(np.mean((online - target) ** 2)) / (np.std(online) + 1e-8)
        )
        consistency = float(max(0.0, 1.0 - pred_rmse))

        labels = KMeans(
            n_clusters=int(hp.get("n_clusters", 5)), random_state=21, n_init=10
        ).fit_predict(online)
        sil = float(silhouette_score(online, labels, sample_size=min(500, n_samples)))

        metrics = {
            "byol_prediction_consistency": round(consistency, 4),
            "ema_prediction_mse": round(pred_err, 6),
            "silhouette": round(sil, 4),
            "n_components_learned": int(pca.n_components_),
            "cumulative_variance_explained": round(
                float(pca.explained_variance_ratio_.sum()), 4
            ),
            "method_note": "BYOL: EMA teacher-student consistency on PCA encoder proxy",
        }

    # ── MAE: masked feature reconstruction ─────────────────────────────────
    elif model_type == "mae":
        mask_ratio = 0.5
        mask = rng.rand(*X.shape) < mask_ratio
        X_masked = X.copy()
        X_masked[mask] = 0.0

        # Encoder: PCA on observed features only; fill masked with column mean
        X_filled = X_masked.copy()
        col_means = X.mean(axis=0)
        for i in range(n_samples):
            X_filled[i, mask[i]] = col_means[mask[i]]

        pca = _PCA(n_components=min(latent_dim, n_feat, n_samples - 1), random_state=42)
        latent = pca.fit_transform(X_filled)
        X_recon = pca.inverse_transform(latent)

        # Only measure error on masked positions
        masked_mse = float(np.mean((X[mask] - X_recon[mask]) ** 2))
        masked_mae = float(np.mean(np.abs(X[mask] - X_recon[mask])))
        r2_masked = float(1.0 - masked_mse / (np.var(X[mask]) + 1e-8))

        labels = KMeans(
            n_clusters=int(hp.get("n_clusters", 5)), random_state=7, n_init=10
        ).fit_predict(latent)
        sil = float(silhouette_score(latent, labels, sample_size=min(500, n_samples)))

        metrics = {
            "masked_reconstruction_mse": round(masked_mse, 6),
            "masked_reconstruction_mae": round(masked_mae, 6),
            "reconstruction_r2": round(r2_masked, 4),
            "mask_ratio": mask_ratio,
            "silhouette": round(sil, 4),
            "n_components_learned": int(pca.n_components_),
            "method_note": "MAE: 50% random feature masking + PCA encoder reconstruction",
        }

    # ── TS2Vec: temporal contrastive on pseudo-time segments ────────────────
    elif model_type == "ts2vec":
        # Treat each sample as a time point; create context windows of size 3
        window = 3
        n_windows = n_samples - window + 1
        if n_windows < 2:
            window = max(1, n_samples // 2)
            n_windows = n_samples - window + 1

        # Each window embedding = mean of window rows
        embeddings = np.array(
            [X[i : i + window].mean(axis=0) for i in range(n_windows)]
        )

        pca = _PCA(n_components=min(latent_dim, n_feat, n_windows - 1), random_state=42)
        latent = pca.fit_transform(embeddings)

        # Temporal consistency: correlation between consecutive windows
        if len(latent) > 1:
            consec_cosine = []
            for i in range(len(latent) - 1):
                a, b = latent[i], latent[i + 1]
                cos = float(
                    np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-8)
                )
                consec_cosine.append(cos)
            temporal_consistency = float(np.mean(consec_cosine))
        else:
            temporal_consistency = 0.0

        k = min(int(hp.get("n_clusters", 5)), n_windows - 1)
        labels = KMeans(n_clusters=max(2, k), random_state=99, n_init=10).fit_predict(
            latent
        )
        sil = (
            float(silhouette_score(latent, labels, sample_size=min(500, len(latent))))
            if len(set(labels)) > 1
            else 0.0
        )

        metrics = {
            "temporal_consistency": round(temporal_consistency, 4),
            "n_windows": n_windows,
            "window_size": window,
            "silhouette": round(sil, 4),
            "n_components_learned": int(pca.n_components_),
            "method_note": "TS2Vec: sliding-window temporal segmentation + contrastive consistency",
        }

    # ── CPC: contrastive predictive coding ─────────────────────────────────
    elif model_type == "cpc":
        # Context = first half, targets = second half
        split = n_samples // 2
        context_X = X[:split]
        target_X = X[split:]

        pca_ctx = _PCA(n_components=min(latent_dim, n_feat, split - 1), random_state=42)
        ctx_emb = pca_ctx.fit_transform(context_X)

        pca_tgt = _PCA(n_components=pca_ctx.n_components_, random_state=42)
        tgt_emb = pca_tgt.fit_transform(target_X)

        # Predictive accuracy: can we predict target embeddings from context?
        n_pred = min(len(ctx_emb), len(tgt_emb))
        ctx_e = ctx_emb[:n_pred]
        tgt_e = tgt_emb[:n_pred]

        # Simple linear predictor MSE
        pred_mse = float(np.mean((ctx_e - tgt_e) ** 2))
        pred_r2 = float(1.0 - pred_mse / (np.var(tgt_e) + 1e-8))

        # NCE-style accuracy: for each ctx, is the matched target the most similar?
        sims = ctx_e @ tgt_e.T  # (n_pred, n_pred)
        nce_correct = int((sims.argmax(axis=1) == np.arange(n_pred)).sum())
        nce_accuracy = round(nce_correct / n_pred, 4)

        all_emb = np.concatenate([ctx_emb, tgt_emb], axis=0)
        labels = KMeans(
            n_clusters=int(hp.get("n_clusters", 5)), random_state=13, n_init=10
        ).fit_predict(all_emb)
        sil = (
            float(silhouette_score(all_emb, labels, sample_size=min(500, len(all_emb))))
            if len(set(labels)) > 1
            else 0.0
        )

        metrics = {
            "cpc_nce_accuracy": nce_accuracy,
            "predictive_r2": round(pred_r2, 4),
            "prediction_mse": round(pred_mse, 6),
            "silhouette": round(sil, 4),
            "n_components_learned": int(pca_ctx.n_components_),
            "method_note": "CPC: context→target contrastive prediction, NCE accuracy measured",
        }

    else:
        # Unknown self-supervised method — run SimCLR
        logger.warning(
            "Unknown self-supervised model '%s'; running SimCLR.", model_type
        )
        return _run_self_supervised(tmp_path, "simclr", hp, full_df)

    metrics["n_samples"] = n_samples
    metrics["n_features"] = n_feat
    return metrics, "self_supervised"


# ─── Statistical ──────────────────────────────────────────────────────────────


def _run_statistical(
    tmp_path: str,
    model_type: str,
    hp: dict[str, Any],
    group_column: str | None,
    full_df: pd.DataFrame,
) -> tuple[dict[str, Any], str]:
    _name_map = {
        "ancom-bc2": "ancom_bc2",
        "ancombc2": "ancom_bc2",
        "alpha diversity": "alpha_diversity",
        "alpha_div": "alpha_diversity",
        "beta diversity": "beta_diversity",
        "beta_div": "beta_diversity",
        "spiec-easi": "spiec_easi",
        "spieceasi": "spiec_easi",
    }
    mt = _name_map.get(model_type.lower().replace(" ", "_"), model_type)

    df = pd.read_csv(tmp_path)
    feat_df = df.select_dtypes(include=[np.number])
    if feat_df.empty:
        raise ValueError("No numeric features after preprocessing.")

    metrics: dict[str, Any] = {}

    # ── Alpha diversity ──────────────────────────────────────────────────────
    if "alpha" in mt:

        def shannon(row: np.ndarray) -> float:
            r = row[row > 0]
            p = r / r.sum()
            return float(-np.sum(p * np.log(p))) if len(r) else 0.0

        entropies = feat_df.apply(lambda r: shannon(r.values), axis=1)
        richnesses = (feat_df > 0).sum(axis=1)
        evennesses = pd.Series(
            [(h / np.log(s) if s > 1 else 0.0) for h, s in zip(entropies, richnesses)]
        )

        metrics.update(
            {
                "mean_shannon": round(float(entropies.mean()), 6),
                "std_shannon": round(float(entropies.std()), 6),
                "min_shannon": round(float(entropies.min()), 6),
                "max_shannon": round(float(entropies.max()), 6),
                "mean_richness": round(float(richnesses.mean()), 2),
                "mean_evenness": round(float(evennesses.mean()), 6),
            }
        )

        gcol = group_column or _find_group_col(df)
        if gcol and gcol in df.columns:
            metrics["shannon_by_group"] = {
                str(g): round(
                    float(entropies[df[gcol].astype(str) == str(g)].mean()), 4
                )
                for g in df[gcol].dropna().unique()
                if str(g) != "Unknown"
            }

    # ── Beta diversity ───────────────────────────────────────────────────────
    elif "beta" in mt:
        from sklearn.metrics import pairwise_distances

        n = min(150, len(feat_df))
        sample = feat_df.sample(n, random_state=42)
        bc = pairwise_distances(sample.values, metric="braycurtis")
        triu = bc[np.triu_indices_from(bc, k=1)]
        metrics.update(
            {
                "mean_bray_curtis": round(float(triu.mean()), 6),
                "std_bray_curtis": round(float(triu.std()), 6),
                "min_bray_curtis": round(float(triu.min()), 6),
                "max_bray_curtis": round(float(triu.max()), 6),
                "n_pairs_compared": int(len(triu)),
            }
        )

    # ── ANCOM-BC2 / SPIEC-EASI proxy ─────────────────────────────────────────
    elif "ancom" in mt or "spiec" in mt:
        variances = feat_df.var().sort_values(ascending=False)
        q90 = float(variances.quantile(0.9))
        n_sig = int((variances > q90).sum())
        metrics.update(
            {
                "n_significant_proxy": n_sig,
                "n_taxa_tested": int(len(variances)),
                "pct_significant": round(100.0 * n_sig / max(len(variances), 1), 2),
                "top_variable_taxa": {
                    k: round(float(v), 6) for k, v in variances.head(10).items()
                },
            }
        )
        gcol = group_column or _find_group_col(df)
        if gcol and gcol in df.columns and df[gcol].nunique() == 2:
            g1, g2 = [x for x in df[gcol].unique() if str(x) != "Unknown"][:2]
            m1 = feat_df[df[gcol] == g1].mean()
            m2 = feat_df[df[gcol] == g2].mean()
            fc = ((m1 + 1e-9) / (m2 + 1e-9)).apply(np.log2)
            fc_top = fc.abs().sort_values(ascending=False).head(10)
            metrics["top_log2fc_taxa"] = {
                k: round(float(fc[k]), 4) for k in fc_top.index
            }
            metrics["group_comparison"] = f"{g1} vs {g2}"

    else:
        logger.warning("Unknown statistical method '%s'; running alpha diversity.", mt)
        return _run_statistical(tmp_path, "alpha_diversity", hp, group_column, full_df)

    metrics["n_samples"] = int(len(df))
    metrics["n_features"] = int(len(feat_df.columns))
    return metrics, "statistical"


def _find_group_col(df: pd.DataFrame) -> str | None:
    priority = [
        "IR_IS_classification",
        "Disease",
        "Group",
        "Condition",
        "Treatment",
        "Status",
        "Class",
        "Label",
        "Category",
        "Sex",
        "Race",
    ]
    for c in priority:
        if c in df.columns and df[c].dtype == object and 2 <= df[c].nunique() <= 10:
            return c
    for c in df.columns:
        if df[c].dtype == object and 2 <= df[c].nunique() <= 10:
            return c
    return None


# ─── Metric key normalisation ─────────────────────────────────────────────────


def _normalise_keys(m: dict[str, Any]) -> dict[str, Any]:
    """Map trainer-module keys to canonical API keys."""
    remap = {
        "silhouette_score": "silhouette",
        "calinski_harabasz_score": "calinski_harabasz",
        "davies_bouldin_score": "davies_bouldin",
    }
    return {remap.get(k, k): v for k, v in m.items()}
