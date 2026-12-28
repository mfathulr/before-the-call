"""Unit tests for statistical analysis utilities."""

from __future__ import annotations

import pandas as pd
import pytest

from before_the_call.evaluation.statistics import (
    add_age_group,
    categorical_chi_square_test,
    numeric_mann_whitney_test,
    subgroup_subscription_summary,
    wilson_confidence_interval,
)


def test_wilson_confidence_interval_bounds() -> None:
    low, high = wilson_confidence_interval(successes=50, total=500, confidence=0.95)
    assert 0.0 <= low < 0.10 < high <= 1.0


def test_wilson_confidence_interval_rejects_nonpositive_total() -> None:
    with pytest.raises(ValueError):
        wilson_confidence_interval(successes=0, total=0)


def test_add_age_group_assigns_expected_cohorts() -> None:
    df = pd.DataFrame({"age": [22, 35, 45, 55, 68]})
    groups = list(add_age_group(df))
    assert groups == ["18-29", "30-39", "40-49", "50-59", "60+"]


def test_categorical_chi_square_detects_strong_association() -> None:
    df = pd.DataFrame(
        {
            "segment": ["A"] * 100 + ["B"] * 100,
            "target": [1] * 80 + [0] * 20 + [1] * 10 + [0] * 90,
        }
    )
    result = categorical_chi_square_test(df, "segment")
    assert result["p_value"] < 1e-10
    assert result["cramers_v"] > 0.6


def test_numeric_mann_whitney_positive_rank_biserial() -> None:
    df = pd.DataFrame(
        {
            "score": [10, 12, 14, 16, 18, 1, 2, 3, 4, 5],
            "target": [1, 1, 1, 1, 1, 0, 0, 0, 0, 0],
        }
    )
    result = numeric_mann_whitney_test(df, "score")
    assert result["p_value"] < 0.05
    assert result["rank_biserial"] == 1.0


def test_subgroup_subscription_summary_computes_lift() -> None:
    df = pd.DataFrame(
        {
            "grp": ["high"] * 50 + ["low"] * 50,
            "target": [1] * 20 + [0] * 30 + [1] * 5 + [0] * 45,
        }
    )
    summary = subgroup_subscription_summary(df, "grp")
    assert summary[0]["group"] == "high"
    assert summary[0]["rate"] == pytest.approx(0.40)
    assert summary[0]["lift_vs_overall"] == pytest.approx(1.6)
