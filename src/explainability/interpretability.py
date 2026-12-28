"""Held-out permutation importance and aggregated raw-feature SHAP explanations."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
import shap
from sklearn.calibration import CalibratedClassifierCV
from sklearn.inspection import permutation_importance
from sklearn.pipeline import Pipeline

# Map encoded/engineered feature prefixes back to human-readable raw feature groups
FEATURE_GROUP_MAP = {
    "age": "age",
    "age_group": "age",
    "balance": "balance",
    "balance_signed_log": "balance",
    "has_negative_balance": "balance",
    "was_previously_contacted": "pdays_history",
    "pdays_log1p": "pdays_history",
    "previous": "previous",
    "previous_log1p": "previous",
    "day": "day",
    "day_sin": "day",
    "day_cos": "day",
    "job": "job",
    "marital": "marital",
    "education": "education",
    "default": "default",
    "housing": "housing",
    "loan": "loan",
    "poutcome": "poutcome",
    "contact": "contact",
    "month": "month",
}


def map_encoded_feature_to_group(encoded_name: str) -> str:
    """Map a ColumnTransformer output name (e.g. 'cat__job_retired') to its source group."""
    cleaned = encoded_name.split("__", 1)[-1]
    if cleaned in FEATURE_GROUP_MAP:
        return FEATURE_GROUP_MAP[cleaned]
    for prefix, group in sorted(FEATURE_GROUP_MAP.items(), key=lambda kv: -len(kv[0])):
        if cleaned.startswith(f"{prefix}_"):
            return group
    return cleaned


def aggregate_shap_by_group(
    shap_values: np.ndarray,
    encoded_feature_names: list[str],
) -> pd.DataFrame:
    """Sum encoded SHAP values back to interpretable feature groups (preserves additivity)."""
    grouped: dict[str, np.ndarray] = {}
    for idx, feat_name in enumerate(encoded_feature_names):
        group = map_encoded_feature_to_group(feat_name)
        if group not in grouped:
            grouped[group] = np.zeros(shap_values.shape[0], dtype=float)
        grouped[group] += shap_values[:, idx]
    return pd.DataFrame(grouped)


def extract_base_pipeline(model: Any) -> Pipeline:
    """Unwrap CalibratedClassifierCV(FrozenEstimator(Pipeline)) if needed."""
    if isinstance(model, Pipeline):
        return model
    if isinstance(model, CalibratedClassifierCV):
        inner = model.calibrated_classifiers_[0].estimator
        if hasattr(inner, "estimator") and isinstance(inner.estimator, Pipeline):
            return inner.estimator
        if isinstance(inner, Pipeline):
            return inner
    raise TypeError(f"Unsupported model wrapper type for SHAP extraction: {type(model)}")


def compute_permutation_importance_summary(
    model: Any,
    X_test: pd.DataFrame,
    y_test: np.ndarray,
    n_repeats: int = 10,
    seed: int = 42,
) -> list[dict[str, Any]]:
    """Compute ROC-AUC permutation importance on held-out test features."""
    result = permutation_importance(
        model,
        X_test,
        y_test,
        scoring="roc_auc",
        n_repeats=n_repeats,
        random_state=seed,
        n_jobs=-1,
    )
    rows: list[dict[str, Any]] = []
    for col, mean_imp, std_imp in zip(
        X_test.columns, result.importances_mean, result.importances_std
    ):
        rows.append(
            {
                "feature": str(col),
                "importance_mean": round(float(mean_imp), 5),
                "importance_std": round(float(std_imp), 5),
            }
        )
    rows.sort(key=lambda r: r["importance_mean"], reverse=True)
    return rows


def compute_shap_explanations(
    model: Any,
    X_test: pd.DataFrame,
    synthetic_ids: pd.Series | None = None,
    top_k_drivers: int = 5,
) -> tuple[list[dict[str, Any]], pd.DataFrame]:
    """Compute TreeExplainer global mean(|SHAP|) and per-row top-K local SHAP drivers."""
    base_pipe = extract_base_pipeline(model)
    preprocessor = base_pipe.named_steps["preprocess"]
    clf = base_pipe.named_steps["clf"]

    X_encoded = preprocessor.transform(X_test)
    encoded_names = list(preprocessor.named_steps["encode"].get_feature_names_out())

    explainer = shap.TreeExplainer(clf)
    raw_shap = explainer.shap_values(X_encoded)
    if isinstance(raw_shap, list):
        shap_matrix = np.asarray(raw_shap[-1], dtype=float)
    elif raw_shap.ndim == 3:
        shap_matrix = np.asarray(raw_shap[:, :, -1], dtype=float)
    else:
        shap_matrix = np.asarray(raw_shap, dtype=float)

    grouped_shap = aggregate_shap_by_group(shap_matrix, encoded_names)

    global_rows: list[dict[str, Any]] = []
    for col in grouped_shap.columns:
        vals = grouped_shap[col].to_numpy()
        global_rows.append(
            {
                "feature": col,
                "mean_abs_shap": round(float(np.mean(np.abs(vals))), 5),
                "mean_signed_shap": round(float(np.mean(vals)), 5),
            }
        )
    global_rows.sort(key=lambda r: r["mean_abs_shap"], reverse=True)

    # Build compact local top-K driver strings/lists per row for Customer Explorer
    feat_cols = list(grouped_shap.columns)
    shap_arr = grouped_shap.to_numpy()
    local_records: list[dict[str, Any]] = []
    ids = (
        list(synthetic_ids)
        if synthetic_ids is not None
        else [f"ROW-{i + 1:05d}" for i in range(len(X_test))]
    )

    for row_idx in range(len(X_test)):
        row_vals = shap_arr[row_idx]
        order = np.argsort(-np.abs(row_vals))[:top_k_drivers]
        drivers = [
            {
                "feature": feat_cols[j],
                "shap_value": round(float(row_vals[j]), 4),
                "direction": "increases_propensity" if row_vals[j] >= 0 else "decreases_propensity",
            }
            for j in order
        ]
        local_records.append(
            {
                "synthetic_row_id": str(ids[row_idx]),
                "top_drivers": drivers,
            }
        )

    return global_rows, pd.DataFrame(local_records)
