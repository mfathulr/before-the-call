"""Probability calibration, bootstrap CIs, multi-seed checks, and error analysis."""

from __future__ import annotations

import json
from typing import Any

import joblib
import numpy as np
import optuna
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV, calibration_curve
from sklearn.frozen import FrozenEstimator
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    log_loss,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold

from src.config import load_all_configs, resolve_project_path
from src.features.pipeline import make_stratified_splits, select_feature_matrix
from src.models.benchmark import (
    _suggest_params,
    compute_probabilistic_metrics,
    export_optuna_study_summary,
)
from src.models.candidates import build_candidate_pipeline


def expected_calibration_error(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    n_bins: int = 10,
) -> float:
    """Compute uniform-bin Expected Calibration Error (supplementary diagnostic only)."""
    y_true_arr = np.asarray(y_true, dtype=float)
    y_prob_arr = np.clip(np.asarray(y_prob, dtype=float), 0.0, 1.0)
    bin_edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_true_arr)
    if n == 0:
        return 0.0

    for idx in range(n_bins):
        low, high = bin_edges[idx], bin_edges[idx + 1]
        if idx == n_bins - 1:
            mask = (y_prob_arr >= low) & (y_prob_arr <= high)
        else:
            mask = (y_prob_arr >= low) & (y_prob_arr < high)
        count = int(mask.sum())
        if count > 0:
            avg_pred = float(y_prob_arr[mask].mean())
            avg_obs = float(y_true_arr[mask].mean())
            ece += (count / n) * abs(avg_pred - avg_obs)
    return round(float(ece), 5)


def compute_calibration_bins(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    n_bins: int = 10,
) -> list[dict[str, Any]]:
    """Compute reliability bin table using quantile bins for balanced bucket sizes."""
    y_true_arr = np.asarray(y_true, dtype=int)
    y_prob_arr = np.clip(np.asarray(y_prob, dtype=float), 1e-7, 1.0 - 1e-7)

    prob_true, prob_pred = calibration_curve(
        y_true_arr,
        y_prob_arr,
        n_bins=n_bins,
        strategy="quantile",
    )
    # Also compute exact bin counts via quantile cuts
    quantiles = np.quantile(y_prob_arr, np.linspace(0.0, 1.0, len(prob_pred) + 1))
    bins_out: list[dict[str, Any]] = []
    for i, (obs, pred) in enumerate(zip(prob_true, prob_pred)):
        low, high = float(quantiles[i]), float(quantiles[i + 1])
        if i == len(prob_pred) - 1:
            mask = (y_prob_arr >= low) & (y_prob_arr <= high)
        else:
            mask = (y_prob_arr >= low) & (y_prob_arr < high)
        bins_out.append(
            {
                "bin_index": i + 1,
                "prob_min": round(low, 4),
                "prob_max": round(high, 4),
                "count": int(mask.sum()),
                "mean_predicted": round(float(pred), 5),
                "observed_rate": round(float(obs), 5),
                "gap": round(float(pred - obs), 5),
            }
        )
    return bins_out


