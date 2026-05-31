"""
supervised_models.py
~~~~~~~~~~~~~~~~~~~~
Implements four supervised learning models for microbiome data:

  • Logistic Regression
  • Random Forest
  • SVM (Support-Vector Machine)
  • Neural Network  (MLPClassifier – scikit-learn, no GPU dependency)

Each trainer follows the same interface:
    train(df, target_column, params) -> TrainingResult
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    f1_score,
    roc_auc_score,
    confusion_matrix,
)
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import LabelEncoder, StandardScaler
from sklearn.svm import SVC

logger = logging.getLogger(__name__)


# ──────────────────────────────────────────────────────────────────────────────
# Result dataclass
# ──────────────────────────────────────────────────────────────────────────────


@dataclass
class TrainingResult:
    metrics: dict[str, Any]
    accuracy: float
    model_name_suffix: str  # short tag appended to the DB model name
    parameters_used: dict[str, Any] = field(default_factory=dict)


# ──────────────────────────────────────────────────────────────────────────────
# Shared helpers
# ──────────────────────────────────────────────────────────────────────────────


def _load_and_split(
    file_path: str,
    target_column: str,
    test_size: float = 0.2,
    random_state: int = 42,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, list[str], LabelEncoder]:
    """Load CSV, encode target, return train/test splits."""
    df = pd.read_csv(file_path)

    if target_column not in df.columns:
        raise ValueError(
            f"Target column '{target_column}' not found in dataset. "
            f"Available columns: {list(df.columns)}"
        )

    # Drop rows where target is NaN or the string 'Unknown'
    mask = df[target_column].notna() & (
        df[target_column].astype(str).str.strip() != "Unknown"
    )
    df = df[mask].copy()
    if df.empty:
        raise ValueError(
            f"No samples remain after removing NaN / 'Unknown' in '{target_column}'."
        )

    # Build feature matrix: numeric columns only, excluding target
    X = df.drop(columns=[target_column]).select_dtypes(include=[np.number])
    if X.empty:
        raise ValueError("No numeric feature columns found after dropping the target.")

    # Drop all-NaN columns, fill remaining NaNs with column median
    X = X.dropna(axis=1, how="all")
    X = X.fillna(X.median(numeric_only=True))

    feature_names: list[str] = list(X.columns)

    # Encode target as strings so LabelEncoder never sees NaN
    y_raw = df[target_column].astype(str).values
    le = LabelEncoder()
    y = le.fit_transform(y_raw)

    n_classes = len(le.classes_)
    if n_classes < 2:
        raise ValueError(
            f"Target column '{target_column}' has only one class after filtering: "
            f"{le.classes_}. Need at least 2."
        )

    # Ensure enough samples for a stratified split
    n_samples = len(df)
    min_needed = n_classes * 2
    if n_samples < min_needed:
        raise ValueError(
            f"Only {n_samples} labelled samples — need at least {min_needed} "
            f"({n_classes} classes × 2) for a stratified split."
        )

    try:
        X_train, X_test, y_train, y_test = train_test_split(
            X.values, y, test_size=test_size, random_state=random_state, stratify=y
        )
    except ValueError:
        logger.warning("Stratified split failed; using non-stratified split.")
        X_train, X_test, y_train, y_test = train_test_split(
            X.values, y, test_size=test_size, random_state=random_state
        )

    return X_train, X_test, y_train, y_test, feature_names, le


def _compute_metrics(
    y_test: np.ndarray,
    y_pred: np.ndarray,
    y_prob: np.ndarray | None,
    le: LabelEncoder,
) -> dict[str, Any]:
    """Return a JSON-serialisable metrics dict."""
    accuracy = float(accuracy_score(y_test, y_pred))
    f1 = float(f1_score(y_test, y_pred, average="weighted", zero_division=0))
    report = classification_report(
        y_test, y_pred, target_names=list(le.classes_.astype(str)), output_dict=True
    )

    cm = confusion_matrix(y_test, y_pred)
    class_names = list(le.classes_.astype(str))

    metrics: dict[str, Any] = {
        "accuracy": accuracy,
        "f1_weighted": f1,
        "classification_report": report,
        "confusion_matrix": cm.tolist(),
        "class_names": class_names,
    }

    # ROC-AUC (only when probabilities are available)
    if y_prob is not None:
        try:
            n_classes = len(le.classes_)
            if n_classes == 2:
                auc = float(roc_auc_score(y_test, y_prob[:, 1]))
            else:
                auc = float(
                    roc_auc_score(y_test, y_prob, multi_class="ovr", average="weighted")
                )
            metrics["roc_auc"] = auc
        except Exception:  # noqa: BLE001
            pass  # ROC-AUC not always computable (e.g. single-class fold)

    return metrics


# ──────────────────────────────────────────────────────────────────────────────
# 1. Logistic Regression
# ──────────────────────────────────────────────────────────────────────────────

DEFAULT_LR_PARAMS: dict[str, Any] = {
    "C": 1.0,
    "max_iter": 1000,
    "solver": "lbfgs",
    "random_state": 42,
}


def train_logistic_regression(
    file_path: str,
    target_column: str,
    params: dict[str, Any] | None = None,
) -> TrainingResult:
    logger.info(
        "Training Logistic Regression | file=%s target=%s", file_path, target_column
    )
    hp = {**DEFAULT_LR_PARAMS, **(params or {})}

    X_train, X_test, y_train, y_test, _, le = _load_and_split(file_path, target_column)

    clf = Pipeline(
        [
            ("scaler", StandardScaler()),
            ("model", LogisticRegression(**hp)),
        ]
    )
    clf.fit(X_train, y_train)

    y_pred = clf.predict(X_test)
    y_prob = (
        clf.predict_proba(X_test) if hasattr(clf["model"], "predict_proba") else None
    )

    metrics = _compute_metrics(y_test, y_pred, y_prob, le)
    logger.info("LR training complete | accuracy=%.4f", metrics["accuracy"])

    return TrainingResult(
        metrics=metrics,
        accuracy=metrics["accuracy"],
        model_name_suffix="lr",
        parameters_used=hp,
    )


# ──────────────────────────────────────────────────────────────────────────────
# 2. Random Forest
# ──────────────────────────────────────────────────────────────────────────────

DEFAULT_RF_PARAMS: dict[str, Any] = {
    "n_estimators": 200,
    "max_depth": None,
    "min_samples_split": 2,
    "min_samples_leaf": 1,
    "max_features": "sqrt",
    "class_weight": "balanced",
    "random_state": 42,
    "n_jobs": -1,
}


def train_random_forest(
    file_path: str,
    target_column: str,
    params: dict[str, Any] | None = None,
) -> TrainingResult:
    logger.info("Training Random Forest | file=%s target=%s", file_path, target_column)
    hp = {**DEFAULT_RF_PARAMS, **(params or {})}

    X_train, X_test, y_train, y_test, feature_names, le = _load_and_split(
        file_path, target_column
    )

    clf = RandomForestClassifier(**hp)
    clf.fit(X_train, y_train)

    y_pred = clf.predict(X_test)
    y_prob = clf.predict_proba(X_test)

    metrics = _compute_metrics(y_test, y_pred, y_prob, le)

    # Feature importance (top 20)
    importances = clf.feature_importances_
    top_idx = np.argsort(importances)[::-1][:20]
    metrics["top_features"] = {feature_names[i]: float(importances[i]) for i in top_idx}

    logger.info("RF training complete | accuracy=%.4f", metrics["accuracy"])
    return TrainingResult(
        metrics=metrics,
        accuracy=metrics["accuracy"],
        model_name_suffix="rf",
        parameters_used=hp,
    )


# ──────────────────────────────────────────────────────────────────────────────
# 3. SVM
# ──────────────────────────────────────────────────────────────────────────────

DEFAULT_SVM_PARAMS: dict[str, Any] = {
    "C": 1.0,
    "kernel": "rbf",
    "gamma": "scale",
    "probability": True,  # needed for predict_proba / ROC-AUC
    "class_weight": "balanced",
    "random_state": 42,
}


def train_svm(
    file_path: str,
    target_column: str,
    params: dict[str, Any] | None = None,
) -> TrainingResult:
    logger.info("Training SVM | file=%s target=%s", file_path, target_column)
    hp = {**DEFAULT_SVM_PARAMS, **(params or {})}

    X_train, X_test, y_train, y_test, _, le = _load_and_split(file_path, target_column)

    clf = Pipeline(
        [
            ("scaler", StandardScaler()),
            ("model", SVC(**hp)),
        ]
    )
    clf.fit(X_train, y_train)

    y_pred = clf.predict(X_test)
    y_prob = clf.predict_proba(X_test) if hp.get("probability") else None

    metrics = _compute_metrics(y_test, y_pred, y_prob, le)
    logger.info("SVM training complete | accuracy=%.4f", metrics["accuracy"])

    return TrainingResult(
        metrics=metrics,
        accuracy=metrics["accuracy"],
        model_name_suffix="svm",
        parameters_used=hp,
    )


# ──────────────────────────────────────────────────────────────────────────────
# 4. Neural Network (MLP)
# ──────────────────────────────────────────────────────────────────────────────

DEFAULT_NN_PARAMS: dict[str, Any] = {
    "hidden_layer_sizes": (256, 128, 64),
    "activation": "relu",
    "solver": "adam",
    "alpha": 1e-4,  # L2 regularisation
    "batch_size": "auto",
    "learning_rate": "adaptive",
    "learning_rate_init": 1e-3,
    "max_iter": 300,
    "early_stopping": True,
    "validation_fraction": 0.1,
    "n_iter_no_change": 15,
    "random_state": 42,
}


def train_neural_network(
    file_path: str,
    target_column: str,
    params: dict[str, Any] | None = None,
) -> TrainingResult:
    logger.info(
        "Training Neural Network (MLP) | file=%s target=%s", file_path, target_column
    )
    hp = {**DEFAULT_NN_PARAMS, **(params or {})}

    X_train, X_test, y_train, y_test, _, le = _load_and_split(file_path, target_column)

    clf = Pipeline(
        [
            ("scaler", StandardScaler()),
            ("model", MLPClassifier(**hp)),
        ]
    )
    clf.fit(X_train, y_train)

    y_pred = clf.predict(X_test)
    y_prob = clf.predict_proba(X_test)

    metrics = _compute_metrics(y_test, y_pred, y_prob, le)

    # Extra NN-specific metadata
    mlp: MLPClassifier = clf["model"]
    metrics["n_iterations"] = int(mlp.n_iter_)
    metrics["loss"] = float(mlp.loss_)
    metrics["loss_curve"] = [float(x) for x in mlp.loss_curve_]
    metrics["n_layers"] = mlp.n_layers_

    logger.info("NN training complete | accuracy=%.4f", metrics["accuracy"])
    return TrainingResult(
        metrics=metrics,
        accuracy=metrics["accuracy"],
        model_name_suffix="nn",
        parameters_used={
            **hp,
            "hidden_layer_sizes": list(hp["hidden_layer_sizes"]),  # JSON-serialisable
        },
    )


# ──────────────────────────────────────────────────────────────────────────────
# Dispatcher
# ──────────────────────────────────────────────────────────────────────────────

_TRAINERS = {
    "logistic_regression": train_logistic_regression,
    "random_forest": train_random_forest,
    "svm": train_svm,
    "neural_network": train_neural_network,
}


def run_supervised_training(
    model_type: str,
    file_path: str,
    target_column: str,
    params: dict[str, Any] | None = None,
) -> TrainingResult:
    """Dispatch to the right trainer based on *model_type*."""
    trainer = _TRAINERS.get(model_type)
    if trainer is None:
        supported = ", ".join(_TRAINERS)
        raise ValueError(f"Unknown model_type '{model_type}'. Supported: {supported}")
    return trainer(file_path, target_column, params)
