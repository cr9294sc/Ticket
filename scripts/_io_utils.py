"""Private atomic file persistence helpers for scripts/."""

from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path


def atomic_write_bytes(dest_path: str | Path, data: bytes) -> None:
    """Write bytes to a sibling temp file, fsync, and atomically replace target."""
    target = Path(dest_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(
        dir=target.parent,
        prefix=f".{target.name}.",
        suffix=".tmp",
    )
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_path, target)
    except BaseException:
        if os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except OSError:
                # Preserve the original failure when best-effort temp cleanup fails.
                pass
        raise


def atomic_write_json(dest_path: str | Path, payload: object) -> None:
    """Serialize payload in memory first so encoding errors leave no temp file."""
    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    atomic_write_bytes(dest_path, encoded)


def _strip_metadata_keys(payload: object, ignore_metadata_keys: tuple[str, ...]) -> object:
    if (
        not ignore_metadata_keys
        or not isinstance(payload, dict)
        or not isinstance(payload.get("metadata"), dict)
    ):
        return payload
    cleaned_metadata = {
        key: value
        for key, value in payload["metadata"].items()
        if key not in ignore_metadata_keys
    }
    return {**payload, "metadata": cleaned_metadata}


def write_json_if_changed(
    dest_path: str | Path,
    payload: object,
    *,
    ignore_metadata_keys: tuple[str, ...] = (),
) -> bool:
    """Write JSON atomically only when semantic content differs from the existing file."""
    target = Path(dest_path)
    if target.exists():
        try:
            existing = json.loads(target.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            existing = None
        if existing is not None:
            if _strip_metadata_keys(existing, ignore_metadata_keys) == _strip_metadata_keys(
                payload, ignore_metadata_keys
            ):
                return False
    atomic_write_json(target, payload)
    return True
