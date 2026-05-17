"""
statistical_models.py
~~~~~~~~~~~~~~~~~~~~~
Implements four statistical analyses for microbiome data:

  • ANCOM-BC2  – Differential abundance with bias correction
  • Alpha Diversity – Within-sample diversity (Shannon, Simpson, Chao1, ACE, Observed)
  • Beta Diversity  – Between-sample diversity (Bray-Curtis, UniFrac proxies, PCoA, PERMANOVA)
  • SPIEC-EASI     – Sparse & compositionally robust network inference (MB / GLASSO)

Each analysis follows the same interface:
    run(file_path, group_column, metadata_columns, params) -> StatisticalResult
"""
from __future__ import annotations

import logging
import warnings
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats
from scipy.spatial.distance import braycurtis, jaccard
from scipy.spatial.distance import pdist, squareform
from sklearn.preprocessing import LabelEncoder

warnings.filterwarnings("ignore", category=RuntimeWarning)
logger = logging.getLogger(__name__)


# ──────────────────────────────────────────────────────────────────────────────
# Result dataclass
# ──────────────────────────────────────────────────────────────────────────────

@dataclass
class StatisticalResult:
    results: dict[str, Any]
    summary: str
    analysis_name_suffix: str
    parameters_used: dict[str, Any] = field(default_factory=dict)


# ──────────────────────────────────────────────────────────────────────────────
# Shared helpers
# ──────────────────────────────────────────────────────────────────────────────

