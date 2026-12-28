"""FastAPI application serving Before the Call analytical artifacts and simulations."""

from __future__ import annotations

import csv
import io
import json
import os
from typing import Any, Literal

import numpy as np
from dotenv import load_dotenv
from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from sklearn.metrics import precision_recall_curve, roc_curve

from backend.data_store import (
    load_json_artifact,
    load_manifest,
    load_project_configs,
    load_scored_customers,
)
from backend.schemas import ExperimentName, SimulationRequest, TargetingMode
from src.decision.engine import (
    compare_targeting_strategies,
    economic_sensitivity_grid,
    sweep_capacities,
    sweep_thresholds,
)

load_dotenv()

app = FastAPI(
    title="Before the Call - Decision Lab API",
    version="0.1.0",
    description=(
        "Analytical decision-support API serving calibrated propensity predictions, "
        "reliability diagnostics, explainability, fairness audits, and dynamic campaign simulation."
    ),
)

raw_origins = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
)
allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"^https://.*\.pages\.dev$",
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


def _assign_priority_tier(prob: float) -> str:
    if prob >= 0.45:
        return "Tier 1: High"
    if prob >= 0.20:
        return "Tier 2: Warm"
    return "Tier 3: Low"


def _downsample_curve(x: np.ndarray, y: np.ndarray, max_points: int = 80) -> list[list[float]]:
    if len(x) <= max_points:
        idx = np.arange(len(x))
    else:
        idx = np.linspace(0, len(x) - 1, max_points).astype(int)
    return [[round(float(x[i]), 4), round(float(y[i]), 4)] for i in idx]


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    """Return service health and loaded data contract metadata."""
    manifest = load_manifest()
    df_default = load_scored_customers(manifest["default_experiment"])
    return {
        "status": "ok",
        "project": manifest["project"],
        "version": manifest["version"],
        "dataset": manifest["dataset"],
        "split": manifest["split"],
        "available_experiments": manifest["available_experiments"],
        "scored_population": int(len(df_default)),
    }


@app.get("/api/overview")
def get_overview(experiment: ExperimentName = "experiment_b") -> dict[str, Any]:
    """Return executive analytical summary for the Overview page."""
    manifest = load_manifest()
    rel = load_json_artifact(manifest["files"]["reliability_evaluation"])
    dec = load_json_artifact(manifest["files"]["decision_analysis"])
    df = load_scored_customers(experiment)

    probs = df["prob_calibrated"].to_numpy(dtype=float)
    tiers = np.where(
        probs >= 0.45, "Tier 1: High", np.where(probs >= 0.20, "Tier 2: Warm", "Tier 3: Low")
    )
    tier_summary = []
    for label, rule_desc in [
        ("Tier 1: High", "Likelihood >= 45% (Senior Agents / RM)"),
        ("Tier 2: Warm", "Likelihood 20% to 44% (Regular Call Queue)"),
        ("Tier 3: Low", "Likelihood < 20% (Skip or Low-Cost Digital)"),
    ]:
        mask = tiers == label
        count = int(mask.sum())
        tier_summary.append(
            {
                "tier": label,
                "rule": rule_desc,
                "count": count,
                "share": round(count / len(probs), 4) if len(probs) else 0.0,
                "avg_likelihood": round(float(probs[mask].mean()), 4) if count else 0.0,
                "expected_subscriptions": round(float(probs[mask].sum()), 1) if count else 0.0,
            }
        )

    exp_rel = rel["experiments"][experiment]
    exp_dec = dec["experiments"][experiment]
    cal_method = exp_rel["selected_calibration_method"]
    test_metrics = exp_rel["calibration_comparison"][cal_method]["test_metrics"]

    return {
        "experiment": experiment,
        "dataset": manifest["dataset"],
        "split": manifest["split"],
        "scored_population": rel["test_set_size"],
        "observed_subscription_rate": rel["test_positive_rate"],
        "selected_model": exp_rel["selected_base_model"],
        "calibration_method": cal_method,
        "test_metrics": test_metrics,
        "bootstrap_ci": exp_rel["test_bootstrap_ci"],
        "default_scenario": exp_dec["strategy_comparison"]["model_top_k"],
        "random_baseline": exp_dec["strategy_comparison"]["random_top_k"],
        "rule_baseline": exp_dec["strategy_comparison"]["rule_based"],
        "tier_summary": tier_summary,
        "reliability_status": (
            "Calibrated (ECE < 1%)" if test_metrics["ece"] < 0.01 else "Review Calibration"
        ),
        "caveat": dec["caveat"],
    }


