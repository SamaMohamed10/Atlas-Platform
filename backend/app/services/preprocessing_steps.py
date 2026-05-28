import numpy as np
import pandas as pd
from typing import Any, Callable

def split_features_and_metadata(df: pd.DataFrame, meta_df_or_cols: pd.DataFrame | list | None = None) -> tuple[pd.DataFrame, pd.DataFrame]:
    """
    Splits a combined DataFrame into abundance features and metadata columns.
    Moves string/non-numeric columns to metadata and leaves numeric columns in features,
    unless they are explicitly specified in the metadata keys.
    """
    meta_keys = set()
    if meta_df_or_cols is not None:
        if isinstance(meta_df_or_cols, pd.DataFrame):
            meta_keys.update(meta_df_or_cols.columns)
        else:
            meta_keys.update(meta_df_or_cols)

    meta_cols = []
    feat_cols = []

    for c in df.columns:
        c_str = str(c).strip()
        is_meta = (
            not pd.api.types.is_numeric_dtype(df[c]) or
            c in meta_keys or 
            c_str in meta_keys
        )
        
        if is_meta:
            meta_cols.append(c)
        else:
            feat_cols.append(c)

    return df[feat_cols].copy(), df[meta_cols].copy()


def apply_transpose(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    return feat.T, meta, {}


# ─── Preprocessing Step Helpers ───────────────────────────────────────────────

def _clr_transform(df: pd.DataFrame) -> pd.DataFrame:
    vals = df.values.astype(float)
    vals = np.where(vals <= 0, 1e-9, vals)
    log_v = np.log(vals)
    clr_v = log_v - log_v.mean(axis=1, keepdims=True)
    return pd.DataFrame(clr_v, index=df.index, columns=df.columns)


def _multiplicative_replacement(df: pd.DataFrame, delta: float = 1e-6) -> pd.DataFrame:
    vals = df.values.astype(float)
    n_samples, n_features = vals.shape
    new_vals = vals.copy()
    for i in range(n_samples):
        row = vals[i]
        row_sum = row.sum()
        if row_sum == 0:
            raise ValueError(f"Sample at row {i+1} has 0 reads. Filter out low-depth samples first.")
        prop = row / row_sum
        zeros = (prop == 0)
        n_zeros = zeros.sum()
        if n_zeros == 0:
            continue
        row_delta = delta if n_zeros * delta < 1.0 else 0.5 / n_zeros
        replaced = np.zeros_like(prop)
        replaced[zeros] = row_delta
        replaced[~zeros] = prop[~zeros] * (1.0 - n_zeros * row_delta)
        new_vals[i] = replaced * row_sum
    return pd.DataFrame(new_vals, index=df.index, columns=df.columns)


def _alr_transform(df: pd.DataFrame, ref_col: str | None = None) -> pd.DataFrame:
    vals = df.values.astype(float)
    ref_idx = df.columns.get_loc(ref_col) if ref_col in df.columns else -1
    ref_val = np.where(vals[:, [ref_idx]] <= 0, 1e-9, vals[:, [ref_idx]])
    safe_vals = np.where(vals <= 0, 1e-9, vals)
    alr_vals = np.log(safe_vals) - np.log(ref_val)
    cols = [c for i, c in enumerate(df.columns) if i != (ref_idx if ref_idx >= 0 else len(df.columns) + ref_idx)]
    alr_vals = np.delete(alr_vals, ref_idx, axis=1)
    return pd.DataFrame(alr_vals, index=df.index, columns=cols)


def _ilr_transform(df: pd.DataFrame) -> pd.DataFrame:
    vals = df.values.astype(float)
    n, d = vals.shape
    if d <= 1:
        return df
    V = np.zeros((d, d - 1))
    for i in range(d - 1):
        h = i + 1
        V[:h, i] = 1.0 / np.sqrt(h * (h + 1))
        V[h, i] = -h / np.sqrt(h * (h + 1))
    safe_vals = np.where(vals <= 0, 1e-9, vals)
    ilr_vals = np.log(safe_vals) @ V
    cols = [f"ILR_coord_{i+1}" for i in range(d - 1)]
    return pd.DataFrame(ilr_vals, index=df.index, columns=cols)


# ─── Individual Preprocessing Registry Step Implementations ───────────────────

def apply_rarefaction(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    min_reads = float(params.get("minReadCount", 10_000))
    read_col = params.get("readCountCol")
    
    if read_col:
        if read_col in meta.columns:
            depths = meta[read_col]
        elif read_col in feat.columns:
            depths = feat[read_col]
        elif read_col in df_full.columns:
            depths = df_full[read_col]
        else:
            depths = feat.sum(axis=1)
    else:
        # Check if input appears to be relative abundance
        row_sums = feat.sum(axis=1)
        non_zero_sums = row_sums[row_sums > 0]
        if non_zero_sums.size > 0:
            if np.allclose(non_zero_sums, 1.0, atol=1e-3) or np.allclose(non_zero_sums, 100.0, atol=1e-1):
                raise ValueError("Rarefaction requires absolute read counts, but the input data appears to be relative abundance (row sums equal 1 or 100). Please select a read count column from metadata containing raw counts.")
        depths = row_sums
        
    keep = pd.to_numeric(depths, errors='coerce').fillna(0) >= min_reads

    # Calculate extra stats
    is_relative = False
    feature_row_sums = feat.sum(axis=1)
    non_zero_sums = feature_row_sums[feature_row_sums > 0]
    if non_zero_sums.size > 0:
        if np.allclose(non_zero_sums, 1.0, atol=1e-3) or np.allclose(non_zero_sums, 100.0, atol=1e-1):
            is_relative = True

    extra_stats = {
        "dataType": "Relative Abundance" if is_relative else "Absolute Counts",
        "meanReadsPerSample": float(depths.mean()) if depths.size > 0 else 0.0,
        "minReadsPerSample": float(depths.min()) if depths.size > 0 else 0.0,
    }

    return feat[keep], meta[keep], extra_stats


def apply_prevalence(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    prev_type = params.get("prevalenceType", "percentage")
    if prev_type == "percentage":
        min_pct = float(params.get("minPrevalencePct", 10)) / 100.0
        prev = (feat > 0).mean(axis=0)
        feat = feat.loc[:, prev >= min_pct]
    else:
        min_count = int(params.get("minPrevalenceCount", 5))
        prev_count = (feat > 0).sum(axis=0)
        feat = feat.loc[:, prev_count >= min_count]
    return feat, meta, {}


def apply_clr(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    return _clr_transform(feat), meta, {}


def apply_alr(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    ref_col = params.get("referenceCol")
    return _alr_transform(feat, ref_col), meta, {}


def apply_ilr(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    return _ilr_transform(feat), meta, {}


def apply_zero_inflation(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    epsilon = float(params.get("epsilon", 1e-6))
    return feat + epsilon, meta, {}


def apply_multiplicative_replacement(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    delta = float(params.get("delta", 1e-6))
    return _multiplicative_replacement(feat, delta), meta, {}


def apply_batch_correction(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    batch_col = params.get("batchCol")
    if not batch_col:
        return feat - feat.median(axis=0), meta, {}

    # Locate batch column in metadata or combined dataframe
    if batch_col in meta.columns:
        batches = meta[batch_col]
    elif batch_col in df_full.columns:
        batches = df_full[batch_col]
    else:
        return feat - feat.median(axis=0), meta, {}

    # Perform batch-wise median centering
    adjusted = feat.copy()
    for batch_val in batches.unique():
        mask = (batches == batch_val)
        if mask.any():
            adjusted.loc[mask] = adjusted.loc[mask] - adjusted.loc[mask].median(axis=0)
    return adjusted, meta, {}


def apply_custom_filter(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    col = params.get("column")
    op = params.get("operator", "==")
    val = params.get("value")
    if col:
        target_series = None
        if col in feat.columns:
            target_series = feat[col]
        elif col in meta.columns:
            target_series = meta[col]
        elif col in df_full.columns:
            target_series = df_full[col]

        if target_series is not None:
            try:
                if pd.api.types.is_numeric_dtype(target_series):
                    val_coerced = float(val) if val is not None and val != "" else 0.0
                else:
                    val_coerced = str(val)
            except ValueError:
                val_coerced = str(val)

            if op == "==":
                keep = target_series == val_coerced
            elif op == "!=":
                keep = target_series != val_coerced
            elif op == "<":
                keep = target_series < float(val_coerced)
            elif op == ">":
                keep = target_series > float(val_coerced)
            elif op == "<=":
                keep = target_series <= float(val_coerced)
            elif op == ">=":
                keep = target_series >= float(val_coerced)
            elif op == "contains":
                keep = target_series.astype(str).str.contains(str(val), case=False, na=False)
            else:
                keep = pd.Series(True, index=target_series.index)

            keep = keep.reindex(feat.index, fill_value=False)
            feat, meta = feat[keep], meta[keep]
    return feat, meta, {}


def apply_drop_empty_samples(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    empty_samples = (feat == 0).all(axis=1)
    dropped_indices = list(feat.index[empty_samples])
    dropped_ids = [str(x) for x in dropped_indices]
    feat = feat.loc[~empty_samples]
    meta = meta.loc[~empty_samples]
    return feat, meta, {"dropped_ids": dropped_ids}


def apply_drop_empty_features(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    empty_features = (feat == 0).all(axis=0)
    dropped_feature_count = int(empty_features.sum())
    feat = feat.loc[:, ~empty_features]
    return feat, meta, {"dropped_feature_count": dropped_feature_count}


def apply_variance_filter(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    min_var = float(params.get("minVariance", 1e-4))
    var_series = feat.var(axis=0)
    feat = feat.loc[:, var_series >= min_var]
    return feat, meta, {}


def apply_relative_abundance(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    row_sums = feat.sum(axis=1)
    non_zero_sums = row_sums[row_sums > 0]
    is_relative = False
    if non_zero_sums.size > 0:
        if np.allclose(non_zero_sums, 1.0, atol=1e-3) or np.allclose(non_zero_sums, 100.0, atol=1e-1):
            is_relative = True
            raise ValueError("Input data is already normalized to relative abundance (row sums equal 1 or 100).")

    row_sums_div = np.where(row_sums == 0, 1.0, row_sums)
    feat_new = feat.div(row_sums_div, axis=0)

    extra_stats = {
        "dataType": "Absolute Counts",
        "meanReadsPerSample": float(row_sums.mean()) if row_sums.size > 0 else 0.0,
        "minReadsPerSample": float(row_sums.min()) if row_sums.size > 0 else 0.0,
    }
    return feat_new, meta, extra_stats


def apply_log10_transform(feat: pd.DataFrame, meta: pd.DataFrame, params: dict, df_full: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    pseudo = float(params.get("pseudo_count", 1.0))
    feat = np.log10(feat + pseudo)
    return feat, meta, {}


# ─── Registry Mapping ─────────────────────────────────────────────────────────

PREPROCESSING_REGISTRY: dict[str, Callable[[pd.DataFrame, pd.DataFrame, dict, pd.DataFrame], tuple[pd.DataFrame, pd.DataFrame, dict]]] = {
    "rarefaction": apply_rarefaction,
    "prevalence": apply_prevalence,
    "clr_ilr": apply_clr,
    "alr_transform": apply_alr,
    "ilr_transform": apply_ilr,
    "zero_inflation": apply_zero_inflation,
    "multiplicative_replacement": apply_multiplicative_replacement,
    "batch_correction": apply_batch_correction,
    "custom_filter": apply_custom_filter,
    "drop_empty_samples": apply_drop_empty_samples,
    "drop_empty_features": apply_drop_empty_features,
    "variance_filter": apply_variance_filter,
    "relative_abundance": apply_relative_abundance,
    "log10_transform": apply_log10_transform,
    "transpose": apply_transpose,
}
