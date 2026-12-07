from datetime import date as Date
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator


class LancamentoCreate(BaseModel):
    description: Optional[str] = None
    amount: float = Field(gt=0)
    date: Optional[str] = None
    tipo: Literal["receita", "despesa"]
    categoria_id: int = Field(gt=0)
    favorecido_id: Optional[int] = None
    banco_id: Optional[int] = None
    forma_pagamento_id: Optional[int] = None


class LancamentoUpdate(BaseModel):
    description: str = Field(min_length=1)
    amount: float = Field(gt=0)
    date: str = Field(min_length=1)
    tipo: Literal["receita", "despesa"]
    categoria_id: int = Field(gt=0)
    favorecido_id: Optional[int] = None
    forma_pagamento_id: Optional[int] = None

    @field_validator("date")
    @classmethod
    def validate_date(cls, value: str) -> str:
        try:
            Date.fromisoformat(value)
        except ValueError as exc:
            raise ValueError("Informe uma data válida.") from exc
        return value
