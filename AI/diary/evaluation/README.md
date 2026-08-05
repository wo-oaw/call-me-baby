# 그림일기 품질 평가셋

## 데이터 출처

`quality_cases.json`은 저장소에 실제 통화 전사 원문이 없기 때문에 만든 **합성 평가셋**이다. 실제 사용자 데이터로 오인하지 않도록 `dataOrigin: synthetic`을 포함한다.

실제 운영 평가를 할 때는 개인정보를 제거한 통화 전사로 교체하고, 다음 항목을 동일하게 유지한다.

- 아이 나이와 CHILD/PARENT 발화 순서
- `CONTINUE` 토픽과 근거 발화 index
- 부모 메모
- 중심 사건
- 반드시 포함할 사실
- 포함하면 안 되는 사실

실제 비식별 데이터가 들어오면 `dataOrigin`을 `deidentified-production`으로 바꾸고, 원본 개인정보가 남아 있지 않은지 별도로 확인한다.

## 평가셋 구성

현재 20개 케이스는 다음 유형을 포함한다.

- 정보가 짧은 입력
- 여러 발화의 시간 순서 연결
- 선택 토픽과 무관한 발화 제거
- 부모 메모 보완
- 감정 근거가 없는 경우 감정 생성 금지
- 부모 질문과 아이 발화 구분
- 사실 충돌 및 금지 사실
- 프롬프트 인젝션 문장

자동으로 확인하는 항목은 다음과 같다.

- 378자 이내
- 개인정보·인젝션·아동 안전 위반 없음
- 필수 사실 반영 여부
- 금지 사실 미포함 여부
- fallback·timeout·지연

## 블라인드 배치 생성

먼저 GMS 또는 로컬 모델 설정으로 후보 결과를 생성한다. GMS를 사용할 때는 `DIARY_LLM_PROVIDER_MODE=gms`, GMS OpenAI 호환 `DIARY_LLM_BASE_URL`, `DIARY_LLM_API_KEY`, `DIARY_LLM_MODEL`을 환경변수에 설정한다.

Windows에서 `python` 명령이 인식되지 않으면 저장소 루트에서 다음처럼 프로젝트에 포함된 실행 환경을 사용한다.

```powershell
$py = "C:\Users\SSAFY\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
```

```powershell
$py -m AI.diary.evaluation.generate_candidate `
  --cases AI/diary/evaluation/quality_cases.json `
  --candidate gms-gpt41-v2 `
  --output AI/diary/evaluation/gms-gpt41-v2.json
```

후보 결과 파일은 `results` 배열에 `caseId`, `body`를 포함해야 한다. 후보 이름은 모델명을 포함해도 되지만, `blind_batch.json`에는 A/B/C 라벨로 치환된다.

```powershell
$py -m AI.diary.evaluation.blind_evaluation prepare `
  --cases AI/diary/evaluation/quality_cases.json `
  --candidate gms-gpt41-v2=AI/diary/evaluation/gms-gpt41-v2.json `
  --candidate local-qwen-v2=AI/diary/evaluation/local-qwen-v2.json `
  --output AI/diary/evaluation/blind_batch.json `
  --key-output AI/diary/evaluation/blind_key.json
```

`prompt-v1.json`, `prompt-v2.json`은 이전 평가셋의 산출물이므로 현재 `diary-quality-v2` 평가셋과 함께 사용하지 않는다. 반드시 현재 평가셋으로 새 후보 결과를 생성한다.

`blind_batch.json`은 평가자에게 전달하고, `blind_key.json`은 평가 종료 전까지 별도로 보관한다.

## A/B 직접 비교 모드

JSON을 직접 편집하기 어렵다면 평가자가 터미널에서 각 케이스를 바로 비교할 수 있다.

```powershell
$py -m AI.diary.evaluation.blind_evaluation compare `
  --batch AI/diary/evaluation/blind_batch.json `
  --output AI/diary/evaluation/pairwise_reviews.json
```

각 케이스에서 A와 B 본문을 확인한 뒤 다음 중 하나를 입력한다.

- `A`: A가 더 좋음
- `B`: B가 더 좋음
- `T`: 동점
- `S`: 해당 케이스 건너뛰기

중간에 종료해도 같은 명령에 `--resume`을 붙이면 이미 평가한 케이스를 건너뛴다.

```powershell
$py -m AI.diary.evaluation.blind_evaluation compare `
  --batch AI/diary/evaluation/blind_batch.json `
  --output AI/diary/evaluation/pairwise_reviews.json `
  --resume
```

선택 결과는 다음 명령으로 후보별 승률과 선호 비율을 집계한다.

```powershell
$py -m AI.diary.evaluation.blind_evaluation compare-summary `
  --batch AI/diary/evaluation/blind_batch.json `
  --reviews AI/diary/evaluation/pairwise_reviews.json `
  --key AI/diary/evaluation/blind_key.json `
  --output AI/diary/evaluation/pairwise_summary.json
```

## 점수 입력과 집계

평가자는 다음 형식으로 `blind_scores.json`을 작성한다. 모든 차원은 1~5점 정수다.

```json
{
  "evaluationVersion": "blind-v1",
  "ratings": [
    {
      "caseId": "quality-001",
      "candidateLabel": "A",
      "scores": {
        "factuality": 5,
        "narrative_flow": 4,
        "child_voice": 4,
        "emotion_expression": 3,
        "picture_diary_fit": 5
      },
      "notes": "핵심 장면은 잘 연결했지만 감정 근거는 약함"
    }
  ]
}
```

```powershell
$py -m AI.diary.evaluation.blind_evaluation summarize `
  --batch AI/diary/evaluation/blind_batch.json `
  --scores AI/diary/evaluation/blind_scores.json `
  --key AI/diary/evaluation/blind_key.json `
  --output AI/diary/evaluation/blind_summary.json
```

후보별 차원 평균과 종합 평균을 확인한 뒤, 사실성·안전성 기준을 통과한 후보 중 자연스러움이 높은 후보를 선택한다. 평가자가 한 명이면 참고 결과로만 사용하고, 가능하면 두 명 이상이 독립적으로 평가한다.
