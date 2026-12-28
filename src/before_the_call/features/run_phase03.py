"""CLI runner for Stage 3: Feature Engineering & Leakage Demonstration (validation only)."""

from __future__ import annotations

import json
from typing import Any

import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, log_loss, roc_auc_score
from sklearn.pipeline import Pipeline

from before_the_call.config import load_all_configs, resolve_project_path
from before_the_call.features.pipeline import (
    build_preprocessor,
    make_stratified_splits,
    select_feature_matrix,
)


def run_leakage_demonstration() -> dict[str, Any]:
    """Compare Experiment A, Experiment B, and Leakage Demo on the validation set."""
    configs = load_all_configs()
    parquet_path = (
        resolve_project_path(configs["project"]["paths"]["interim_dir"])
        / "bank_full_validated.parquet"
    )
    df = pd.read_parquet(parquet_path)
    splits = make_stratified_splits(df)

    tracks = ["experiment_a", "experiment_b", "leakage_demo"]
    results: list[dict[str, Any]] = []

    for track in tracks:
        X_train = select_feature_matrix(splits.train, track)
        y_train = splits.train["target"].to_numpy()
        X_val = select_feature_matrix(splits.validation, track)
        y_val = splits.validation["target"].to_numpy()

        model = Pipeline(
            steps=[
                ("preprocess", build_preprocessor(track, scale_numeric=True)),
                ("clf", LogisticRegression(max_iter=1000, random_state=42)),
            ]
        )
        model.fit(X_train, y_train)
        val_probs = model.predict_proba(X_val)[:, 1]

        transformed_shape = model.named_steps["preprocess"].transform(X_val).shape
        results.append(
            {
                "experiment": track,
                "raw_feature_count": int(X_train.shape[1]),
                "encoded_feature_count": int(transformed_shape[1]),
                "val_roc_auc": round(float(roc_auc_score(y_val, val_probs)), 4),
                "val_pr_auc": round(float(average_precision_score(y_val, val_probs)), 4),
                "val_brier_score": round(float(brier_score_loss(y_val, val_probs)), 4),
                "val_log_loss": round(float(log_loss(y_val, val_probs)), 4),
            }
        )

    payload = {
        "split_sizes": {
            "train": int(len(splits.train)),
            "validation": int(len(splits.validation)),
            "test": int(len(splits.test)),
        },
        "validation_positive_rate": round(float(splits.validation["target"].mean()), 6),
        "comparison": results,
    }

    out_path = (
        resolve_project_path(configs["project"]["paths"]["reports_dir"])
        / "feature_engineering"
        / "leakage_demo_validation.json"
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload


def main() -> None:
    """Execute Stage 3 diagnostic comparison."""
    payload = run_leakage_demonstration()
    print("Stage 3 feature engineering & leakage demonstration (validation set):")
    for row in payload["comparison"]:
        print(
            f"  - {row['experiment']:14s} | raw={row['raw_feature_count']:2d} "
            f"| encoded={row['encoded_feature_count']:2d} "
            f"| ROC-AUC={row['val_roc_auc']:.4f} | PR-AUC={row['val_pr_auc']:.4f} "
            f"| Brier={row['val_brier_score']:.4f}"
        )


if __name__ == "__main__":
    main()
