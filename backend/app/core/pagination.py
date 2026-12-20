"""Sahifalash (pagination).

Ro'yxat endpoint'lari hech qachon "hamma qatorlarni" qaytarmaydi:
100 000 foydalanuvchini bitta javobda yuborish serverni ham, brauzerni
ham qotiradi. Har doim `limit` (nechta) va `offset` (nechanchidan)
bo'ladi, javobda esa `total` — frontend sahifalar sonini hisoblaydi.
"""

from typing import Annotated, Generic, TypeVar

from fastapi import Depends, Query
from pydantic import BaseModel

T = TypeVar("T")


class PageParams(BaseModel):
    limit: int
    offset: int


def page_params(
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> PageParams:
    return PageParams(limit=limit, offset=offset)


Pagination = Annotated[PageParams, Depends(page_params)]


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    limit: int
    offset: int
