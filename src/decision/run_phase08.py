"""CLI runner for Stage 8: Decision Optimization & Application Data Contract export."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

import pandas as pd

from src.config import load_all_configs, resolve_project_path
from src.decision.engine import (
    compare_targeting_strategies,
    economic_sensitivity_grid,
    sweep_capacities,
    sweep_thresholds,
)
from src.evaluation.statistics import add_age_group


def run_decision_analysis_and_export() -> dict[str, Any]:
    """Run decision simulations and generate the Python -> API/UI analytical data contract."""
    all_cfg = load_all_configs()
    sim_cfg = all_cfg["evaluation"]["simulation_defaults"]
    cost = float(sim_cfg["cost_per_call"])
    value = float(sim_cfg["net_value_per_subscription"])
    max_cap = int(sim_cfg["max_capacity"])
    default_t = float(sim_cfg["default_threshold"])
    seed = int(all_cfg["data"]["split"]["random_seed"])

    preds_dir = resolve_project_path("artifacts/predictions")
    expl_dir = resolve_project_path("artifacts/explanations")
    metrics_dir = resolve_project_path("artifacts/metrics")
    app_dir = resolve_project_path(all_cfg["project"]["paths"]["application_artifacts_dir"])
    app_dir.mkdir(parents=True, exist_ok=True)

    decision_experiments: dict[str, Any] = {}

    for exp in ["experiment_a", "experiment_b"]:
        scored = pd.read_parquet(preds_dir / f"test_predictions_{exp}.parquet")
        local_shap = pd.read_parquet(expl_dir / f"local_shap_{exp}.parquet")

        probs = scored["prob_calibrated"].to_numpy(dtype=float)
        y_true = scored["target"].to_numpy(dtype=int)

        strategies = compare_targeting_strategies(
            scored,
            cost_per_call=cost,
            net_value_per_sub=value,
            threshold=default_t,
            max_capacity=max_cap,
            seed=seed,
        )
        t_curve = sweep_thresholds(
            probs, cost_per_call=cost, net_value_per_sub=value, y_true=y_true
        )
        c_curve = sweep_capacities(
            probs, cost_per_call=cost, net_value_per_sub=value, y_true=y_true
        )
        sens_grid = economic_sensitivity_grid(probs, max_capacity=max_cap, y_true=y_true)

        # Find best expected net value along threshold curve
        best_t_point = max(t_curve, key=lambda item: item["expected"]["net_value"])

        decision_experiments[exp] = {
            "defaults": {
                "cost_per_call": cost,
                "net_value_per_subscription": value,
                "max_capacity": max_cap,
                "default_threshold": default_t,
                "optimal_expected_value_threshold": best_t_point["threshold"],
                "optimal_expected_net_value": best_t_point["expected"]["net_value"],
            },
            "strategy_comparison": strategies,
            "threshold_curve": t_curve,
            "capacity_curve": c_curve,
            "sensitivity_grid": sens_grid,
        }

        # Build compact application customer table (Parquet) for Backend API (Render)
        merged = scored.merge(local_shap, on="synthetic_row_id", how="left")
        merged["age_group"] = add_age_group(merged)
        keep_cols = [
            "synthetic_row_id",
            "age",
            "age_group",
            "job",
            "marital",
            "education",
            "balance",
            "housing",
            "loan",
            "contact",
            "day",
            "month",
            "pdays",
            "previous",
            "poutcome",
            "target",
            "prob_raw",
            "prob_calibrated",
            "priority_rank",
            "top_drivers",
        ]
        # Serialize top_drivers to JSON string inside Parquet for lightweight cross-version loading
        app_df = merged[keep_cols].copy()
        app_df["top_drivers_json"] = app_df["top_drivers"].apply(
            lambda x: json.dumps(list(x) if hasattr(x, "__iter__") else [])
        )
        app_df = app_df.drop(columns=["top_drivers"])
        app_df.to_parquet(app_dir / f"scored_customers_{exp}.parquet", index=False)

    decision_payload = {
        "caveat": (
            "Expected net value reflects predictive targeting under illustrative economic "
            "assumptions, not realized historical profit or causal incremental uplift."
        ),
        "currency": sim_cfg["currency"],
        "experiments": decision_experiments,
    }
    (metrics_dir / "decision_analysis.json").write_text(
        json.dumps(decision_payload, indent=2), encoding="utf-8"
    )

    # Export application data contract manifest
    manifest = {
        "project": "before-the-call",
        "version": all_cfg["project"]["project"]["version"],
        "dataset": all_cfg["data"]["dataset"]["variant"],
        "license": all_cfg["data"]["dataset"]["license"],
        "split": "test",
        "default_experiment": "experiment_b",
        "available_experiments": ["experiment_a", "experiment_b"],
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "files": {
            "model_benchmark": "artifacts/metrics/model_benchmark.json",
            "optuna_summary": "artifacts/metrics/optuna_summary.json",
            "reliability_evaluation": "artifacts/metrics/reliability_evaluation.json",
            "fairness_assessment": "artifacts/metrics/fairness_assessment.json",
            "decision_analysis": "artifacts/metrics/decision_analysis.json",
            "global_explainability": "artifacts/explanations/global_explainability.json",
            "scored_customers_experiment_a": (
                "artifacts/application/scored_customers_experiment_a.parquet"
            ),
            "scored_customers_experiment_b": (
                "artifacts/application/scored_customers_experiment_b.parquet"
            ),
        },
    }
    (app_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return decision_payload


def main() -> None:
    """Execute Stage 8 decision analysis and export analytical data contracts."""
    payload = run_decision_analysis_and_export()
    print(
        "Stage 8 decision optimization completed "
        "(illustrative defaults: EUR 5/call, EUR 100/sub, K=1000):"
    )
    for exp in ["experiment_a", "experiment_b"]:
        strat = payload["experiments"][exp]["strategy_comparison"]
        print(f"  [{exp}]")
        for key, item in strat.items():
            exp_nv = item["expected"]["net_value"]
            real_nv = item["realized_holdout"]["net_value"]
            print(
                f"    - {key:16s} | calls={item['targeted_count']:4d} | "
                f"Expected NV=EUR {exp_nv:8.1f} | Realized Holdout NV=EUR {real_nv:8.1f}"
            )


if __name__ == "__main__":
    main()
