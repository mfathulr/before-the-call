"""Pydantic request schemas for the Before the Call Decision API."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

ExperimentName = Literal["experiment_a", "experiment_b"]
TargetingMode = Literal["threshold", "top_k_capacity"]


class SimulationRequest(BaseModel):
    """Parameters for dynamic campaign targeting and economic simulation."""

    experiment: ExperimentName = "experiment_b"
    cost_per_call: float = Field(default=5.0, ge=0.0, le=500.0)
    net_value_per_subscription: float = Field(default=100.0, gt=0.0, le=10000.0)
    threshold: float = Field(default=0.20, ge=0.01, le=0.99)
    max_capacity: int = Field(default=1000, ge=1, le=6782)
