# API 문서 사용법

이 프로젝트의 API 문서는 호출 주체와 역할에 따라 나눕니다.

| 파일 | 용도 | 누가 주로 보는가 |
|---|---|---|
| `openapi.yaml` | URL, method, 인증, path/query parameter, request/response schema, HTTP status의 기계 판독 계약 | 백엔드·프론트엔드·Swagger/Redoc |
| `realtime-internal-openapi.yaml` | LiveKit Agent가 Spring에 확정 STT를 전달하는 내부 계약 | AI·백엔드 |
| `ai-internal-openapi.yaml` | Spring과 AI Agent가 FastAPI를 호출하는 내부 계약 | AI·백엔드 |
| `API_REVIEW.md` | OAuth·공통 응답·상태 흐름·보안·정합성 검토와 구현 기준 | 개발자 전체 |

## 권장 작업 방식

1. API 이름이나 필드를 추가·변경할 때 먼저 `openapi.yaml`을 수정합니다.
2. OAuth 흐름, 공통 규칙, 상태 전이를 변경하면 `API_REVIEW.md`에도 반영합니다.
3. 백엔드는 OpenAPI의 request/response schema와 status code에 맞춰 DTO·Controller를 구현합니다.
4. 프론트는 OpenAPI의 `operationId`를 기준으로 API client 함수와 TypeScript 타입을 만듭니다.
5. 구현 후에는 실제 Controller 응답이 예시와 같은 JSON envelope을 유지하는지 통합 테스트로 확인합니다.

## 현재 문서의 기준

- Base API는 `/api`입니다.
- 일반 API 응답은 `{ "success": true, "data": {}, "error": null }` 형태입니다.
- `204 No Content` 응답은 body가 없습니다.
- `/actuator/health`는 Spring Boot Actuator 기본 경로라 `/api` 밖에 있습니다.
- 회원가입·로그인은 카카오·네이버·구글 OAuth Authorization Code 흐름을 사용합니다.
- OAuth callback에는 자체 Access Token을 query string으로 넣지 않고 일회용 로그인 코드만 전달합니다.
- OAuth provider 사용자 식별은 `provider + provider_user_id` 조합으로 합니다.
- OAuth 계정은 자동으로 병합하거나 서로 다른 provider를 기존 부모 계정에 연결하지 않습니다. 카카오·네이버·구글 계정은 각각 `provider + provider_user_id`로 별도의 부모 계정을 식별하며, 이메일도 병합 기준으로 사용하지 않습니다. DB의 `(parent_id, provider)` unique 제약은 동일 provider의 중복 연결을 방어합니다.
- 부모 탈퇴는 `DELETE /api/parents/me`로 처리하며 데이터를 보존한 채 계정을 비활성화하고 Refresh Token을 폐기합니다.
- `GET/PATCH /api/parents/me`의 부모 정보에는 OAuth provider(`kakao`, `naver`, `google`)가 `provider` 필드로 포함됩니다. 프론트는 이를 `authProvider` 저장소와 동기화합니다.
- 그림일기 응답에는 AI가 생성한 본문 `body`가 포함되며 최대 378자입니다. 생성 전에는 `body`가 `null`일 수 있습니다.
- LiveKit Webhook은 일반 Bearer 인증이 아니라 LiveKit 서명 검증을 사용합니다.
- SSE와 LiveKit Data Packet의 상세 계약은 [`../realtime/REALTIME_CONTRACT.md`](../realtime/REALTIME_CONTRACT.md)를 따릅니다.

## 그림일기·영상통화 연동 계약

통화 종료 후 최종 그림을 확정하면 해당 통화방의 그림일기가 생성되거나 갱신됩니다. 단, 서버가 계산한 통화 시간이 60초 미만이면 최종 그림 업로드 URL 발급과 최종 그림 확정을 `CALL_TOO_SHORT`로 거절하며 S3 최종 객체와 `Diary` 레코드를 저장하지 않습니다. 보호자는 다음 API로 자신의 모든 아이의 그림일기를 조회할 수 있습니다.

