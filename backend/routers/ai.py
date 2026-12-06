import logging
from datetime import date as Date
from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from ..ai_helpers import category_type_for_transaction, resolve_transaction_category
from ..core.config import settings
from ..core.security import (
    get_approved_authenticated_user,
    get_user_categories,
)
from ..schemas.ai import TransacaoTexto
from ..services.ai_parser import AIParserError, ai_client, parse_transaction_text


router = APIRouter(tags=["ia"])
allowed_payment_methods = {
    "Pix",
    "Cartão de crédito",
    "Cartão de débito",
    "Dinheiro",
    "Boleto",
    "Transferência",
}


@router.post("/ia/processar-transacao")
def processar_transacao_com_ia(
    dados: TransacaoTexto,
    authenticated: tuple[Any, str] = Depends(get_approved_authenticated_user),
):
    if ai_client is None:
        logging.error(
            "Integração Gemini não configurada: defina GOOGLE_API_KEY ou GEMINI_API_KEY."
        )
        raise HTTPException(
            status_code=503,
            detail="Integração de IA não configurada no servidor.",
        )

    phase = "preparação da requisição"
    try:
        user, access_token = authenticated
        categories = get_user_categories(access_token, user.id)
        dados_ia = parse_transaction_text(dados.texto, categories)
        phase = "parsing e validação da resposta do Gemini"
        expected_category_type = category_type_for_transaction(dados_ia.tipo)
        matching_categories = [
            category
            for category in categories
            if category.get("type") == expected_category_type
        ]
        if not matching_categories:
            category_label = "receita" if dados_ia.tipo == "receita" else "despesa"
            raise HTTPException(
                status_code=422,
                detail=f"Cadastre uma categoria de {category_label} antes de salvar a movimentação.",
            )

        selected_category, used_category_fallback = resolve_transaction_category(
            matching_categories,
            expected_category_type,
            dados_ia.categoria_id,
        )
        if selected_category is None:
            category_label = "receita" if dados_ia.tipo == "receita" else "despesa"
            raise HTTPException(
                status_code=422,
                detail=f"Cadastre uma categoria de {category_label} antes de salvar a movimentação.",
            )
        if used_category_fallback:
            logging.warning(
                "Gemini não sugeriu uma categoria válida; usando fallback seguro "
                "(tipo=%s, categoria_id=%s).",
                dados_ia.tipo,
                selected_category["id"],
            )

        extraction = dados_ia.model_dump(mode="json")
        extraction["description"] = (dados_ia.description or "").strip() or dados.texto.strip()
        extraction["date"] = (dados_ia.date or Date.today()).isoformat()
        extraction["categoria_id"] = selected_category["id"]
        extraction["categoria"] = selected_category["name"]
        suggested_payment = (dados_ia.forma_pagamento or "").strip()
        extraction["forma_pagamento"] = (
            suggested_payment if suggested_payment in allowed_payment_methods else "Pix"
        )
        return {
            "mensagem": "Texto interpretado pela IA com sucesso.",
            "extracao_ia": extraction,
        }

    except HTTPException:
        raise
    except Exception as exc:
        if isinstance(exc, AIParserError):
            phase = exc.phase
            reported_error = exc.original_exception
        else:
            reported_error = exc
        error_message = str(reported_error)
        for secret in settings.secret_values:
            if secret:
                error_message = error_message.replace(secret, "[REDACTED]")

        if settings.app_env != "production":
            logging.error(
                "Falha na etapa '%s' ao processar transação com Gemini "
                "(model=%s, exception=%s: %s).",
                phase,
                settings.gemini_model,
                type(reported_error).__name__,
                error_message,
            )
        else:
            logging.error(
                "Falha na etapa '%s' ao processar transação com Gemini "
                "(model=%s, exception=%s).",
                phase,
                settings.gemini_model,
                type(reported_error).__name__,
            )
        raise HTTPException(
            status_code=502,
            detail="Não foi possível interpretar a transação com a IA.",
        ) from reported_error
