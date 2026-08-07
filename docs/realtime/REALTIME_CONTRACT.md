# CallMeBaby 실시간 통신 계약

이 문서는 REST API인 [`../api/openapi.yaml`](../api/openapi.yaml)로 표현하기 어려운 SSE와 LiveKit Data Packet 계약을 정의한다.

## 1. 전송 수단 결정

| 기능 | 전송 수단 | 이유 |
|---|---|---|
| 부모·아이 영상·음성 | LiveKit Media Track | 영상통화와 음성 Track 전달 담당 |
| 부모·아이 공동 그림판 | LiveKit Data Packet | 이미 연결된 통화방 안에서 양방향 데이터 전달 |
| AI 질문 추천 | SSE over fetch streaming | 서버에서 부모 화면으로 전달하는 단방향 이벤트 |
| 그림 저장·복구 | REST + Redis | 최신 캔버스 snapshot 영속화·복구 |
| 최종 그림 파일 | REST presigned URL + S3 | 바이너리 파일 저장 |

MVP에서는 공동 그림판을 위해 별도의 Spring WebSocket endpoint를 만들지 않는다. LiveKit Data Packet으로 해결하기 어려운 요구사항이 생길 때만 Spring WebSocket을 추가한다.

## 2. LiveKit 역할과 권한

| 역할 | Publish Media | Subscribe Media | Publish Data |
|---|---:|---:|---:|
| `PARENT` | 허용 | 허용 | 허용 |
| `CHILD` | 허용 | 허용 | 허용 |
| `AI_AGENT` | 불필요 | 아이 오디오 Track만 허용 | 불필요 |

- 부모와 아이는 같은 LiveKit room에 참여한다.
- room 이름은 `callRoomId`와 대응시킨다.
- `PARENT`와 `CHILD`만 `canvas` topic을 publish할 수 있다.
- AI Agent는 부모 오디오를 STT 처리하지 않고 아이 오디오만 구독한다.

## 3. 공동 그림판 Data Packet

### 3.1 공통 규칙

- topic: `canvas`
- payload: UTF-8 JSON
- 모든 작업에는 `operationId` UUID를 부여한다.
- 각 참가자는 자신의 `senderSequence`를 1씩 증가시킨다.
- 참가자별 순서는 LiveKit reliable packet 순서로 보장한다.
- 전체 room 기준의 전역 순서는 사용하지 않는다.
- 그림은 추가 작업 중심이므로 두 참가자의 선이 충돌하지 않는다.

### 3.2 이벤트 종류

#### `STROKE_STARTED`

```json
{
  "type": "STROKE_STARTED",
  "operationId": "op-100",
  "strokeId": "stroke-100",
  "senderIdentity": "parent-7",
  "senderSequence": 1,
  "color": "#FF0000",
  "width": 4,
  "startedAt": "2026-07-23T10:00:00Z"
}
```

#### `STROKE_POINTS`

```json
{
  "type": "STROKE_POINTS",
  "operationId": "op-101",
  "strokeId": "stroke-100",
  "senderIdentity": "parent-7",
  "senderSequence": 2,
  "points": [
    { "x": 120, "y": 80 },
    { "x": 121, "y": 81 }
  ]
}
```

#### `STROKE_ENDED`

```json
{
  "type": "STROKE_ENDED",
  "operationId": "op-102",
  "strokeId": "stroke-100",
  "senderIdentity": "parent-7",
  "senderSequence": 3,
  "endedAt": "2026-07-23T10:00:01Z"
}
```

#### `CANVAS_CLEARED`

```json
{
  "type": "CANVAS_CLEARED",
  "operationId": "op-103",
  "senderIdentity": "child-12",
  "senderSequence": 4,
  "clearedAt": "2026-07-23T10:00:02Z"
}
```

### 3.3 전달 정책

- 모든 캔버스 이벤트는 MVP에서 `reliable: true`로 전송한다.
- `STROKE_POINTS`는 pointer event를 한 점씩 보내지 않고 짧은 구간을 batch 처리한다.
- Reliable packet payload는 12KiB 이하를 목표로 한다.
- 고빈도 `CURSOR_MOVED` 이벤트는 MVP에서 구현하지 않는다.
- `operationId`가 이미 적용된 이벤트면 다시 적용하지 않는다.
- 연결이 끊긴 동안의 Data Packet은 복구되지 않을 수 있으므로 snapshot 복구를 사용한다.

## 4. 캔버스 snapshot 정책

### 4.1 복구

```text
통화방 입장
    ↓
GET /api/call-rooms/{callRoomId}/canvas-snapshot
    ↓
최신 snapshot 렌더링
    ↓
LiveKit canvas Data Packet 구독
```

### 4.2 저장 담당

- 기본 snapshot 저장 담당자는 `PARENT` 클라이언트다.
- 부모는 그림 이벤트가 끝난 뒤 2초 debounce하여 `PUT /canvas-snapshot`을 호출한다.
- `PARENT`가 먼저 퇴장하면 `CHILD` 클라이언트가 저장 담당자로 전환한다.
- 통화 종료 직전에 저장 담당자가 최종 snapshot을 한 번 더 저장한다.
- 서버는 Redis의 현재 snapshot보다 오래된 `version`을 덮어쓰지 않는다.

### 4.3 version

