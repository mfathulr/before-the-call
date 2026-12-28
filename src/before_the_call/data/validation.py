"""Schema validation and data quality profiling for bank-full.csv."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import duckdb
import pandas as pd
from pandera.pandas import Check, Column, DataFrameSchema

from before_the_call.config import load_all_configs, resolve_project_path

ALLOWED_MONTHS = [
    "jan", "feb", "mar", "apr", "may", "jun",
    "jul", "aug", "sep", "oct", "nov", "dec",
]


def build_raw_schema() -> DataFrameSchema:
    """Build the Pandera schema for the raw UCI Bank Marketing bank-full.csv dataset."""
    return DataFrameSchema(
        {
            "age": Column(int, checks=[Check.ge(18), Check.le(120)], nullable=False),
            "job": Column(str, nullable=False),
            "marital": Column(
                str,
                checks=Check.isin(["married", "divorced", "single"]),
                nullable=False,
            ),
            "education": Column(
                str,
                checks=Check.isin(["primary", "secondary", "tertiary", "unknown"]),
                nullable=False,
            ),
            "default": Column(str, checks=Check.isin(["yes", "no"]), nullable=False),
            "balance": Column(int, nullable=False),
            "housing": Column(str, checks=Check.isin(["yes", "no"]), nullable=False),
            "loan": Column(str, checks=Check.isin(["yes", "no"]), nullable=False),
            "contact": Column(
                str,
                checks=Check.isin(["cellular", "telephone", "unknown"]),
                nullable=False,
            ),
            "day": Column(int, checks=[Check.ge(1), Check.le(31)], nullable=False),
            "month": Column(str, checks=Check.isin(ALLOWED_MONTHS), nullable=False),
            "duration": Column(int, checks=Check.ge(0), nullable=False),
            "campaign": Column(int, checks=Check.ge(1), nullable=False),
            "pdays": Column(int, checks=Check.ge(-1), nullable=False),
            "previous": Column(int, checks=Check.ge(0), nullable=False),
            "poutcome": Column(
                str,
                checks=Check.isin(["failure", "other", "success", "unknown"]),
                nullable=False,
            ),
            "y": Column(str, checks=Check.isin(["yes", "no"]), nullable=False),
        },
        strict=True,
        coerce=False,
    )


def load_raw_bank_data(csv_path: Path | None = None) -> pd.DataFrame:
    """Load bank-full.csv with its semicolon delimiter."""
    configs = load_all_configs()
    path = (
        csv_path
        if csv_path is not None
        else resolve_project_path(configs["project"]["paths"]["raw_data"])
    )
    delimiter = configs["data"]["dataset"]["delimiter"]
    return pd.read_csv(path, sep=delimiter)


def validate_raw_bank_data(df: pd.DataFrame) -> pd.DataFrame:
    """Validate raw DataFrame against the Pandera contract."""
    schema = build_raw_schema()
    return schema.validate(df, lazy=True)


def add_synthetic_row_id_and_target(df: pd.DataFrame) -> pd.DataFrame:
    """Attach deterministic synthetic_row_id and binary target column (1/0)."""
    enriched = df.copy()
    width = max(5, len(str(len(enriched))))
    enriched.insert(
        0,
        "synthetic_row_id",
        [f"ROW-{idx:0{width}d}" for idx in range(1, len(enriched) + 1)],
    )
    enriched["target"] = (enriched["y"] == "yes").astype(int)
    return enriched


def profile_data_quality(df: pd.DataFrame) -> dict[str, Any]:
    """Compute factual data quality metrics using both Pandas and DuckDB SQL."""
    n_rows, n_cols = df.shape
    missing_by_col = {col: int(cnt) for col, cnt in df.isna().sum().items()}
    exact_duplicates = int(df.duplicated().sum())

    # Unknown category profiling (compatible with Pandas 2 object and Pandas 3 str dtypes)
    categorical_cols = [
        col
        for col in df.columns
        if pd.api.types.is_string_dtype(df[col]) or pd.api.types.is_object_dtype(df[col])
    ]
    unknown_profile: dict[str, dict[str, float | int]] = {}
    for col in categorical_cols:
        unknown_count = int((df[col] == "unknown").sum())
        if unknown_count > 0:
            unknown_profile[col] = {
                "count": unknown_count,
                "rate": round(unknown_count / n_rows, 6),
            }

    # Target distribution via DuckDB SQL to verify SQL parity
    con = duckdb.connect(database=":memory:")
    con.register("bank_raw", df)
    target_rows = con.execute(
        """
        SELECT
            y,
            COUNT(*) AS row_count,
            ROUND(COUNT(*) * 1.0 / (SELECT COUNT(*) FROM bank_raw), 6) AS share
        FROM bank_raw
        GROUP BY y
        ORDER BY y
        """
    ).fetchall()
    con.close()

    target_distribution = {
        label: {"count": int(count), "rate": float(share)}
        for label, count, share in target_rows
    }

    pdays_sentinel_count = int((df["pdays"] == -1).sum())
    numeric_cols = [col for col in df.columns if pd.api.types.is_numeric_dtype(df[col])]
    numeric_summary: dict[str, dict[str, float]] = {}
    for col in numeric_cols:
        series = df[col]
        numeric_summary[col] = {
            "min": float(series.min()),
            "p25": float(series.quantile(0.25)),
            "median": float(series.median()),
            "mean": round(float(series.mean()), 4),
            "p75": float(series.quantile(0.75)),
            "max": float(series.max()),
        }

    return {
        "row_count": int(n_rows),
        "column_count": int(n_cols),
        "exact_duplicate_rows": exact_duplicates,
        "total_missing_cells": int(sum(missing_by_col.values())),
        "missing_by_column": missing_by_col,
        "unknown_categories": unknown_profile,
        "target_distribution": target_distribution,
        "pdays_sentinel_minus_one": {
            "count": pdays_sentinel_count,
            "rate": round(pdays_sentinel_count / n_rows, 6),
        },
        "numeric_summary": numeric_summary,
    }


def export_validated_artifacts(
    validated_df: pd.DataFrame,
    quality_summary: dict[str, Any],
) -> dict[str, str]:
    """Save validated Parquet, local DuckDB table, and JSON quality summary."""
    configs = load_all_configs()
    interim_dir = resolve_project_path(configs["project"]["paths"]["interim_dir"])
    reports_dir = (
        resolve_project_path(configs["project"]["paths"]["reports_dir"]) / "data_quality"
    )
    interim_dir.mkdir(parents=True, exist_ok=True)
    reports_dir.mkdir(parents=True, exist_ok=True)

    enriched = add_synthetic_row_id_and_target(validated_df)

    parquet_path = interim_dir / "bank_full_validated.parquet"
    enriched.to_parquet(parquet_path, index=False)

    duckdb_path = interim_dir / "bank_marketing.duckdb"
    con = duckdb.connect(str(duckdb_path))
    con.register("enriched_df", enriched)
    con.execute("CREATE OR REPLACE TABLE bank_full AS SELECT * FROM enriched_df")
    con.close()

    summary_path = reports_dir / "data_quality_summary.json"
    summary_path.write_text(json.dumps(quality_summary, indent=2), encoding="utf-8")

    return {
        "parquet": str(parquet_path),
        "duckdb": str(duckdb_path),
        "summary_json": str(summary_path),
    }
