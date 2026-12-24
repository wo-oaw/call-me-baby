from __future__ import annotations

import argparse
import json
import re
import unicodedata
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable, Sequence

try:
    from kiwipiepy import Kiwi
except ImportError:  # pragma: no cover - exercised only when dependency is missing.
    Kiwi = None  # type: ignore[assignment]


DEFAULT_CATALOG_PATH = Path(__file__).with_name("interest_catalog_v1.json")
CONTENT_TAG_PREFIXES = ("N", "V", "M", "XR", "XSV", "XSA", "XSM", "SL", "SN")


def normalize_surface(text: str) -> str:
    """Normalize spacing, punctuation, width, and Latin letter case for matching."""
    normalized = unicodedata.normalize("NFKC", text).casefold()
    return re.sub(r"[\W_]+", "", normalized, flags=re.UNICODE)


def codepoint_length(text: str) -> int:
    return len(unicodedata.normalize("NFC", text))


@dataclass(frozen=True)
class Interest:
    key: str
    name: str
    realtime_name: str
    category_code: str
    category_name: str
    description: str
    aliases: tuple[str, ...]


@dataclass(frozen=True)
class AliasPattern:
    alias: str
    morpheme_signature: tuple[str, ...]
    interest_keys: tuple[str, ...]


class CatalogError(ValueError):
    pass


def _require_non_empty_string(value: Any, field: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise CatalogError(f"{field} must be a non-empty string")
    return value.strip()


def load_catalog(path: Path | str = DEFAULT_CATALOG_PATH) -> tuple[dict[str, str], dict[str, Interest]]:
    catalog_path = Path(path)
    with catalog_path.open(encoding="utf-8") as file:
        raw = json.load(file)

    categories_raw = raw.get("categories")
    interests_raw = raw.get("interests")
    if not isinstance(categories_raw, list) or not categories_raw:
        raise CatalogError("categories must be a non-empty list")
    if not isinstance(interests_raw, list) or not interests_raw:
        raise CatalogError("interests must be a non-empty list")

    categories: dict[str, str] = {}
    category_names: set[str] = set()
    for index, category in enumerate(categories_raw):
        if not isinstance(category, dict):
            raise CatalogError(f"categories[{index}] must be an object")
        code = _require_non_empty_string(category.get("code"), f"categories[{index}].code")
        name = _require_non_empty_string(category.get("name"), f"categories[{index}].name")
        if code in categories:
            raise CatalogError(f"duplicate category code: {code}")
        if name in category_names:
            raise CatalogError(f"duplicate category name: {name}")
        categories[code] = name
        category_names.add(name)

    interests: dict[str, Interest] = {}
    interest_names: set[str] = set()
    for index, interest in enumerate(interests_raw):
        if not isinstance(interest, dict):
            raise CatalogError(f"interests[{index}] must be an object")

        key = _require_non_empty_string(interest.get("key"), f"interests[{index}].key")
        name = _require_non_empty_string(interest.get("name"), f"interests[{index}].name")
        realtime_name = _require_non_empty_string(
            interest.get("realtimeName"), f"interests[{index}].realtimeName"
        )
        if any(separator in realtime_name for separator in ("·", ",", "/")):
            raise CatalogError(
                f"realtimeName must be a single parent-facing topic: {key}/{realtime_name}"
            )
        category_code = _require_non_empty_string(
            interest.get("category"), f"interests[{index}].category"
        )
        description = _require_non_empty_string(
            interest.get("description"), f"interests[{index}].description"
        )
        aliases_raw = interest.get("aliases")

        if key in interests:
            raise CatalogError(f"duplicate interest key: {key}")
        if name in interest_names:
            raise CatalogError(f"duplicate interest name: {name}")
        if category_code not in categories:
            raise CatalogError(f"unknown category code for {key}: {category_code}")
        if not isinstance(aliases_raw, list):
            raise CatalogError(f"aliases for {key} must be a list")

        aliases: list[str] = []
        seen_aliases: set[str] = set()
        for alias_index, alias_value in enumerate(aliases_raw):
            alias = _require_non_empty_string(
                alias_value, f"interests[{index}].aliases[{alias_index}]"
            )
            if codepoint_length(alias) < 2:
                raise CatalogError(f"single-character alias is not allowed for MVP: {key}/{alias}")
            normalized = normalize_surface(alias)
            if normalized not in seen_aliases:
                aliases.append(alias)
                seen_aliases.add(normalized)

        interests[key] = Interest(
            key=key,
            name=name,
            realtime_name=realtime_name,
            category_code=category_code,
            category_name=categories[category_code],
            description=description,
            aliases=tuple(aliases),
        )
        interest_names.add(name)

    return categories, interests


def _is_content_tag(tag: str) -> bool:
    return tag.startswith(CONTENT_TAG_PREFIXES)


def _token_signature(tokens: Iterable[Any]) -> tuple[str, ...]:
    return tuple(
        normalize_surface(token.form)
        for token in tokens
        if _is_content_tag(token.tag) and normalize_surface(token.form)
    )


def _count_sequence(sequence: Sequence[str], pattern: Sequence[str]) -> int:
    if not pattern or len(pattern) > len(sequence):
        return 0
    width = len(pattern)
    return sum(
        1
        for index in range(len(sequence) - width + 1)
        if tuple(sequence[index : index + width]) == tuple(pattern)
    )


class KiwiInterestExtractor:
    """Generate lexical interest candidates from one confirmed child STT utterance."""

    def __init__(self, catalog_path: Path | str = DEFAULT_CATALOG_PATH) -> None:
        if Kiwi is None:
            raise RuntimeError(
                "kiwipiepy is required. Run: pip install -r requirements.txt"
            )

        self.categories, self.interests = load_catalog(catalog_path)
        self.kiwi = Kiwi()
        self.alias_patterns = self._build_alias_patterns()

    def _build_alias_patterns(self) -> tuple[AliasPattern, ...]:
        alias_to_interests: dict[str, list[str]] = defaultdict(list)
        alias_display: dict[str, str] = {}

        for interest in self.interests.values():
            for alias in (interest.name, *interest.aliases):
                normalized = normalize_surface(alias)
                if not normalized:
                    continue
                alias_display.setdefault(normalized, alias)
                if interest.key not in alias_to_interests[normalized]:
                    alias_to_interests[normalized].append(interest.key)

        patterns: list[AliasPattern] = []
        for normalized, interest_keys in alias_to_interests.items():
            alias = alias_display[normalized]
            signature = _token_signature(self.kiwi.tokenize(alias))
            patterns.append(
                AliasPattern(
                    alias=alias,
                    morpheme_signature=signature,
                    interest_keys=tuple(interest_keys),
                )
            )
        return tuple(patterns)

    def extract(self, text: str) -> dict[str, Any]:
        if not isinstance(text, str) or not text.strip():
            raise ValueError("text must be a non-empty string")

        tokens = self.kiwi.tokenize(text)
        content_signature = _token_signature(tokens)

        matches_by_interest: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)
        for pattern in self.alias_patterns:
            morpheme_count = _count_sequence(content_signature, pattern.morpheme_signature)
            if morpheme_count == 0:
                continue

            for interest_key in pattern.interest_keys:
                matches_by_interest[interest_key][pattern.alias] = {
                    "alias": pattern.alias,
                    "methods": ["MORPHEME"],
                    "occurrenceCount": morpheme_count,
                }

        candidates: list[dict[str, Any]] = []
        for interest_key, matches in matches_by_interest.items():
            interest = self.interests[interest_key]
            matched_aliases = sorted(
                matches.values(),
                key=lambda match: (-match["occurrenceCount"], match["alias"]),
            )
            candidates.append(
                {
                    "interestKey": interest.key,
                    "interestName": interest.name,
                    "categoryCode": interest.category_code,
                    "categoryName": interest.category_name,
                    "matchedAliases": matched_aliases,
                    "totalOccurrences": sum(
                        match["occurrenceCount"] for match in matched_aliases
                    ),
                }
            )

        candidates.sort(
            key=lambda candidate: (
                -candidate["totalOccurrences"],
                -len(candidate["matchedAliases"]),
                candidate["interestName"],
            )
        )

        return {
            "text": text,
            "morphemes": [
                {
                    "form": token.form,
                    "tag": token.tag,
                    "start": token.start,
                    "length": token.len,
                }
                for token in tokens
            ],
            "candidates": candidates,
        }


