import logging
from datetime import date, datetime, timezone
import math
from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from ai_helpers import category_type_for_transaction, resolve_transaction_category
from core.security import (
    get_approved_authenticated_user,
    get_service_supabase_client,
    get_user_categories,
    get_user_supabase_client,
)
from schemas.pluggy import (
    PluggyConnectTokenResponse,
    PluggyItemResponse,
    PluggySyncResponse,
    PluggyWebhookPayload,
)
from services.pluggy_service import (
    PluggyAPIError,
    PluggyConfigurationError,
    PluggyRequestRejectedError,
    PluggyServiceError,
    pluggy_service,
)


router = APIRouter(prefix="/pluggy", tags=["pluggy"])


def _raise_pluggy_error(exc: PluggyServiceError) -> None:
    endpoint = getattr(exc, "endpoint", "não identificado")
    response_status = getattr(exc, "status_code", None)
    response_summary = getattr(exc, "response_summary", None)
    logging.warning(
        "Falha na integração Pluggy endpoint=%s exception_type=%s message=%s "
        "status_code=%s response=%s",
        endpoint,
        type(exc).__name__,
        str(exc),
        response_status,
        response_summary,
    )

    if isinstance(exc, PluggyConfigurationError):
        status_code = 503
        detail = "Integração Pluggy não configurada no servidor."
    elif isinstance(exc, PluggyRequestRejectedError):
        status_code = 422
        detail = str(exc)
    elif isinstance(exc, PluggyAPIError) and exc.status_code in {401, 403}:
        status_code = 503
        detail = (
            "Credenciais inválidas na integração Pluggy. "
            "Verifique PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET."
        )
    elif isinstance(exc, PluggyAPIError) and exc.status_code in {400, 422}:
        status_code = 422
        detail = (
            "A Pluggy rejeitou a requisição: "
            f"{exc.response_summary or 'motivo não informado.'}"
        )
    else:
        status_code = 502
        detail = "Não foi possível consultar a API do Pluggy."
    raise HTTPException(status_code=status_code, detail=detail) from exc


def _ensure_unique_conflict(exc: Exception) -> bool:
    return getattr(exc, "code", None) == "23505" or "23505" in str(exc)


def _upsert_partial_unique(
    supabase: Any,
    table_name: str,
    user_id: str,
    key_name: str,
    key_value: str,
    insert_values: dict[str, Any],
    update_values: dict[str, Any],
) -> bool:
    table = supabase.table(table_name)

    def find_existing() -> dict[str, Any] | None:
        response = (
            table.select("id")
            .eq("user_id", user_id)
            .eq(key_name, key_value)
            .limit(1)
            .execute()
        )
        return response.data[0] if response.data else None

    existing = find_existing()
    if existing:
        (
            table.update(update_values)
            .eq("id", existing["id"])
            .eq("user_id", user_id)
            .execute()
        )
        return False

    try:
        table.insert(insert_values).execute()
        return True
    except Exception as exc:
        if not _ensure_unique_conflict(exc):
            raise
        existing = find_existing()
        if existing is None:
            raise
        (
            table.update(update_values)
            .eq("id", existing["id"])
            .eq("user_id", user_id)
            .execute()
        )
        return False


def _transaction_date(transaction: dict[str, Any]) -> str:
    value = transaction.get("date")
    if not isinstance(value, str) or not value:
        raise PluggyServiceError("Uma transação do Pluggy não possui data válida.")
    try:
        return date.fromisoformat(value[:10]).isoformat()
    except ValueError as exc:
        raise PluggyServiceError(
            "Uma transação do Pluggy possui uma data inválida."
        ) from exc


def _favorecido_id(
    transaction: dict[str, Any],
    favorecidos: list[dict[str, Any]],
    description: str,
) -> int | None:
    merchant = transaction.get("merchant")
    merchant_values: list[str] = []
    if isinstance(merchant, dict):
        merchant_values.extend(
            value
            for value in (merchant.get("name"), merchant.get("businessName"))
            if isinstance(value, str)
        )
    text = " ".join((description, *merchant_values)).casefold()
    matches = [
        favorecido
        for favorecido in favorecidos
        if isinstance(favorecido.get("nome"), str)
        and favorecido["nome"].strip()
        and favorecido["nome"].strip().casefold() in text
    ]
    if not matches:
        return None
    matches.sort(key=lambda favorecido: len(favorecido["nome"].strip()), reverse=True)
    return matches[0]["id"]


