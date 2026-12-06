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


if __name__ == "__main__":
    unittest.main()