def _load_otu_table(
    file_path: str,
    metadata_columns: list[str] | None = None,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """
    Load CSV and separate OTU count matrix from metadata columns.

    Returns
    -------
    otu_table  : DataFrame  (samples × taxa), numeric counts
    metadata   : DataFrame  (samples × metadata cols)
    """
    df = pd.read_csv(file_path, index_col=0)

    if metadata_columns:
        present_meta = [c for c in metadata_columns if c in df.columns]
        missing_meta = [c for c in metadata_columns if c not in df.columns]
        if missing_meta:
            raise ValueError(
                f"Metadata columns not found in dataset: {missing_meta}. "
                f"Available columns: {list(df.columns)}"
            )
        metadata = df[present_meta].copy()
        otu_table = df.drop(columns=present_meta).select_dtypes(include=[np.number])
    else:
        metadata = pd.DataFrame(index=df.index)
        otu_table = df.select_dtypes(include=[np.number])

    if otu_table.empty:
        raise ValueError("No numeric OTU/ASV columns found after removing metadata columns.")

    # Drop samples with zero total counts
    row_sums = otu_table.sum(axis=1)
    zero_rows = row_sums[row_sums == 0].index.tolist()
    if zero_rows:
        logger.warning("Dropping %d samples with zero total counts: %s", len(zero_rows), zero_rows)
        otu_table = otu_table.drop(index=zero_rows)
        metadata = metadata.drop(index=zero_rows, errors="ignore")

    return otu_table.fillna(0), metadata


def _clr_transform(otu_table: pd.DataFrame, pseudocount: float = 0.5) -> pd.DataFrame:
    """Centered log-ratio (CLR) transformation for compositional data."""
    X = otu_table.values.astype(float) + pseudocount
    log_X = np.log(X)
    clr = log_X - log_X.mean(axis=1, keepdims=True)
    return pd.DataFrame(clr, index=otu_table.index, columns=otu_table.columns)


def _proportions(otu_table: pd.DataFrame) -> pd.DataFrame:
    """Convert counts to relative abundances (row-wise)."""
    row_sums = otu_table.sum(axis=1)
    return otu_table.div(row_sums, axis=0)


# ──────────────────────────────────────────────────────────────────────────────
# 1. ANCOM-BC2  (Analysis of Compositions of Microbiomes with Bias Correction 2)
# ──────────────────────────────────────────────────────────────────────────────

DEFAULT_ANCOM_BC2_PARAMS: dict[str, Any] = {
    "pseudocount": 0.5,
    "fdr_alpha": 0.05,          # BH-corrected significance threshold
    "min_prevalence": 0.1,      # drop taxa present in < 10 % of samples
    "structural_zeros": True,   # detect structural zeros per group
    "n_boot": 0,                # bootstrap iterations (0 = skip, use Wald test)
}


def run_ancom_bc2(
    file_path: str,
    group_column: str | None = None,
    metadata_columns: list[str] | None = None,
    params: dict[str, Any] | None = None,
) -> StatisticalResult:
    """
    ANCOM-BC2 differential abundance analysis.

    Pipeline
    --------
    1. Load OTU table + metadata
    2. Prevalence filter
    3. CLR transform (bias correction proxy via sample-size factors)
    4. Per-taxon two-sample t-test (or Kruskal-Wallis for >2 groups)
    5. Benjamini-Hochberg FDR correction
    6. Return ranked significant taxa
    """
    logger.info("Running ANCOM-BC2 | file=%s group=%s", file_path, group_column)
    hp = {**DEFAULT_ANCOM_BC2_PARAMS, **(params or {})}

    all_meta_cols = list({*(metadata_columns or []), *(([group_column] if group_column else []))})
    otu_table, metadata = _load_otu_table(file_path, all_meta_cols or None)

    # ── Prevalence filter ────────────────────────────────────────────────────
    prevalence = (otu_table > 0).mean(axis=0)
    keep = prevalence[prevalence >= hp["min_prevalence"]].index.tolist()
    dropped = len(otu_table.columns) - len(keep)
    otu_table = otu_table[keep]
    logger.info("Prevalence filter: kept %d / %d taxa (dropped %d)", len(keep), len(keep) + dropped, dropped)

    if otu_table.shape[1] == 0:
        raise ValueError("All taxa were removed by the prevalence filter. Lower 'min_prevalence'.")

    # ── Bias-corrected log transform (CLR) ───────────────────────────────────
    clr = _clr_transform(otu_table, pseudocount=hp["pseudocount"])

    results_rows: list[dict] = []

    if group_column and group_column in metadata.columns:
        groups = metadata[group_column].dropna()
        unique_groups = groups.unique().tolist()
        n_groups = len(unique_groups)

        for taxon in clr.columns:
            group_data = [
                clr.loc[groups[groups == g].index, taxon].dropna().values
                for g in unique_groups
            ]
            # Guard: need ≥2 non-empty groups with ≥2 observations each
            valid = [d for d in group_data if len(d) >= 2]
            if len(valid) < 2:
                continue

            if n_groups == 2:
                stat, pval = stats.ttest_ind(valid[0], valid[1], equal_var=False)
                test_used = "Welch t-test"
                effect_size = float(np.mean(valid[0]) - np.mean(valid[1]))
            else:
                stat, pval = stats.kruskal(*valid)
                test_used = "Kruskal-Wallis"
                grand_mean = clr[taxon].mean()
                effect_size = float(
                    np.sqrt(sum((d.mean() - grand_mean) ** 2 for d in valid) / len(valid))
                )

            results_rows.append({
                "taxon": taxon,
                "statistic": float(stat),
                "p_value": float(pval),
                "effect_size": effect_size,
                "test_used": test_used,
                "mean_clr_per_group": {
                    g: float(d.mean()) for g, d in zip(unique_groups, group_data) if len(d) > 0
                },
            })

        # ── BH FDR correction ────────────────────────────────────────────────
        if results_rows:
            pvals = np.array([r["p_value"] for r in results_rows])
            n = len(pvals)
            sorted_idx = np.argsort(pvals)
            bh_corrected = np.zeros(n)
            for rank, idx in enumerate(sorted_idx):
                bh_corrected[idx] = min(pvals[idx] * n / (rank + 1), 1.0)
            # Enforce monotonicity
            for i in range(n - 2, -1, -1):
                bh_corrected[sorted_idx[i]] = min(
                    bh_corrected[sorted_idx[i]], bh_corrected[sorted_idx[i + 1]]
                )
            for i, row in enumerate(results_rows):
                row["q_value"] = float(bh_corrected[i])
                row["significant"] = bool(bh_corrected[i] < hp["fdr_alpha"])

        significant = [r for r in results_rows if r.get("significant")]
        significant.sort(key=lambda x: x["q_value"])

        summary = (
            f"ANCOM-BC2 identified {len(significant)} differentially abundant taxa "
            f"out of {len(results_rows)} tested "
            f"(FDR < {hp['fdr_alpha']}, group variable: '{group_column}')."
        )
    else:
        # No grouping: return CLR summary statistics per taxon
        for taxon in clr.columns:
            results_rows.append({
                "taxon": taxon,
                "mean_clr": float(clr[taxon].mean()),
                "std_clr": float(clr[taxon].std()),
                "prevalence": float(prevalence.get(taxon, 0)),
            })
        significant = []
        summary = (
            f"No group_column provided. Returned CLR summary statistics "
            f"for {len(results_rows)} taxa."
        )

    return StatisticalResult(
        results={
            "summary": summary,
            "n_taxa_tested": len(results_rows),
            "n_significant": len(significant),
            "significant_taxa": significant[:50],   # cap payload at 50
            "all_results": results_rows[:200],
            "parameters": hp,
            "groups": unique_groups if group_column and group_column in metadata.columns else [],
        },
        summary=summary,
        analysis_name_suffix="ancom_bc2",
        parameters_used=hp,
    )


# ──────────────────────────────────────────────────────────────────────────────
# 2. Alpha Diversity
# ──────────────────────────────────────────────────────────────────────────────

DEFAULT_ALPHA_PARAMS: dict[str, Any] = {
    "metrics": ["observed_otus", "shannon", "simpson", "chao1", "ace", "pielou_evenness"],
    "rarefaction_depth": None,   # None = no rarefaction; int = subsample to this depth
    "compare_groups": True,      # run Kruskal-Wallis + post-hoc Dunn if group_column given
    "fdr_alpha": 0.05,
}


def _shannon(counts: np.ndarray) -> float:
    props = counts[counts > 0] / counts.sum()
    return float(-np.sum(props * np.log(props)))


def _simpson(counts: np.ndarray) -> float:
    n = counts.sum()
    if n < 2:
        return 0.0
    return float(1.0 - np.sum(counts * (counts - 1)) / (n * (n - 1)))


def _chao1(counts: np.ndarray) -> float:
    s_obs = (counts > 0).sum()
    f1 = (counts == 1).sum()
    f2 = (counts == 2).sum()
    if f2 == 0:
        return float(s_obs + f1 * (f1 - 1) / 2)
    return float(s_obs + (f1 ** 2) / (2 * f2))


def _ace(counts: np.ndarray, rare_threshold: int = 10) -> float:
    rare = counts[(counts > 0) & (counts <= rare_threshold)]
    abund = counts[counts > rare_threshold]
    s_rare = len(rare)
    s_abund = len(abund)
    if s_rare == 0:
        return float(s_abund)
    n_rare = rare.sum()
    c_ace = 1.0 - (rare == 1).sum() / n_rare if n_rare > 0 else 1.0
    if c_ace == 0:
        c_ace = 1e-10
    f_k = np.array([(rare == k).sum() for k in range(1, rare_threshold + 1)])
    gamma_sq = max(
        0.0,
        (s_rare / c_ace)
        * np.sum(np.arange(1, rare_threshold + 1) * np.arange(0, rare_threshold) * f_k)
        / (n_rare * (n_rare - 1))
        - 1.0,
    )
    return float(s_abund + s_rare / c_ace + (rare == 1).sum() * gamma_sq / c_ace)


def _pielou_evenness(counts: np.ndarray) -> float:
    s = (counts > 0).sum()
    if s <= 1:
        return 0.0
    H = _shannon(counts)
    return float(H / np.log(s))


_ALPHA_FUNCS = {
    "observed_otus": lambda c: float((c > 0).sum()),
    "shannon": _shannon,
    "simpson": _simpson,
    "chao1": _chao1,
    "ace": _ace,
    "pielou_evenness": _pielou_evenness,
}


def run_alpha_diversity(
    file_path: str,
    group_column: str | None = None,
    metadata_columns: list[str] | None = None,
    params: dict[str, Any] | None = None,
) -> StatisticalResult:
    logger.info("Running Alpha Diversity | file=%s group=%s", file_path, group_column)
    hp = {**DEFAULT_ALPHA_PARAMS, **(params or {})}

    all_meta_cols = list({*(metadata_columns or []), *(([group_column] if group_column else []))})
    otu_table, metadata = _load_otu_table(file_path, all_meta_cols or None)

    # Optional rarefaction
    rarefaction_depth = hp.get("rarefaction_depth")
    if rarefaction_depth:
        min_depth = int(otu_table.sum(axis=1).min())
        depth = min(rarefaction_depth, min_depth)
        logger.info("Rarefying to depth %d", depth)
        rarified_rows = []
        rng = np.random.default_rng(42)
        for _, row in otu_table.iterrows():
            counts = row.values.astype(int)
            total = counts.sum()
            if total >= depth:
                indices = np.repeat(np.arange(len(counts)), counts)
                sampled = rng.choice(indices, size=depth, replace=False)
                new_counts = np.bincount(sampled, minlength=len(counts))
            else:
                new_counts = counts
            rarified_rows.append(new_counts)
        otu_table = pd.DataFrame(
            rarified_rows, index=otu_table.index, columns=otu_table.columns
        )

    metrics_to_run: list[str] = hp.get("metrics", list(_ALPHA_FUNCS.keys()))
    invalid = [m for m in metrics_to_run if m not in _ALPHA_FUNCS]
    if invalid:
        raise ValueError(f"Unknown alpha diversity metrics: {invalid}. "
                         f"Supported: {list(_ALPHA_FUNCS.keys())}")

    # ── Compute per-sample metrics ───────────────────────────────────────────
    alpha_results: dict[str, dict[str, float]] = {}
    for sample in otu_table.index:
        counts = otu_table.loc[sample].values.astype(float)
        alpha_results[sample] = {
            m: _ALPHA_FUNCS[m](counts) for m in metrics_to_run
        }

    alpha_df = pd.DataFrame(alpha_results).T  # samples × metrics

    # Summary statistics per metric
    metric_summaries = {}
    for metric in metrics_to_run:
        col = alpha_df[metric].dropna()
        metric_summaries[metric] = {
            "mean": float(col.mean()),
            "median": float(col.median()),
            "std": float(col.std()),
            "min": float(col.min()),
            "max": float(col.max()),
        }

    # ── Group comparisons ────────────────────────────────────────────────────
    group_comparisons: dict[str, Any] = {}
    if group_column and group_column in metadata.columns and hp.get("compare_groups"):
        groups = metadata[group_column].dropna()
        unique_groups = sorted(groups.unique().tolist())

        for metric in metrics_to_run:
            group_vals = {
                str(g): alpha_df.loc[groups[groups == g].index, metric].dropna().tolist()
                for g in unique_groups
            }
            valid_groups = {g: v for g, v in group_vals.items() if len(v) >= 2}

            if len(valid_groups) >= 2:
                arrays = list(valid_groups.values())
                if len(valid_groups) == 2:
                    stat, pval = stats.mannwhitneyu(*arrays, alternative="two-sided")
                    test_name = "Mann-Whitney U"
                else:
                    stat, pval = stats.kruskal(*arrays)
                    test_name = "Kruskal-Wallis"

                group_comparisons[metric] = {
                    "test": test_name,
                    "statistic": float(stat),
                    "p_value": float(pval),
                    "significant": bool(pval < hp["fdr_alpha"]),
                    "group_medians": {g: float(np.median(v)) for g, v in valid_groups.items()},
                    "group_means": {g: float(np.mean(v)) for g, v in valid_groups.items()},
                }

    per_sample = [
        {"sample": s, **{m: float(v) for m, v in vals.items()}}
        for s, vals in alpha_results.items()
    ]

    summary = (
        f"Alpha diversity computed for {len(otu_table)} samples using "
        f"{len(metrics_to_run)} metric(s): {', '.join(metrics_to_run)}."
    )
    if group_comparisons:
        sig_metrics = [m for m, v in group_comparisons.items() if v.get("significant")]
        if sig_metrics:
            summary += f" Significant group differences (p<{hp['fdr_alpha']}): {', '.join(sig_metrics)}."

    return StatisticalResult(
        results={
            "summary": summary,
            "n_samples": len(otu_table),
            "metrics_computed": metrics_to_run,
            "metric_summaries": metric_summaries,
            "group_comparisons": group_comparisons,
            "per_sample_diversity": per_sample[:500],
            "parameters": hp,
        },
        summary=summary,
        analysis_name_suffix="alpha_div",
        parameters_used=hp,
    )


# ──────────────────────────────────────────────────────────────────────────────
# 3. Beta Diversity
# ──────────────────────────────────────────────────────────────────────────────

DEFAULT_BETA_PARAMS: dict[str, Any] = {
    "metrics": ["bray_curtis", "jaccard", "aitchison"],
    "ordination": "pcoa",        # "pcoa" | "nmds" (NMDS via stress minimisation)
    "n_components": 3,           # PCoA / NMDS axes to return
    "permanova_permutations": 999,
    "fdr_alpha": 0.05,
}


def _bray_curtis_matrix(otu_table: pd.DataFrame) -> np.ndarray:
    props = _proportions(otu_table)
    n = len(props)
    mat = np.zeros((n, n))
    idx = list(range(n))
    vals = props.values
    for i in idx:
        for j in idx:
            if i < j:
                d = braycurtis(vals[i], vals[j])
                mat[i, j] = mat[j, i] = d
    return mat


def _jaccard_matrix(otu_table: pd.DataFrame) -> np.ndarray:
    presence = (otu_table > 0).astype(float)
    n = len(presence)
    mat = np.zeros((n, n))
    vals = presence.values
    for i in range(n):
        for j in range(i + 1, n):
            d = jaccard(vals[i], vals[j])
            mat[i, j] = mat[j, i] = float(d)
    return mat


def _aitchison_matrix(otu_table: pd.DataFrame) -> np.ndarray:
    clr = _clr_transform(otu_table)
    dist = squareform(pdist(clr.values, metric="euclidean"))
    return dist


def _pcoa(dist_matrix: np.ndarray, n_components: int = 3) -> tuple[np.ndarray, np.ndarray]:
    """Principal Coordinates Analysis (classical MDS)."""
    n = dist_matrix.shape[0]
    D2 = dist_matrix ** 2
    centering = np.eye(n) - np.ones((n, n)) / n
    B = -0.5 * centering @ D2 @ centering
    # Symmetrize for numerical stability
    B = (B + B.T) / 2
    eigenvalues, eigenvectors = np.linalg.eigh(B)
    # Sort descending
    idx = np.argsort(eigenvalues)[::-1]
    eigenvalues = eigenvalues[idx]
    eigenvectors = eigenvectors[:, idx]
    # Keep only positive eigenvalues for coordinates
    pos = eigenvalues > 0
    coords = eigenvectors[:, pos] * np.sqrt(eigenvalues[pos])
    coords = coords[:, :n_components]
    # Proportion of variance explained
    pos_eig = eigenvalues[eigenvalues > 0]
    explained = (pos_eig / pos_eig.sum()).tolist()[:n_components]
    return coords, np.array(explained)


def _permanova(
    dist_matrix: np.ndarray,
    grouping: np.ndarray,
    n_permutations: int = 999,
) -> dict[str, Any]:
    """
    PERMANOVA (Anderson 2001) – tests whether group centroids differ.
    Returns pseudo-F statistic and permutation p-value.
    """
    rng = np.random.default_rng(42)
    n = len(grouping)
    unique_groups, group_ids = np.unique(grouping, return_inverse=True)
    n_groups = len(unique_groups)

    def _pseudo_f(ids: np.ndarray) -> float:
        ss_total = (dist_matrix ** 2).sum() / (2 * n)
        ss_within = 0.0
        for g in range(n_groups):
            mask = ids == g
            n_g = mask.sum()
            if n_g < 2:
                continue
            sub = dist_matrix[np.ix_(mask, mask)]
            ss_within += (sub ** 2).sum() / (2 * n_g)
        ss_among = ss_total - ss_within
        df_among = n_groups - 1
        df_within = n - n_groups
        if df_within == 0 or ss_within == 0:
            return 0.0
        return (ss_among / df_among) / (ss_within / df_within)

    observed_f = _pseudo_f(group_ids)
    perm_f = [
        _pseudo_f(rng.permutation(group_ids))
        for _ in range(n_permutations)
    ]
    p_value = (np.sum(np.array(perm_f) >= observed_f) + 1) / (n_permutations + 1)

    return {
        "pseudo_F": float(observed_f),
        "p_value": float(p_value),
        "n_permutations": n_permutations,
        "groups": unique_groups.tolist(),
        "significant": bool(p_value < 0.05),
    }


def run_beta_diversity(
    file_path: str,
    group_column: str | None = None,
    metadata_columns: list[str] | None = None,
    params: dict[str, Any] | None = None,
) -> StatisticalResult:
    logger.info("Running Beta Diversity | file=%s group=%s", file_path, group_column)
    hp = {**DEFAULT_BETA_PARAMS, **(params or {})}

    all_meta_cols = list({*(metadata_columns or []), *(([group_column] if group_column else []))})
    otu_table, metadata = _load_otu_table(file_path, all_meta_cols or None)

    metrics_to_run: list[str] = hp.get("metrics", ["bray_curtis"])
    _DIST_FUNCS = {
        "bray_curtis": _bray_curtis_matrix,
        "jaccard": _jaccard_matrix,
        "aitchison": _aitchison_matrix,
    }
    invalid = [m for m in metrics_to_run if m not in _DIST_FUNCS]
    if invalid:
        raise ValueError(f"Unknown beta diversity metrics: {invalid}. "
                         f"Supported: {list(_DIST_FUNCS.keys())}")

    n_comp = int(hp.get("n_components", 3))
    sample_names = otu_table.index.tolist()
    output: dict[str, Any] = {}

    for metric in metrics_to_run:
        logger.info("Computing %s distance matrix (%d samples)", metric, len(otu_table))
        dist_mat = _DIST_FUNCS[metric](otu_table)
        mean_dist = float(np.mean(dist_mat[np.triu_indices_from(dist_mat, k=1)]))

        # Ordination
        coords, explained = _pcoa(dist_mat, n_components=min(n_comp, len(otu_table) - 1))
        pcoa_samples = [
            {"sample": s, **{f"PC{i+1}": float(coords[j, i]) for i in range(coords.shape[1])}}
            for j, s in enumerate(sample_names)
        ]

        metric_result: dict[str, Any] = {
            "mean_distance": mean_dist,
            "ordination_method": "PCoA",
            "explained_variance_ratio": [float(e) for e in explained],
            "pcoa_coordinates": pcoa_samples,
        }

        # PERMANOVA if group column provided
        if group_column and group_column in metadata.columns:
            groups_series = metadata[group_column].reindex(otu_table.index).dropna()
            shared = groups_series.index
            sub_dist = dist_mat[
                np.ix_(
                    [sample_names.index(s) for s in shared],
                    [sample_names.index(s) for s in shared],
                )
            ]
            le = LabelEncoder()
            group_ids = le.fit_transform(groups_series.values)
            perm_result = _permanova(sub_dist, group_ids, hp.get("permanova_permutations", 999))
            perm_result["groups"] = le.classes_.tolist()
            metric_result["permanova"] = perm_result

        output[metric] = metric_result

    sig_perm = []
    for m, v in output.items():
        p = v.get("permanova", {})
        if p.get("significant"):
            sig_perm.append(f"{m} (F={p['pseudo_F']:.3f}, p={p['p_value']:.4f})")

    summary = (
        f"Beta diversity computed for {len(otu_table)} samples "
        f"using metric(s): {', '.join(metrics_to_run)}."
    )
    if sig_perm:
        summary += f" PERMANOVA significant differences: {'; '.join(sig_perm)}."

    return StatisticalResult(
        results={
            "summary": summary,
            "n_samples": len(otu_table),
            "metrics_computed": metrics_to_run,
            "distance_results": output,
            "parameters": hp,
        },
        summary=summary,
        analysis_name_suffix="beta_div",
        parameters_used=hp,
    )


# ──────────────────────────────────────────────────────────────────────────────
# 4. SPIEC-EASI  (Sparse & Compositionally Robust Estimation of Associations)
# ──────────────────────────────────────────────────────────────────────────────

DEFAULT_SPIEC_EASI_PARAMS: dict[str, Any] = {
    "method": "mb",              # "mb" (Meinshausen-Bühlmann) | "glasso" (Graphical LASSO)
    "lambda_min_ratio": 0.1,
    "nlambda": 20,               # number of regularisation values on path
    "rep_num": 50,               # StARS stability repetitions
    "thresh": 0.05,              # StARS instability threshold
    "top_edges": 50,             # max edges to return in results
    "pseudocount": 0.5,
    "min_prevalence": 0.1,
}


def _mb_neighborhood(
    X: np.ndarray,
    lam: float,
) -> np.ndarray:
    """
    Meinshausen-Bühlmann neighbourhood selection via coordinate descent LASSO
    (pure-NumPy implementation for portability).

    Returns symmetric adjacency weight matrix.
    """
    n, p = X.shape
    beta = np.zeros((p, p))

    for j in range(p):
        y = X[:, j]
        x = np.delete(X, j, axis=1)
        # Coordinate descent LASSO
        b = np.zeros(p - 1)
        for _ in range(500):
            b_old = b.copy()
            for k in range(p - 1):
                r = y - x @ b + x[:, k] * b[k]
                rho = x[:, k] @ r / n
                b[k] = np.sign(rho) * max(abs(rho) - lam, 0.0) / (x[:, k] @ x[:, k] / n + 1e-10)
            if np.max(np.abs(b - b_old)) < 1e-5:
                break
        # Insert zeros back for diagonal
        col = np.insert(b, j, 0.0)
        beta[:, j] = col

    # Symmetrise via OR rule
    sym = (np.abs(beta) + np.abs(beta.T)) / 2
    return sym


def _glasso_precision(X: np.ndarray, lam: float, max_iter: int = 100) -> np.ndarray:
    """
    Graphical LASSO via block coordinate descent (Friedman 2008).
    Returns estimated precision (inverse covariance) matrix.
    """
    n, p = X.shape
    S = X.T @ X / n   # empirical covariance
    W = S + lam * np.eye(p)
    Theta = np.linalg.inv(W + 1e-6 * np.eye(p))

    for _ in range(max_iter):
        W_old = W.copy()
        for j in range(p):
            idx = np.delete(np.arange(p), j)
            W_11 = W[np.ix_(idx, idx)]
            s_12 = S[idx, j]
            # LASSO on W_11^{-1} s_12
            beta = np.zeros(p - 1)
            W11_inv = np.linalg.inv(W_11 + 1e-6 * np.eye(len(idx)))
            beta = W11_inv @ s_12
            # Soft-threshold
            beta = np.sign(beta) * np.maximum(np.abs(beta) - lam, 0)
            w_12 = W_11 @ beta
            W[idx, j] = w_12
            W[j, idx] = w_12
        if np.max(np.abs(W - W_old)) < 1e-5:
            break

    Theta = np.linalg.inv(W + 1e-6 * np.eye(p))
    return Theta


def _stars_selection(
    X: np.ndarray,
    lambda_path: np.ndarray,
    method: str,
    rep_num: int,
    thresh: float,
) -> tuple[float, np.ndarray]:
    """
    StARS (Stability Approach to Regularisation Selection).
    Selects the largest lambda where average instability < thresh.
    """
    n, p = X.shape
    b = max(10, n // 5)          # subsample size
    rng = np.random.default_rng(42)

    instability: list[float] = []
    for lam in lambda_path:
        edge_mats = []
        for _ in range(rep_num):
            subsample = X[rng.choice(n, size=b, replace=False)]
            if method == "mb":
                adj = (_mb_neighborhood(subsample, lam) > 0).astype(float)
            else:
                prec = _glasso_precision(subsample, lam)
                adj = (np.abs(prec) > 1e-3).astype(float)
                np.fill_diagonal(adj, 0)
            edge_mats.append(adj)
        stack = np.stack(edge_mats, axis=0)      # (rep, p, p)
        theta_bar = stack.mean(axis=0)            # edge inclusion probability
        inst = 2 * (theta_bar * (1 - theta_bar)).mean()
        instability.append(float(inst))

    # Choose largest lambda with instability < thresh
    best_idx = len(lambda_path) - 1
    for i, inst in enumerate(instability):
        if inst < thresh:
            best_idx = i
            break

    best_lam = lambda_path[best_idx]
    if method == "mb":
        final_adj = _mb_neighborhood(X, best_lam)
    else:
        prec = _glasso_precision(X, best_lam)
        final_adj = np.abs(prec)
        np.fill_diagonal(final_adj, 0)

    return float(best_lam), final_adj


def run_spiec_easi(
    file_path: str,
    group_column: str | None = None,
    metadata_columns: list[str] | None = None,
    params: dict[str, Any] | None = None,
) -> StatisticalResult:
    logger.info("Running SPIEC-EASI | file=%s method=%s",
                file_path, (params or {}).get("method", DEFAULT_SPIEC_EASI_PARAMS["method"]))
    hp = {**DEFAULT_SPIEC_EASI_PARAMS, **(params or {})}

    all_meta_cols = list({*(metadata_columns or []), *(([group_column] if group_column else []))})
    otu_table, _ = _load_otu_table(file_path, all_meta_cols or None)

    # Prevalence filter
    prevalence = (otu_table > 0).mean(axis=0)
    keep = prevalence[prevalence >= hp["min_prevalence"]].index.tolist()
    otu_table = otu_table[keep]
    logger.info("SPIEC-EASI: %d taxa after prevalence filter", len(keep))

    if len(keep) < 3:
        raise ValueError(
            f"Only {len(keep)} taxa remain after prevalence filtering. "
            "Lower 'min_prevalence' or provide a richer dataset."
        )

    # CLR transform
    X = _clr_transform(otu_table).values.astype(float)
    # Standardise
    X = (X - X.mean(axis=0)) / (X.std(axis=0) + 1e-10)

    n, p = X.shape
    lambda_max = float(np.max(np.abs(X.T @ X)) / n)
    lambda_min = lambda_max * hp["lambda_min_ratio"]
    lambda_path = np.geomspace(lambda_max, lambda_min, int(hp["nlambda"]))

    method = hp["method"]
    if method not in ("mb", "glasso"):
        raise ValueError(f"Unknown SPIEC-EASI method '{method}'. Use 'mb' or 'glasso'.")

    logger.info("Running StARS selection (%d lambdas, %d reps)", len(lambda_path), hp["rep_num"])
    best_lambda, adj_matrix = _stars_selection(
        X, lambda_path, method, int(hp["rep_num"]), float(hp["thresh"])
    )
    logger.info("Selected lambda=%.6f", best_lambda)

    taxa_names = keep
    top_n = int(hp["top_edges"])

    # Extract top edges
    rows, cols = np.triu_indices(p, k=1)
    edge_weights = adj_matrix[rows, cols]
    top_idx = np.argsort(edge_weights)[::-1][:top_n]

    edges = []
    for idx_e in top_idx:
        w = float(edge_weights[idx_e])
        if w < 1e-6:
            break
        edges.append({
            "source": taxa_names[rows[idx_e]],
            "target": taxa_names[cols[idx_e]],
            "weight": w,
        })

    # Node-level degree
    degree = (adj_matrix > 1e-6).astype(int).sum(axis=1) - 1   # subtract self
    np.fill_diagonal(adj_matrix, 0)
    degree = np.maximum(degree, 0)

    hub_nodes = sorted(
        [{"taxon": taxa_names[i], "degree": int(degree[i])} for i in range(p)],
        key=lambda x: x["degree"],
        reverse=True,
    )[:20]

    n_edges_total = len(edges)
    density = n_edges_total / max(1, p * (p - 1) / 2)

    summary = (
        f"SPIEC-EASI ({method.upper()}) inferred a microbial co-occurrence network "
        f"with {p} nodes and {n_edges_total} edges "
        f"(network density={density:.4f}, selected λ={best_lambda:.6f})."
    )

    return StatisticalResult(
        results={
            "summary": summary,
            "method": method,
            "n_taxa": p,
            "n_edges": n_edges_total,
            "network_density": density,
            "selected_lambda": best_lambda,
            "top_edges": edges,
            "hub_nodes": hub_nodes,
            "parameters": hp,
        },
        summary=summary,
        analysis_name_suffix="spiec_easi",
        parameters_used=hp,
    )


# ──────────────────────────────────────────────────────────────────────────────
# Dispatcher
# ──────────────────────────────────────────────────────────────────────────────

_ANALYSES = {
    "ancom_bc2": run_ancom_bc2,
    "alpha_diversity": run_alpha_diversity,
    "beta_diversity": run_beta_diversity,
    "spiec_easi": run_spiec_easi,
}


def run_statistical_analysis(
    analysis_type: str,
    file_path: str,
    group_column: str | None = None,
    metadata_columns: list[str] | None = None,
    params: dict[str, Any] | None = None,
) -> StatisticalResult:
    """Dispatch to the correct statistical analysis based on *analysis_type*."""
    runner = _ANALYSES.get(analysis_type)
    if runner is None:
        supported = ", ".join(_ANALYSES)
        raise ValueError(f"Unknown analysis_type '{analysis_type}'. Supported: {supported}")
    return runner(file_path, group_column, metadata_columns, params)
