from datetime import date as Date
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

from ..ai_helpers import normalize_category_id


class TransacaoTexto(BaseModel):
    texto: str = Field(min_length=1)


class ExtracaoTransacao(BaseModel):
    description: Optional[str] = None
    amount: float
    date: Optional[Date] = None
    tipo: Literal["receita", "despesa"]
    categoria_id: Optional[int] = None
    forma_pagamento: Optional[str] = None

    @field_validator("date", mode="before")
    @classmethod
    def invalid_date_is_none(cls, value):
        if value is None or isinstance(value, Date):
            return value
        if isinstance(value, str):
            try:
                parsed_date = Date.fromisoformat(value)
            except ValueError:
                return None
            return parsed_date if parsed_date.isoformat() == value else None
        return None

    @field_validator("amount")
    @classmethod
    def amount_must_be_positive(cls, value: float) -> float:
        if value <= 0:
            raise ValueError("amount must be greater than zero")
        return value

    @field_validator("categoria_id", mode="before")
    @classmethod
    def invalid_category_id_is_uncertain(cls, value):
        return normalize_category_id(value)