@app.get("/api/models")
def get_models(experiment: ExperimentName = "experiment_b") -> dict[str, Any]:
    """Return 6-model benchmark, Optuna tuning history, and ROC/PR curves."""
    manifest = load_manifest()
    bench = load_json_artifact(manifest["files"]["model_benchmark"])
    optuna_sum = load_json_artifact(manifest["files"]["optuna_summary"])
    rel = load_json_artifact(manifest["files"]["reliability_evaluation"])
    df = load_scored_customers(experiment)

    y_true = df["target"].to_numpy(dtype=int)
    probs = df["prob_calibrated"].to_numpy(dtype=float)

    fpr, tpr, _ = roc_curve(y_true, probs)
    prec, rec, _ = precision_recall_curve(y_true, probs)

    exp_results = [r for r in bench["results"] if r["experiment"] == experiment]
    exp_rel = rel["experiments"][experiment]

    return {
        "experiment": experiment,
        "split_policy": bench["split_policy"],
        "cv_policy": bench["cv_policy"],
        "selected_candidate": bench["selected_candidates"][experiment],
        "candidates": exp_results,
        "optuna": optuna_sum.get(experiment, {}),
        "test_error_analysis": exp_rel["error_analysis"],
        "roc_curve": _downsample_curve(fpr, tpr, max_points=80),
        "pr_curve": _downsample_curve(rec, prec, max_points=80),
        "baseline_positive_rate": round(float(y_true.mean()), 4),
    }


@app.get("/api/calibration")
def get_calibration(experiment: ExperimentName = "experiment_b") -> dict[str, Any]:
    """Return calibration curves, Brier/LogLoss/ECE comparison, bootstrap CIs, and multi-seed."""
    manifest = load_manifest()
    rel = load_json_artifact(manifest["files"]["reliability_evaluation"])
    return {
        "experiment": experiment,
        "test_set_size": rel["test_set_size"],
        "test_positive_rate": rel["test_positive_rate"],
        "bootstrap_iterations": rel["bootstrap_iterations"],
        "confidence_level": rel["confidence_level"],
        "data": rel["experiments"][experiment],
    }


@app.post("/api/simulate")
def simulate_campaign(req: SimulationRequest) -> dict[str, Any]:
    """Run dynamic campaign targeting simulation under user-supplied parameters."""
    df = load_scored_customers(req.experiment)
    probs = df["prob_calibrated"].to_numpy(dtype=float)
    y_true = df["target"].to_numpy(dtype=int)

    strategies = compare_targeting_strategies(
        df,
        cost_per_call=req.cost_per_call,
        net_value_per_sub=req.net_value_per_subscription,
        threshold=req.threshold,
        max_capacity=req.max_capacity,
    )
    t_curve = sweep_thresholds(
        probs,
        cost_per_call=req.cost_per_call,
        net_value_per_sub=req.net_value_per_subscription,
        y_true=y_true,
    )
    c_curve = sweep_capacities(
        probs,
        cost_per_call=req.cost_per_call,
        net_value_per_sub=req.net_value_per_subscription,
        y_true=y_true,
    )
    sens_grid = economic_sensitivity_grid(
        probs,
        max_capacity=req.max_capacity,
        y_true=y_true,
    )

    return {
        "experiment": req.experiment,
        "parameters": req.model_dump(),
        "strategy_comparison": strategies,
        "threshold_curve": t_curve,
        "capacity_curve": c_curve,
        "sensitivity_grid": sens_grid,
        "caveat": (
            "Expected net value reflects predictive targeting under illustrative economic "
            "assumptions, not historical profit or causal incremental uplift."
        ),
    }


