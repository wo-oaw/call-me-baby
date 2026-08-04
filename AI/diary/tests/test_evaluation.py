"""그림일기 평가셋과 블라인드 평가 도구 테스트."""

from __future__ import annotations

import json
from pathlib import Path

from AI.diary.evaluation.blind_evaluation import compare, load_cases, prepare, summarize_compare
from AI.diary.evaluation.generate_candidate import generate


def test_quality_dataset_has_twenty_synthetic_cases() -> None:
    """합성 평가셋의 케이스 수와 출처를 확인한다."""
    dataset = load_cases(Path("AI/diary/evaluation/quality_cases.json"))

    assert dataset["dataOrigin"] == "synthetic"
    assert len(dataset["cases"]) == 20
    assert len({case["caseId"] for case in dataset["cases"]}) == 20


def test_prepare_blind_batch_hides_candidate_names(tmp_path: Path) -> None:
    """블라인드 배치에는 모델 후보명이 노출되지 않는지 확인한다."""
    cases_path = Path("AI/diary/evaluation/quality_cases.json")
    case_ids = [case["caseId"] for case in load_cases(cases_path)["cases"]]
    result = {
        "results": [{"caseId": case_id, "body": f"본문 {case_id}"} for case_id in case_ids]
    }
    first = tmp_path / "first.json"
    second = tmp_path / "second.json"
    first.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    second.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")

    class Args:
        cases = str(cases_path)
        candidate = [f"local-v1={first}", f"gms-v1={second}"]
        output = str(tmp_path / "blind.json")
        key_output = str(tmp_path / "key.json")
        seed = 277

    prepare(Args)
    blind = json.loads(Path(Args.output).read_text(encoding="utf-8"))
    key = json.loads(Path(Args.key_output).read_text(encoding="utf-8"))
    blind_text = json.dumps(blind, ensure_ascii=False)

    assert "local-v1" not in blind_text
    assert "gms-v1" not in blind_text
    assert len(blind["items"]) == 20
    assert len(key["items"]) == 20


def test_generate_candidate_writes_all_cases(monkeypatch, tmp_path: Path) -> None:
    """후보 생성 결과가 블라인드 도구 입력 계약을 만족하는지 확인한다."""
    from AI.diary.evaluation import generate_candidate

    class StubProvider:
        model_name = "stub-model"
        model_revision = "test"
        redact_pii = False

        def generate(self, messages):
            return '{"body":"오늘 이야기를 기록했어."}'

        def generate_structured(self, messages, schema):
            source_data = json.loads(messages[-1]["content"].rsplit("\n", 1)[-1])
            child_utterance = next(
                item
                for item in source_data["transcript"]
                if item["speaker"] == "CHILD"
            )
            utterance_index = child_utterance["utteranceIndex"]
            quoted_text = child_utterance["quotedText"]
            return json.dumps(
                {
                    "selectedEventId": "event-1",
                    "events": [
                        {
                            "eventId": "event-1",
                            "evidenceUtteranceIndexes": [utterance_index],
                            "facts": [
                                {
                                    "factType": "ACTION",
                                    "text": quoted_text,
                                    "evidenceUtteranceIndexes": [utterance_index],
                                }
                            ],
                        }
                    ],
                },
                ensure_ascii=False,
            )

    monkeypatch.setattr(
        generate_candidate,
        "OpenAICompatibleProvider",
        lambda config: StubProvider(),
    )
    output = tmp_path / "candidate.json"
    generate(Path("AI/diary/evaluation/quality_cases.json"), "stub-v2", output)
    payload = json.loads(output.read_text(encoding="utf-8"))

    assert payload["candidate"] == "stub-v2"
    assert payload["datasetVersion"] == "diary-quality-v2"
    assert len(payload["results"]) == 20


def test_compare_records_pairwise_winner(monkeypatch, tmp_path: Path) -> None:
    """대화형 비교 결과가 A/B 선택으로 저장되는지 확인한다."""
    batch_path = tmp_path / "batch.json"
    key_path = tmp_path / "key.json"
    output_path = tmp_path / "reviews.json"
    batch_path.write_text(
        json.dumps(
            {
                "evaluationVersion": "blind-v1",
                "datasetVersion": "diary-quality-v2",
                "dataOrigin": "synthetic",
                "items": [
                    {
                        "caseId": "quality-001",
                        "category": "test",
                        "input": {"transcript": [{"speaker": "CHILD", "text": "그림을 그렸어."}]},
                        "candidates": [
                            {"label": "A", "body": "A 본문"},
                            {"label": "B", "body": "B 본문"},
                        ],
                    }
                ],
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    class Args:
        batch = str(batch_path)
        output = str(output_path)
        resume = False

    answers = iter(["A", "A가 더 자연스러움"])
    monkeypatch.setattr("builtins.input", lambda _: next(answers))
    compare(Args)
    payload = json.loads(output_path.read_text(encoding="utf-8"))

    assert payload["ratings"] == [
        {"caseId": "quality-001", "winner": "A", "notes": "A가 더 자연스러움"}
    ]
