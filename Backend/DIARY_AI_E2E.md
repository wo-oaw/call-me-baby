# 그림일기 AI API 전체 점검

## 점검 범위

이번 연결은 다음 흐름을 확인한다.

```text
확정 CHILD/PARENT STT
→ Spring Redis 임시 저장
→ CONTINUE 토픽 세션 조회
→ 부모 메모 결합
→ Spring DiaryAiClient
→ FastAPI 그림일기 API
→ 로컬 Qwen
→ body-only 저장 및 조회
```

실제 LiveKit 음성의 STT 변환은 범위에 포함하지 않는다. 테스트에서는 확정 STT 이벤트를 내부 API에 직접 넣는다.

## 사전 준비

- Redis: `localhost:6379`
- 토픽 AI API: `localhost:8001`
- llama.cpp: `localhost:8080`
- 그림일기 AI API: `localhost:8002`
- Spring: `localhost:8080` 이외의 사용 가능한 포트
- MySQL과 Spring 개발 환경 변수
- 종료된 통화방 ID, 해당 아이 ID, 부모 Access Token

Spring과 두 AI API의 `AI_INTERNAL_API_KEY`는 같은 32자 이상 값을 사용한다.

```powershell
$env:AI_INTERNAL_API_KEY = "로컬에서만 사용하는 32자 이상의 키"
$env:AI_DIARY_BASE_URL = "http://127.0.0.1:8002"
```

로컬 모델과 그림일기 API 실행은 [AI/diary/README.md](../AI/diary/README.md)를 따른다.

## 자동 점검

테스트 전용 `ACTIVE` 통화방에서 다음 스크립트를 실행하면 STT 입력부터 그림일기 상세 검증까지 순서대로 수행한다. 통화방을 실제로 종료하므로 운영 중인 통화방에는 사용하지 않는다.

Access Token과 내부 API Key는 명령 인수나 파일에 넣지 않고 환경 변수로 전달한다.

```powershell
$env:DIARY_E2E_ACCESS_TOKEN = "부모 Access Token"
$env:AI_INTERNAL_API_KEY = "32자 이상의 내부 전용 키"

.\scripts\diary-ai-e2e.ps1 `
  -CallRoomId 108 `
  -ChildId 36 `
  -StartUtteranceIndex 1 `
  -PublicBaseUrl "https://dev.callmebaby.kro.kr" `
  -InternalBaseUrl "http://localhost:8080" `
  -ChildText "나는 공룡이 정말 좋아. 티라노사우루스 이야기를 더 하고 싶어." `
  -ParentText "공룡 중에서 어떤 공룡을 가장 좋아하는지 이야기해 보자." `
  -ParentMemo "공룡 이야기를 나눈 시간이 가장 즐거웠다고 했음"
```

이미 사용한 `utteranceIndex`와 겹치면 중복 오류가 발생한다. 기존 발화 다음 번호를 `StartUtteranceIndex`로 지정한다. 기본 토픽은 `DINOSAURS`이며 다른 토픽을 확인할 때는 `TopicKey`, `ChildText`, `ParentText`, `ParentMemo`를 함께 변경한다.

성공 결과에는 `diaryId`, `COMPLETED` 상태, Unicode 코드 포인트 수, 생성 API 지연, 일기 본문이 표시된다. 스크립트는 응답에 `title`이 있거나 `body`가 비어 있거나 320자를 초과하면 실패한다.

## 1. 확정 STT 입력

통화가 종료되기 전에 CHILD와 PARENT 발화를 각각 입력한다. `eventId`와 `utteranceIndex`는 통화방 안에서 고유해야 한다.

```http
POST /internal/call-rooms/{callRoomId}/stt-events
X-Internal-Api-Key: {AI_INTERNAL_API_KEY}
Content-Type: application/json

{
  "schemaVersion": "1.0",
  "eventId": "stt-child-001",
  "childId": 7,
  "utteranceIndex": 0,
  "speaker": "CHILD",
  "isFinal": true,
  "text": "오늘 엄마랑 공룡 이야기를 했어."
}
```

PARENT 발화는 `speaker`를 `PARENT`로 바꾸고 다음 `utteranceIndex`를 사용한다. CHILD 발화는 토픽 분석과 임시 저장을 모두 수행하고, PARENT 발화는 임시 저장만 수행한다.

## 2. 토픽 채택과 메모 준비

대화 제안 흐름에서 사용할 토픽을 `CONTINUE`로 처리한다. 그림일기 생성 시 토픽 세션의 `realtimeDecisionCounts.CONTINUE > 0`인 항목만 사용하며 `SKIP`은 제외한다.

부모 메모는 생성 요청의 `memoContent`로 함께 보낸다. 메모가 없으면 생략할 수 있다.

## 3. 통화 종료 및 생성 요청

통화방을 `ENDED`로 만든 뒤 부모 Access Token으로 생성 API를 호출한다.

```http
POST /api/call-rooms/{callRoomId}/diary-generation
Authorization: Bearer {PARENT_ACCESS_TOKEN}
Content-Type: application/json

{
  "memoContent": "공룡을 그린 일이 가장 즐거웠다고 했음"
}
```

정상 요청은 일기를 `PENDING`으로 저장하고 `202 Accepted`를 즉시 반환한다. DB 커밋 이후 백그라운드 작업이 `PROCESSING`으로 바꾸고 AI 호출 결과에 따라 `COMPLETED` 또는 `FAILED`로 저장한다. 자세한 프론트 상태 조회 계약은 [DIARY_ASYNC.md](DIARY_ASYNC.md)를 참고한다.

## 4. 결과 확인

일기 상세 조회에서 다음을 확인한다.

- 응답에 `title`이 없음
- `body`가 비어 있지 않고 Unicode 코드 포인트 기준 320자 이하
- CHILD/PARENT STT와 부모 메모의 사실 범위를 벗어나지 않음
- `CONTINUE` 토픽이 반영되고 `SKIP` 토픽이 강제로 포함되지 않음
- 실패 시 `FAILED`, 재시도 후 성공 시 `COMPLETED`

```http
GET /api/diaries/{diaryId}
Authorization: Bearer {PARENT_ACCESS_TOKEN}
```

## 문제 확인

- STT가 비어 있으면 생성은 `FAILED`가 된다.
- 토픽 AI 세션이 없거나 이미 정리된 경우 채택 토픽 없이 생성한다.
- 그림일기 AI의 연결 실패, timeout, 잘못된 body, 320자 초과 응답은 `FAILED`가 된다.
- 같은 통화방의 생성 재요청은 중복으로 거절하며 `FAILED` 상태에서는 retry API를 사용한다.
- 로그에는 STT와 메모 원문을 남기지 않고 ID, 지연, 오류 종류만 남긴다.
