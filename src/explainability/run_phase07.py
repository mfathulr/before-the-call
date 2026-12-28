"""CLI runner for Stage 7: Explainability & Responsible Modeling."""

from __future__ import annotations

import json
from typing import Any

import joblib
import pandas as pd

from src.config import load_all_configs, resolve_project_path
from src.explainability.fairness import evaluate_subgroup_fairness
from src.explainability.interpretability import (
    compute_permutation_importance_summary,
    compute_shap_explanations,
)
from src.features.pipeline import select_feature_matrix


def run_explainability_and_fairness() -> tuple[dict[str, Any], dict[str, Any]]:
    """Run permutation importance, SHAP, and subgroup fairness across Experiment A and B."""
    all_cfg = load_all_configs()
    eval_cfg = all_cfg["evaluation"]["evaluation"]
    seed = int(all_cfg["data"]["split"]["random_seed"])
    subgroups = list(eval_cfg["fairness_subgroups"])
    confidence = float(eval_cfg["confidence_level"])

    rel_path = resolve_project_path("artifacts/metrics/reliability_evaluation.json")
    rel = json.loads(rel_path.read_text(encoding="utf-8"))

    models_dir = resolve_project_path("artifacts/models")
    preds_dir = resolve_project_path("artifacts/predictions")
    expl_dir = resolve_project_path("artifacts/explanations")
    metrics_dir = resolve_project_path("artifacts/metrics")
    expl_dir.mkdir(parents=True, exist_ok=True)

    explainability_payload: dict[str, Any] = {
        "methodological_note": (
            "Feature importance and SHAP values reflect predictive association under the "
            "trained model, not causal impact of marketing outreach."
        ),
        "experiments": {},
    }
    fairness_payload: dict[str, Any] = {
        "limitations": [
            "Subgroup metrics reflect historical campaign outcomes in Portugal (2008-2010), "
            "not randomized outreach trials.",
            "Lower selection rates in certain age or job cohorts may mirror historical "
            "targeting bias as well as genuine propensity differences.",
            "Small subgroups have wider Wilson confidence intervals and should be interpreted "
            "with caution.",
        ],
        "experiments": {},
    }

    for exp in ["experiment_a", "experiment_b"]:
        model = joblib.load(models_dir / f"calibrated_{exp}.joblib")
        scored_test = pd.read_parquet(preds_dir / f"test_predictions_{exp}.parquet")

        X_test = select_feature_matrix(scored_test, exp)
        y_test = scored_test["target"].to_numpy(dtype=int)
        probs = scored_test["prob_calibrated"].to_numpy(dtype=float)
        threshold = float(rel["experiments"][exp]["error_analysis"]["threshold"])

        perm_imp = compute_permutation_importance_summary(
            model, X_test, y_test, n_repeats=10, seed=seed
        )
        global_shap, local_shap_df = compute_shap_explanations(
            model, X_test, synthetic_ids=scored_test["synthetic_row_id"], top_k_drivers=5
        )
        local_shap_df.to_parquet(expl_dir / f"local_shap_{exp}.parquet", index=False)

        # Pick 3 illustrative test cases (highest prob, borderline near threshold, lowest prob)
        order = probs.argsort()
        borderline_idx = int((abs(probs - threshold)).argmin())
        sample_indices = [int(order[-1]), borderline_idx, int(order[0])]
        case_studies = []
        for idx in sample_indices:
            row = scored_test.iloc[idx]
            case_studies.append(
                {
                    "synthetic_row_id": str(row["synthetic_row_id"]),
                    "actual_target": int(row["target"]),
                    "prob_calibrated": round(float(row["prob_calibrated"]), 4),
                    "age": int(row["age"]),
                    "job": str(row["job"]),
                    "balance": int(row["balance"]),
                    "housing": str(row["housing"]),
                    "poutcome": str(row["poutcome"]),
                    "top_drivers": local_shap_df.iloc[idx]["top_drivers"],
                }
            )

        explainability_payload["experiments"][exp] = {
            "permutation_importance": perm_imp,
            "global_shap": global_shap,
            "local_case_studies": case_studies,
        }

        fairness_report = evaluate_subgroup_fairness(
            scored_test,
            probs,
            threshold=threshold,
            subgroup_cols=subgroups,
            confidence=confidence,
        )
        fairness_payload["experiments"][exp] = {
            "threshold": threshold,
            "subgroups": fairness_report,
        }

    (expl_dir / "global_explainability.json").write_text(
        json.dumps(explainability_payload, indent=2), encoding="utf-8"
    )
    (metrics_dir / "fairness_assessment.json").write_text(
        json.dumps(fairness_payload, indent=2), encoding="utf-8"
    )
    return explainability_payload, fairness_payload


def main() -> None:
    """Execute Stage 7 explainability and fairness pipeline."""
    expl, fair = run_explainability_and_fairness()
    print("Stage 7 explainability & responsible modeling completed:")
    for exp in ["experiment_a", "experiment_b"]:
        top_perm = expl["experiments"][exp]["permutation_importance"][:3]
        top_shap = expl["experiments"][exp]["global_shap"][:3]
        age_disp = fair["experiments"][exp]["subgroups"]["age_group"]["disparity_summary"]
        print(f"  [{exp}] Top Permutation: {[x['feature'] for x in top_perm]}")
        print(f"  [{exp}] Top SHAP:        {[x['feature'] for x in top_shap]}")
        print(
            f"  [{exp}] Age-group disparity: sel_gap={age_disp['selection_rate_gap']:.4f}, "
            f"tpr_gap={age_disp['tpr_gap']:.4f}, "
            f"max_cal_gap={age_disp['max_abs_calibration_gap']:.4f}"
        )


if __name__ == "__main__":
    main()
