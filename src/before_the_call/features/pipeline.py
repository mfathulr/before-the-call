"""Stratified data splitting and sklearn preprocessing pipeline builders."""

from __future__ import annotations

from dataclasses import dataclass

import pandas as pd
from sklearn.compose import ColumnTransformer, make_column_selector
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from before_the_call.config import load_all_configs
from before_the_call.features.policy import get_experiment_columns
from before_the_call.features.transformers import BankFeatureEngineer


@dataclass(frozen=True)
class StratifiedSplits:
    """Container for deterministic 70/15/15 train, validation, and test partitions."""

    train: pd.DataFrame
    validation: pd.DataFrame
    test: pd.DataFrame


def make_stratified_splits(
    df: pd.DataFrame,
    target_col: str = "target",
    seed: int | None = None,
) -> StratifiedSplits:
    """Split dataset into stratified train (70%), validation (15%), and test (15%)."""
    from sklearn.model_selection import train_test_split

    split_cfg = load_all_configs()["data"]["split"]
    random_seed = int(seed if seed is not None else split_cfg["random_seed"])
    train_size = float(split_cfg["train_size"])
    val_size = float(split_cfg["validation_size"])
    test_size = float(split_cfg["test_size"])

    train_df, temp_df = train_test_split(
        df,
        train_size=train_size,
        stratify=df[target_col],
        random_state=random_seed,
    )

    val_ratio_within_temp = val_size / (val_size + test_size)
    val_df, test_df = train_test_split(
        temp_df,
        train_size=val_ratio_within_temp,
        stratify=temp_df[target_col],
        random_state=random_seed,
    )

    return StratifiedSplits(
        train=train_df.reset_index(drop=True),
        validation=val_df.reset_index(drop=True),
        test=test_df.reset_index(drop=True),
    )


def build_preprocessor(
    experiment_name: str = "experiment_a",
    scale_numeric: bool = True,
) -> Pipeline:
    """Build a leakage-safe sklearn preprocessing pipeline for the requested experiment."""
    exp_cfg = load_all_configs()["features"]["experiments"][experiment_name]
    allow_leakage_demo = bool(exp_cfg.get("include_leakage_demo", False))

    numeric_transformer = StandardScaler() if scale_numeric else "passthrough"
    categorical_transformer = OneHotEncoder(
        handle_unknown="ignore",
        sparse_output=False,
    )

    column_transformer = ColumnTransformer(
        transformers=[
            (
                "num",
                numeric_transformer,
                make_column_selector(dtype_include=["number"]),
            ),
            (
                "cat",
                categorical_transformer,
                make_column_selector(dtype_exclude=["number"]),
            ),
        ],
        remainder="drop",
        verbose_feature_names_out=True,
    )

    return Pipeline(
        steps=[
            ("engineer", BankFeatureEngineer(allow_leakage_demo=allow_leakage_demo)),
            ("encode", column_transformer),
        ]
    )


def select_feature_matrix(
    df: pd.DataFrame,
    experiment_name: str = "experiment_a",
) -> pd.DataFrame:
    """Slice only the permitted input columns for an experiment track."""
    cols = get_experiment_columns(experiment_name)
    return df[cols].copy()