def _filter_customers_frame(
    experiment: ExperimentName,
    mode: TargetingMode,
    threshold: float,
    max_capacity: int,
    search: str | None,
    job: str | None,
    age_group: str | None,
    housing: str | None,
    poutcome: str | None,
    tier: str | None,
    min_prob: float,
    max_prob: float,
    selected_only: bool,
) -> tuple[Any, dict[str, list[str]]]:
    df = load_scored_customers(experiment).copy()
    df["priority_tier"] = df["prob_calibrated"].apply(_assign_priority_tier)

    filter_options = {
        "jobs": sorted(df["job"].dropna().unique().tolist()),
        "age_groups": ["18-29", "30-39", "40-49", "50-59", "60+"],
        "housing": sorted(df["housing"].dropna().unique().tolist()),
        "poutcomes": sorted(df["poutcome"].dropna().unique().tolist()),
        "tiers": ["Tier 1: High", "Tier 2: Warm", "Tier 3: Low"],
    }

    if mode == "top_k_capacity":
        df["selected"] = df["priority_rank"] <= max_capacity
    else:
        df["selected"] = df["prob_calibrated"] >= threshold

    mask = (df["prob_calibrated"] >= min_prob) & (df["prob_calibrated"] <= max_prob)
    if search:
        q = search.strip().lower()
        mask &= (
            df["synthetic_row_id"].str.lower().str.contains(q, na=False)
            | df["job"].str.lower().str.contains(q, na=False)
            | df["education"].str.lower().str.contains(q, na=False)
        )
    if job and job != "all":
        mask &= df["job"] == job
    if age_group and age_group != "all":
        mask &= df["age_group"] == age_group
    if housing and housing != "all":
        mask &= df["housing"] == housing
    if poutcome and poutcome != "all":
        mask &= df["poutcome"] == poutcome
    if tier and tier != "all":
        mask &= df["priority_tier"] == tier
    if selected_only:
        mask &= df["selected"]

    return df.loc[mask].copy(), filter_options


@app.get("/api/customers")
def get_customers(
    experiment: ExperimentName = "experiment_b",
    mode: TargetingMode = "top_k_capacity",
    threshold: float = Query(default=0.20, ge=0.0, le=1.0),
    max_capacity: int = Query(default=1000, ge=1, le=6782),
    search: str | None = None,
    job: str | None = None,
    age_group: str | None = None,
    housing: str | None = None,
    poutcome: str | None = None,
    tier: str | None = None,
    min_prob: float = Query(default=0.0, ge=0.0, le=1.0),
    max_prob: float = Query(default=1.0, ge=0.0, le=1.0),
    selected_only: bool = False,
    sort_by: Literal["priority_rank", "prob_calibrated", "balance", "age"] = "priority_rank",
    sort_dir: Literal["asc", "desc"] = "asc",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=5, le=100),
) -> dict[str, Any]:
    """Return paginated scored test customers with local SHAP drivers."""
    filtered, filter_options = _filter_customers_frame(
        experiment=experiment,
        mode=mode,
        threshold=threshold,
        max_capacity=max_capacity,
        search=search,
        job=job,
        age_group=age_group,
        housing=housing,
        poutcome=poutcome,
        tier=tier,
        min_prob=min_prob,
        max_prob=max_prob,
        selected_only=selected_only,
    )

    ascending = sort_dir == "asc"
    filtered = filtered.sort_values(sort_by, ascending=ascending)

    total = int(len(filtered))
    start = (page - 1) * page_size
    page_df = filtered.iloc[start : start + page_size]

    items = []
    for _, row in page_df.iterrows():
        items.append(
            {
                "synthetic_row_id": str(row["synthetic_row_id"]),
                "priority_rank": int(row["priority_rank"]),
                "priority_tier": str(row["priority_tier"]),
                "prob_calibrated": round(float(row["prob_calibrated"]), 4),
                "prob_raw": round(float(row["prob_raw"]), 4),
                "selected": bool(row["selected"]),
                "actual_target": int(row["target"]),
                "age": int(row["age"]),
                "age_group": str(row["age_group"]),
                "job": str(row["job"]),
                "marital": str(row["marital"]),
                "education": str(row["education"]),
                "balance": int(row["balance"]),
                "housing": str(row["housing"]),
                "loan": str(row["loan"]),
                "contact": str(row["contact"]),
                "month": str(row["month"]),
                "poutcome": str(row["poutcome"]),
                "top_drivers": json.loads(str(row["top_drivers_json"])),
            }
        )

    return {
        "experiment": experiment,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
        "selected_in_filter": int(filtered["selected"].sum()),
        "filter_options": filter_options,
        "items": items,
    }


