"""Automated unit tests for data leakage prevention, feature engineering, and splitting."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from before_the_call.features.pipeline import (
    build_preprocessor,
    make_stratified_splits,
    select_feature_matrix,
)
from before_the_call.features.policy import assert_no_leakage, get_experiment_columns
from before_the_call.features.transformers import BankFeatureEngineer


def _mini_dataset(n: int = 120) -> pd.DataFrame:
    rng = np.random.default_rng(42)
    targets = np.array([1] * (n // 6) + [0] * (n - n // 6))
    rng.shuffle(targets)
    return pd.DataFrame(
        {
            "synthetic_row_id": [f"ROW-{i:05d}" for i in range(1, n + 1)],
            "age": rng.integers(20, 75, size=n),
            "job": rng.choice(["management", "blue-collar", "retired", "student"], size=n),
            "marital": rng.choice(["married", "single", "divorced"], size=n),
            "education": rng.choice(["primary", "secondary", "tertiary", "unknown"], size=n),
            "default": rng.choice(["no", "yes"], size=n, p=[0.95, 0.05]),
            "balance": rng.integers(-500, 10000, size=n),
            "housing": rng.choice(["yes", "no"], size=n),
            "loan": rng.choice(["yes", "no"], size=n),
            "contact": rng.choice(["cellular", "telephone", "unknown"], size=n),
            "day": rng.integers(1, 31, size=n),
            "month": rng.choice(["may", "aug", "oct", "mar"], size=n),
            "duration": rng.integers(10, 800, size=n),
            "campaign": rng.integers(1, 6, size=n),
            "pdays": rng.choice([-1, -1, -1, 90, 180], size=n),
            "previous": rng.choice([0, 0, 0, 1, 3], size=n),
            "poutcome": rng.choice(["unknown", "failure", "success"], size=n),
            "target": targets,
        }
    )


def test_experiment_a_and_b_never_include_leakage_columns() -> None:
    cols_a = get_experiment_columns("experiment_a")
    cols_b = get_experiment_columns("experiment_b")
    assert "duration" not in cols_a and "campaign" not in cols_a
    assert "duration" not in cols_b and "campaign" not in cols_b
    assert len(cols_a) == 11
    assert len(cols_b) == 14


def test_assert_no_leakage_blocks_duration_and_campaign() -> None:
    with pytest.raises(ValueError, match="duration"):
        assert_no_leakage(["age", "balance", "duration"])
    with pytest.raises(ValueError, match="campaign"):
        assert_no_leakage(["age", "balance", "campaign"])


def test_feature_engineer_rejects_leakage_by_default() -> None:
    df = _mini_dataset(20)
    eng = BankFeatureEngineer(allow_leakage_demo=False)
    with pytest.raises(ValueError, match="duration"):
        eng.fit(df[["age", "balance", "duration"]])


def test_feature_engineer_handles_pdays_sentinel_and_negative_balance() -> None:
    df = _mini_dataset(30)
    df.loc[0, "pdays"] = -1
    df.loc[0, "balance"] = -250
    df.loc[1, "pdays"] = 120
    df.loc[1, "balance"] = 2500

    X = select_feature_matrix(df, "experiment_a")
    eng = BankFeatureEngineer()
    transformed = eng.fit_transform(X)

    assert "pdays" not in transformed.columns
    assert transformed.loc[0, "was_previously_contacted"] == 0
    assert transformed.loc[1, "was_previously_contacted"] == 1
    assert transformed.loc[0, "pdays_log1p"] == 0.0
    assert transformed.loc[1, "pdays_log1p"] > 0.0
    assert transformed.loc[0, "has_negative_balance"] == 1
    assert transformed.loc[0, "balance_signed_log"] < 0.0
    assert "age_group" in transformed.columns


def test_stratified_splits_are_disjoint_and_preserve_ratios() -> None:
    df = _mini_dataset(200)
    splits = make_stratified_splits(df, seed=42)

    assert len(splits.train) == 140
    assert len(splits.validation) == 30
    assert len(splits.test) == 30

    train_ids = set(splits.train["synthetic_row_id"])
    val_ids = set(splits.validation["synthetic_row_id"])
    test_ids = set(splits.test["synthetic_row_id"])
    assert train_ids.isdisjoint(val_ids)
    assert train_ids.isdisjoint(test_ids)
    assert val_ids.isdisjoint(test_ids)

    overall_rate = df["target"].mean()
    assert abs(splits.train["target"].mean() - overall_rate) < 0.03
    assert abs(splits.validation["target"].mean() - overall_rate) < 0.05
    assert abs(splits.test["target"].mean() - overall_rate) < 0.05


def test_preprocessor_handles_unseen_categories_without_nans() -> None:
    df = _mini_dataset(100)
    splits = make_stratified_splits(df, seed=42)
    X_train = select_feature_matrix(splits.train, "experiment_b")
    X_val = select_feature_matrix(splits.validation, "experiment_b")
    X_val.loc[0, "job"] = "brand_new_unseen_job"

    pipe = build_preprocessor("experiment_b", scale_numeric=True)
    Xt_train = pipe.fit_transform(X_train)
    Xt_val = pipe.transform(X_val)

    assert Xt_train.shape[1] == Xt_val.shape[1]
    assert not np.isnan(Xt_train).any()
    assert not np.isnan(Xt_val).any()
