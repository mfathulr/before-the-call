"""CLI runner for Stage 4 & 5: Baseline Modeling & Advanced Model Benchmark."""

from __future__ import annotations

from src.models.benchmark import run_full_benchmark


def main() -> None:
    """Run full 6-model benchmark across Experiment A and Experiment B."""
    payload = run_full_benchmark()
    print("Model benchmark completed (validation set; test set remains locked):")
    for exp, winner in payload["selected_candidates"].items():
        val = winner["validation"]
        print(
            f"  [{exp}] Best: {winner['display_name']} | "
            f"ROC-AUC={val['roc_auc']:.4f} | PR-AUC={val['pr_auc']:.4f} | "
            f"Brier={val['brier_score']:.4f} | Lift@1000={val['lift_at_1000']:.2f}x"
        )


if __name__ == "__main__":
    main()
