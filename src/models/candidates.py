"""Candidate model factories for Before the Call benchmark."""

from __future__ import annotations

from typing import Any

from catboost import CatBoostClassifier
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from xgboost import XGBClassifier

from src.features.pipeline import build_preprocessor

CANDIDATE_METADATA: dict[str, dict[str, str]] = {
    "dummy": {"display_name": "Dummy Classifier", "role": "Naive baseline"},
    "logistic_regression": {
        "display_name": "Logistic Regression",
        "role": "Statistical baseline",
    },
    "random_forest": {"display_name": "Random Forest", "role": "Bagging ensemble"},
    "hist_gradient_boosting": {
        "display_name": "HistGradientBoosting",
        "role": "Boosting benchmark",
    },
    "xgboost": {"display_name": "XGBoost", "role": "Advanced boosting"},
    "catboost": {"display_name": "CatBoost", "role": "Categorical boosting"},
}


def build_candidate_pipeline(
    model_key: str,
    experiment_name: str = "experiment_a",
    seed: int = 42,
    params: dict[str, Any] | None = None,
) -> Pipeline:
    """Build a complete preprocessing + estimator sklearn Pipeline."""
    extra = dict(params or {})

    if model_key == "dummy":
        estimator = DummyClassifier(strategy="prior")
        scale_numeric = False
    elif model_key == "logistic_regression":
        defaults = {"max_iter": 1000, "random_state": seed}
        defaults.update(extra)
        estimator = LogisticRegression(**defaults)
        scale_numeric = True
    elif model_key == "random_forest":
        defaults = {
            "n_estimators": 250,
            "max_depth": 14,
            "min_samples_leaf": 5,
            "random_state": seed,
            "n_jobs": -1,
        }
        defaults.update(extra)
        estimator = RandomForestClassifier(**defaults)
        scale_numeric = False
    elif model_key == "hist_gradient_boosting":
        defaults = {
            "max_iter": 250,
            "learning_rate": 0.05,
            "max_leaf_nodes": 31,
            "min_samples_leaf": 20,
            "l2_regularization": 1.0,
            "random_state": seed,
        }
        defaults.update(extra)
        estimator = HistGradientBoostingClassifier(**defaults)
        scale_numeric = False
    elif model_key == "xgboost":
        defaults = {
            "n_estimators": 300,
            "learning_rate": 0.05,
            "max_depth": 5,
            "min_child_weight": 5,
            "subsample": 0.8,
            "colsample_bytree": 0.8,
            "reg_lambda": 1.0,
            "eval_metric": "logloss",
            "random_state": seed,
            "n_jobs": -1,
        }
        defaults.update(extra)
        estimator = XGBClassifier(**defaults)
        scale_numeric = False
    elif model_key == "catboost":
        defaults = {
            "iterations": 350,
            "learning_rate": 0.05,
            "depth": 6,
            "l2_leaf_reg": 3.0,
            "random_seed": seed,
            "verbose": 0,
            "allow_writing_files": False,
        }
        defaults.update(extra)
        estimator = CatBoostClassifier(**defaults)
        scale_numeric = False
    else:
        valid = ", ".join(sorted(CANDIDATE_METADATA.keys()))
        raise ValueError(f"Unknown model_key '{model_key}'. Valid options: {valid}")

    preprocessor = build_preprocessor(
        experiment_name=experiment_name,
        scale_numeric=scale_numeric,
    )
    return Pipeline(steps=[("preprocess", preprocessor), ("clf", estimator)])
