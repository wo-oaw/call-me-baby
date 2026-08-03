"""그림일기 평가셋과 블라인드 평가 도구 테스트."""

from __future__ import annotations

import json
from pathlib import Path

from AI.diary.evaluation.blind_evaluation import load_cases, prepare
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
