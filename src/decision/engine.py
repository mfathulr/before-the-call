"""Core decision science formulas for threshold, capacity, and economic scenario simulation."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd


def _evaluate_selection(
    probs: np.ndarray,
    selected_mask: np.ndarray,
    cost_per_call: float,
    net_value_per_sub: float,
    y_true: np.ndarray | None = None,
) -> dict[str, Any]:
    """Compute prospective expected outcomes and optional retrospective holdout outcomes."""
    probs_arr = np.asarray(probs, dtype=float)
    mask = np.asarray(selected_mask, dtype=bool)
    n_total = int(len(probs_arr))
    n_calls = int(mask.sum())

    expected_subs = float(probs_arr[mask].sum()) if n_calls > 0 else 0.0
    total_cost = float(n_calls * cost_per_call)
    expected_gross = float(expected_subs * net_value_per_sub)
    expected_net = float(expected_gross - total_cost)
    expected_conv = float(expected_subs / n_calls) if n_calls > 0 else 0.0
    break_even = float(cost_per_call / net_value_per_sub) if net_value_per_sub > 0 else 1.0

    result: dict[str, Any] = {
        "population_size": n_total,
        "targeted_count": n_calls,
        "targeted_share": round(n_calls / n_total, 4) if n_total > 0 else 0.0,
        "cost_per_call": round(float(cost_per_call), 2),
        "net_value_per_subscription": round(float(net_value_per_sub), 2),
        "break_even_probability": round(break_even, 4),
        "total_contact_cost": round(total_cost, 2),
        "expected": {
            "subscriptions": round(expected_subs, 2),
            "conversion_rate": round(expected_conv, 4),
            "gross_value": round(expected_gross, 2),
            "net_value": round(expected_net, 2),
        },
    }

    if y_true is not None:
        y_arr = np.asarray(y_true, dtype=int)
        total_pos = int(y_arr.sum())
        realized_subs = int(y_arr[mask].sum()) if n_calls > 0 else 0
        realized_gross = float(realized_subs * net_value_per_sub)
        realized_net = float(realized_gross - total_cost)
        realized_conv = float(realized_subs / n_calls) if n_calls > 0 else 0.0
        realized_recall = float(realized_subs / total_pos) if total_pos > 0 else 0.0
        base_rate = float(y_arr.mean()) if n_total > 0 else 0.0
        realized_lift = float(realized_conv / base_rate) if base_rate > 0 else 0.0

        result["realized_holdout"] = {
            "subscriptions": realized_subs,
            "conversion_rate": round(realized_conv, 4),
            "recall": round(realized_recall, 4),
            "lift": round(realized_lift, 4),
            "gross_value": round(realized_gross, 2),
            "net_value": round(realized_net, 2),
        }

    return result


def simulate_threshold_targeting(
    probs: np.ndarray,
    cost_per_call: float,
    net_value_per_sub: float,
    threshold: float,
    y_true: np.ndarray | None = None,
) -> dict[str, Any]:
    """Select all customers with predicted probability >= threshold."""
    probs_arr = np.asarray(probs, dtype=float)
    mask = probs_arr >= threshold
    out = _evaluate_selection(probs_arr, mask, cost_per_call, net_value_per_sub, y_true=y_true)
    out["mode"] = "threshold"
    out["threshold"] = round(float(threshold), 4)
    return out


def simulate_capacity_targeting(
    probs: np.ndarray,
    cost_per_call: float,
    net_value_per_sub: float,
    max_capacity: int,
    y_true: np.ndarray | None = None,
) -> dict[str, Any]:
    """Select the top-K customers ranked by predicted probability."""
    probs_arr = np.asarray(probs, dtype=float)
    k = max(0, min(int(max_capacity), len(probs_arr)))
    mask = np.zeros(len(probs_arr), dtype=bool)
    effective_threshold = 1.0
    if k > 0:
        top_idx = np.argsort(-probs_arr, kind="mergesort")[:k]
        mask[top_idx] = True
        effective_threshold = float(probs_arr[top_idx[-1]])

    out = _evaluate_selection(probs_arr, mask, cost_per_call, net_value_per_sub, y_true=y_true)
    out["mode"] = "top_k_capacity"
    out["max_capacity"] = int(k)
    out["effective_threshold"] = round(effective_threshold, 4)
    return out


def compare_targeting_strategies(
    df_scored: pd.DataFrame,
    cost_per_call: float = 5.0,
    net_value_per_sub: float = 100.0,
    threshold: float = 0.20,
    max_capacity: int = 1000,
    prob_col: str = "prob_calibrated",
    target_col: str | None = "target",
    seed: int = 42,
) -> dict[str, dict[str, Any]]:
    """Compare Random, Rule-Based, Model Threshold, and Model Top-K strategies."""
    probs = df_scored[prob_col].to_numpy(dtype=float)
    y_true = (
        df_scored[target_col].to_numpy(dtype=int)
        if (target_col is not None and target_col in df_scored.columns)
        else None
    )
    n = len(df_scored)
    k = max(0, min(int(max_capacity), n))

    # 1. Random selection of K customers (deterministic seed)
    rng = np.random.default_rng(seed)
    rand_mask = np.zeros(n, dtype=bool)
    if k > 0:
        rand_idx = rng.choice(n, size=k, replace=False)
        rand_mask[rand_idx] = True
    random_res = _evaluate_selection(
        probs, rand_mask, cost_per_call, net_value_per_sub, y_true=y_true
    )
    random_res["strategy_label"] = f"Random Selection (Top {k:,})"

    # 2. Rule-based heuristic: prior success OR (no housing loan AND balance >= 1000), capped at K
    rule_raw = (df_scored["poutcome"] == "success") | (
        (df_scored["housing"] == "no") & (df_scored["balance"] >= 1000)
    )
    rule_indices = np.flatnonzero(rule_raw.to_numpy(dtype=bool))
    rule_mask = np.zeros(n, dtype=bool)
    if len(rule_indices) > k:
        # Prioritize prior success first, then highest balance within capacity
        rule_order = np.lexsort(
            (
                -df_scored["balance"].to_numpy()[rule_indices],
                -(df_scored["poutcome"].to_numpy()[rule_indices] == "success").astype(int),
            )
        )
        rule_mask[rule_indices[rule_order[:k]]] = True
    else:
        rule_mask[rule_indices] = True
    rule_res = _evaluate_selection(
        probs, rule_mask, cost_per_call, net_value_per_sub, y_true=y_true
    )
    rule_res["strategy_label"] = "Rule-Based Heuristic (Capped at K)"
    rule_res["rule_definition"] = "poutcome == 'success' OR (housing == 'no' AND balance >= 1000)"

    # 3. Model threshold targeting
    thresh_res = simulate_threshold_targeting(
        probs, cost_per_call, net_value_per_sub, threshold=threshold, y_true=y_true
    )
    thresh_res["strategy_label"] = f"Model Threshold (p >= {threshold:.2f})"

    # 4. Model Top-K capacity targeting
    topk_res = simulate_capacity_targeting(
        probs, cost_per_call, net_value_per_sub, max_capacity=k, y_true=y_true
    )
    topk_res["strategy_label"] = f"Model Top-K Capacity (K = {k:,})"

    return {
        "random_top_k": random_res,
        "rule_based": rule_res,
        "model_threshold": thresh_res,
        "model_top_k": topk_res,
    }


def sweep_thresholds(
    probs: np.ndarray,
    cost_per_call: float = 5.0,
    net_value_per_sub: float = 100.0,
    y_true: np.ndarray | None = None,
) -> list[dict[str, Any]]:
    """Evaluate threshold curve from 0.02 to 0.70 in 0.02 increments."""
    grid = np.round(np.arange(0.02, 0.71, 0.02), 2)
    return [
        simulate_threshold_targeting(
            probs, cost_per_call, net_value_per_sub, threshold=float(t), y_true=y_true
        )
        for t in grid
    ]


def sweep_capacities(
    probs: np.ndarray,
    cost_per_call: float = 5.0,
    net_value_per_sub: float = 100.0,
    y_true: np.ndarray | None = None,
) -> list[dict[str, Any]]:
    """Evaluate Top-K capacity curve across operational call budgets."""
    n = len(probs)
    candidates = [200, 400, 600, 800, 1000, 1500, 2000, 2500, 3000, 4000, 5000, n]
    unique_k = sorted({min(k, n) for k in candidates if k > 0})
    return [
        simulate_capacity_targeting(
            probs, cost_per_call, net_value_per_sub, max_capacity=k, y_true=y_true
        )
        for k in unique_k
    ]


def economic_sensitivity_grid(
    probs: np.ndarray,
    max_capacity: int = 1000,
    cost_values: list[float] | None = None,
    value_values: list[float] | None = None,
    y_true: np.ndarray | None = None,
) -> list[dict[str, Any]]:
    """Compute 2D sensitivity grid over cost per call and net value per subscription."""
    costs = cost_values or [2.0, 5.0, 8.0, 12.0, 20.0]
    values = value_values or [50.0, 75.0, 100.0, 150.0, 200.0]
    rows: list[dict[str, Any]] = []

    for c in costs:
        for v in values:
            sim_k = simulate_capacity_targeting(
                probs,
                cost_per_call=c,
                net_value_per_sub=v,
                max_capacity=max_capacity,
                y_true=y_true,
            )
            optimal_t = min(0.95, max(0.01, c / v))
            sim_opt = simulate_threshold_targeting(
                probs, cost_per_call=c, net_value_per_sub=v, threshold=optimal_t, y_true=y_true
            )
            rows.append(
                {
                    "cost_per_call": float(c),
                    "net_value_per_subscription": float(v),
                    "break_even_threshold": round(optimal_t, 4),
                    "top_k_expected_net_value": sim_k["expected"]["net_value"],
                    "top_k_realized_net_value": (
                        sim_k["realized_holdout"]["net_value"]
                        if "realized_holdout" in sim_k
                        else None
                    ),
                    "optimal_threshold_targeted_count": sim_opt["targeted_count"],
                    "optimal_threshold_expected_net_value": sim_opt["expected"]["net_value"],
                }
            )
    return rows
