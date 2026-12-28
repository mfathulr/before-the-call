"""Subgroup performance, calibration gap, and disparity assessment for responsible modeling."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.metrics import brier_score_loss, confusion_matrix, precision_score, recall_score

from src.evaluation.statistics import add_age_group, wilson_confidence_interval


def evaluate_subgroup_fairness(
    df_test: pd.DataFrame,
    y_prob: np.ndarray,
    threshold: float,
    subgroup_cols: list[str] | None = None,
    confidence: float = 0.95,
) -> dict[str, Any]:
    """Evaluate TPR, FPR, precision, selection rate, and calibration gap across subgroups."""
    cols = subgroup_cols or ["age_group", "job", "education", "marital"]
    frame = df_test.copy()
    if "age_group" not in frame.columns and "age" in frame.columns:
        frame["age_group"] = add_age_group(frame)

    frame["_prob"] = np.clip(np.asarray(y_prob, dtype=float), 1e-7, 1.0 - 1e-7)
    frame["_pred"] = (frame["_prob"] >= threshold).astype(int)

    report: dict[str, Any] = {}
    for col in cols:
        if col not in frame.columns:
            continue
        group_rows: list[dict[str, Any]] = []
        for group_val, sub in frame.groupby(col, observed=False):
            n = int(len(sub))
            if n == 0:
                continue
            yt = sub["target"].to_numpy(dtype=int)
            yp = sub["_prob"].to_numpy(dtype=float)
            yhat = sub["_pred"].to_numpy(dtype=int)

            tn, fp, fn, tp = confusion_matrix(yt, yhat, labels=[0, 1]).ravel()
            pos_count = int(tp + fn)
            neg_count = int(tn + fp)

            tpr = float(recall_score(yt, yhat, zero_division=0))
            fpr = float(fp / neg_count) if neg_count > 0 else 0.0
            prec = float(precision_score(yt, yhat, zero_division=0))
            sel_rate = float(yhat.mean())
            obs_rate = float(yt.mean())
            mean_prob = float(yp.mean())
            cal_gap = mean_prob - obs_rate
            brier = float(brier_score_loss(yt, yp))

            if pos_count > 0:
                tpr_low, tpr_high = wilson_confidence_interval(
                    int(tp), pos_count, confidence=confidence
                )
            else:
                tpr_low, tpr_high = 0.0, 0.0

            group_rows.append(
                {
                    "group": str(group_val),
                    "count": n,
                    "positives": pos_count,
                    "observed_rate": round(obs_rate, 4),
                    "mean_predicted_prob": round(mean_prob, 4),
                    "calibration_gap": round(cal_gap, 4),
                    "selection_rate": round(sel_rate, 4),
                    "tpr": round(tpr, 4),
                    "tpr_ci_low": round(tpr_low, 4),
                    "tpr_ci_high": round(tpr_high, 4),
                    "fpr": round(fpr, 4),
                    "precision": round(prec, 4),
                    "brier_score": round(brier, 4),
                }
            )

        group_rows.sort(key=lambda r: r["selection_rate"], reverse=True)
        # Filter tiny groups (< 30 rows) when computing headline disparity gaps
        stable = [r for r in group_rows if r["count"] >= 30 and r["positives"] >= 5]
        disparity_source = stable if len(stable) >= 2 else group_rows

        sel_rates = [r["selection_rate"] for r in disparity_source]
        tprs = [r["tpr"] for r in disparity_source]
        fprs = [r["fpr"] for r in disparity_source]
        cal_gaps = [abs(r["calibration_gap"]) for r in disparity_source]

        report[col] = {
            "groups": group_rows,
            "disparity_summary": {
                "selection_rate_gap": (
                    round(max(sel_rates) - min(sel_rates), 4) if sel_rates else 0.0
                ),
                "tpr_gap": round(max(tprs) - min(tprs), 4) if tprs else 0.0,
                "fpr_gap": round(max(fprs) - min(fprs), 4) if fprs else 0.0,
                "max_abs_calibration_gap": round(max(cal_gaps), 4) if cal_gaps else 0.0,
            },
        }

    return report
