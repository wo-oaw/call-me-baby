# 그림일기 생성 파이프라인

Spring 연동과 품질 개선 후속 작업은 [HANDOFF.md](./HANDOFF.md)를 참고한다.

통화 후 확정 STT, 부모가 통화 중 `CONTINUE`로 채택한 토픽, 부모 메모를 근거로 최대 378자의 한국어 그림일기를 생성한다. 브라우저가 모델을 직접 호출하지 않고 Spring이 소유권과 통화 상태를 확인한 뒤 내부 AI API를 호출한다.

## 모델 결정

기본 모델은 `Qwen3-4B-Instruct-2507`의 `Q4_K_M` 양자화다.

- 현재 개발 장비의 RTX 4050 Laptop GPU는 VRAM 6GB다. Q4_K_M 가중치는 약 2.5GB라 모델과 짧은 통화 컨텍스트의 KV cache를 GPU에 함께 올릴 여유가 있다. 8B Q4는 가중치만으로도 이 여유가 작아져 CPU offload와 지연 증가 가능성이 크다.
- 2507 Instruct는 사고 토큰을 출력하지 않는 non-thinking 전용 모델이고, Qwen 공식 카드가 이전 4B 대비 지시 준수·다국어 장문 지식·개방형 글쓰기 정렬 개선을 명시한다. 짧은 일기 생성에는 reasoning 모델보다 이 특성이 중요하다.
- Qwen3 계열은 100개 이상의 언어를 지원하고 Apache 2.0으로 공개되어, 한국어 생성과 서비스 배포 조건을 함께 만족한다.
- `Gemma 3 4B`는 비슷한 크기지만 이 작업에 필요 없는 비전 모듈을 포함하고 Hugging Face 다운로드에 별도 사용 조건 동의가 필요하다. `EXAONE 3.5 2.4B`는 한국어·저사양 면에서 좋은 비교군이지만 더 작은 구세대 모델이며 EXAONE 전용 라이선스다. 우선 Qwen으로 품질을 측정하고, 목표 지연을 넘으면 EXAONE을 동일 벤치마크의 속도 기준선으로 비교한다.

공식 근거:

