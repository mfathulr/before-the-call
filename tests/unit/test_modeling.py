"""Unit tests for candidate model builders, probabilistic metrics, and CV/Optuna utilities."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from src.features.pipeline import make_stratified_splits, select_feature_matrix
from src.models.benchmark import (
    compute_probabilistic_metrics,
    evaluate_cv_stability,
    tune_model_optuna,
)
from src.models.candidates import CANDIDATE_METADATA, build_candidate_pipeline


def _synthetic_bank_df(n: int = 160) -> pd.DataFrame:
    rng = np.random.default_rng(42)
    age = rng.integers(20, 75, size=n)
    balance = rng.integers(-300, 8000, size=n)
    poutcome = rng.choice(["unknown", "failure", "success"], size=n, p=[0.7, 0.2, 0.1])
    logits = -2.0 + 2.2 * (poutcome == "success") + 0.0002 * balance + 0.6 * (age >= 60)
    probs = 1.0 / (1.0 + np.exp(-logits))
    target = (rng.random(n) < probs).astype(int)
    if target.sum() < 15:
        target[:15] = 1
    return pd.DataFrame(
        {
            "synthetic_row_id": [f"ROW-{i:05d}" for i in range(1, n + 1)],
            "age": age,
            "job": rng.choice(["management", "blue-collar", "retired", "student"], size=n),
            "marital": rng.choice(["married", "single", "divorced"], size=n),
            "education": rng.choice(["primary", "secondary", "tertiary", "unknown"], size=n),
            "default": rng.choice(["no", "yes"], size=n, p=[0.95, 0.05]),
            "balance": balance,
            "housing": rng.choice(["yes", "no"], size=n),
            "loan": rng.choice(["yes", "no"], size=n),
            "contact": rng.choice(["cellular", "telephone", "unknown"], size=n),
            "day": rng.integers(1, 31, size=n),
            "month": rng.choice(["may", "aug", "oct", "mar"], size=n),
            "pdays": np.where(poutcome == "unknown", -1, rng.integers(10, 300, size=n)),
            "previous": np.where(poutcome == "unknown", 0, rng.integers(1, 5, size=n)),
            "poutcome": poutcome,
            "target": target,
        }
    )


@pytest.mark.parametrize("model_key", list(CANDIDATE_METADATA.keys()))
def test_all_six_candidates_fit_and_predict_probabilities(model_key: str) -> None:
    df = _synthetic_bank_df(120)
    splits = make_stratified_splits(df, seed=42)
    X_tr = select_feature_matrix(splits.train, "experiment_a")
    y_tr = splits.train["target"].to_numpy()
    X_va = select_feature_matrix(splits.validation, "experiment_a")

    fast_params = {}
    if model_key == "random_forest":
        fast_params = {"n_estimators": 20}
    elif model_key == "hist_gradient_boosting":
        fast_params = {"max_iter": 20}
    elif model_key == "xgboost":
        fast_params = {"n_estimators": 20}
    elif model_key == "catboost":
        fast_params = {"iterations": 20}

    pipe = build_candidate_pipeline(model_key, experiment_name="experiment_a", params=fast_params)
    pipe.fit(X_tr, y_tr)
    probs = pipe.predict_proba(X_va)[:, 1]

    assert probs.shape == (len(X_va),)
    assert np.all((probs >= 0.0) & (probs <= 1.0))


def test_compute_probabilistic_metrics_returns_expected_keys() -> None:
    y_true = np.array([1, 1, 0, 0, 1, 0, 0, 0])
    y_prob = np.array([0.9, 0.8, 0.3, 0.1, 0.7, 0.2, 0.15, 0.05])
    metrics = compute_probabilistic_metrics(y_true, y_prob, top_k=3)
    assert metrics["roc_auc"] == 1.0
    assert metrics["precision_at_1000"] == 1.0
    assert metrics["recall_at_1000"] == 1.0
    assert metrics["lift_at_1000"] > 2.0


def test_cv_stability_and_optuna_smoke() -> None:
    df = _synthetic_bank_df(140)
    splits = make_stratified_splits(df, seed=42)
    X_tr = select_feature_matrix(splits.train, "experiment_a")
    y_tr = splits.train["target"].to_numpy()
    X_va = select_feature_matrix(splits.validation, "experiment_a")
    y_va = splits.validation["target"].to_numpy()

    cv = evaluate_cv_stability(
        "logistic_regression",
        "experiment_a",
        X_tr,
        y_tr,
        n_splits=3,
        n_repeats=1,
        seed=42,
    )
    assert 0.0 <= cv["cv_roc_auc_mean"] <= 1.0

    best_params, best_score = tune_model_optuna(
        "hist_gradient_boosting",
        "experiment_a",
        X_tr,
        y_tr,
        X_va,
        y_va,
        n_trials=2,
        seed=42,
    )
    assert isinstance(best_params, dict)
    assert 0.0 <= best_score <= 1.0
