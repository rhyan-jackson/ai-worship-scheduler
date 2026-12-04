from __future__ import annotations

import subprocess
import sys

from .db.session import database_path
from .services.backups import backup


def main() -> None:
    if database_path().exists():
        try:
            path = backup("pre-migrate")
            print(f"Backup criado: {path}")
        except Exception as exc:  # pragma: no cover - best effort
            print(f"Aviso: não foi possível criar o backup antes da migration: {exc}")
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)


if __name__ == "__main__":
    main()
