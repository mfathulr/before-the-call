"""CLI runner for exploratory and statistical analysis summary generation."""

from __future__ import annotations

import pandas as pd

from before_the_call.config import load_all_configs, resolve_project_path
from before_the_call.evaluation.statistics import (
    run_statistical_profile,
    save_statistical_profile,
)


def main() -> None:
    """Compute statistical findings from validated interim data and export JSON."""
    configs = load_all_configs()
    parquet_path = (
        resolve_project_path(configs["project"]["paths"]["interim_dir"])
        / "bank_full_validated.parquet"
    )
    confidence = float(configs["evaluation"]["evaluation"]["confidence_level"])

    df = pd.read_parquet(parquet_path)
    profile = run_statistical_profile(df, confidence=confidence)
    out_path = save_statistical_profile(profile)

    overall = profile["overall"]
    print(f"Saved statistical findings to: {out_path}")
    print(
        f"Overall rate: {overall['subscription_rate']:.4%} "
        f"(95% CI: {overall['ci_low']:.4%} to {overall['ci_high']:.4%})"
    )
    print("Top 5 categorical associations (Cramer's V):")
    for item in profile["categorical_tests"][:5]:
        print(f"  - {item['feature']}: V={item['cramers_v']:.4f}, p={item['p_value']:.2e}")


if __name__ == "__main__":
    main()
