"""In-memory cached loader for precomputed analytical artifacts."""

from __future__ import annotations

import json
from functools import lru_cache
from typing import Any

import pandas as pd

from src.config import load_all_configs, resolve_project_path


@lru_cache(maxsize=1)
def load_manifest() -> dict[str, Any]:
    path = resolve_project_path("artifacts/application/manifest.json")
    return json.loads(path.read_text(encoding="utf-8"))


@lru_cache(maxsize=8)
def load_json_artifact(relative_path: str) -> dict[str, Any]:
    path = resolve_project_path(relative_path)
    return json.loads(path.read_text(encoding="utf-8"))


@lru_cache(maxsize=2)
def load_scored_customers(experiment: str) -> pd.DataFrame:
    manifest = load_manifest()
    key = f"scored_customers_{experiment}"
    if key not in manifest["files"]:
        raise KeyError(f"Unknown experiment: {experiment}")
    path = resolve_project_path(manifest["files"][key])
    return pd.read_parquet(path)


@lru_cache(maxsize=1)
def load_project_configs() -> dict[str, Any]:
    return load_all_configs()
