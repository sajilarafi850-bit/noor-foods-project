from typing import Annotated, Any

from fastapi import APIRouter, Query

from .. import crud
from ..dependencies import SessionDep
from ..models import RiderRead

router = APIRouter(prefix="/riders", tags=["riders"])


@router.get("", response_model=list[RiderRead])
def list_riders(
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Any:
    return crud.list_riders(session, limit=limit, offset=offset)