def _load_sample_texts(path: Path) -> list[tuple[str, str]]:
    with path.open(encoding="utf-8") as file:
        samples = json.load(file)
    if not isinstance(samples, list):
        raise ValueError("sample file must contain a JSON array")

    result: list[tuple[str, str]] = []
    for index, sample in enumerate(samples):
        if not isinstance(sample, dict):
            raise ValueError(f"sample[{index}] must be an object")
        sample_id = _require_non_empty_string(sample.get("id"), f"sample[{index}].id")
        text = _require_non_empty_string(sample.get("text"), f"sample[{index}].text")
        result.append((sample_id, text))
    return result


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Extract Kiwi-based lexical interest candidates from child STT."
    )
    parser.add_argument("--text", action="append", help="Child STT text. Can be repeated.")
    parser.add_argument("--sample-file", type=Path, help="JSON sample file to analyze.")
    parser.add_argument("--catalog", type=Path, default=DEFAULT_CATALOG_PATH)
    args = parser.parse_args()

    inputs: list[tuple[str, str]] = []
    if args.text:
        inputs.extend((f"text-{index + 1}", text) for index, text in enumerate(args.text))
    if args.sample_file:
        inputs.extend(_load_sample_texts(args.sample_file))
    if not inputs:
        parser.error("one of --text or --sample-file is required")

    extractor = KiwiInterestExtractor(args.catalog)
    output = [
        {"id": sample_id, **extractor.extract(text)}
        for sample_id, text in inputs
    ]
    print(json.dumps(output[0] if len(output) == 1 else output, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
