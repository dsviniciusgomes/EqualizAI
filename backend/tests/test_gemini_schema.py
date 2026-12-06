import os
import unittest
from datetime import date
from unittest.mock import patch

from google.genai import types
from pydantic import ValidationError

with patch.dict(
    os.environ,
    {
        "SUPABASE_URL": "https://unit-test.supabase.co",
        "SUPABASE_KEY": "unit-test-key",
        "GOOGLE_API_KEY": "",
        "GEMINI_API_KEY": "",
    },
):
    from backend.schemas.ai import ExtracaoTransacao


class GeminiSchemaTests(unittest.TestCase):
    def test_sdk_accepts_extraction_schema_without_exclusive_minimum(self):
        config = types.GenerateContentConfig(response_schema=ExtracaoTransacao)
        amount_schema = ExtracaoTransacao.model_json_schema()["properties"]["amount"]

        self.assertIsNotNone(config)
        self.assertNotIn("exclusiveMinimum", amount_schema)

    def test_amount_must_be_greater_than_zero(self):
        extraction = ExtracaoTransacao.model_validate(
            {"amount": 1.25, "tipo": "despesa"}
        )
        self.assertEqual(extraction.amount, 1.25)

        for amount in (0, -0.01):
            with self.subTest(amount=amount):
                with self.assertRaisesRegex(ValidationError, "greater than zero"):
                    ExtracaoTransacao.model_validate(
                        {"amount": amount, "tipo": "despesa"}
                    )

    def test_date_string_is_parsed_as_date(self):
        extraction = ExtracaoTransacao.model_validate(
            {"amount": 1.25, "tipo": "despesa", "date": "2026-12-03"}
        )

        self.assertEqual(extraction.date, date(2026, 12, 3))
        self.assertEqual(
            extraction.model_dump(mode="json")["date"],
            "2026-12-03",
        )

    def test_invalid_date_falls_back_to_none(self):
        for value in ("not-a-date", "2026-02-30", "20261203"):
            with self.subTest(value=value):
                extraction = ExtracaoTransacao.model_validate(
                    {"amount": 1.25, "tipo": "despesa", "date": value}
                )
                self.assertIsNone(extraction.date)

    def test_date_object_is_accepted(self):
        expected = date(2026, 12, 3)
        extraction = ExtracaoTransacao.model_validate(
            {"amount": 1.25, "tipo": "despesa", "date": expected}
        )

        self.assertEqual(extraction.date, expected)


if __name__ == "__main__":
    unittest.main()
