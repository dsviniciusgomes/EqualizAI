import json
import re
from typing import Any


def parse_gemini_json(response_text: str) -> dict[str, Any]:
    text = response_text.strip()
    fenced_json = re.fullmatch(
        r"```(?:json)?\s*(.*?)\s*```",
        text,
        flags=re.IGNORECASE | re.DOTALL,
    )
    if fenced_json:
        text = fenced_json.group(1).strip()

    payload = json.loads(text)
    if not isinstance(payload, dict):
        raise ValueError("A resposta do Gemini não contém um objeto JSON.")
    return payload


def filter_user_categories(
    categories: list[dict[str, Any]],
    user_id: str,
) -> list[dict[str, Any]]:
    return [
        category
        for category in categories
        if "user_id" in category
        and (category["user_id"] is None or category["user_id"] == user_id)
    ]


def normalize_category_id(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value if value > 0 else None
    if isinstance(value, str) and value.strip().isdecimal():
        category_id = int(value.strip())
        return category_id if category_id > 0 else None
    return None


def category_type_for_transaction(tipo: str) -> str:
    return "income" if tipo == "receita" else "expense"


def resolve_transaction_category(
    categories: list[dict[str, Any]],
    expected_type: str,
    suggested_category_id: int | None,
) -> tuple[dict[str, Any] | None, bool]:
    matching_categories = [
        category
        for category in categories
        if category.get("type") == expected_type
    ]
    selected_category = next(
        (
            category
            for category in matching_categories
            if category.get("id") == suggested_category_id
        ),
        None,
    )
    if selected_category is not None:
        return selected_category, False

    fallback_category = next(
        (
            category
            for category in matching_categories
            if isinstance(category.get("name"), str)
            and category["name"].strip().casefold() == "outros"
        ),
        matching_categories[0] if matching_categories else None,
    )
    return fallback_category, fallback_category is not None
