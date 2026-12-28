"""Unit tests for Stage 8 decision optimization engine."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from src.decision.engine import (
    compare_targeting_strategies,
    economic_sensitivity_grid,
    simulate_capacity_targeting,
    simulate_threshold_targeting,
)


def test_expected_value_formula_is_exact() -> None:
    probs = np.array([0.80, 0.40, 0.10, 0.02])
    y_true = np.array([1, 0, 0, 0])
    # Select threshold >= 0.30 -> selects [0.80, 0.40], sum = 1.20, calls = 2
    res = simulate_threshold_targeting(
        probs, cost_per_call=5.0, net_value_per_sub=100.0, threshold=0.30, y_true=y_true
    )
    assert res["targeted_count"] == 2
    assert res["total_contact_cost"] == pytest.approx(10.0)
    assert res["expected"]["subscriptions"] == pytest.approx(1.20)
    assert res["expected"]["net_value"] == pytest.approx(110.0)
    assert res["realized_holdout"]["subscriptions"] == 1
    assert res["realized_holdout"]["net_value"] == pytest.approx(90.0)


def test_break_even_threshold_maximizes_expected_value() -> None:
    # For C=10, V=100, break-even probability is 0.10
    probs = np.array([0.50, 0.25, 0.12, 0.08, 0.03, 0.01])
    ev_at_breakeven = simulate_threshold_targeting(probs, 10.0, 100.0, 0.10)["expected"][
        "net_value"
    ]
    ev_too_low = simulate_threshold_targeting(probs, 10.0, 100.0, 0.02)["expected"]["net_value"]
    ev_too_high = simulate_threshold_targeting(probs, 10.0, 100.0, 0.20)["expected"]["net_value"]
    assert ev_at_breakeven >= ev_too_low
    assert ev_at_breakeven >= ev_too_high


def test_capacity_targeting_respects_max_capacity_and_ranking() -> None:
    probs = np.array([0.10, 0.90, 0.30, 0.70, 0.20])
    res = simulate_capacity_targeting(
        probs, cost_per_call=5.0, net_value_per_sub=100.0, max_capacity=2
    )
    assert res["targeted_count"] == 2
    assert res["expected"]["subscriptions"] == pytest.approx(1.60)
    assert res["effective_threshold"] == pytest.approx(0.70)


def test_compare_targeting_strategies_returns_all_four_strategies() -> None:
    df = pd.DataFrame(
        {
            "poutcome": ["success", "unknown", "failure", "unknown", "unknown", "unknown"],
            "housing": ["no", "no", "yes", "yes", "yes", "no"],
            "balance": [3000, 1500, 200, -100, 400, 2000],
            "prob_calibrated": [0.85, 0.35, 0.15, 0.04, 0.06, 0.28],
            "target": [1, 1, 0, 0, 0, 0],
        }
    )
    comp = compare_targeting_strategies(
        df, cost_per_call=5.0, net_value_per_sub=100.0, threshold=0.20, max_capacity=3
    )
    assert set(comp.keys()) == {"random_top_k", "rule_based", "model_threshold", "model_top_k"}
    assert (
        comp["model_top_k"]["expected"]["net_value"]
        >= comp["random_top_k"]["expected"]["net_value"]
    )


def test_economic_sensitivity_grid_dimensions() -> None:
    probs = np.array([0.60, 0.30, 0.10, 0.05])
    grid = economic_sensitivity_grid(
        probs, max_capacity=2, cost_values=[5.0, 10.0], value_values=[50.0, 100.0]
    )
    assert len(grid) == 4