```http
GET /api/diaries?childId={childId}&date={yyyy-MM-dd}&page=0&size=20
GET /api/children/{childId}/diaries?page=0&size=20
GET /api/diaries/{diaryId}
```

목록 응답에는 `childId`, `childName`, `childProfileImageKey`, `drawingUrl`, `callStartedAt`, `callEndedAt`, `callDurationSeconds`가 포함됩니다. 상세 응답에는 여기에 `memoContent`가 추가됩니다. 생성 전이거나 통화 시간이 없는 경우 본문·그림 URL·통화 시간·메모는 `null`일 수 있습니다.

회귀 흐름은 다음 순서로 검증합니다.

1. 부모가 통화방을 생성하고 LiveKit Token을 발급받습니다.
2. 아이가 초대 링크로 같은 LiveKit 방에 참여합니다.
3. `room_finished` Webhook으로 통화방이 `ENDED`가 됩니다.
4. 부모가 최종 그림을 확정합니다.
5. 그림일기 목록과 상세 조회에서 동일한 `callRoomId`, `childId`, `drawingUrl`, 통화 시간 정보가 반환되는지 확인합니다.

60초 미만 통화에서는 4단계에서 `CALL_TOO_SHORT`가 반환되고 최종 그림·그림일기 모두 생성되지 않아야 합니다.

## 아이·관심사 구현 현황

| 범위 | 상태 | 비고 |
|---|---|---|
| 아이 목록·생성·상세·수정·삭제 | 구현 완료 | `GET/POST /api/children`, `GET/PATCH/DELETE /api/children/{childId}` |
| 아이 API 인증·소유권·최대 4명 제한 | 구현 완료 | 비인증·타 부모 접근·5번째 생성 테스트 포함 |
| 기본 관심사 조회 | 구현 완료 | `GET /api/interests` |
| 아이 관심사 조회·전체 변경 | 구현 완료 | `GET/PUT /api/children/{childId}/interests` |
| AI 발견 관심사 조회·승인·거절 | 구현 완료 | `GET /api/children/{childId}/interest-suggestions`, `PATCH /api/children/{childId}/interest-suggestions/{interestId}` |
| 통화 가능한 아이 사전 조회 | MVP 제외 | 일반 `GET /api/children`에서 선택하고 통화방 생성 단계에서 Redis lock으로 최종 검증 |
| 오늘의 그림 주제 조회 | 향후 구현 | `GET /api/children/{childId}/drawing-topics`는 그림 주제 기능 단계의 미래 계약 |

## 그림일기 구현 현황

| 범위 | 상태 | 비고 |
|---|---|---|
| 통화방 기반 그림일기 생성·최종 그림 연결 | 구현 완료 | `POST /api/call-rooms/{callRoomId}/diary-generation`, `PUT /api/call-rooms/{callRoomId}/drawing` |
| 보호자 그림일기 목록·상세 조회 | 구현 완료 | `GET /api/diaries`, `GET /api/children/{childId}/diaries`, `GET /api/diaries/{diaryId}` |
| 그림일기·영상통화 연동 회귀 테스트 | 구현 완료 | 통화방 생성 → 아이 참여 → Webhook 종료 → 그림 확정 → 목록·상세 조회 흐름을 H2 통합 테스트로 검증 |

## 통화방 구현 현황

