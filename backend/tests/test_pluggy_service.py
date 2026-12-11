import json
import unittest
import os
from unittest.mock import patch

import httpx
from fastapi import HTTPException

from backend.services.pluggy_service import (
    PluggyAPIError,
    PluggyRequestRejectedError,
    PluggyService,
    PluggyServiceError,
)

with patch.dict(
    os.environ,
    {
        "SUPABASE_URL": "https://unit-test.supabase.co",
        "SUPABASE_KEY": "unit-test-key",
    },
):
    from services.pluggy_service import PluggyAPIError as RouterPluggyAPIError
    from backend.routers.pluggy import (
        _raise_pluggy_error,
        _sync_item,
    )


class FakeResponse:
    def __init__(self, payload, status_code=200):
        self.payload = payload
        self.status_code = status_code
        self.is_error = status_code >= 400
        self.text = json.dumps(payload)

    def json(self):
        return self.payload

    def raise_for_status(self):
        if self.is_error:
            response = httpx.Response(
                self.status_code,
                request=httpx.Request("POST", "https://pluggy.test"),
                text=self.text,
            )
            response.raise_for_status()


class FakeSupabaseResponse:
    def __init__(self, data):
        self.data = data


class FakeQuery:
    def __init__(self, supabase, table_name):
        self.supabase = supabase
        self.table_name = table_name
        self.filters = []
        self.operation = "select"
        self.values = None
        self.max_rows = None

    def select(self, _columns):
        self.operation = "select"
        return self

    def eq(self, column, value):
        self.filters.append((column, value))
        return self

    def or_(self, _expression):
        return self

    def limit(self, value):
        self.max_rows = value
        return self

    def insert(self, values):
        self.operation = "insert"
        self.values = values
        return self

    def update(self, values):
        self.operation = "update"
        self.values = values
        return self

    def upsert(self, values, on_conflict=None):
        self.operation = "upsert"
        self.values = values
        self.conflict_columns = (on_conflict or "").split(",")
        return self

    def execute(self):
        rows = self.supabase.tables.setdefault(self.table_name, [])
        if self.operation == "select":
            selected = [
                row
                for row in rows
                if all(row.get(column) == value for column, value in self.filters)
            ]
            return FakeSupabaseResponse(selected[: self.max_rows])
        if self.operation == "insert":
            inserted = dict(self.values)
            inserted["id"] = self.supabase.next_id
            self.supabase.next_id += 1
            rows.append(inserted)
            return FakeSupabaseResponse([inserted])
        if self.operation == "upsert":
            existing = next(
                (
                    row
                    for row in rows
                    if all(
                        row.get(column) == self.values.get(column)
                        for column in self.conflict_columns
                    )
                ),
                None,
            )
            if existing:
                existing.update(self.values)
            else:
                rows.append(dict(self.values))
            return FakeSupabaseResponse([self.values])
        for row in rows:
            if all(row.get(column) == value for column, value in self.filters):
                row.update(self.values)
        return FakeSupabaseResponse([])


class FakeSupabase:
    def __init__(self):
        self.next_id = 1
        self.tables = {
            "categoria": [
                {"id": 1, "name": "Outros", "type": "expense", "user_id": None},
                {"id": 2, "name": "Outros", "type": "income", "user_id": None},
            ],
            "favorecido": [
                {"id": 9, "nome": "Mercado Bom", "user_id": "user-1"},
            ],
        }

    def table(self, table_name):
        return FakeQuery(self, table_name)


