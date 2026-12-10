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
