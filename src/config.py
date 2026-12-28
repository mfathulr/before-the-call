"""Configuration loading utilities for Before the Call."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml

PROJECT_ROOT = Path(__file__).resolve().parents[1]
CONFIGS_DIR = PROJECT_ROOT / "configs"


def load_yaml_config(filename: str, configs_dir: Path | None = None) -> dict[str, Any]:
    """Load a single YAML configuration file from the configs directory."""
    base_dir = configs_dir if configs_dir is not None else CONFIGS_DIR
    path = base_dir / filename
    if not path.exists():
        raise FileNotFoundError(f"Configuration file not found: {path}")
    with path.open("r", encoding="utf-8") as handle:
        data = yaml.safe_load(handle)
    if not isinstance(data, dict):
        raise ValueError(f"Configuration file must contain a YAML mapping: {path}")
    return data


def load_all_configs(configs_dir: Path | None = None) -> dict[str, dict[str, Any]]:
    """Load the core project, data, features, and evaluation configurations."""
    config_files = {
        "project": "project.yaml",
        "data": "data.yaml",
        "features": "features.yaml",
        "evaluation": "evaluation.yaml",
    }
    return {
        key: load_yaml_config(filename, configs_dir=configs_dir)
        for key, filename in config_files.items()
    }


def resolve_project_path(relative_path: str | Path, root: Path | None = None) -> Path:
    """Resolve a path relative to the repository root."""
    base_root = root if root is not None else PROJECT_ROOT
    return (base_root / relative_path).resolve()