def _sync_item(
    item_id: str,
    user_id: str,
    supabase: Any,
    *,
    access_token: str | None = None,
    require_owner_check: bool = False,
) -> PluggySyncResponse:
    try:
        item = pluggy_service.get_item(item_id)
        if require_owner_check:
            existing_item = (
                supabase.table("pluggy_item")
                .select("id")
                .eq("user_id", user_id)
                .eq("pluggy_item_id", item_id)
                .limit(1)
                .execute()
            )
            if not existing_item.data and item.get("clientUserId") != user_id:
                raise HTTPException(
                    status_code=403,
                    detail="O item Pluggy não pertence ao usuário autenticado.",
                )

        if not access_token:
            user_supabase = supabase
            categories_response = (
                user_supabase.table("categoria")
                .select("id, name, type, is_system, user_id")
                .or_(f"user_id.is.null,user_id.eq.{user_id}")
                .execute()
            )
            categories = categories_response.data or []
        else:
            user_supabase = get_user_supabase_client(access_token)
            categories = get_user_categories(access_token, user_id)

        favored_response = (
            user_supabase.table("favorecido")
            .select("id, nome")
            .eq("user_id", user_id)
            .execute()
        )
        favorecidos = favored_response.data or []

        accounts_imported = 0
        accounts_updated = 0
        transactions_imported = 0
        transactions_updated = 0

        for account in pluggy_service.get_accounts(item_id):
            account_id = account.get("id")
            account_name = account.get("marketingName") or account.get("name")
            if not isinstance(account_id, str) or not account_id:
                raise PluggyServiceError("Uma conta do Pluggy não possui identificador.")
            if not isinstance(account_name, str) or not account_name.strip():
                raise PluggyServiceError("Uma conta do Pluggy não possui nome.")

            imported = _upsert_partial_unique(
                user_supabase,
                "conta_bancaria",
                user_id,
                "pluggy_account_id",
                account_id,
                {
                    "user_id": user_id,
                    "pluggy_account_id": account_id,
                    "nome": account_name.strip(),
                },
                {"nome": account_name.strip()},
            )
            if imported:
                accounts_imported += 1
            else:
                accounts_updated += 1

            for transaction in pluggy_service.get_transactions(account_id):
                transaction_id = transaction.get("id")
                transaction_type = transaction.get("type")
                amount = transaction.get("amount")
                if not isinstance(transaction_id, str) or not transaction_id:
                    raise PluggyServiceError(
                        "Uma transação do Pluggy não possui identificador."
                    )
                if transaction_type not in {"DEBIT", "CREDIT"}:
                    raise PluggyServiceError(
                        "A API do Pluggy retornou um tipo de transação não suportado."
                    )
                try:
                    normalized_amount = abs(float(amount))
                except (TypeError, ValueError) as exc:
                    raise PluggyServiceError(
                        "Uma transação do Pluggy possui valor inválido."
                    ) from exc
                if not math.isfinite(normalized_amount) or normalized_amount <= 0:
                    raise PluggyServiceError(
                        "Uma transação do Pluggy possui valor inválido."
                    )

                tipo = "despesa" if transaction_type == "DEBIT" else "receita"
                expected_category_type = category_type_for_transaction(tipo)
                category, _ = resolve_transaction_category(
                    categories, expected_category_type, None
                )
                if category is None:
                    category_label = "receita" if tipo == "receita" else "despesa"
                    raise HTTPException(
                        status_code=422,
                        detail=f"Cadastre uma categoria de {category_label} antes de sincronizar transações.",
                    )

                raw_description = transaction.get("descriptionRaw")
                if not isinstance(raw_description, str):
                    raw_description = transaction.get("description")
                description = raw_description if isinstance(raw_description, str) else ""
                transaction_values = {
                    "user_id": user_id,
                    "pluggy_transaction_id": transaction_id,
                    "description": description,
                    "amount": normalized_amount,
                    "date": _transaction_date(transaction),
                    "tipo": tipo,
                    "categoria_id": category["id"],
                    "favorecido_id": _favorecido_id(
                        transaction, favorecidos, description
                    ),
                }
                imported = _upsert_partial_unique(
                    user_supabase,
                    "lancamento",
                    user_id,
                    "pluggy_transaction_id",
                    transaction_id,
                    transaction_values,
                    {
                        key: value
                        for key, value in transaction_values.items()
                        if key not in {"user_id", "pluggy_transaction_id"}
                    },
                )
                if imported:
                    transactions_imported += 1
                else:
                    transactions_updated += 1

        connector = item.get("connector")
        connector_name = (
            connector.get("name") if isinstance(connector, dict) else None
        ) or item.get("connectorName")
        (
            supabase.table("pluggy_item")
            .upsert(
                {
                    "user_id": user_id,
                    "pluggy_item_id": item_id,
                    "connector_name": connector_name,
                    "status": item.get("status"),
                    "last_sync_at": datetime.now(timezone.utc).isoformat(),
                },
                on_conflict="user_id,pluggy_item_id",
            )
            .execute()
        )
        return PluggySyncResponse(
            item_id=item_id,
            accounts_imported=accounts_imported,
            accounts_updated=accounts_updated,
            transactions_imported=transactions_imported,
            transactions_updated=transactions_updated,
        )
    except (HTTPException, PluggyServiceError):
        raise
    except Exception as exc:
        logging.exception("Falha ao sincronizar item Pluggy %s.", item_id)
        raise HTTPException(
            status_code=500,
            detail="Não foi possível sincronizar os dados bancários.",
        ) from exc


