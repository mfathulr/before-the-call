"""CLI runner for Stage 6: Probability Calibration, Reliability & Final Test Evaluation."""

from __future__ import annotations

from src.evaluation.reliability import run_reliability_evaluation


def main() -> None:
    """Execute Stage 6 reliability evaluation and export test predictions."""
    payload = run_reliability_evaluation()
    print(
        f"Stage 6 reliability evaluation complete (test n={payload['test_set_size']}, "
        f"positive rate={payload['test_positive_rate']:.4%}):"
    )
    for exp, rep in payload["experiments"].items():
        method = rep["selected_calibration_method"]
        ci = rep["test_bootstrap_ci"]
        seed_sum = rep["multi_seed_sensitivity"]
        print(
            f"  [{exp}] Model={rep['selected_base_model']} | Cal={method} | "
            f"Test ROC-AUC={ci['roc_auc']['point']:.4f} "
            f"[{ci['roc_auc']['ci_low']:.4f}, {ci['roc_auc']['ci_high']:.4f}] | "
            f"PR-AUC={ci['pr_auc']['point']:.4f} | "
            f"Brier={ci['brier_score']['point']:.4f} | "
            f"5-seed ROC={seed_sum['roc_auc_mean']:.4f}+/-{seed_sum['roc_auc_std']:.4f}"
        )


if __name__ == "__main__":
    main()
