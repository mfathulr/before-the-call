"""Statistical hypothesis tests, confidence intervals, and subgroup summaries."""

from __future__ import annotations

import json
import math
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats
from statsmodels.stats.proportion import proportion_confint

from before_the_call.config import load_all_configs, resolve_project_path


def add_age_group(df: pd.DataFrame, age_col: str = "age") -> pd.Series:
    """Bin customer ages into standard analytical cohorts."""
    bins = [17, 29, 39, 49, 59, 120]
    labels = ["18-29", "30-39", "40-49", "50-59", "60+"]
    return pd.cut(df[age_col], bins=bins, labels=labels, right=True).astype(str)


def wilson_confidence_interval(
    successes: int,
    total: int,
    confidence: float = 0.95,
) -> tuple[float, float]:
    """Compute Wilson score confidence interval for a binomial proportion."""
    if total <= 0:
        raise ValueError("total must be positive.")
    alpha = 1.0 - confidence
    low, high = proportion_confint(successes, total, alpha=alpha, method="wilson")
    return (float(low), float(high))


def subgroup_subscription_summary(
    df: pd.DataFrame,
    group_col: str,
    target_col: str = "target",
    confidence: float = 0.95,
) -> list[dict[str, Any]]:
    """Compute subscription rate, Wilson CI, and lift vs overall for each subgroup."""
    overall_rate = float(df[target_col].mean())
    grouped = (
        df.groupby(group_col, observed=False)[target_col]
        .agg(["count", "sum", "mean"])
        .reset_index()
        .sort_values("mean", ascending=False)
    )

    records: list[dict[str, Any]] = []
    for _, row in grouped.iterrows():
        n = int(row["count"])
        k = int(row["sum"])
        rate = float(row["mean"])
        ci_low, ci_high = wilson_confidence_interval(k, n, confidence=confidence)
        lift = rate / overall_rate if overall_rate > 0 else 0.0
        records.append(
            {
                "group": str(row[group_col]),
                "count": n,
                "subscriptions": k,
                "rate": round(rate, 6),
                "ci_low": round(ci_low, 6),
                "ci_high": round(ci_high, 6),
                "lift_vs_overall": round(lift, 4),
            }
        )
    return records


def categorical_chi_square_test(
    df: pd.DataFrame,
    col: str,
    target_col: str = "target",
) -> dict[str, Any]:
    """Run Pearson chi-square test of independence and compute Cramer's V."""
    contingency = pd.crosstab(df[col], df[target_col])
    chi2, p_value, dof, _ = stats.chi2_contingency(contingency)
    n = int(contingency.to_numpy().sum())
    min_dim = min(contingency.shape) - 1
    cramers_v = math.sqrt(chi2 / (n * min_dim)) if n > 0 and min_dim > 0 else 0.0

    return {
        "feature": col,
        "categories": int(contingency.shape[0]),
        "chi2_statistic": round(float(chi2), 4),
        "dof": int(dof),
        "p_value": float(p_value),
        "cramers_v": round(float(cramers_v), 4),
    }


def numeric_mann_whitney_test(
    df: pd.DataFrame,
    col: str,
    target_col: str = "target",
) -> dict[str, Any]:
    """Run two-sided Mann-Whitney U test and compute rank-biserial correlation."""
    pos = df.loc[df[target_col] == 1, col].dropna().to_numpy(dtype=float)
    neg = df.loc[df[target_col] == 0, col].dropna().to_numpy(dtype=float)

    u_stat, p_value = stats.mannwhitneyu(pos, neg, alternative="two-sided")
    n1, n0 = len(pos), len(neg)
    # Rank-biserial correlation: r = 2*U / (n1*n0) - 1
    rank_biserial = (2.0 * float(u_stat) / (n1 * n0) - 1.0) if (n1 > 0 and n0 > 0) else 0.0

    return {
        "feature": col,
        "n_yes": int(n1),
        "n_no": int(n0),
        "median_yes": round(float(np.median(pos)), 4),
        "median_no": round(float(np.median(neg)), 4),
        "mean_yes": round(float(np.mean(pos)), 4),
        "mean_no": round(float(np.mean(neg)), 4),
        "u_statistic": round(float(u_stat), 2),
        "p_value": float(p_value),
        "rank_biserial": round(float(rank_biserial), 4),
    }


def run_statistical_profile(df: pd.DataFrame, confidence: float = 0.95) -> dict[str, Any]:
    """Generate complete statistical summary for pre-campaign and pre-contact features."""
    enriched = df.copy()
    enriched["age_group"] = add_age_group(enriched)
    enriched["was_previously_contacted"] = np.where(enriched["pdays"] == -1, "no", "yes")

    n_total = int(len(enriched))
    n_yes = int(enriched["target"].sum())
    overall_low, overall_high = wilson_confidence_interval(n_yes, n_total, confidence=confidence)

    strict_cat = [
        "job", "marital", "education", "default", "housing", "loan",
        "poutcome", "age_group", "was_previously_contacted",
    ]
    conditional_cat = ["contact", "month"]
    all_cat = strict_cat + conditional_cat

    chi_square_results = [categorical_chi_square_test(enriched, col) for col in all_cat]
    chi_square_results.sort(key=lambda item: item["cramers_v"], reverse=True)

    numeric_results = [
        numeric_mann_whitney_test(enriched, col)
        for col in ["age", "balance", "previous", "day"]
    ]
    # Also evaluate pdays strictly among previously contacted customers (pdays > -1)
    prev_contacted = enriched[enriched["pdays"] > -1]
    pdays_contacted_test = numeric_mann_whitney_test(prev_contacted, "pdays")
    pdays_contacted_test["feature"] = "pdays (previously contacted only)"
    numeric_results.append(pdays_contacted_test)
    numeric_results.sort(key=lambda item: abs(item["rank_biserial"]), reverse=True)

    subgroup_cols = [
        "age_group", "job", "education", "marital",
        "housing", "loan", "poutcome", "contact", "month",
    ]
    subgroups = {
        col: subgroup_subscription_summary(enriched, col, confidence=confidence)
        for col in subgroup_cols
    }

    return {
        "overall": {
            "total_observations": n_total,
            "subscriptions": n_yes,
            "subscription_rate": round(n_yes / n_total, 6),
            "confidence_level": confidence,
            "ci_low": round(overall_low, 6),
            "ci_high": round(overall_high, 6),
        },
        "categorical_tests": chi_square_results,
        "numeric_tests": numeric_results,
        "subgroup_summaries": subgroups,
    }


def save_statistical_profile(profile: dict[str, Any]) -> str:
    """Persist statistical findings JSON under reports/statistical_analysis/."""
    configs = load_all_configs()
    out_path = (
        resolve_project_path(configs["project"]["paths"]["reports_dir"])
        / "statistical_analysis"
        / "statistical_findings.json"
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(profile, indent=2), encoding="utf-8")
    return str(out_path)
