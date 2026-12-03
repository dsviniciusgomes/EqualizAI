import unittest

from backend.ai_helpers import (
    filter_user_categories,
    normalize_category_id,
    parse_gemini_json,
    resolve_transaction_category,
)


class ParseGeminiJsonTests(unittest.TestCase):
    def test_parses_plain_json(self):
        self.assertEqual(parse_gemini_json('{"amount": 12}'), {"amount": 12})

    def test_parses_json_code_fence(self):
        self.assertEqual(
            parse_gemini_json('```json\n{"amount": 12}\n```'),
            {"amount": 12},
        )

    def test_rejects_non_object_json(self):
        with self.assertRaisesRegex(ValueError, "objeto JSON"):
            parse_gemini_json("[]")


class CategoryResolutionTests(unittest.TestCase):
    def test_keeps_global_and_current_user_categories(self):
        categories = [
            {"id": 1, "user_id": None},
            {"id": 2, "user_id": "user-1"},
            {"id": 3, "user_id": "user-2"},
            {"id": 4},
        ]

        self.assertEqual(
            filter_user_categories(categories, "user-1"),
            categories[:2],
        )

    def test_normalizes_untrusted_category_id_or_marks_it_uncertain(self):
        self.assertEqual(normalize_category_id("12"), 12)
        self.assertIsNone(normalize_category_id("invalid"))
        self.assertIsNone(normalize_category_id("0"))
        self.assertIsNone(normalize_category_id(True))

    def test_accepts_a_valid_global_category(self):
        global_category = {"id": 1, "name": "Salário", "type": "income", "user_id": None}

        selected, used_fallback = resolve_transaction_category(
            [global_category],
            "income",
            1,
        )

        self.assertEqual(selected, global_category)
        self.assertFalse(used_fallback)

    def test_falls_back_to_outros_of_the_correct_type(self):
        categories = [
            {"id": 1, "name": "Mercado", "type": "expense"},
            {"id": 2, "name": "Outros", "type": "expense"},
            {"id": 3, "name": "Outros", "type": "income"},
        ]

        selected, used_fallback = resolve_transaction_category(
            categories,
            "expense",
            None,
        )

        self.assertEqual(selected, categories[1])
        self.assertTrue(used_fallback)

    def test_falls_back_when_suggested_id_is_not_available(self):
        categories = [
            {"id": 1, "name": "Mercado", "type": "expense"},
            {"id": 2, "name": "Outros", "type": "expense"},
        ]

        selected, used_fallback = resolve_transaction_category(
            categories,
            "expense",
            999,
        )

        self.assertEqual(selected, categories[1])
        self.assertTrue(used_fallback)

    def test_returns_no_category_when_no_category_matches_type(self):
        selected, used_fallback = resolve_transaction_category(
            [{"id": 1, "name": "Salário", "type": "income"}],
            "expense",
            None,
        )

        self.assertIsNone(selected)
        self.assertFalse(used_fallback)


if __name__ == "__main__":
    unittest.main()
