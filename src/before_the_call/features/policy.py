"""Feature availability policy and data leakage guards."""

from __future__ import annotations

from typing import Iterable

from before_the_call.config import load_all_configs

LEAKAGE_COLUMNS = frozenset({"duration", "campaign"})


def get_experiment_columns(experiment_name: str) -> list[str]:
    """Return the exact raw input columns permitted for a given experiment track."""
    cfg = load_all_configs()["features"]
    policy = cfg["feature_policy"]
    experiments = cfg["experiments"]

    if experiment_name not in experiments:
        valid = ", ".join(sorted(experiments.keys()))
        raise ValueError(f"Unknown experiment '{experiment_name}'. Valid options: {valid}")

    exp_cfg = experiments[experiment_name]
    columns = (
        list(policy["strict_pre_campaign"]["numerical"])
        + list(policy["strict_pre_campaign"]["categorical"])
    )

    if exp_cfg.get("include_conditional_contact", False):
        columns += (
            list(policy["conditional_pre_contact_extra"]["numerical"])
            + list(policy["conditional_pre_contact_extra"]["categorical"])
        )

    if exp_cfg.get("include_leakage_demo", False):
        columns.append("duration")

    return columns


def assert_no_leakage(
    columns: Iterable[str],
    allow_diagnostic: bool = False,
) -> None:
    """Raise ValueError if any post-contact or active-campaign leakage column is present."""
    if allow_diagnostic:
        return
    present = set(columns).intersection(LEAKAGE_COLUMNS)
    if present:
        found = ", ".join(sorted(present))
        raise ValueError(
            f"Leakage columns detected in modeling feature set: {found}. "
            "Exclude 'duration' and 'campaign' from primary models."
        )