- snapshot `version`은 저장 성공 때마다 1 증가한다.
- `savedAt`은 UTC ISO-8601로 저장한다.
- 저장 응답으로 서버가 확정한 `version`을 반환한다.
- 저장 충돌이 발생하면 클라이언트는 최신 snapshot을 다시 조회하고 현재 로컬 변경을 재적용한다.

## 5. AI 질문 SSE

SSE endpoint는 [`openapi.yaml`](../api/openapi.yaml)의 `subscribeCallRoomEvents` 계약을 따른다.

부모 Access Token은 카카오·네이버·구글 OAuth callback 이후 `/api/auth/oauth/exchange`에서 발급받은 자체 JWT다. OAuth provider Access Token을 SSE Authorization header에 사용하지 않는다.

```text
GET /api/call-rooms/{callRoomId}/events
Authorization: Bearer {accessToken}
Accept: text/event-stream
```

### 인증

- 브라우저 기본 `EventSource`를 사용하지 않는다.
- `fetch` streaming으로 Authorization header를 포함한다.
- Access Token 만료 시 REST `/api/auth/refresh`를 호출한 뒤 SSE를 재연결한다.
- Query String에 Access Token을 넣지 않는다.

### 이벤트

```text
id: evt_sug_101
event: CONVERSATION_SUGGESTION_CREATED
data: {"callRoomId":15,"suggestionId":"sug_101","suggestionType":"TOPIC_CONFIRMATION","question":"공룡 이야기를 더 해볼까요?","topicKey":"DINOSAURS","topicName":"공룡","matchType":"STRONG_DIRECT","semanticSimilarity":null,"priority":330,"evidenceText":"티라노사우루스가 제일 좋아","createdAt":"2026-08-06T00:00:00Z","exposedAt":null,"expiresAt":"2026-08-06T00:00:20Z","questionSetId":null,"parentTopicSuggestionId":null,"questions":[]}
```

MVP 재연결 정책:

1. SSE 연결이 끊기면 짧은 지연 후 재연결한다.
2. 재연결 전에 `GET /conversation-suggestions`로 현재 사용 가능한 주제 또는 질문 묶음을 조회한다.
3. 이벤트 replay는 구현하지 않는다.
4. 서버는 15~30초마다 heartbeat comment를 보낼 수 있다.

추천 정렬과 만료 정책:

- `priority` 내림차순, 같은 우선순위는 `createdAt` 최신순으로 표시한다.
- 화면 노출이 기록된 항목(`exposedAt != null`)은 새 후보가 와도 현재 카드로 유지한다.
- 아직 노출되지 않은 토픽 추천은 `expiresAt` 이후 목록 조회와 로컬 대기열에서 제외한다.
- 질문 추천과 이미 노출된 토픽 추천에는 20초 만료를 적용하지 않는다.
- 같은 `topicKey`의 미노출 추천은 새 카드로 중복 생성하지 않고 동일 `suggestionId`의
  근거·우선순위·생성 및 만료 시점을 갱신한다.

주제의 질문을 보거나 다른 주제로 넘기는 동작은 SSE가 아니라 다음 REST API를 사용한다.

```text
POST /api/call-rooms/{callRoomId}/conversation-suggestions/{suggestionId}/exposure
PATCH /api/call-rooms/{callRoomId}/conversation-suggestions/{suggestionId}
```

프론트는 SSE 수신 또는 제안 목록 조회 후 제안을 실제 화면에 렌더링한 시점에 `exposure` API를 호출한다.

- `TOPIC_CONFIRMATION`의 `SELECTED`는 “이 주제 질문 보기”이며 AI `CONTINUE`로 기록한다.
- `TOPIC_CONFIRMATION`의 `HIDDEN`은 “다른 주제”이며 AI `SKIP`으로 기록한다.
- `QUESTION`은 `questionSetId`와 `parentTopicSuggestionId`를 포함하고 `questions` 정확히 3개를 한 번에 전달한다.
- 질문 카드는 읽기 전용이므로 `QUESTION`의 `SELECTED`는 허용하지 않는다.
- 질문 화면의 “다른 주제 보기”는 질문 묶음을 `HIDDEN`으로 바꾼다.

## 6. 실시간 통신과 저장의 책임 분리

```text
LiveKit Data Packet
    = 현재 연결된 두 화면의 빠른 동기화

Redis canvas snapshot
    = 재접속·새로고침 시 복구용 임시 상태

S3 final drawing
    = 통화 종료 후 보존할 최종 그림

SSE
    = 서버에서 부모에게 전달하는 AI 질문 이벤트
```

Data Packet을 DB나 Redis의 영구 이벤트 로그처럼 사용하지 않는다. 반대로 모든 pointer event를 REST API로 보내지 않는다.

## 7. 구현 전 완료 기준

- OpenAPI에 SSE endpoint가 존재한다.
- Refresh Token Cookie와 SSE Authorization 방식이 문서화되어 있다.
- LiveKit Token에 부모·아이의 `canPublishData` 권한이 포함된다.
- 캔버스 이벤트 payload와 topic이 고정되어 있다.
- 재접속 시 snapshot을 먼저 복구하는 흐름이 정의되어 있다.
- 중복 `operationId`를 무시하는 규칙이 정의되어 있다.
- AI 질문은 SSE, 공동 그림은 LiveKit Data Packet으로 분리되어 있다.
