import logging
from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from ai_helpers import category_type_for_transaction
from core.security import (
    get_approved_authenticated_user,
    get_user_categories,
    get_user_supabase_client,
)
from schemas.lancamento import LancamentoCreate, LancamentoUpdate


router = APIRouter(tags=["lancamentos"])


@router.get("/lancamentos")
def get_lancamentos(
    authenticated: tuple[Any, str] = Depends(get_approved_authenticated_user),
):
    user, access_token = authenticated
    try:
        response = (
            get_user_supabase_client(access_token)
            .table("lancamento")
            .select("*")
            .eq("user_id", user.id)
            .execute()
        )
        return {"data": response.data}
    except Exception as exc:
        logging.exception("Falha ao carregar lançamentos do usuário autenticado.")
        raise HTTPException(
            status_code=500, detail="Não foi possível carregar os lançamentos."
        ) from exc


@router.post("/lancamentos")
def create_lancamento(
    lancamento: LancamentoCreate,
    authenticated: tuple[Any, str] = Depends(get_approved_authenticated_user),
):
    user, access_token = authenticated
    categories = get_user_categories(access_token, user.id)
    expected_category_type = category_type_for_transaction(lancamento.tipo)
    matching_categories = [
        category
        for category in categories
        if category.get("type") == expected_category_type
    ]
    if not matching_categories:
        category_label = "receita" if lancamento.tipo == "receita" else "despesa"
        raise HTTPException(
            status_code=422,
            detail=f"Cadastre uma categoria de {category_label} antes de criar o lançamento.",
        )
    if not any(
        category.get("id") == lancamento.categoria_id
        for category in matching_categories
    ):
        raise HTTPException(
            status_code=422,
            detail="A categoria selecionada não pertence ao seu usuário ou não corresponde ao tipo do lançamento.",
        )

    data = lancamento.model_dump(exclude_none=True)
    data["favorecido_id"] = lancamento.favorecido_id
    data["user_id"] = user.id

    try:
        user_supabase = get_user_supabase_client(access_token)
        response = user_supabase.table("lancamento").insert(data).select("id").execute()
        return {"message": "Lançamento cadastrado com sucesso!", "data": response.data}
    except Exception as exc:
        logging.exception("Falha ao inserir lançamento para o usuário autenticado.")
        raise HTTPException(
            status_code=500, detail="Não foi possível salvar o lançamento."
        ) from exc


@router.patch("/lancamentos/{lancamento_id}")
def update_lancamento(
    lancamento_id: str,
    lancamento: LancamentoUpdate,
    authenticated: tuple[Any, str] = Depends(get_approved_authenticated_user),
):
    user, access_token = authenticated
    description = lancamento.description.strip()
    if not description:
        raise HTTPException(status_code=422, detail="Informe uma descrição.")

    categories = get_user_categories(access_token, user.id)
    expected_category_type = category_type_for_transaction(lancamento.tipo)
    if not any(
        category.get("id") == lancamento.categoria_id
        and category.get("type") == expected_category_type
        for category in categories
    ):
        raise HTTPException(
            status_code=422,
            detail="A categoria selecionada não pertence ao seu usuário ou não corresponde ao tipo do lançamento.",
        )

    data = lancamento.model_dump()
    data["description"] = description
    try:
        response = (
            get_user_supabase_client(access_token)
            .table("lancamento")
            .update(data)
            .eq("id", lancamento_id)
            .eq("user_id", user.id)
            .select("id")
            .execute()
        )
        if not response.data:
            raise HTTPException(
                status_code=404,
                detail="Lançamento não encontrado ou sem permissão para edição.",
            )
        return {"message": "Lançamento atualizado com sucesso!", "data": response.data}
    except HTTPException:
        raise
    except Exception as exc:
        logging.exception("Falha ao atualizar lançamento do usuário autenticado.")
        raise HTTPException(
            status_code=500, detail="Não foi possível atualizar o lançamento."
        ) from exc
