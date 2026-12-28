"""Unit tests for Phase 01 data schema validation and quality profiling."""

from __future__ import annotations

import pandas as pd
import pandera.errors
import pytest

from before_the_call.config import load_all_configs, resolve_project_path
from before_the_call.data.validation import (
    add_synthetic_row_id_and_target,
    load_raw_bank_data,
    profile_data_quality,
    validate_raw_bank_data,
)


def _sample_valid_df() -> pd.DataFrame:
    return pd.DataFrame(
        [
            {
                "age": 35,
                "job": "management",
                "marital": "married",
                "education": "tertiary",
                "default": "no",
                "balance": 1500,
                "housing": "yes",
                "loan": "no",
                "contact": "cellular",
                "day": 15,
                "month": "may",
                "duration": 180,
                "campaign": 2,
                "pdays": -1,
                "previous": 0,
                "poutcome": "unknown",
                "y": "no",
            },
            {
                "age": 42,
                "job": "technician",
                "marital": "single",
                "education": "unknown",
                "default": "no",
                "balance": 3200,
                "housing": "no",
                "loan": "no",
                "contact": "cellular",
                "day": 20,
                "month": "aug",
                "duration": 420,
                "campaign": 1,
                "pdays": 90,
                "previous": 2,
                "poutcome": "success",
                "y": "yes",
            },
        ]
    )


def test_validate_raw_bank_data_accepts_valid_sample() -> None:
    df = _sample_valid_df()
    validated = validate_raw_bank_data(df)
    assert len(validated) == 2


def test_validate_raw_bank_data_rejects_invalid_target() -> None:
    df = _sample_valid_df()
    df.loc[0, "y"] = "maybe"
    with pytest.raises(pandera.errors.SchemaErrors):
        validate_raw_bank_data(df)


def test_validate_raw_bank_data_rejects_out_of_range_day() -> None:
    df = _sample_valid_df()
    df.loc[0, "day"] = 35
    with pytest.raises(pandera.errors.SchemaErrors):
        validate_raw_bank_data(df)


def test_add_synthetic_row_id_and_target() -> None:
    enriched = add_synthetic_row_id_and_target(_sample_valid_df())
    assert list(enriched["synthetic_row_id"]) == ["ROW-00001", "ROW-00002"]
    assert list(enriched["target"]) == [0, 1]


def test_profile_data_quality_counts_unknowns_and_sentinel() -> None:
    summary = profile_data_quality(_sample_valid_df())
    assert summary["row_count"] == 2
    assert summary["column_count"] == 17
    assert summary["total_missing_cells"] == 0
    assert summary["pdays_sentinel_minus_one"]["count"] == 1
    assert summary["unknown_categories"]["education"]["count"] == 1
    assert summary["target_distribution"]["yes"]["count"] == 1
    assert summary["target_distribution"]["no"]["count"] == 1


def test_real_dataset_matches_expected_contract() -> None:
    configs = load_all_configs()
    raw_path = resolve_project_path(configs["project"]["paths"]["raw_data"])
    if not raw_path.exists():
        pytest.skip("Raw bank-full.csv not yet downloaded locally.")

    raw_df = load_raw_bank_data(raw_path)
    validated = validate_raw_bank_data(raw_df)
    assert validated.shape == (
        configs["data"]["dataset"]["expected_rows"],
        configs["data"]["dataset"]["expected_columns"],
    )
