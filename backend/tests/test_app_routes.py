import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

with patch.dict(
    os.environ,
    {
        "SUPABASE_URL": "https://unit-test.supabase.co",
        "SUPABASE_KEY": "unit-test-key",
        "GOOGLE_API_KEY": "",
        "GEMINI_API_KEY": "",
        "SUPABASE_SERVICE_ROLE_KEY": "",
        "PLUGGY_CLIENT_ID": "",
        "PLUGGY_CLIENT_SECRET": "",
    },
):
    from backend.main import app


class AppRouteTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_existing_route_paths_remain_registered(self):
        self.assertEqual(
            set(app.openapi()["paths"]),
            {
                "/",
                "/health",
                "/lancamentos",
                "/lancamentos/{lancamento_id}",
                "/ia/processar-transacao",
                "/pluggy/connect-token",
                "/pluggy/items",
                "/pluggy/sync/{item_id}",
                "/pluggy/webhook",
            },
        )

    def test_health_route_returns_success(self):
        response = self.client.get("/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {"status": "API rodando perfeitamente!", "projeto": "AI Finance Builder"},
        )

    def test_launch_route_still_requires_authentication(self):
        response = self.client.get("/lancamentos")

        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()["detail"], "Token de autenticação obrigatório.")

    def test_pluggy_user_routes_require_authentication(self):
        requests = (
            self.client.post("/pluggy/connect-token"),
            self.client.get("/pluggy/items"),
            self.client.post("/pluggy/sync/item-id"),
        )

        for response in requests:
            with self.subTest(path=response.request.url.path):
                self.assertEqual(response.status_code, 401)

    def test_pluggy_webhook_is_public(self):
        response = self.client.post(
            "/pluggy/webhook",
            json={"event": "item/updated", "itemId": "item-id"},
        )

        self.assertNotEqual(response.status_code, 401)


if __name__ == "__main__":
    unittest.main()