@router.post(
    "/connect-token",
    response_model=PluggyConnectTokenResponse,
    response_model_by_alias=True,
)
def create_connect_token(
    authenticated: tuple[Any, str] = Depends(get_approved_authenticated_user),
) -> PluggyConnectTokenResponse:
    user, _ = authenticated
    try:
        access_token = pluggy_service.create_connect_token(
            client_user_id=str(user.id)
        )
        return PluggyConnectTokenResponse(accessToken=access_token)
    except PluggyServiceError as exc:
        _raise_pluggy_error(exc)


@router.get("/items", response_model=dict[str, list[PluggyItemResponse]])
def list_pluggy_items(
    authenticated: tuple[Any, str] = Depends(get_approved_authenticated_user),
) -> dict[str, Any]:
    user, access_token = authenticated
    try:
        response = (
            get_user_supabase_client(access_token)
            .table("pluggy_item")
            .select("*")
            .eq("user_id", user.id)
            .order("created_at", desc=True)
            .execute()
        )
        return {"data": response.data or []}
    except Exception as exc:
        logging.exception("Falha ao carregar itens Pluggy do usuário autenticado.")
        raise HTTPException(
            status_code=500, detail="Não foi possível carregar os itens Pluggy."
        ) from exc


@router.post("/sync/{item_id}", response_model=PluggySyncResponse)
def sync_pluggy_item(
    item_id: str,
    authenticated: tuple[Any, str] = Depends(get_approved_authenticated_user),
) -> PluggySyncResponse:
    user, access_token = authenticated
    try:
        return _sync_item(
            item_id,
            str(user.id),
            get_user_supabase_client(access_token),
            access_token=access_token,
            require_owner_check=True,
        )
    except PluggyServiceError as exc:
        _raise_pluggy_error(exc)
    except Exception as exc:
        logging.exception("Falha ao iniciar sincronização do item Pluggy.")
        raise HTTPException(
            status_code=500,
            detail="Não foi possível sincronizar os dados bancários.",
        ) from exc


@router.post("/webhook")
def pluggy_webhook(payload: PluggyWebhookPayload) -> dict[str, Any]:
    try:
        service_supabase = get_service_supabase_client()
        response = (
            service_supabase.table("pluggy_item")
            .select("user_id")
            .eq("pluggy_item_id", payload.item_id)
            .limit(1)
            .execute()
        )
        if not response.data:
            return {"received": True, "synced": False}
        result = _sync_item(
            payload.item_id,
            str(response.data[0]["user_id"]),
            service_supabase,
        )
        return {"received": True, "synced": True, "data": result.model_dump()}
    except HTTPException:
        raise
    except PluggyServiceError as exc:
        _raise_pluggy_error(exc)
    except Exception as exc:
        logging.exception("Falha ao processar webhook do Pluggy.")
        raise HTTPException(
            status_code=500,
            detail="Não foi possível processar o webhook do Pluggy.",
        ) from exc
