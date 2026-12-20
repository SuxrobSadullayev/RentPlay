"""Foydalanuvchi endpoint'lari (TZ 19.2)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.modules.auth.dependencies import CurrentAuth, CurrentUser, DbSession
from app.modules.users.schemas import ChangePasswordIn, PublicUserOut, UserOut, UserUpdateIn
from app.modules.users.service import UserService

router = APIRouter(prefix="/users", tags=["users"])


def get_user_service(db: DbSession) -> UserService:
    return UserService(db)


Service = Annotated[UserService, Depends(get_user_service)]


@router.get("/me", response_model=UserOut)
async def get_me(user: CurrentUser) -> UserOut:
    return UserOut.from_user(user)


@router.patch("/me", response_model=UserOut)
async def update_me(data: UserUpdateIn, user: CurrentUser, service: Service) -> UserOut:
    """Ism va familiyani o'zgartirish."""
    return UserOut.from_user(await service.update_profile(user, data))


@router.post("/me/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(data: ChangePasswordIn, auth: CurrentAuth, service: Service) -> None:
    """Parolni almashtirish. Boshqa qurilmalardagi sessiyalar yopiladi."""
    await service.change_password(auth.user, data.current_password, data.new_password, auth.session_id)


@router.post("/me/become-host", response_model=UserOut)
async def become_host(user: CurrentUser, service: Service) -> UserOut:
    """Host rolini olish (e'lon joylashtirish uchun)."""
    return UserOut.from_user(await service.become_host(user))


# Diqqat: bu /me'dan KEYIN turishi shart. Aks holda "/users/me" so'rovi
# "/users/{user_id}" ga tushib, "me" UUID emas degan 422 xato berardi.
@router.get("/{user_id}", response_model=PublicUserOut)
async def get_public_profile(user_id: uuid.UUID, service: Service) -> PublicUserOut:
    """Boshqa foydalanuvchining ochiq profili. Token shart emas (Guest ham ko'ra oladi)."""
    return PublicUserOut.from_user(await service.get_public(user_id))
