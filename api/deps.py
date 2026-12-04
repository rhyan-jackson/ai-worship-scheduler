from __future__ import annotations

from typing import Annotated

from fastapi import Depends
from sqlalchemy.orm import Session

from src.db.session import db_session

SessionDep = Annotated[Session, Depends(db_session)]