def bootstrap_metric_intervals(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    n_iterations: int = 1000,
    confidence: float = 0.95,
    seed: int = 42,
) -> dict[str, dict[str, float]]:
    """Compute percentile bootstrap confidence intervals for key probabilistic metrics."""
    rng = np.random.default_rng(seed)
    y_true_arr = np.asarray(y_true, dtype=int)
    y_prob_arr = np.clip(np.asarray(y_prob, dtype=float), 1e-7, 1.0 - 1e-7)
    n = len(y_true_arr)

    roc_vals: list[float] = []
    pr_vals: list[float] = []
    brier_vals: list[float] = []
    logloss_vals: list[float] = []

    for _ in range(n_iterations):
        idx = rng.integers(0, n, size=n)
        yt = y_true_arr[idx]
        if yt.min() == yt.max():
            continue
        yp = y_prob_arr[idx]
        roc_vals.append(float(roc_auc_score(yt, yp)))
        pr_vals.append(float(average_precision_score(yt, yp)))
        brier_vals.append(float(brier_score_loss(yt, yp)))
        logloss_vals.append(float(log_loss(yt, yp)))

    alpha = 1.0 - confidence
    low_q, high_q = alpha / 2.0, 1.0 - alpha / 2.0

    def _summarize(point: float, samples: list[float]) -> dict[str, float]:
        return {
            "point": round(float(point), 4),
            "ci_low": round(float(np.quantile(samples, low_q)), 4),
            "ci_high": round(float(np.quantile(samples, high_q)), 4),
        }

    return {
        "roc_auc": _summarize(roc_auc_score(y_true_arr, y_prob_arr), roc_vals),
        "pr_auc": _summarize(average_precision_score(y_true_arr, y_prob_arr), pr_vals),
        "brier_score": _summarize(brier_score_loss(y_true_arr, y_prob_arr), brier_vals),
        "log_loss": _summarize(log_loss(y_true_arr, y_prob_arr), logloss_vals),
    }


def tune_f1_threshold(y_val: np.ndarray, val_probs: np.ndarray) -> float:
    """Find F1-maximizing operating threshold strictly on validation predictions."""
    thresholds = np.linspace(0.05, 0.70, 66)
    best_t = 0.25
    best_f1 = -1.0
    for t in thresholds:
        f1 = float(f1_score(y_val, (val_probs >= t).astype(int), zero_division=0))
        if f1 > best_f1:
            best_f1 = f1
            best_t = float(t)
    return round(best_t, 4)


def summarize_error_analysis(
    df_test: pd.DataFrame,
    y_prob: np.ndarray,
    threshold: float,
) -> dict[str, Any]:
    """Summarize confusion matrix and profile of False Positives vs False Negatives."""
    y_true = df_test["target"].to_numpy(dtype=int)
    y_pred = (y_prob >= threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_true, y_pred).ravel()

    frame = df_test.copy()
    frame["prob"] = y_prob
    frame["error_type"] = np.where(
        (y_true == 1) & (y_pred == 1),
        "TP",
        np.where(
            (y_true == 0) & (y_pred == 0),
            "TN",
            np.where((y_true == 0) & (y_pred == 1), "FP", "FN"),
        ),
    )

    group_profiles: dict[str, dict[str, Any]] = {}
    for label in ["TP", "FP", "FN", "TN"]:
        sub = frame[frame["error_type"] == label]
        if len(sub) == 0:
            group_profiles[label] = {"count": 0}
            continue
        group_profiles[label] = {
            "count": int(len(sub)),
            "mean_prob": round(float(sub["prob"].mean()), 4),
            "median_age": round(float(sub["age"].median()), 1),
            "median_balance": round(float(sub["balance"].median()), 1),
            "pct_housing_yes": round(float((sub["housing"] == "yes").mean()), 4),
            "pct_poutcome_success": round(float((sub["poutcome"] == "success").mean()), 4),
        }

    return {
        "threshold": threshold,
        "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
        "profiles": group_profiles,
    }


