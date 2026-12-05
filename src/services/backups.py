from __future__ import annotations

import shutil
import sqlite3
import time
from pathlib import Path

from ..db.session import data_dir, database_path, reset_engine


def backup(tag: str = "manual") -> Path:
    source = database_path()
    if not source.exists():
        raise ValueError("O banco ainda não existe.")
    directory = data_dir() / "backups"
    directory.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    target = directory / f"app-{stamp}-{tag}.db"
    src = sqlite3.connect(source)
    dst = sqlite3.connect(target)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()
    backups = sorted(directory.glob("app-*.db"))
    for old in backups[:-20]:
        old.unlink(missing_ok=True)
    return target


def list_backups() -> list[dict]:
    directory = data_dir() / "backups"
    if not directory.exists():
        return []
    return [
        {
            "name": path.name,
            "size": path.stat().st_size,
            "modified_at": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(path.stat().st_mtime)),
        }
        for path in sorted(directory.glob("app-*.db"), reverse=True)
    ]


def restore(upload_path: Path) -> None:
    with sqlite3.connect(upload_path) as connection:
        tables = {
            row[0]
            for row in connection.execute("select name from sqlite_master where type='table'")
        }
    required = {"members", "periods", "events", "assignments", "roles", "templates"}
    if not required.issubset(tables):
        raise ValueError("O arquivo não parece ser um banco do app Escala.")
    backup("pre-restore")
    target = database_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    reset_engine()
    for suffix in ("-wal", "-shm"):
        target.with_name(target.name + suffix).unlink(missing_ok=True)
    shutil.copy2(upload_path, target)
    reset_engine()
