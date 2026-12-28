"""Dataset download and integrity verification for UCI Bank Marketing."""

from __future__ import annotations

import hashlib
import io
import json
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests

from before_the_call.config import load_all_configs, resolve_project_path


def compute_sha256(file_path: Path) -> str:
    """Compute SHA-256 hex digest of a local file."""
    hasher = hashlib.sha256()
    with file_path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            hasher.update(chunk)
    return hasher.hexdigest()


def _extract_bank_full_from_zip(zip_bytes: bytes, target_path: Path) -> Path:
    """Extract bank-full.csv from the UCI archive (handling nested bank.zip)."""
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as outer_zip:
        names = outer_zip.namelist()
        for name in names:
            if Path(name).name == "bank-full.csv":
                target_path.parent.mkdir(parents=True, exist_ok=True)
                target_path.write_bytes(outer_zip.read(name))
                return target_path

        for name in names:
            if Path(name).name == "bank.zip":
                nested_bytes = outer_zip.read(name)
                with zipfile.ZipFile(io.BytesIO(nested_bytes)) as inner_zip:
                    for inner_name in inner_zip.namelist():
                        if Path(inner_name).name == "bank-full.csv":
                            target_path.parent.mkdir(parents=True, exist_ok=True)
                            target_path.write_bytes(inner_zip.read(inner_name))
                            return target_path

    raise FileNotFoundError("bank-full.csv was not found inside the downloaded UCI archive.")


def download_bank_marketing(
    force: bool = False,
    timeout_seconds: int = 60,
) -> dict[str, Any]:
    """Download UCI Bank Marketing bank-full.csv and write its integrity manifest."""
    configs = load_all_configs()
    data_cfg = configs["data"]["dataset"]
    raw_path = resolve_project_path(configs["project"]["paths"]["raw_data"])
    manifest_path = (
        resolve_project_path(configs["project"]["paths"]["reports_dir"])
        / "data_quality"
        / "dataset_manifest.json"
    )

    if force or not raw_path.exists():
        response = requests.get(data_cfg["zip_url"], timeout=timeout_seconds)
        response.raise_for_status()
        _extract_bank_full_from_zip(response.content, raw_path)

    sha256 = compute_sha256(raw_path)
    file_size = raw_path.stat().st_size

    manifest = {
        "dataset_name": data_cfg["name"],
        "uci_id": data_cfg["uci_id"],
        "variant": data_cfg["variant"],
        "license": data_cfg["license"],
        "source_url": data_cfg["source_url"],
        "download_url": data_cfg["zip_url"],
        "local_relative_path": configs["project"]["paths"]["raw_data"],
        "file_size_bytes": file_size,
        "sha256": sha256,
        "verified_at_utc": datetime.now(timezone.utc).isoformat(),
    }

    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest
