"""CLI runner for Phase 01: Data Acquisition & Quality."""

from __future__ import annotations

import json

from before_the_call.data.acquisition import download_bank_marketing
from before_the_call.data.validation import (
    export_validated_artifacts,
    load_raw_bank_data,
    profile_data_quality,
    validate_raw_bank_data,
)


def main() -> None:
    """Execute Phase 01 end-to-end: download, validate, profile, and export."""
    manifest = download_bank_marketing(force=False)
    raw_df = load_raw_bank_data()
    validated_df = validate_raw_bank_data(raw_df)
    summary = profile_data_quality(validated_df)
    outputs = export_validated_artifacts(validated_df, summary)

    print("Phase 01 completed successfully.")
    print(json.dumps({"manifest": manifest, "outputs": outputs}, indent=2))
    print(
        f"Rows: {summary['row_count']} | Columns: {summary['column_count']} | "
        f"Duplicates: {summary['exact_duplicate_rows']} | "
        f"Missing cells: {summary['total_missing_cells']} | "
        f"Positive rate: {summary['target_distribution']['yes']['rate']:.4%}"
    )


if __name__ == "__main__":
    main()
