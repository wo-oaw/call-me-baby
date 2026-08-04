"""multilingual-E5 기반 고정 관심사 카탈로그 검색."""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Sequence

import numpy as np

from interest_extractor import DEFAULT_CATALOG_PATH, Interest, load_catalog

try:
    from sentence_transformers import SentenceTransformer
except ImportError:  # pragma: no cover - dependency error is handled at runtime.
    SentenceTransformer = None  # type: ignore[assignment]


MODEL_NAME = "intfloat/multilingual-e5-small"
MODEL_REVISION = "fd1525a9fd15316a2d503bf26ab031a61d056e98"
PASSAGE_VARIANTS = frozenset({"NAME_DESCRIPTION", "NAME_DESCRIPTION_ALIASES"})


@dataclass(frozen=True)
class InterestPassage:
    interest_key: str
    interest_name: str
    category_code: str
    category_name: str
    text: str


def build_interest_passage(
    interest: Interest,
    passage_variant: str = "NAME_DESCRIPTION_ALIASES",
) -> InterestPassage:
    if passage_variant not in PASSAGE_VARIANTS:
        raise ValueError(f"unsupported passage variant: {passage_variant}")

    parts = [interest.name, interest.description]
    if passage_variant == "NAME_DESCRIPTION_ALIASES" and interest.aliases:
        parts.append(f"관련 표현: {', '.join(interest.aliases)}")
    return InterestPassage(
        interest_key=interest.key,
        interest_name=interest.name,
        category_code=interest.category_code,
        category_name=interest.category_name,
        text=f"passage: {'. '.join(parts)}",
    )


class E5InterestRetriever:
    """관심사 문서 캐시와 발화 의미 유사도 계산."""

    def __init__(
        self,
        catalog_path: Path | str = DEFAULT_CATALOG_PATH,
        passage_variant: str = "NAME_DESCRIPTION_ALIASES",
        device: str = "cpu",
        encoder: Any | None = None,
    ) -> None:
        _, interests = load_catalog(catalog_path)
        self.passages = tuple(
            build_interest_passage(interest, passage_variant)
            for interest in interests.values()
        )
        self._passage_index_by_key = {
            passage.interest_key: index
            for index, passage in enumerate(self.passages)
        }
        self.passage_variant = passage_variant
        self.device = device
        self.encoder = encoder or self._load_encoder(device)
        self._passage_embeddings: np.ndarray | None = None

    @staticmethod
    def _load_encoder(device: str) -> Any:
        if SentenceTransformer is None:
            raise RuntimeError(
                "sentence-transformers is required. Run: pip install -r requirements.txt"
            )
        return SentenceTransformer(
            MODEL_NAME,
            revision=MODEL_REVISION,
            device=device,
            trust_remote_code=False,
        )

    def _encode(self, texts: Sequence[str]) -> np.ndarray:
        embeddings = self.encoder.encode(
            list(texts),
            batch_size=32,
            show_progress_bar=False,
            convert_to_numpy=True,
            normalize_embeddings=True,
        )
        array = np.asarray(embeddings, dtype=np.float32)
        if array.ndim != 2 or array.shape[0] != len(texts):
            raise RuntimeError("encoder returned an invalid embedding shape")
        return array

    def warm_up(self) -> dict[str, Any]:
        # 카탈로그 임베딩 최초 계산 후 요청마다 재사용
        if self._passage_embeddings is None:
            self._passage_embeddings = self._encode(
                [passage.text for passage in self.passages]
            )
        return {
            "modelName": MODEL_NAME,
            "modelRevision": MODEL_REVISION,
            "device": self.device,
            "passageVariant": self.passage_variant,
            "passageCount": len(self.passages),
            "embeddingDimension": int(self._passage_embeddings.shape[1]),
        }

    def search_batch(
        self,
        texts: Sequence[str],
        top_k: int = 3,
    ) -> list[dict[str, Any]]:
        if isinstance(texts, (str, bytes)) or not texts:
            raise ValueError("texts must be a non-empty sequence of strings")
        if any(not isinstance(text, str) or not text.strip() for text in texts):
            raise ValueError("each text must be a non-empty string")
        if not isinstance(top_k, int) or not 1 <= top_k <= len(self.passages):
            raise ValueError(f"top_k must be between 1 and {len(self.passages)}")

        metadata = self.warm_up()
        query_embeddings = self._encode(
            [f"query: {text.strip()}" for text in texts]
        )
        similarities = query_embeddings @ self._passage_embeddings.T
        outputs: list[dict[str, Any]] = []

        for text, scores in zip(texts, similarities):
            ranked_indexes = np.argsort(-scores, kind="stable")[:top_k]
            candidates: list[dict[str, Any]] = []
            for rank, index in enumerate(ranked_indexes, start=1):
                passage = self.passages[int(index)]
                candidates.append(
                    {
                        "interestKey": passage.interest_key,
                        "interestName": passage.interest_name,
                        "categoryCode": passage.category_code,
                        "categoryName": passage.category_name,
                        "rank": rank,
                        "similarity": float(scores[int(index)]),
                        "method": "E5_SEMANTIC",
                    }
                )

            margin = (
                candidates[0]["similarity"] - candidates[1]["similarity"]
                if len(candidates) > 1
                else None
            )
            outputs.append(
                {
                    "text": text,
                    "metadata": metadata,
                    "top1Top2Margin": margin,
                    "candidates": candidates,
                }
            )
        return outputs

    def search(self, text: str, top_k: int = 3) -> dict[str, Any]:
        return self.search_batch([text], top_k)[0]

    def score_interest_relations(
        self,
        query_interest_key: str,
        target_interest_keys: Sequence[str],
    ) -> dict[str, float]:
        """Score semantic relations between catalog interests using cached vectors."""
        if query_interest_key not in self._passage_index_by_key:
            raise ValueError(f"unknown query interest key: {query_interest_key}")
        if isinstance(target_interest_keys, (str, bytes)):
            raise ValueError("target_interest_keys must be a sequence of strings")

        unknown_keys = [
            key
            for key in target_interest_keys
            if key not in self._passage_index_by_key
        ]
        if unknown_keys:
            raise ValueError(f"unknown target interest keys: {unknown_keys}")
        if not target_interest_keys:
            return {}

        self.warm_up()
        assert self._passage_embeddings is not None
        query_index = self._passage_index_by_key[query_interest_key]
        query_embedding = self._passage_embeddings[query_index]

        return {
            key: float(
                query_embedding
                @ self._passage_embeddings[self._passage_index_by_key[key]]
            )
            for key in target_interest_keys
        }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Rank the interest catalog with multilingual E5."
    )
    parser.add_argument("--text", action="append", required=True)
    parser.add_argument("--top-k", type=int, default=3)
    parser.add_argument(
        "--passage-variant",
        choices=sorted(PASSAGE_VARIANTS),
        default="NAME_DESCRIPTION_ALIASES",
    )
    parser.add_argument("--device", default="cpu")
    args = parser.parse_args()

    retriever = E5InterestRetriever(
        passage_variant=args.passage_variant,
        device=args.device,
    )
    results = retriever.search_batch(args.text, args.top_k)
    print(json.dumps(results[0] if len(results) == 1 else results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