| 범위 | 상태 | 비고 |
|---|---|---|
| 통화방 생성·조회·초대 링크 검증·아이 참여·종료·취소 | 구현 완료 | `POST/GET /api/call-rooms`, `GET/POST /api/call-invites/{inviteToken}`, `POST /api/call-rooms/{callRoomId}/end`, `POST /api/call-rooms/{callRoomId}/cancel` |
| 통화방 생성 중복 방지 | 구현 완료 | 아이별 Redis lock과 TTL 사용 |
| 인증된 부모 LiveKit Token 재발급 | 구현 완료 | `POST /api/call-rooms/{callRoomId}/livekit-token`; 부모 Access Token과 통화방 소유권을 검증하고 짧은 만료 토큰을 발급 |
| LiveKit Webhook 상태 동기화 | 구현 완료 | `POST /api/webhooks/livekit`; 서명 검증 후 `participant_joined`, `participant_left`, `room_finished`를 통화방과 Redis 참가자 상태에 반영하고 재접속 유예 만료 시에만 종료 확정 |
| 부모·아이 2인 LiveKit 통합 흐름 | 구현 완료 | 통화방 생성·부모 Token 발급·초대 링크 참여·아이 Token 발급·`room_finished` 상태 동기화를 H2 기반 Spring Boot 통합 테스트로 검증 |
| CSRF 토큰 발급·통화방 API 예외 설정 | 구현 완료 | `GET /api/auth/csrf`; Bearer 기반 통화방 API와 LiveKit Webhook은 CSRF 예외, refresh/logout은 CSRF 보호 유지 |
| 통화방 재접속·Webhook 회귀 테스트 | 구현 완료 | WAITING/ACTIVE/ENDED 재접속, 중복·지연 Webhook, 부모 소유권·아이 게스트 세션 보안을 테스트 |
| 비정상 종료 통화방 재접속 | 구현 완료 | `POST /api/call-rooms/reconnect`; 부모는 같은 아이의 최근 WAITING/ACTIVE 방과 새 LiveKit 토큰을 복구하고, 아이는 원래 초대 링크로 stale 참가자 상태를 보정해 재입장 |

아이 CRUD 응답에는 현재 관심사·통화 가능 여부를 포함하지 않습니다. 관심사는 별도 관심사 API를 사용합니다.

### 통화방 MVP 흐름

1. 부모가 `GET /api/children`으로 자신의 아이 목록을 조회합니다.
2. 선택한 `childId`로 `POST /api/call-rooms`를 호출합니다.
3. 통화방 생성 시 아이별 Redis lock이 중복 통화를 최종 방어합니다. 따라서 MVP에서는 `GET /api/children/callable`을 호출하거나 구현하지 않습니다.
4. 응답의 `inviteUrl`, `livekitUrl`, `livekitToken`을 사용해 부모 화면을 입장시키고, 초대 링크로 아이 참여를 진행합니다.

### 통화방 재접속·Webhook 상태 규칙

- 부모만 입장한 방은 `WAITING`, 아이가 입장한 방은 `ACTIVE`입니다.
- `participant_left`의 LiveKit 참가자 수가 0이거나 `room_finished`가 도착해도 즉시 DB를 `ENDED`로 바꾸지 않습니다. 재접속 유예 동안 `call:reconnect:pending:{callRoomId}`를 유지합니다.
- 유예 중 부모 또는 아이가 다시 입장하면 `participant_joined`가 대기 키를 취소하고 방 상태를 유지합니다. 부모 재입장은 `WAITING`, 아이 재입장은 `ACTIVE`를 유지합니다.
- 유예가 만료된 뒤에만 방을 `ENDED`로 확정하고, 아이별 통화 lock과 `call:participants:{callRoomId}`를 정리합니다.
- 이미 `ENDED`, `CANCELLED`, `FAILED`인 방에 늦은 `participant_joined`가 도착해도 상태를 되살리거나 참가자를 다시 기록하지 않습니다.
- 중복·지연 `participant_left`는 Redis 참가자 Set을 함께 확인하므로, 아직 관찰된 참가자가 남아 있으면 종료 유예를 새로 예약하지 않습니다.
- 운영 회귀 시나리오는 [`docs/postman/CALL_ROOM_TEST.md`](../postman/CALL_ROOM_TEST.md)의 재접속 절차와 `feat/#389` 테스트를 기준으로 합니다.
