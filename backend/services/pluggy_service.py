import json
import logging
import os
import re
import threading
import time
from datetime import datetime, timezone
from typing import Any
from urllib.parse import parse_qs, quote, urlsplit

import httpx


logger = logging.getLogger(__name__)


class PluggyServiceError(Exception):
    pass


class PluggyConfigurationError(PluggyServiceError):
    pass


class PluggyRequestRejectedError(PluggyServiceError):
    pass


class PluggyAPIError(PluggyServiceError):
    def __init__(
        self,
        message: str,
        *,
        endpoint: str,
        status_code: int,
        response_summary: str,
    ) -> None:
        super().__init__(message)
        self.endpoint = endpoint
        self.status_code = status_code
        self.response_summary = response_summary


class PluggyService:
    page_size = 500
    request_timeout = 60.0

    def __init__(
        self,
        client_id: str | None = None,
        client_secret: str | None = None,
        base_url: str | None = None,
    ) -> None:
        self.client_id = (client_id or os.getenv("PLUGGY_CLIENT_ID") or "").strip()
        self.client_secret = (
            client_secret or os.getenv("PLUGGY_CLIENT_SECRET") or ""
        ).strip()
        self.base_url = (
            (base_url or os.getenv("PLUGGY_BASE_URL") or "").strip().rstrip("/")
            or "https://api.pluggy.ai"
        )
        self._api_key: str | None = None
        self._api_key_expires_at = 0.0
        self._api_key_lock = threading.Lock()

    def _response_summary(self, response: httpx.Response) -> str:
        text = response.text
        try:
            data = json.loads(text)
        except ValueError:
            summary = text
        else:
            sensitive_keys = {
                "apikey",
                "clientsecret",
                "accesstoken",
                "refreshtoken",
            }

            def redact(value: Any) -> Any:
                if isinstance(value, dict):
                    return {
                        key: (
                            "[REDACTED]"
                            if str(key).replace("_", "").casefold() in sensitive_keys
                            else redact(item)
                        )
                        for key, item in value.items()
                    }
                if isinstance(value, list):
                    return [redact(item) for item in value]
                return value

            summary = json.dumps(redact(data), ensure_ascii=True)

        for secret in (self.client_secret, self._api_key):
            if secret:
                summary = summary.replace(secret, "[REDACTED]")
        summary = re.sub(
            r'(?i)(["\']?(?:clientSecret|apiKey|accessToken|refreshToken)'
            r'["\']?\s*:\s*["\']?)[^"\'\s,}]+',
            r"\1[REDACTED]",
            summary,
        )
        return summary[:500] + ("..." if len(summary) > 500 else "")

    def _request(
        self,
        method: str,
        path: str,
        *,
        api_key: str | None = None,
        json: dict[str, Any] | None = None,
        params: dict[str, Any] | None = None,
    ) -> Any:
        headers = {"X-API-KEY": api_key} if api_key else {}
        endpoint = f"{method} {self.base_url}{path}"
        try:
            response = httpx.request(
                method,
                f"{self.base_url}{path}",
                headers=headers,
                json=json,
                params=params,
                timeout=self.request_timeout,
            )
            response.raise_for_status()
        except httpx.HTTPStatusError as exc:
            response_summary = self._response_summary(exc.response)
            logger.warning(
                "Falha na chamada à Pluggy endpoint=%s exception_type=%s "
                "message=%s status_code=%s response=%s",
                endpoint,
                type(exc).__name__,
                str(exc),
                exc.response.status_code,
                response_summary,
            )
            raise PluggyAPIError(
                f"A API do Pluggy respondeu com HTTP {exc.response.status_code}.",
                endpoint=endpoint,
                status_code=exc.response.status_code,
                response_summary=response_summary,
            ) from exc
        except httpx.RequestError as exc:
            logger.warning(
                "Falha de rede na chamada à Pluggy endpoint=%s "
                "exception_type=%s message=%s",
                endpoint,
                type(exc).__name__,
                str(exc),
            )
            raise PluggyServiceError(
                "Não foi possível conectar à API do Pluggy."
            ) from exc
        except httpx.HTTPError as exc:
            logger.warning(
                "Falha HTTP na chamada à Pluggy endpoint=%s "
                "exception_type=%s message=%s",
                endpoint,
                type(exc).__name__,
                str(exc),
            )
            raise PluggyServiceError(
                "Não foi possível consultar a API do Pluggy."
            ) from exc
        try:
            return response.json()
        except ValueError as exc:
            logger.warning(
                "Resposta JSON inválida da Pluggy endpoint=%s "
                "exception_type=%s message=%s",
                endpoint,
                type(exc).__name__,
                str(exc),
            )
            raise PluggyServiceError(
                "A API do Pluggy retornou uma resposta inválida."
            ) from exc

    def get_api_key(self) -> str:
        with self._api_key_lock:
            if self._api_key and time.monotonic() < self._api_key_expires_at:
                return self._api_key
            if not self.client_id or not self.client_secret:
                raise PluggyConfigurationError(
                    "Defina PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no servidor."
                )

            response = self._request(
                "POST",
                "/auth",
                json={
                    "clientId": self.client_id,
                    "clientSecret": self.client_secret,
                },
            )
            api_key = response.get("apiKey") if isinstance(response, dict) else None
            if not isinstance(api_key, str) or not api_key:
                raise PluggyServiceError(
                    "A API do Pluggy não retornou uma chave de acesso válida."
                )

            ttl_seconds = 2 * 60 * 60 - 60
            expires_at = response.get("expiresAt")
            if isinstance(expires_at, str):
                try:
                    expires = datetime.fromisoformat(
                        expires_at.replace("Z", "+00:00")
                    )
                    if expires.tzinfo is None:
                        expires = expires.replace(tzinfo=timezone.utc)
                    ttl_seconds = max(
                        0,
                        (expires - datetime.now(timezone.utc)).total_seconds() - 60,
                    )
                except ValueError:
                    pass

            self._api_key = api_key
            self._api_key_expires_at = time.monotonic() + ttl_seconds
            return api_key

    def create_connect_token(
        self,
        webhook_url: str | None = None,
        client_user_id: str | None = None,
    ) -> str:
        options: dict[str, str] = {}
        normalized_webhook_url = (webhook_url or "").strip()
        if normalized_webhook_url:
            try:
                parsed_webhook_url = urlsplit(normalized_webhook_url)
                parsed_webhook_url.port
                valid_webhook_url = (
                    parsed_webhook_url.scheme == "https"
                    and bool(parsed_webhook_url.hostname)
                )
            except ValueError:
                valid_webhook_url = False
            if not valid_webhook_url:
                raise PluggyRequestRejectedError(
                    "webhookUrl deve ser uma URL HTTPS válida."
                )
            options["webhookUrl"] = normalized_webhook_url
        normalized_client_user_id = (client_user_id or "").strip()
        if normalized_client_user_id:
            options["clientUserId"] = normalized_client_user_id
        payload = {"options": options} if options else {}
        response = self._request(
            "POST",
            "/connect_token",
            api_key=self.get_api_key(),
            json=payload,
        )
        access_token = response.get("accessToken") if isinstance(response, dict) else None
        if not isinstance(access_token, str) or not access_token:
            raise PluggyServiceError(
                "A API do Pluggy não retornou um token de conexão válido."
            )
        return access_token

    def get_item(self, item_id: str) -> dict[str, Any]:
        response = self._request(
            "GET",
            f"/items/{quote(item_id, safe='')}",
            api_key=self.get_api_key(),
        )
        if not isinstance(response, dict):
            raise PluggyServiceError("A API do Pluggy retornou um item inválido.")
        return response

    def get_accounts(self, item_id: str) -> list[dict[str, Any]]:
        return self._get_paginated("/accounts", {"itemId": item_id})

    def get_transactions(self, account_id: str) -> list[dict[str, Any]]:
        api_key = self.get_api_key()
        params: dict[str, Any] = {"accountId": account_id}
        transactions: list[dict[str, Any]] = []
        seen_cursors: set[str] = set()

        while True:
            response = self._request(
                "GET",
                "/v2/transactions",
                api_key=api_key,
                params=params,
            )
            if not isinstance(response, dict) or not isinstance(
                response.get("results"), list
            ):
                raise PluggyServiceError(
                    "A API do Pluggy retornou uma lista de transações inválida."
                )
            page_records = response["results"]
            if not all(isinstance(record, dict) for record in page_records):
                raise PluggyServiceError(
                    "A API do Pluggy retornou transações inválidas."
                )
            transactions.extend(page_records)

            next_page = response.get("next")
            if next_page is None:
                break
            if not isinstance(next_page, str) or not next_page:
                raise PluggyServiceError(
                    "A API do Pluggy retornou um cursor inválido."
                )
            next_params = parse_qs(next_page.lstrip("?"))
            cursors = next_params.get("after")
            if not cursors or not cursors[0] or cursors[0] in seen_cursors:
                raise PluggyServiceError(
                    "A API do Pluggy retornou um cursor inválido."
                )
            cursor = cursors[0]
            seen_cursors.add(cursor)
            params = {"accountId": account_id, "after": cursor}

        return transactions

    def _get_paginated(
        self,
        path: str,
        params: dict[str, Any],
    ) -> list[dict[str, Any]]:
        api_key = self.get_api_key()
        records: list[dict[str, Any]] = []
        page = 1
        total_pages: int | None = None

        while total_pages is None or page <= total_pages:
            response = self._request(
                "GET",
                path,
                api_key=api_key,
                params={**params, "page": page, "pageSize": self.page_size},
            )
            if isinstance(response, list):
                page_records = response
                total_pages = page
            elif isinstance(response, dict) and isinstance(
                response.get("results"), list
            ):
                page_records = response["results"]
                reported_pages = response.get("totalPages")
                if isinstance(reported_pages, int) and reported_pages >= 0:
                    total_pages = reported_pages
                elif len(page_records) < self.page_size:
                    total_pages = page
            else:
                raise PluggyServiceError(
                    "A API do Pluggy retornou uma lista inválida."
                )

            if not all(isinstance(record, dict) for record in page_records):
                raise PluggyServiceError(
                    "A API do Pluggy retornou registros inválidos."
                )
            records.extend(page_records)
            page += 1

        return records


pluggy_service = PluggyService()
