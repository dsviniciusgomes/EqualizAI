import logging
from typing import Any

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import Client, create_client

from ai_helpers import filter_user_categories
from core.config import settings


supabase: Client = create_client(settings.supabase_url, settings.supabase_key)
bearer_scheme = HTTPBearer(auto_error=False)


def get_authenticated_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> tuple[Any, str]:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=401,
            detail="Token de autenticação obrigatório.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        auth_response = supabase.auth.get_user(credentials.credentials)
        if auth_response.user is None:
            raise ValueError("O token não está associado a um usuário.")
        return auth_response.user, credentials.credentials
    except Exception as exc:
        logging.info("Requisição rejeitada: token Supabase inválido ou expirado.")
        raise HTTPException(
            status_code=401,
            detail="Token de autenticação inválido ou expirado.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc


def get_user_supabase_client(access_token: str) -> Client:
    user_supabase = create_client(settings.supabase_url, settings.supabase_key)
    user_supabase.postgrest.auth(access_token)
    return user_supabase


def get_service_supabase_client() -> Client:
    if not settings.supabase_service_role_key:
        raise HTTPException(
            status_code=503,
            detail="Webhook do Pluggy não configurado no servidor.",
        )
    return create_client(settings.supabase_url, settings.supabase_service_role_key)


def get_user_categories(access_token: str, user_id: str) -> list[dict[str, Any]]:
    try:
        response = (
            get_user_supabase_client(access_token)
            .table("categoria")
            .select("id, name, type, is_system, user_id")
            .or_(f"user_id.is.null,user_id.eq.{user_id}")
            .order("is_system", desc=True)
            .order("name")
            .execute()
        )
        return filter_user_categories(response.data or [], user_id)
    except Exception as exc:
        logging.exception("Falha ao carregar categorias do usuário autenticado.")
        raise HTTPException(
            status_code=500, detail="Não foi possível carregar suas categorias."
        ) from exc


def get_approved_authenticated_user(
    authenticated: tuple[Any, str] = Depends(get_authenticated_user),
) -> tuple[Any, str]:
    user, access_token = authenticated
    profile_response = (
        get_user_supabase_client(access_token)
        .table("usuario_perfil")
        .select("status")
        .eq("id", user.id)
        .limit(1)
        .execute()
    )
    profiles = profile_response.data
    if not profiles or profiles[0].get("status") != "aprovado":
        raise HTTPException(status_code=403, detail="Sua conta ainda não foi aprovada.")
    return authenticated
