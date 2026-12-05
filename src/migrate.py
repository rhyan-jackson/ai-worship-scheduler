from __future__ import annotations

import sqlite3
import subprocess
import sys

from .db.session import database_path
from .services.backups import backup


def _stamp_legacy_database() -> bool:
    path = database_path()
    if not path.exists():
        return False
    connection = sqlite3.connect(path)
    try:
        tables = {
            row[0]
            for row in connection.execute("select name from sqlite_master where type='table'")
        }
        version_count = (
            connection.execute("select count(*) from alembic_version").fetchone()[0]
            if "alembic_version" in tables
            else 0
        )
    finally:
        connection.close()
    if "members" in tables and version_count == 0:
        subprocess.run([sys.executable, "-m", "alembic", "stamp", "head"], check=True)
        print("Banco existente marcado na migration atual.")
        return True
    return False


def main() -> None:
    if database_path().exists():
        try:
            path = backup("pre-migrate")
            print(f"Backup criado: {path}")
        except Exception as exc:  # pragma: no cover - best effort
            print(f"Aviso: não foi possível criar o backup antes da migration: {exc}")
    _stamp_legacy_database()
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)


if __name__ == "__main__":
    main()
