"""Integration tests for the FastAPI Decision Lab backend."""

from __future__ import annotations

from fastapi.testclient import TestClient

from backend.main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["scored_population"] == 6782


def test_overview_and_models_endpoints() -> None:
    for exp in ["experiment_a", "experiment_b"]:
        ov = client.get(f"/api/overview?experiment={exp}")
        assert ov.status_code == 200
        assert ov.json()["experiment"] == exp
        assert ov.json()["test_metrics"]["roc_auc"] > 0.70
        assert len(ov.json()["tier_summary"]) == 3

        mod = client.get(f"/api/models?experiment={exp}")
        assert mod.status_code == 200
        data = mod.json()
        assert len(data["candidates"]) >= 6
        assert len(data["roc_curve"]) >= 10
        assert "trials" in data["optuna"]


def test_calibration_fairness_and_methodology_endpoints() -> None:
    cal = client.get("/api/calibration?experiment=experiment_b")
    assert cal.status_code == 200
    assert "calibration_comparison" in cal.json()["data"]

    fair = client.get("/api/fairness?experiment=experiment_b")
    assert fair.status_code == 200
    assert "age_group" in fair.json()["data"]["subgroups"]

    meth = client.get("/api/methodology?experiment=experiment_b")
    assert meth.status_code == 200
    assert "duration" in meth.json()["feature_policy"]["excluded_leakage"]


def test_simulate_endpoint_responds_to_custom_parameters() -> None:
    res_low = client.post(
        "/api/simulate",
        json={
            "experiment": "experiment_b",
            "cost_per_call": 5.0,
            "net_value_per_subscription": 100.0,
            "threshold": 0.20,
            "max_capacity": 500,
        },
    )
    res_high = client.post(
        "/api/simulate",
        json={
            "experiment": "experiment_b",
            "cost_per_call": 5.0,
            "net_value_per_subscription": 100.0,
            "threshold": 0.20,
            "max_capacity": 1500,
        },
    )
    assert res_low.status_code == 200
    assert res_high.status_code == 200
    assert res_low.json()["strategy_comparison"]["model_top_k"]["targeted_count"] == 500
    assert res_high.json()["strategy_comparison"]["model_top_k"]["targeted_count"] == 1500


def test_customers_pagination_filtering_and_csv_export() -> None:
    resp = client.get(
        "/api/customers?experiment=experiment_b&job=retired&tier=Tier%201%3A%20High&page=1&page_size=10"
    )
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["items"]) <= 10
    assert all(item["job"] == "retired" for item in body["items"])
    assert all(item["priority_tier"] == "Tier 1: High" for item in body["items"])
    assert len(body["items"][0]["top_drivers"]) == 5

    export = client.get(
        "/api/customers/export?experiment=experiment_b&mode=top_k_capacity&max_capacity=25&selected_only=true"
    )
    assert export.status_code == 200
    assert "text/csv" in export.headers["content-type"]
    lines = [line for line in export.text.splitlines() if line.strip()]
    assert len(lines) == 26  # 1 header + 25 rows
    assert "priority_tier" in lines[0]


def test_invalid_experiment_returns_422() -> None:
    resp = client.get("/api/overview?experiment=nonexistent")
    assert resp.status_code == 422
