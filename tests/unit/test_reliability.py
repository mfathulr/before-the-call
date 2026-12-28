"""Unit tests for probability calibration, bootstrap CIs, error analysis, and MLflow URI."""

from __future__ import annotations

import numpy as np
import pandas as pd

from src.evaluation.reliability import (
    bootstrap_metric_intervals,
    compute_calibration_bins,
    expected_calibration_error,
    summarize_error_analysis,
    tune_f1_threshold,
)
from src.models.benchmark import resolve_mlflow_tracking_uri


def test_expected_calibration_error_small_for_calibrated_probs() -> None:
    rng = np.random.default_rng(42)
    probs = rng.uniform(0.05, 0.95, size=2000)
    y_true = (rng.random(2000) < probs).astype(int)
    ece = expected_calibration_error(y_true, probs, n_bins=10)
    assert ece < 0.04


def test_expected_calibration_error_large_for_miscalibrated_probs() -> None:
    y_true = np.array([0] * 80 + [1] * 20)
    y_prob = np.full(100, 0.85)
    ece = expected_calibration_error(y_true, y_prob, n_bins=10)
    assert ece > 0.60


def test_bootstrap_metric_intervals_contain_point_estimates() -> None:
    rng = np.random.default_rng(7)
    y_true = np.array([0] * 160 + [1] * 40)
    y_prob = np.where(y_true == 1, rng.uniform(0.4, 0.9, 200), rng.uniform(0.05, 0.5, 200))
    ci = bootstrap_metric_intervals(y_true, y_prob, n_iterations=100, confidence=0.95, seed=7)
    for metric_key in ["roc_auc", "pr_auc", "brier_score", "log_loss"]:
        assert ci[metric_key]["ci_low"] <= ci[metric_key]["point"] <= ci[metric_key]["ci_high"]


def test_calibration_bins_and_error_analysis_structure() -> None:
    df = pd.DataFrame(
        {
            "age": [25, 35, 45, 55, 65, 30, 40, 50],
            "balance": [100, 500, 1200, 2500, 4000, -50, 300, 800],
            "housing": ["yes", "yes", "no", "no", "no", "yes", "yes", "no"],
            "poutcome": [
                "unknown", "unknown", "failure", "success",
                "success", "unknown", "unknown", "other",
            ],
            "target": [0, 0, 0, 1, 1, 0, 1, 0],
        }
    )
    probs = np.array([0.05, 0.10, 0.45, 0.80, 0.90, 0.12, 0.20, 0.30])
    bins = compute_calibration_bins(df["target"].to_numpy(), probs, n_bins=4)
    assert len(bins) >= 2
    assert sum(b["count"] for b in bins) == len(df)

    t = tune_f1_threshold(df["target"].to_numpy(), probs)
    assert 0.05 <= t <= 0.70

    err = summarize_error_analysis(df, probs, threshold=0.40)
    cm = err["confusion_matrix"]
    assert cm["tn"] + cm["fp"] + cm["fn"] + cm["tp"] == len(df)


def test_resolve_mlflow_tracking_uri_defaults_to_sqlite(monkeypatch) -> None:
    monkeypatch.delenv("MLFLOW_TRACKING_URI", raising=False)
    uri = resolve_mlflow_tracking_uri()
    assert uri.startswith("sqlite:///")