class PluggyServiceTests(unittest.TestCase):
    def setUp(self):
        self.service = PluggyService(
            client_id="client-id",
            client_secret="client-secret",
            base_url="https://pluggy.test",
        )

    @patch("backend.services.pluggy_service.httpx.request")
    def test_api_key_is_cached(self, request):
        request.return_value = FakeResponse({"apiKey": "api-key"})

        first_key = self.service.get_api_key()
        second_key = self.service.get_api_key()

        self.assertEqual(first_key, "api-key")
        self.assertEqual(second_key, "api-key")
        request.assert_called_once()

    def test_credentials_and_base_url_are_normalized(self):
        service = PluggyService(
            client_id="  client-id  ",
            client_secret="  client-secret  ",
            base_url="  https://pluggy.test///  ",
        )

        self.assertEqual(service.client_id, "client-id")
        self.assertEqual(service.client_secret, "client-secret")
        self.assertEqual(service.base_url, "https://pluggy.test")

    @patch("backend.services.pluggy_service.httpx.request")
    def test_auth_sends_trimmed_credentials_to_normalized_endpoint(self, request):
        service = PluggyService(
            client_id="  client-id  ",
            client_secret="  client-secret  ",
            base_url=" https://pluggy.test/ ",
        )
        request.return_value = FakeResponse({"apiKey": "api-key"})

        service.get_api_key()

        request.assert_called_once()
        self.assertEqual(
            request.call_args.args,
            ("POST", "https://pluggy.test/auth"),
        )
        self.assertEqual(
            request.call_args.kwargs["json"],
            {"clientId": "client-id", "clientSecret": "client-secret"},
        )

    @patch.dict(
        os.environ,
        {
            "PLUGGY_CLIENT_ID": "  env-client-id ",
            "PLUGGY_CLIENT_SECRET": " env-client-secret  ",
            "PLUGGY_BASE_URL": " https://env.pluggy.test/ ",
        },
    )
    def test_environment_credentials_and_url_are_normalized(self):
        service = PluggyService()

        self.assertEqual(service.client_id, "env-client-id")
        self.assertEqual(service.client_secret, "env-client-secret")
        self.assertEqual(service.base_url, "https://env.pluggy.test")

    def test_blank_base_url_uses_default(self):
        service = PluggyService(base_url="  ")

        self.assertEqual(service.base_url, "https://api.pluggy.ai")

    @patch("backend.services.pluggy_service.httpx.request")
    def test_connect_token_sends_options_in_expected_shape(self, request):
        request.side_effect = [
            FakeResponse({"apiKey": "api-key"}),
            FakeResponse({"accessToken": "connect-token"}),
        ]

        token = self.service.create_connect_token(
            webhook_url="https://example.test/pluggy/webhook",
            client_user_id="user-id",
        )

        self.assertEqual(token, "connect-token")
        self.assertEqual(request.call_args_list[1].kwargs["json"], {
            "options": {
                "webhookUrl": "https://example.test/pluggy/webhook",
                "clientUserId": "user-id",
            }
        })

    @patch("backend.services.pluggy_service.httpx.request")
    def test_connect_token_omits_blank_optional_fields_and_uses_longer_timeout(
        self, request
    ):
        request.side_effect = [
            FakeResponse({"apiKey": "api-key"}),
            FakeResponse({"accessToken": "connect-token"}),
        ]

        self.service.create_connect_token(
            webhook_url="  ",
            client_user_id="  ",
        )

        self.assertEqual(request.call_args_list[1].kwargs["json"], {})
        self.assertEqual(request.call_args_list[1].kwargs["timeout"], 60.0)

    @patch("backend.services.pluggy_service.httpx.request")
    def test_connect_token_rejects_non_https_webhook_without_request(self, request):
        for webhook_url in (
            "http://example.test/hook",
            "https://example.test:invalid/hook",
        ):
            with self.subTest(webhook_url=webhook_url):
                with self.assertRaises(PluggyRequestRejectedError):
                    self.service.create_connect_token(webhook_url=webhook_url)

        request.assert_not_called()

    @patch("backend.services.pluggy_service.httpx.request")
    def test_http_error_is_classified_and_secrets_are_redacted(self, request):
        request.return_value = FakeResponse(
            {
                "message": "invalid credentials",
                "clientSecret": "client-secret",
                "apiKey": "api-key",
            },
            status_code=401,
        )
        self.service._api_key = "api-key"

        with self.assertLogs("backend.services.pluggy_service", level="WARNING") as logs:
            with self.assertRaises(PluggyAPIError) as raised:
                self.service._request("POST", "/auth", json={})

        error = raised.exception
        self.assertEqual(error.status_code, 401)
        self.assertEqual(error.endpoint, "POST https://pluggy.test/auth")
        self.assertIn("invalid credentials", error.response_summary)
        self.assertNotIn("client-secret", "\n".join(logs.output))
        self.assertNotIn("api-key", "\n".join(logs.output))
        self.assertIn("HTTPStatusError", "\n".join(logs.output))

    @patch("backend.services.pluggy_service.httpx.request")
    def test_network_error_is_reported_as_service_error(self, request):
        request.side_effect = httpx.ConnectTimeout("connection timed out")

        with self.assertLogs("backend.services.pluggy_service", level="WARNING") as logs:
            with self.assertRaises(PluggyServiceError):
                self.service._request("POST", "/auth", json={})

        self.assertIn("ConnectTimeout", "\n".join(logs.output))
        self.assertIn("POST https://pluggy.test/auth", "\n".join(logs.output))

    def test_route_distinguishes_invalid_credentials_from_network_failures(self):
        for status_code in (401, 403):
            with self.subTest(status_code=status_code):
                error = RouterPluggyAPIError(
                    f"Pluggy responded with HTTP {status_code}.",
                    endpoint="POST https://pluggy.test/auth",
                    status_code=status_code,
                    response_summary='{"message":"Forbidden"}',
                )
                with self.assertRaises(HTTPException) as raised:
                    _raise_pluggy_error(error)

                self.assertEqual(raised.exception.status_code, 503)
                self.assertIn("Credenciais inválidas", raised.exception.detail)

    def test_route_returns_rejection_reason_and_network_gateway_error(self):
        for status_code in (400, 422):
            with self.subTest(status_code=status_code):
                rejected = RouterPluggyAPIError(
                    f"Pluggy responded with HTTP {status_code}.",
                    endpoint="POST https://pluggy.test/connect_token",
                    status_code=status_code,
                    response_summary='{"message":"invalid webhookUrl"}',
                )
                with self.assertRaises(HTTPException) as rejected_response:
                    _raise_pluggy_error(rejected)
                self.assertEqual(rejected_response.exception.status_code, 422)
                self.assertIn(
                    "invalid webhookUrl", rejected_response.exception.detail
                )

        with self.assertRaises(HTTPException) as network_response:
            _raise_pluggy_error(PluggyServiceError("connection timed out"))
        self.assertEqual(network_response.exception.status_code, 502)

    @patch("backend.services.pluggy_service.httpx.request")
    def test_transactions_follow_cursor_pagination(self, request):
        request.side_effect = [
            FakeResponse({"apiKey": "api-key"}),
            FakeResponse({
                "results": [{"id": "transaction-1"}, {"id": "transaction-2"}],
                "next": "?accountId=account-id&after=cursor%2B1",
            }),
            FakeResponse({"results": [{"id": "transaction-3"}], "next": None}),
        ]

        transactions = self.service.get_transactions("account-id")

        self.assertEqual(len(transactions), 3)
        self.assertEqual(request.call_count, 3)
        self.assertEqual(
            request.call_args_list[1].args[1],
            "https://pluggy.test/v2/transactions",
        )
        self.assertEqual(
            request.call_args_list[2].kwargs["params"],
            {"accountId": "account-id", "after": "cursor+1"},
        )

    @patch("backend.routers.pluggy.pluggy_service.get_transactions")
    @patch("backend.routers.pluggy.pluggy_service.get_accounts")
    @patch("backend.routers.pluggy.pluggy_service.get_item")
    def test_sync_imports_and_reuses_account_and_transaction_ids(
        self,
        get_item,
        get_accounts,
        get_transactions,
    ):
        get_item.return_value = {
            "connector": {"name": "Bank"},
            "status": "UPDATED",
        }
        get_accounts.return_value = [
            {"id": "account-1", "name": "Checking", "balance": 120.5}
        ]
        get_transactions.return_value = [
            {
                "id": "transaction-debit",
                "accountId": "account-1",
                "type": "DEBIT",
                "amount": -15.25,
                "date": "2026-12-01T00:00:00.000Z",
                "descriptionRaw": "PAGAMENTO MERCADO BOM",
                "merchant": {"name": "Mercado Bom"},
            },
            {
                "id": "transaction-credit",
                "type": "CREDIT",
                "amount": 100,
                "date": "2026-12-02",
                "descriptionRaw": "CREDITO",
            },
        ]
        supabase = FakeSupabase()

        first_sync = _sync_item("item-1", "user-1", supabase)
        second_sync = _sync_item("item-1", "user-1", supabase)

        self.assertEqual(first_sync.accounts_imported, 1)
        self.assertEqual(first_sync.transactions_imported, 2)
        self.assertEqual(second_sync.accounts_updated, 1)
        self.assertEqual(second_sync.transactions_updated, 2)
        self.assertEqual(len(supabase.tables["conta_bancaria"]), 1)
        self.assertEqual(len(supabase.tables["lancamento"]), 2)
        debit = next(
            row
            for row in supabase.tables["lancamento"]
            if row["pluggy_transaction_id"] == "transaction-debit"
        )
        self.assertEqual(debit["tipo"], "despesa")
        self.assertEqual(debit["amount"], 15.25)
        self.assertEqual(debit["description"], "PAGAMENTO MERCADO BOM")
        self.assertEqual(debit["favorecido_id"], 9)


if __name__ == "__main__":
    unittest.main()