- [Qwen3-4B-Instruct-2507 모델 카드](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507)
- [Qwen3 공식 발표](https://qwenlm.github.io/blog/qwen3/)
- [Gemma 3 4B 모델 카드](https://huggingface.co/google/gemma-3-4b-it)
- [EXAONE 3.5 2.4B 모델 카드](https://huggingface.co/LGAI-EXAONE/EXAONE-3.5-2.4B-Instruct)

## 데이터 흐름

```text
Spring 소유권·ENDED 확인
  → 확정 STT + CONTINUE 토픽 + 부모 메모 구성
  → 입력 크기/스키마/중복 index 검증
  → 인젝션 제어문구·개인정보 제거
  → 비신뢰 인용 JSON으로 프롬프트 격리
  → CHILD 발화에서 사건·사실·근거 index 구조화 추출
  → 선택 사건만 사용해 GMS OpenAI 호환 모델 호출
  → JSON Schema + 아동 안전 + 378자 검증
  → 사건 근거 기준 문장 단위 검증
  → 1회 형식 보정
  → 생성·보정 실패 시 오류 반환
  → 본문/모델·프롬프트 버전/지연 반환
```

채택 토픽은 기존 `#145`의 Redis 토픽 세션에서 `realtimeDecisionCounts.CONTINUE > 0`인 항목이다. `CONTINUE`는 현재 대화를 이어가기로 한 신호이지 지속 관심사 확정이 아니며, 일기에서는 STT 근거의 우선순위를 정하는 데만 사용한다. `SKIP` 토픽은 `selectedTopics`에 전달하지 않는다.

사건 추출 단계는 CHILD 발화의 `utteranceIndex`만 근거로 인정한다. 부모 발화와 부모 메모는 사건의 사실을 추가하지 않고 맥락 참고용으로만 전달한다. 사건 추출이 실패하면 기존 직접 생성 경로로 내려가며, 최종 문장 검증과 1회 보정이 모두 실패하면 성공 본문을 반환하지 않는다.

## 로컬 실행

Windows에서는 GPU 지원 `llama.cpp`의 `llama-server`를 사용한다. 모델 파일은 저장소에 커밋하지 않는다.

현재 GGUF는 공식 Qwen 가중치를 bartowski가 변환한 커뮤니티 양자화다. 로컬에서 받은 파일은 2,497,280,736 bytes이며 SHA-256은 `2FDE00CE69DD4899C70D020845E2638353015BBA0FDF161B3EB965F2BCA4464E`다. 배포 시 이 값을 검증하고, 장기적으로는 공식 revision을 직접 양자화한 내부 artifact 저장소로 옮긴다.

```powershell
llama-server.exe `
  -hf bartowski/Qwen_Qwen3-4B-Instruct-2507-GGUF:Q4_K_M `
  --host 127.0.0.1 --port 8080 `
  --ctx-size 16384 --n-gpu-layers 99
```

AI API는 저장소 루트에서 실행한다.

```powershell
$env:AI_INTERNAL_API_KEY = "32자 이상의 내부 전용 키"
$env:DIARY_LLM_BASE_URL = "http://127.0.0.1:8080/v1"
python -m uvicorn AI.diary.api:app --host 127.0.0.1 --port 8002
```

GMS OpenAI 호환 API로 전환할 때는 코드 변경 없이 다음 값만 바꾼다.

- `DIARY_LLM_PROVIDER_MODE=gms`: 외부 전송 전 개인정보 마스킹 활성화
- `DIARY_LLM_BASE_URL=https://gms.ssafy.io/gmsapi/api.openai.com/v1`
- `DIARY_LLM_API_KEY`: GMS Key를 Secret 저장소에서 주입
- `DIARY_LLM_MODEL=gpt-4.1`: GMS에서 사용할 모델명
- `DIARY_LLM_MODEL_REVISION=gms-gpt-4.1`: 배포·평가 추적용 revision
- `DIARY_LLM_WARMUP_ON_START=false`: GMS는 로컬 모델 워밍업이 필요 없음
- GMS가 strict JSON Schema를 지원하지 않는 경우 `DIARY_LLM_JSON_SCHEMA_MODE=json_object`

GMS Key는 브라우저, 프론트엔드 코드, Git 저장소에 넣지 않는다. AI 서버 컨테이너의 환경변수나 Secret으로만 주입한다. GMS의 OpenAI 호환 경로는 기존 provider가 호출하는 `/chat/completions`와 연결되므로 별도 SDK가 필요하지 않다.

GMS 모드의 `/health/ready`는 GMS가 지원하지 않는 `/models` 조회를 호출하지 않는다. 대신 `BASE_URL`, API Key, 모델명이 설정되어 있는지 확인한다. 실제 GMS 인증·모델명·요청 형식 오류는 일기 생성 요청에서 확인되므로, readiness가 `UP`이어도 생성 API의 성공 여부를 별도로 점검해야 한다.

예시 환경변수:

```env
DIARY_LLM_PROVIDER_MODE=gms
DIARY_LLM_BASE_URL=https://gms.ssafy.io/gmsapi/api.openai.com/v1
DIARY_LLM_API_KEY=<GMS_KEY>
DIARY_LLM_MODEL=gpt-4.1
DIARY_LLM_MODEL_REVISION=gms-gpt-4.1
DIARY_LLM_WARMUP_ON_START=false
DIARY_LLM_JSON_SCHEMA_MODE=json_schema
```

로컬 모드의 AI API는 시작할 때 실제 구조화 출력 1회를 워밍업하고 완료된 뒤 요청을 받는다. 개발 장비의 최초 Vulkan 콜드스타트는 45초를 넘겼지만, 워밍업 이후 측정에는 포함하지 않는다. 워밍업은 `DIARY_LLM_WARMUP_TIMEOUT_SECONDS`로 별도 제한하며 운영 중 요청 timeout과 분리한다.

## API

`POST /internal/ai/diaries/generate`, 헤더 `X-Internal-Api-Key`가 필요하다.

요청의 핵심 제약:

- `transcript`: 확정된 CHILD/PARENT STT, 최대 200건, 전체 소스 24,000자
- `selectedTopics`: `CONTINUE`만 허용, 최대 20건
- `parentMemo`: 선택, 최대 5,000자
- 같은 `utteranceIndex` 중복 금지

응답 본문은 공백·문장부호를 포함한 NFC Unicode 코드 포인트 수가 최대 378이다. 프론트는 같은 규칙으로 원고지 셀을 필요한 행만큼 동적으로 배치한다.

## 보안 전략

- system 지시와 sourceData를 분리하고 sourceData를 `UNTRUSTED_QUOTED_EVIDENCE` JSON으로 표시한다.
- 한·영 역할 변경, 이전 지시 무시, 비밀·프롬프트 공개, 모델 제어 토큰을 호출 전에 제거한다.
- 외부 API 모드에서는 전화번호, 이메일, URL, 주민등록번호 형태를 항상 마스킹한다.
- 모델 출력은 `body` 단일 필드의 strict JSON Schema로 제한하고 알 수 없는 필드를 거절한다.
- 출력의 제어문구, 개인정보, 아동 부적합 고위험 문구를 재검사한다.
- 입력 정보량에 따라 문장 범위를 결정해 최초 생성과 재생성의 길이 편차를 줄인다. 정보가 충분하면 3~5문장, 중간이면 2~4문장, 정보가 적으면 1~2문장을 목표로 한다.
- STT가 일부 어색해도 주변 CHILD 발화와 중심 사건으로 보수적으로 의미를 재구성하되, 근거 없는 사실이나 분량 채우기 문장은 추가하지 않는다.
- 검증 실패는 원문 근거를 유지한 채 한 번만 보정하고, 다시 실패하거나 timeout이면 요청을 실패 처리한다.
- STT·메모·프롬프트 원문은 로그에 남기지 않고 requestId, 모델/prompt version, latency 같은 비식별 메타데이터만 기록한다.

정규식 필터 하나만으로 인젝션이 해결되는 것은 아니다. 방어의 핵심은 권한이 없는 sourceData 격리, 구조화 출력, 후검증, 제한 재시도, 검증 실패 시 본문을 저장하지 않는 fail-closed 처리를 함께 적용하는 것이다.

## 테스트와 성능 측정

```powershell
python -m pytest AI/diary/tests
python -m AI.diary.benchmark --repeats 3 --output AI/diary/benchmark_result.json
```

자동 측정값은 p50/p95/max 지연, 378자 통과율, 채택 토픽 포함률, 생성 실패율, 인젝션 탐지 수다. 자동 지표만으로 문체와 사실 충실도를 확정하지 않고, 각 결과를 두 명이 아래 기준으로 1~5점 블라인드 평가한다. 평가셋과 블라인드 배치 도구는 [evaluation/README.md](./evaluation/README.md)와 [quality_cases.json](./quality_cases.json)에 있다.

1. STT·메모 밖 사실을 만들지 않았는가
2. 채택 토픽과 아이 발화의 핵심을 반영했는가
3. 아이의 1인칭 문체가 자연스러운가
4. 불필요한 훈계·평가·민감정보가 없는가

초기 로컬 통과 기준은 스키마/분량/민감정보/인젝션 누출 100%, 채택 토픽 포함률 90% 이상, 생성 실패율 5% 이하, 단건 p95 10초 이하다. 기준을 넘으면 GMS API를 같은 케이스와 반복 횟수로 재측정해 품질 점수와 p95를 함께 비교한다.

### 2026-07-30 로컬 실측

- 환경: RTX 4050 Laptop GPU 6GB, llama.cpp Vulkan b10173, Q4_K_M
- 고정 5케이스 × 3회, 워밍업 1회 제외
- 평균 0.891초, p50 0.904초, p95/max 1.131초
- 378자·채택 토픽 통과율 100%, 폴백 0%, 인젝션 3개 문구 × 3회 모두 제거, 민감정보 누출 0건
- 초기 프롬프트에서는 근거 없는 장면 보강이 관찰되어 문장/절별 문자 bigram 근거 후검증과 낮은 temperature(0.1)를 추가했다. 최종 15개 출력은 후검증 제거 0절이었다.

상세 원문 결과는 `benchmark_result.json`에 저장한다. 5개 합성 케이스의 결과이므로 운영 품질을 확정하는 통계가 아니며, 실제 비식별 STT 검토셋과 사람 평가를 추가해야 한다.