def _select_calibration_method_on_val(
    base_pipe: Any,
    X_val: pd.DataFrame,
    y_val: np.ndarray,
    seed: int = 42,
) -> tuple[str, dict[str, dict[str, float]]]:
    """Select best calibration method using 5-fold CV on the validation set (zero test leakage)."""
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=seed)
    oof_raw = base_pipe.predict_proba(X_val)[:, 1]
    oof_sig = np.zeros(len(y_val), dtype=float)
    oof_iso = np.zeros(len(y_val), dtype=float)

    for cal_fit_idx, cal_eval_idx in skf.split(X_val, y_val):
        X_cf, y_cf = X_val.iloc[cal_fit_idx], y_val[cal_fit_idx]
        X_ce = X_val.iloc[cal_eval_idx]

        sig = CalibratedClassifierCV(FrozenEstimator(base_pipe), method="sigmoid")
        sig.fit(X_cf, y_cf)
        oof_sig[cal_eval_idx] = sig.predict_proba(X_ce)[:, 1]

        iso = CalibratedClassifierCV(FrozenEstimator(base_pipe), method="isotonic")
        iso.fit(X_cf, y_cf)
        oof_iso[cal_eval_idx] = iso.predict_proba(X_ce)[:, 1]

    val_summary = {}
    for name, probs in [("raw", oof_raw), ("sigmoid", oof_sig), ("isotonic", oof_iso)]:
        clipped = np.clip(probs, 1e-7, 1.0 - 1e-7)
        val_summary[name] = {
            "val_brier_score": round(float(brier_score_loss(y_val, clipped)), 5),
            "val_log_loss": round(float(log_loss(y_val, clipped)), 5),
            "val_ece": expected_calibration_error(y_val, clipped),
        }

    # Choose lowest validation log_loss (proper scoring rule)
    best_method = min(val_summary.keys(), key=lambda m: val_summary[m]["val_log_loss"])
    return best_method, val_summary


def run_optuna_export_for_winners(
    df: pd.DataFrame,
    benchmark_payload: dict[str, Any],
    n_trials: int = 12,
    seed: int = 42,
) -> dict[str, Any]:
    """Run and persist Optuna studies to optuna.db and export JSON summary for UI."""
    splits = make_stratified_splits(df, seed=seed)
    y_train = splits.train["target"].to_numpy()
    y_val = splits.validation["target"].to_numpy()

    optuna_db = resolve_project_path("optuna.db")
    storage_url = f"sqlite:///{optuna_db.as_posix()}"
    studies_out: dict[str, Any] = {}

    for exp in ["experiment_a", "experiment_b"]:
        winner_key = benchmark_payload["selected_candidates"][exp]["model_key"]
        base_model_key = winner_key.replace("_tuned", "")
        X_train = select_feature_matrix(splits.train, exp)
        X_val = select_feature_matrix(splits.validation, exp)

        study_name = f"before_the_call_{exp}_{base_model_key}"
        sampler = optuna.samplers.TPESampler(seed=seed)
        study = optuna.create_study(
            study_name=study_name,
            storage=storage_url,
            direction="maximize",
            sampler=sampler,
            load_if_exists=True,
        )
        remaining = max(0, n_trials - len(study.trials))
        if remaining > 0:
            def objective(trial: optuna.Trial) -> float:
                params = _suggest_params(trial, base_model_key)
                pipe = build_candidate_pipeline(
                    model_key=base_model_key,
                    experiment_name=exp,
                    seed=seed,
                    params=params,
                )
                pipe.fit(X_train, y_train)
                return float(roc_auc_score(y_val, pipe.predict_proba(X_val)[:, 1]))

            study.optimize(objective, n_trials=remaining, show_progress_bar=False)

        studies_out[exp] = export_optuna_study_summary(study, exp, base_model_key)

    out_path = resolve_project_path("artifacts/metrics/optuna_summary.json")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(studies_out, indent=2), encoding="utf-8")
    return studies_out