@app.get("/api/customers/export")
def export_customers_csv(
    experiment: ExperimentName = "experiment_b",
    mode: TargetingMode = "top_k_capacity",
    threshold: float = Query(default=0.20, ge=0.0, le=1.0),
    max_capacity: int = Query(default=1000, ge=1, le=6782),
    search: str | None = None,
    job: str | None = None,
    age_group: str | None = None,
    housing: str | None = None,
    poutcome: str | None = None,
    tier: str | None = None,
    min_prob: float = Query(default=0.0, ge=0.0, le=1.0),
    max_prob: float = Query(default=1.0, ge=0.0, le=1.0),
    selected_only: bool = True,
) -> StreamingResponse:
    """Export filtered customer targeting list as CSV."""
    filtered, _ = _filter_customers_frame(
        experiment=experiment,
        mode=mode,
        threshold=threshold,
        max_capacity=max_capacity,
        search=search,
        job=job,
        age_group=age_group,
        housing=housing,
        poutcome=poutcome,
        tier=tier,
        min_prob=min_prob,
        max_prob=max_prob,
        selected_only=selected_only,
    )
    filtered = filtered.sort_values("priority_rank", ascending=True)

    export_cols = [
        "synthetic_row_id",
        "priority_rank",
        "priority_tier",
        "prob_calibrated",
        "selected",
        "age",
        "age_group",
        "job",
        "marital",
        "education",
        "balance",
        "housing",
        "loan",
        "contact",
        "month",
        "poutcome",
    ]
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(export_cols)
    for _, row in filtered[export_cols].iterrows():
        writer.writerow([row[c] for c in export_cols])

    buffer.seek(0)
    filename = f"before_the_call_{experiment}_targets.csv"
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/fairness")
def get_fairness(experiment: ExperimentName = "experiment_b") -> dict[str, Any]:
    """Return subgroup fairness metrics, disparities, and limitations."""
    manifest = load_manifest()
    fair = load_json_artifact(manifest["files"]["fairness_assessment"])
    return {
        "experiment": experiment,
        "limitations": fair["limitations"],
        "data": fair["experiments"][experiment],
    }


@app.get("/api/methodology")
def get_methodology(experiment: ExperimentName = "experiment_b") -> dict[str, Any]:
    """Return dataset provenance, feature policy, explainability, and study limitations."""
    manifest = load_manifest()
    configs = load_project_configs()
    expl = load_json_artifact(manifest["files"]["global_explainability"])

    return {
        "project": configs["project"]["project"],
        "dataset": configs["data"]["dataset"],
        "split": configs["data"]["split"],
        "feature_policy": configs["features"]["feature_policy"],
        "experiments_config": configs["features"]["experiments"],
        "manifest": manifest,
        "explainability": {
            "methodological_note": expl["methodological_note"],
            "data": expl["experiments"][experiment],
        },
        "limitations": [
            "Public UCI dataset (bank-full.csv) lacks customer IDs and full timestamps; "
            "evaluation uses stratified holdout splits and multi-seed sensitivity rather than "
            "a customer-level temporal split.",
            "Expected campaign net value uses illustrative economic assumptions and measures "
            "predictive targeting value, not causal incremental uplift.",
            "Historical outcomes reflect a single Portuguese retail bank campaign (2008-2010) "
            "and should not be assumed production-ready without domain recalibration.",
        ],
    }
