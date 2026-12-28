"""Unit tests for configuration loading and core policy invariants."""

from __future__ import annotations

from before_the_call.config import PROJECT_ROOT, load_all_configs, resolve_project_path


def test_load_all_configs_contains_expected_sections() -> None:
    configs = load_all_configs()
    assert set(configs.keys()) == {"project", "data", "features", "evaluation"}
    assert configs["project"]["project"]["slug"] == "before-the-call"
    assert configs["data"]["dataset"]["variant"] == "bank-full.csv"


def test_split_proportions_sum_to_one() -> None:
    split = load_all_configs()["data"]["split"]
    total = split["train_size"] + split["validation_size"] + split["test_size"]
    assert abs(total - 1.0) < 1e-9


def test_leakage_features_are_excluded_from_primary_sets() -> None:
    policy = load_all_configs()["features"]["feature_policy"]
    excluded = set(policy["excluded_leakage"])
    assert {"duration", "campaign"}.issubset(excluded)

    strict_features = set(
        policy["strict_pre_campaign"]["numerical"]
        + policy["strict_pre_campaign"]["categorical"]
    )
    conditional_features = set(
        policy["conditional_pre_contact_extra"]["numerical"]
        + policy["conditional_pre_contact_extra"]["categorical"]
    )

    assert strict_features.isdisjoint(excluded)
    assert conditional_features.isdisjoint(excluded)


def test_resolve_project_path_returns_absolute_path() -> None:
    resolved = resolve_project_path("configs/project.yaml")
    assert resolved.is_absolute()
    assert resolved == (PROJECT_ROOT / "configs" / "project.yaml").resolve()