def run_reliability_evaluation() -> dict[str, Any]:
    """Run Stage 6 calibration comparison, final test evaluation, bootstrap CIs, and multi-seed."""
    all_cfg = load_all_configs()
    eval_cfg = all_cfg["evaluation"]["evaluation"]
    seeds = list(all_cfg["data"]["split"]["sensitivity_seeds"])
    primary_seed = int(all_cfg["data"]["split"]["random_seed"])
    n_bootstrap = int(eval_cfg["bootstrap_iterations"])
    confidence = float(eval_cfg["confidence_level"])
    n_bins = int(eval_cfg["calibration_bins"])

    parquet_path = (
        resolve_project_path(all_cfg["project"]["paths"]["interim_dir"])
        / "bank_full_validated.parquet"
    )
    benchmark_path = resolve_project_path("artifacts/metrics/model_benchmark.json")
    df = pd.read_parquet(parquet_path)
    benchmark = json.loads(benchmark_path.read_text(encoding="utf-8"))

    # Export Optuna trial history & parameter importance for UI
    run_optuna_export_for_winners(df, benchmark, n_trials=12, seed=primary_seed)

    splits = make_stratified_splits(df, seed=primary_seed)
    y_train = splits.train["target"].to_numpy()
    y_val = splits.validation["target"].to_numpy()
    y_test = splits.test["target"].to_numpy()

    models_dir = resolve_project_path("artifacts/models")
    preds_dir = resolve_project_path("artifacts/predictions")
    metrics_dir = resolve_project_path("artifacts/metrics")
    models_dir.mkdir(parents=True, exist_ok=True)
    preds_dir.mkdir(parents=True, exist_ok=True)
    metrics_dir.mkdir(parents=True, exist_ok=True)

    experiments_report: dict[str, Any] = {}

    for exp in ["experiment_a", "experiment_b"]:
        winner = benchmark["selected_candidates"][exp]
        base_model_key = winner["model_key"].replace("_tuned", "")
        best_params = winner.get("best_params", {})

        X_train = select_feature_matrix(splits.train, exp)
        X_val = select_feature_matrix(splits.validation, exp)
        X_test = select_feature_matrix(splits.test, exp)

        # Load trained base model if present, else refit deterministically on train
        base_model_path = models_dir / f"best_{exp}.joblib"
        if base_model_path.exists():
            base_pipe = joblib.load(base_model_path)
        else:
            base_pipe = build_candidate_pipeline(
                base_model_key,
                experiment_name=exp,
                seed=primary_seed,
                params=best_params,
            )
            base_pipe.fit(X_train, y_train)

        # 1. Select calibration method using CV inside validation set only
        best_cal_method, val_cal_selection = _select_calibration_method_on_val(
            base_pipe, X_val, y_val, seed=primary_seed
        )

        # 2. Fit Sigmoid and Isotonic calibrators on full validation set (separate from train)
        sig_cal = CalibratedClassifierCV(FrozenEstimator(base_pipe), method="sigmoid")
        sig_cal.fit(X_val, y_val)

        iso_cal = CalibratedClassifierCV(FrozenEstimator(base_pipe), method="isotonic")
        iso_cal.fit(X_val, y_val)

        cal_models = {"raw": base_pipe, "sigmoid": sig_cal, "isotonic": iso_cal}
        test_probs_by_method = {
            name: np.clip(model.predict_proba(X_test)[:, 1], 1e-7, 1.0 - 1e-7)
            for name, model in cal_models.items()
        }

        calibration_comparison: dict[str, Any] = {}
        for name, probs in test_probs_by_method.items():
            metrics = compute_probabilistic_metrics(y_test, probs)
            metrics["ece"] = expected_calibration_error(y_test, probs, n_bins=n_bins)
            calibration_comparison[name] = {
                "test_metrics": metrics,
                "calibration_bins": compute_calibration_bins(y_test, probs, n_bins=n_bins),
            }

        selected_model = cal_models[best_cal_method]
        selected_test_probs = test_probs_by_method[best_cal_method]
        selected_val_probs = np.clip(
            selected_model.predict_proba(X_val)[:, 1], 1e-7, 1.0 - 1e-7
        )

        # Save calibrated model locally (gitignored)
        joblib.dump(selected_model, models_dir / f"calibrated_{exp}.joblib")

        # 3. Bootstrap 95% CI on test set
        bootstrap_ci = bootstrap_metric_intervals(
            y_test,
            selected_test_probs,
            n_iterations=n_bootstrap,
            confidence=confidence,
            seed=primary_seed,
        )

        # 4. Error analysis at validation-tuned F1 threshold
        tuned_threshold = tune_f1_threshold(y_val, selected_val_probs)
        error_analysis = summarize_error_analysis(
            splits.test, selected_test_probs, threshold=tuned_threshold
        )

        # 5. Multi-seed sensitivity across 5 random seeds
        seed_runs: list[dict[str, Any]] = []
        for s in seeds:
            s_splits = make_stratified_splits(df, seed=s)
            s_X_tr = select_feature_matrix(s_splits.train, exp)
            s_y_tr = s_splits.train["target"].to_numpy()
            s_X_te = select_feature_matrix(s_splits.test, exp)
            s_y_te = s_splits.test["target"].to_numpy()

            s_pipe = build_candidate_pipeline(
                base_model_key,
                experiment_name=exp,
                seed=s,
                params=best_params,
            )
            s_pipe.fit(s_X_tr, s_y_tr)
            s_probs = np.clip(s_pipe.predict_proba(s_X_te)[:, 1], 1e-7, 1.0 - 1e-7)
            seed_runs.append(
                {
                    "seed": int(s),
                    "test_roc_auc": round(float(roc_auc_score(s_y_te, s_probs)), 4),
                    "test_pr_auc": round(float(average_precision_score(s_y_te, s_probs)), 4),
                    "test_brier_score": round(float(brier_score_loss(s_y_te, s_probs)), 4),
                }
            )

        seed_summary = {
            "runs": seed_runs,
            "roc_auc_mean": round(float(np.mean([r["test_roc_auc"] for r in seed_runs])), 4),
            "roc_auc_std": round(float(np.std([r["test_roc_auc"] for r in seed_runs])), 4),
            "pr_auc_mean": round(float(np.mean([r["test_pr_auc"] for r in seed_runs])), 4),
            "pr_auc_std": round(float(np.std([r["test_pr_auc"] for r in seed_runs])), 4),
            "brier_mean": round(float(np.mean([r["test_brier_score"] for r in seed_runs])), 4),
            "brier_std": round(float(np.std([r["test_brier_score"] for r in seed_runs])), 4),
        }

        # 6. Export scored test set predictions for Stage 7, 8, and 9
        scored_test = splits.test.copy()
        scored_test["prob_raw"] = test_probs_by_method["raw"]
        scored_test["prob_calibrated"] = selected_test_probs
        scored_test["priority_rank"] = (
            scored_test["prob_calibrated"].rank(ascending=False, method="first").astype(int)
        )
        scored_test.to_parquet(preds_dir / f"test_predictions_{exp}.parquet", index=False)

        # Also export Logistic Regression baseline test metrics for reference
        lr_pipe = build_candidate_pipeline(
            "logistic_regression", experiment_name=exp, seed=primary_seed
        )
        lr_pipe.fit(X_train, y_train)
        lr_test_probs = np.clip(lr_pipe.predict_proba(X_test)[:, 1], 1e-7, 1.0 - 1e-7)
        lr_metrics = compute_probabilistic_metrics(y_test, lr_test_probs)
        lr_metrics["ece"] = expected_calibration_error(y_test, lr_test_probs, n_bins=n_bins)

        experiments_report[exp] = {
            "selected_base_model": winner["display_name"],
            "selected_calibration_method": best_cal_method,
            "validation_calibration_selection": val_cal_selection,
            "calibration_comparison": calibration_comparison,
            "logistic_regression_test_baseline": lr_metrics,
            "test_bootstrap_ci": bootstrap_ci,
            "error_analysis": error_analysis,
            "multi_seed_sensitivity": seed_summary,
        }

    payload = {
        "test_set_size": int(len(splits.test)),
        "test_positive_rate": round(float(y_test.mean()), 6),
        "bootstrap_iterations": n_bootstrap,
        "confidence_level": confidence,
        "experiments": experiments_report,
    }

    out_path = metrics_dir / "reliability_evaluation.json"
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload
