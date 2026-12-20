"""Telefon raqamini normallashtirish — sof funksiya, bazasiz unit test."""

import pytest

from app.core.phone import normalize_uz_phone


@pytest.mark.parametrize(
    "raw",
    ["+998901234567", "998901234567", "901234567", "+998 90 123-45-67", "(90) 123 45 67"],
)
def test_valid_formats_normalize_to_one(raw: str) -> None:
    assert normalize_uz_phone(raw) == "+998901234567"


@pytest.mark.parametrize("raw", ["12345", "+7 901 234 56 78", "99890123456a", "+9989012345678"])
def test_invalid_numbers_rejected(raw: str) -> None:
    with pytest.raises(ValueError):
        normalize_uz_phone(raw)
