"""Model training, repeated CV stability, Optuna tuning, and MLflow logging."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import joblib
import mlflow
import numpy as np
import optuna
import pandas as pd
from dotenv import load_dotenv
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    f1_score,
    log_loss,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import RepeatedStratifiedKFold, StratifiedKFold

from src.config import load_all_configs, load_yaml_config, resolve_project_path
from src.features.pipeline import make_stratified_splits, select_feature_matrix
from src.models.candidates import CANDIDATE_METADATA, build_candidate_pipeline

optuna.logging.set_verbosity(optuna.logging.WARNING)


def compute_probabilistic_metrics(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    threshold: float = 0.5,
    top_k: int = 1000,
) -> dict[str, float]:
    """Compute discrimination, calibration-adjacent, classification, and Top-K metrics."""
    y_true_arr = np.asarray(y_true, dtype=int)
    y_prob_arr = np.clip(np.asarray(y_prob, dtype=float), 1e-7, 1.0 - 1e-7)
    y_pred = (y_prob_arr >= threshold).astype(int)

    k = min(top_k, len(y_true_arr))
    top_idx = np.argsort(-y_prob_arr)[:k]
    base_rate = float(y_true_arr.mean())
    prec_at_k = float(y_true_arr[top_idx].mean()) if k > 0 else 0.0
    total_pos = int(y_true_arr.sum())
    recall_at_k = float(y_true_arr[top_idx].sum() / total_pos) if total_pos > 0 else 0.0
    lift_at_k = (prec_at_k / base_rate) if base_rate > 0 else 0.0

    return {
        "roc_auc": round(float(roc_auc_score(y_true_arr, y_prob_arr)), 4),
        "pr_auc": round(float(average_precision_score(y_true_arr, y_prob_arr)), 4),
        "brier_score": round(float(brier_score_loss(y_true_arr, y_prob_arr)), 4),
        "log_loss": round(float(log_loss(y_true_arr, y_prob_arr)), 4),
        "precision_at_05": round(float(precision_score(y_true_arr, y_pred, zero_division=0)), 4),
        "recall_at_05": round(float(recall_score(y_true_arr, y_pred, zero_division=0)), 4),
        "f1_at_05": round(float(f1_score(y_true_arr, y_pred, zero_division=0)), 4),
        "precision_at_1000": round(prec_at_k, 4),
        "recall_at_1000": round(recall_at_k, 4),
        "lift_at_1000": round(lift_at_k, 4),
    }


def evaluate_cv_stability(
    model_key: str,
    experiment_name: str,
    X_train: pd.DataFrame,
    y_train: np.ndarray,
    n_splits: int = 5,
    n_repeats: int = 3,
    seed: int = 42,
    params: dict[str, Any] | None = None,
) -> dict[str, float]:
    """Run repeated stratified CV on the training set only to measure stability."""
    if n_repeats > 1:
        splitter = RepeatedStratifiedKFold(
            n_splits=n_splits,
            n_repeats=n_repeats,
            random_state=seed,
        )
    else:
        splitter = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=seed)

    roc_scores: list[float] = []
    pr_scores: list[float] = []
    brier_scores: list[float] = []
    logloss_scores: list[float] = []

    for tr_idx, va_idx in splitter.split(X_train, y_train):
        pipe = build_candidate_pipeline(
            model_key=model_key,
            experiment_name=experiment_name,
            seed=seed,
            params=params,
        )
        pipe.fit(X_train.iloc[tr_idx], y_train[tr_idx])
        probs = np.clip(pipe.predict_proba(X_train.iloc[va_idx])[:, 1], 1e-7, 1.0 - 1e-7)
        y_va = y_train[va_idx]
        roc_scores.append(float(roc_auc_score(y_va, probs)))
        pr_scores.append(float(average_precision_score(y_va, probs)))
        brier_scores.append(float(brier_score_loss(y_va, probs)))
        logloss_scores.append(float(log_loss(y_va, probs)))

    return {
        "cv_roc_auc_mean": round(float(np.mean(roc_scores)), 4),
        "cv_roc_auc_std": round(float(np.std(roc_scores)), 4),
        "cv_pr_auc_mean": round(float(np.mean(pr_scores)), 4),
        "cv_pr_auc_std": round(float(np.std(pr_scores)), 4),
        "cv_brier_mean": round(float(np.mean(brier_scores)), 4),
        "cv_log_loss_mean": round(float(np.mean(logloss_scores)), 4),
        "cv_folds_total": len(roc_scores),
    }


def _suggest_params(trial: optuna.Trial, model_key: str) -> dict[str, Any]:
    if model_key == "hist_gradient_boosting":
        return {
            "max_iter": trial.suggest_int("max_iter", 150, 450, step=50),
            "learning_rate": trial.suggest_float("learning_rate", 0.02, 0.12, log=True),
            "max_leaf_nodes": trial.suggest_int("max_leaf_nodes", 15, 63),
            "min_samples_leaf": trial.suggest_int("min_samples_leaf", 15, 80),
            "l2_regularization": trial.suggest_float("l2_regularization", 0.01, 10.0, log=True),
        }
    if model_key == "xgboost":
        return {
            "n_estimators": trial.suggest_int("n_estimators", 150, 450, step=50),
            "learning_rate": trial.suggest_float("learning_rate", 0.02, 0.12, log=True),
            "max_depth": trial.suggest_int("max_depth", 3, 7),
            "min_child_weight": trial.suggest_int("min_child_weight", 2, 20),
            "subsample": trial.suggest_float("subsample", 0.65, 1.0),
            "colsample_bytree": trial.suggest_float("colsample_bytree", 0.6, 1.0),
            "reg_lambda": trial.suggest_float("reg_lambda", 0.1, 10.0, log=True),
        }
    if model_key == "catboost":
        return {
            "iterations": trial.suggest_int("iterations", 200, 500, step=50),
            "learning_rate": trial.suggest_float("learning_rate", 0.02, 0.12, log=True),
            "depth": trial.suggest_int("depth", 4, 8),
            "l2_leaf_reg": trial.suggest_float("l2_leaf_reg", 1.0, 12.0, log=True),
        }
    raise ValueError(f"Optuna tuning is not configured for model_key='{model_key}'")


def tune_model_optuna(
    model_key: str,
    experiment_name: str,
    X_train: pd.DataFrame,
    y_train: np.ndarray,
    X_val: pd.DataFrame,
    y_val: np.ndarray,
    n_trials: int = 12,
    seed: int = 42,
) -> tuple[dict[str, Any], float]:
    """Tune hyperparameters on validation ROC-AUC without touching the test set."""
    sampler = optuna.samplers.TPESampler(seed=seed)
    study = optuna.create_study(direction="maximize", sampler=sampler)

    def objective(trial: optuna.Trial) -> float:
        params = _suggest_params(trial, model_key)
        pipe = build_candidate_pipeline(
            model_key=model_key,
            experiment_name=experiment_name,
            seed=seed,
            params=params,
        )
        pipe.fit(X_train, y_train)
        probs = pipe.predict_proba(X_val)[:, 1]
        return float(roc_auc_score(y_val, probs))

    study.optimize(objective, n_trials=n_trials, show_progress_bar=False)
    return dict(study.best_params), float(study.best_value)


def resolve_mlflow_tracking_uri() -> str:
    """Resolve MLflow tracking URI from environment/.env, defaulting to local sqlite."""
    load_dotenv()
    env_uri = os.getenv("MLFLOW_TRACKING_URI", "").strip()
    if env_uri:
        return env_uri
    db_path = resolve_project_path("mlflow.db")
    return f"sqlite:///{db_path.as_posix()}"


def _setup_mlflow(experiment_name: str) -> None:
    mlflow.set_tracking_uri(resolve_mlflow_tracking_uri())
    mlflow.set_experiment(experiment_name)


def export_optuna_study_summary(
    study: optuna.Study,
    experiment_name: str,
    model_key: str,
) -> dict[str, Any]:
    """Serialize Optuna trial history and parameter importance for UI visualization."""
    trials_data = [
        {
            "trial_number": int(t.number),
            "value": round(float(t.value), 5) if t.value is not None else None,
            "state": str(t.state.name),
            "params": {
                k: round(float(v), 6) if isinstance(v, float) else v
                for k, v in t.params.items()
            },
        }
        for t in study.trials
    ]

    try:
        raw_imp = optuna.importance.get_param_importances(study)
        importances = {k: round(float(v), 4) for k, v in raw_imp.items()}
    except Exception:
        importances = {}

    return {
        "experiment": experiment_name,
        "model_key": model_key,
        "best_value": round(float(study.best_value), 5),
        "best_params": {
            k: round(float(v), 6) if isinstance(v, float) else v
            for k, v in study.best_params.items()
        },
        "param_importances": importances,
        "trials": trials_data,
    }


def run_full_benchmark(
    experiments: list[str] | None = None,
    run_optuna: bool | None = None,
    n_trials: int | None = None,
    log_mlflow: bool = True,
) -> dict[str, Any]:
    """Train, CV-evaluate, optionally tune, and compare all 6 candidates on validation set."""
    all_cfg = load_all_configs()
    train_cfg = load_yaml_config("training.yaml")["training"]
    seed = int(train_cfg["random_seed"])
    exp_list = experiments or list(train_cfg["experiments"])
    candidates = list(train_cfg["candidates"])
    cv_splits = int(train_cfg["cv"]["n_splits"])
    cv_repeats = int(train_cfg["cv"]["n_repeats"])
    do_optuna = train_cfg["optuna"]["enabled"] if run_optuna is None else run_optuna
    trials = int(train_cfg["optuna"]["n_trials"] if n_trials is None else n_trials)
    tuned_keys = set(train_cfg["optuna"]["tuned_models"])

    parquet_path = (
        resolve_project_path(all_cfg["project"]["paths"]["interim_dir"])
        / "bank_full_validated.parquet"
    )
    df = pd.read_parquet(parquet_path)
    splits = make_stratified_splits(df, seed=seed)

    if log_mlflow:
        _setup_mlflow(train_cfg["mlflow"]["experiment_name"])

    models_dir = resolve_project_path("artifacts/models")
    metrics_dir = resolve_project_path("artifacts/metrics")
    models_dir.mkdir(parents=True, exist_ok=True)
    metrics_dir.mkdir(parents=True, exist_ok=True)

    benchmark_rows: list[dict[str, Any]] = []
    selected_by_experiment: dict[str, dict[str, Any]] = {}

    y_train = splits.train["target"].to_numpy()
    y_val = splits.validation["target"].to_numpy()

    for exp in exp_list:
        X_train = select_feature_matrix(splits.train, exp)
        X_val = select_feature_matrix(splits.validation, exp)

        best_val_roc = -1.0
        best_record: dict[str, Any] | None = None
        best_pipe = None

        for model_key in candidates:
            meta = CANDIDATE_METADATA[model_key]
            # 1. Default configuration with repeated stratified CV
            cv_stats = evaluate_cv_stability(
                model_key=model_key,
                experiment_name=exp,
                X_train=X_train,
                y_train=y_train,
                n_splits=cv_splits,
                n_repeats=cv_repeats,
                seed=seed,
            )
            pipe = build_candidate_pipeline(model_key, experiment_name=exp, seed=seed)
            pipe.fit(X_train, y_train)
            val_probs = pipe.predict_proba(X_val)[:, 1]
            val_metrics = compute_probabilistic_metrics(y_val, val_probs)

            row = {
                "experiment": exp,
                "model_key": model_key,
                "display_name": meta["display_name"],
                "role": meta["role"],
                "tuned": False,
                "best_params": {},
                "cv": cv_stats,
                "validation": val_metrics,
            }
            benchmark_rows.append(row)

            if log_mlflow:
                with mlflow.start_run(run_name=f"{exp}__{model_key}__default"):
                    mlflow.log_params({"experiment": exp, "model": model_key, "tuned": False})
                    mlflow.log_metrics(
                        {
                            "val_roc_auc": val_metrics["roc_auc"],
                            "val_pr_auc": val_metrics["pr_auc"],
                            "val_brier_score": val_metrics["brier_score"],
                            "val_log_loss": val_metrics["log_loss"],
                            "cv_roc_auc_mean": cv_stats["cv_roc_auc_mean"],
                            "cv_pr_auc_mean": cv_stats["cv_pr_auc_mean"],
                        }
                    )

            if val_metrics["roc_auc"] > best_val_roc:
                best_val_roc = val_metrics["roc_auc"]
                best_record = row
                best_pipe = pipe

            # 2. Optional Optuna tuning for boosting candidates
            if do_optuna and model_key in tuned_keys:
                best_params, _ = tune_model_optuna(
                    model_key=model_key,
                    experiment_name=exp,
                    X_train=X_train,
                    y_train=y_train,
                    X_val=X_val,
                    y_val=y_val,
                    n_trials=trials,
                    seed=seed,
                )
                tuned_cv = evaluate_cv_stability(
                    model_key=model_key,
                    experiment_name=exp,
                    X_train=X_train,
                    y_train=y_train,
                    n_splits=cv_splits,
                    n_repeats=1,
                    seed=seed,
                    params=best_params,
                )
                tuned_pipe = build_candidate_pipeline(
                    model_key=model_key,
                    experiment_name=exp,
                    seed=seed,
                    params=best_params,
                )
                tuned_pipe.fit(X_train, y_train)
                tuned_val_probs = tuned_pipe.predict_proba(X_val)[:, 1]
                tuned_val_metrics = compute_probabilistic_metrics(y_val, tuned_val_probs)

                tuned_row = {
                    "experiment": exp,
                    "model_key": f"{model_key}_tuned",
                    "display_name": f"{meta['display_name']} (Optuna)",
                    "role": meta["role"],
                    "tuned": True,
                    "best_params": best_params,
                    "cv": tuned_cv,
                    "validation": tuned_val_metrics,
                }
                benchmark_rows.append(tuned_row)

                if log_mlflow:
                    with mlflow.start_run(run_name=f"{exp}__{model_key}__optuna"):
                        mlflow.log_params(
                            {"experiment": exp, "model": model_key, "tuned": True, **best_params}
                        )
                        mlflow.log_metrics(
                            {
                                "val_roc_auc": tuned_val_metrics["roc_auc"],
                                "val_pr_auc": tuned_val_metrics["pr_auc"],
                                "val_brier_score": tuned_val_metrics["brier_score"],
                                "val_log_loss": tuned_val_metrics["log_loss"],
                                "cv_roc_auc_mean": tuned_cv["cv_roc_auc_mean"],
                                "cv_pr_auc_mean": tuned_cv["cv_pr_auc_mean"],
                            }
                        )

                if tuned_val_metrics["roc_auc"] > best_val_roc:
                    best_val_roc = tuned_val_metrics["roc_auc"]
                    best_record = tuned_row
                    best_pipe = tuned_pipe

        if best_record is not None and best_pipe is not None:
            model_path = models_dir / f"best_{exp}.joblib"
            joblib.dump(best_pipe, model_path)
            selected_by_experiment[exp] = {
                **best_record,
                "artifact_path": str(model_path.relative_to(resolve_project_path("."))),
            }

    payload = {
        "random_seed": seed,
        "split_policy": "70% train / 15% validation / 15% test (test untouched during benchmark)",
        "cv_policy": f"{cv_splits}-fold x {cv_repeats}-repeat stratified CV on train set",
        "optuna_trials": trials if do_optuna else 0,
        "selected_candidates": selected_by_experiment,
        "results": benchmark_rows,
    }

    out_path = Path(metrics_dir) / "model_benchmark.json"
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload
