"""Unit tests for SHAP aggregation, permutation importance, and subgroup fairness."""

from __future__ import annotations

import numpy as np
import pandas as pd

from src.explainability.fairness import evaluate_subgroup_fairness
from src.explainability.interpretability import (
    aggregate_shap_by_group,
    map_encoded_feature_to_group,
)


def test_map_encoded_feature_to_group_handles_engineered_and_onehot() -> None:
    assert map_encoded_feature_to_group("cat__job_retired") == "job"
    assert map_encoded_feature_to_group("num__balance_signed_log") == "balance"
    assert map_encoded_feature_to_group("num__was_previously_contacted") == "pdays_history"
    assert map_encoded_feature_to_group("cat__age_group_60+") == "age"
    assert map_encoded_feature_to_group("num__day_sin") == "day"


def test_aggregate_shap_preserves_row_sum_additivity() -> None:
    shap_vals = np.array([[0.10, -0.05, 0.20, 0.05], [-0.20, 0.10, 0.02, -0.02]])
    names = ["num__age", "cat__age_group_60+", "num__balance", "num__balance_signed_log"]
    grouped = aggregate_shap_by_group(shap_vals, names)

    assert set(grouped.columns) == {"age", "balance"}
    np.testing.assert_allclose(grouped.sum(axis=1).to_numpy(), shap_vals.sum(axis=1))


def test_evaluate_subgroup_fairness_computes_disparity_metrics() -> None:
    df = pd.DataFrame(
        {
            "age": [25] * 40 + [45] * 40,
            "job": ["student"] * 40 + ["blue-collar"] * 40,
            "education": ["tertiary"] * 40 + ["primary"] * 40,
            "marital": ["single"] * 40 + ["married"] * 40,
            "target": [1] * 20 + [0] * 20 + [1] * 10 + [0] * 30,
        }
    )
    probs = np.array([0.7] * 20 + [0.1] * 20 + [0.6] * 5 + [0.2] * 5 + [0.1] * 30)
    report = evaluate_subgroup_fairness(df, probs, threshold=0.5, subgroup_cols=["age_group"])

    age_rep = report["age_group"]
    assert len(age_rep["groups"]) == 2
    assert age_rep["disparity_summary"]["tpr_gap"] == 0.5
    assert age_rep["disparity_summary"]["selection_rate_gap"] > 0.3
