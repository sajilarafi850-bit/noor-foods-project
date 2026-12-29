from typing import Annotated, Any

from fastapi import APIRouter, Query

from .. import crud
from ..dependencies import SessionDep
from ..models import CityRead

router = APIRouter(prefix="/cities", tags=["cities"])


@router.get("", response_model=list[CityRead])
def list_cities(
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Any:
    return crud.list_cities(session, limit=limit, offset=offset)