"""Scikit-learn compatible feature engineering transformers."""

from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin

from before_the_call.evaluation.statistics import add_age_group
from before_the_call.features.policy import assert_no_leakage


class BankFeatureEngineer(BaseEstimator, TransformerMixin):
    """Domain-aware, leakage-safe feature transformer for bank-full.csv."""

    def __init__(self, allow_leakage_demo: bool = False) -> None:
        self.allow_leakage_demo = allow_leakage_demo

    def fit(self, X: pd.DataFrame, y: pd.Series | None = None) -> BankFeatureEngineer:
        """Validate input columns against leakage policy during fit."""
        assert_no_leakage(X.columns, allow_diagnostic=self.allow_leakage_demo)
        self.input_columns_ = list(X.columns)
        return self

    def transform(self, X: pd.DataFrame) -> pd.DataFrame:
        """Create engineered numeric and categorical features without target leakage."""
        assert_no_leakage(X.columns, allow_diagnostic=self.allow_leakage_demo)
        df = X.copy()

        # Nonlinear age band to capture U-shaped subscription propensity
        if "age" in df.columns:
            df["age_group"] = add_age_group(df, age_col="age")

        # Handle skewed balance with negative overdraft values via signed log1p
        if "balance" in df.columns:
            bal = df["balance"].astype(float)
            df["balance_signed_log"] = np.sign(bal) * np.log1p(np.abs(bal))
            df["has_negative_balance"] = (bal < 0).astype(int)

        # Separate pdays = -1 sentinel from actual recency duration
        if "pdays" in df.columns:
            pdays = df["pdays"].astype(float)
            df["was_previously_contacted"] = (pdays != -1).astype(int)
            df["pdays_log1p"] = np.where(pdays == -1, 0.0, np.log1p(np.maximum(pdays, 0.0)))
            df = df.drop(columns=["pdays"])

        # Compress extreme right tail of previous contact count
        if "previous" in df.columns:
            prev = df["previous"].astype(float)
            df["previous_log1p"] = np.log1p(np.maximum(prev, 0.0))

        # Cyclical day-of-month encoding when conditional pre-contact features are used
        if "day" in df.columns:
            day_angle = 2.0 * np.pi * df["day"].astype(float) / 31.0
            df["day_sin"] = np.sin(day_angle)
            df["day_cos"] = np.cos(day_angle)

        return df
