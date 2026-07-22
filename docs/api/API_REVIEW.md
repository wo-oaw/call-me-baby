# API 계약 검토 결과

## 결론

현재 계약으로 다음 범위는 바로 병렬 개발을 시작해도 됩니다.

- 회원가입·로그인·회원 관리
- 아이 CRUD와 관심사 조회·변경
- 통화방 생성·초대 링크·종료 상태 관리
- 그림 주제·캔버스 스냅샷·S3 업로드 URL·최종 그림 확정
- 그림일기 CRUD와 생성 상태 관리

다만 영상통화와 AI 실시간 기능까지 프론트-백엔드 통합을 완료하려면 아래 결정이 먼저 필요합니다. 이 결정 없이도 Controller와 DTO의 뼈대는 만들 수 있지만, 실제 연동을 시작하면 계약 변경 가능성이 큽니다.

## 공통 API 규칙

### 기본 경로와 인증

- 일반 API Base URL은 `/api`입니다.
- Spring Boot Actuator health check만 예외로 `/actuator/health`를 사용합니다.
- 로그인 필요 API는 `Authorization: Bearer {accessToken}`을 사용합니다.
- 아이 초대 참여 후 API는 `Authorization: Bearer {guestSessionToken}`을 사용할 수 있습니다.
- 회원가입, 로그인, 비밀번호 재설정, 초대 링크 확인·참여는 별도 인증 없이 시작할 수 있습니다.
- 로그인·회원가입 성공 응답은 Access Token을 JSON으로 반환하고 Refresh Token은 `HttpOnly` Cookie로 설정합니다.
- `/auth/refresh`와 `/auth/logout`은 request body 없이 `refresh_token` Cookie를 사용합니다.
- LiveKit Webhook은 Bearer 인증이 아니라 LiveKit 서명 검증을 사용합니다.

### 공통 JSON 응답

일반적인 성공 응답은 다음 envelope을 사용합니다.

```json
{
  "success": true,
  "data": {},
  "error": null
}
```

일반적인 오류 응답은 다음 envelope을 사용합니다.

```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "RESOURCE_NOT_FOUND",
    "message": "요청한 리소스를 찾을 수 없습니다.",
    "details": null
  }
}
```

대표 오류 코드는 `INVALID_REQUEST`, `UNAUTHORIZED`, `FORBIDDEN`, `RESOURCE_NOT_FOUND`, `DUPLICATE_RESOURCE`, `CHILD_ALREADY_IN_CALL`, `INVITE_EXPIRED`, `INVALID_STATUS_TRANSITION`, `TOO_MANY_REQUESTS`, `INTERNAL_SERVER_ERROR`입니다.

`204 No Content` 응답은 response body를 갖지 않습니다. 서버 상태 확인 API도 공통 envelope이 아닌 Spring Boot Actuator 표준 응답을 사용합니다.

### 데이터 형식

- 모든 ID는 `INT`입니다.
- `birthDate`, `diaryDate`는 `YYYY-MM-DD` 형식입니다.
- 일시는 UTC ISO-8601 문자열을 사용합니다.
- 일반 API request/response는 JSON입니다.
- 그림 원본은 JSON에 넣지 않고 S3 presigned upload URL에 바이너리로 업로드합니다.
- DB에는 이미지 원본이 아닌 S3 object key만 저장합니다.

### 보안·저장 규칙

- Access Token은 DB에 저장하지 않습니다.
- Refresh Token은 원문이 아니라 hash만 저장합니다.
- Refresh Token Cookie 이름은 `refresh_token`으로 사용합니다.
- Refresh Token Cookie는 운영 환경에서 `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/api/auth`를 사용합니다.
- Cookie를 자동 전송하는 `/auth/refresh`, `/auth/logout`은 CSRF 방어를 적용해야 합니다.
- 초대 링크, 게스트 세션, 캔버스 스냅샷, 실시간 제안, 임시 STT 데이터는 Redis TTL로 관리합니다.
- 부모·아이·일기 삭제 시 연결된 S3 객체는 Spring Service에서 별도로 삭제합니다.
- 동일 아이의 중복 통화는 `POST /call-rooms`에서 Redis 분산 lock으로 원자적으로 방지합니다.

## 확인된 정합성

| 점검 항목 | 결과 |
|---|---|
| 원문 API 목록 | 49개 모두 OpenAPI에 포함 |
| HTTP method와 path | 원문 목록과 일치 |
| PK 형식 | `INT` 기준 |
| 일시 데이터 저장 위치 | Redis/S3와 MySQL 역할 구분 유지 |
| 동일 아이 중복 통화 | 통화방 생성 시 Redis lock으로 처리하도록 명시 |
| 참여 응답 | `guestSessionToken`, `livekitToken`, `livekitUrl`, `participantRole` 포함 |
| 그림 파일 처리 | JSON에 원본을 넣지 않고 presigned URL 사용 |
| Actuator 경로 | `/actuator/health`로 수정 |
| 일기 생성 상태 | DB 기본 `PENDING`에서 비동기 처리하도록 수정 |
| `/children/callable` 충돌 | Spring path variable 충돌 주의사항 추가 |

## 구현 전에 확정할 항목

### 1. Refresh Token 전달 방식 — HttpOnly Cookie로 확정

Refresh Token은 JSON response나 request body로 전달하지 않고 `HttpOnly` Cookie에 저장합니다.

확정 규칙:

- Access Token: 로그인·재발급 응답 JSON으로 반환하고 프론트 메모리에 저장
- Refresh Token: `refresh_token` Cookie로 전달
- Cookie 속성: `HttpOnly`, 운영 환경 `Secure`, `SameSite=Lax`, `Path=/api/auth`
- DB: Refresh Token 원문이 아니라 hash만 저장
- `/auth/refresh`: request body 없이 Cookie를 읽어 Access Token과 새 Refresh Token을 발급
- `/auth/logout`: Cookie를 폐기하고 DB의 Refresh Token hash를 삭제
- 재발급 시 Refresh Token rotation을 적용
- Cookie가 자동 전송되는 refresh·logout 요청에는 CSRF 방어를 적용

OpenAPI에서는 로그인·재발급 응답의 `Set-Cookie` header로 Refresh Token 전달을 표현하고, JSON schema에는 Refresh Token 원문을 포함하지 않습니다.

CSRF Token을 Cookie와 헤더 중 어떤 방식으로 전달할지는 Spring Security 구현 전에 확정합니다.

### 2. 프로필 이미지 입력 — 현재 API에 업로드 흐름 없음

현재 `children` API는 `profileImageKey`를 받지만 프로필 이미지 업로드 URL 발급 API는 없습니다. MVP가 고정 이미지라면 `profileImageKey`를 다음처럼 서버 허용 목록으로 제한해야 합니다.

```json
{
  "profileImageKey": "profile-03"
}
```

사용자 업로드를 지원하려면 별도의 presigned URL API가 필요합니다. 이는 현재 확정 API 목록 밖이므로 MVP에서는 고정 이미지 방식을 권장합니다.

### 3. 실시간 질문 전달 — 별도 계약 필요

현재 REST API는 부모 화면에 이미 생성된 제안을 조회·선택·숨기기만 정의합니다. 새 제안의 실시간 전달은 WebSocket 또는 SSE 중 하나를 선택해야 합니다.

최소 이벤트 예시는 다음과 같습니다.

```json
{
  "event": "CONVERSATION_SUGGESTION_CREATED",
  "callRoomId": 15,
  "data": {
    "suggestionId": "sug_101",
    "question": "공룡은 어디에서 살고 있을까?"
  }
}
```

### 4. LiveKit Webhook — 실제 SDK payload로 검증 필요

OpenAPI에는 대표적인 webhook object만 정의되어 있습니다. LiveKit SDK 버전의 실제 event payload, 서명 검증 방식, `room_finished`·`participant_joined`·`participant_left`별 DB 상태 전이 테스트가 필요합니다.

### 5. 그림 URL 만료 정책 — 프론트 사용 방식 결정 필요

S3 객체가 private이면 `drawingUrl`은 영구 URL이 아니라 만료되는 조회용 presigned URL입니다. 목록·상세 조회 때마다 URL을 새로 발급할지, CloudFront를 사용할지 결정해야 합니다. MVP는 조회 응답 시 짧은 만료시간의 presigned GET URL을 발급하는 방식을 권장합니다.

### 6. 상태 전이와 중복 요청 — 백엔드 멱등성 필요

다음 요청은 네트워크 재시도로 중복될 수 있으므로 Service에서 현재 상태를 검사해야 합니다.

- 통화방 생성: 동일 아이 Redis lock 원자 획득
- 통화방 종료·취소: 이미 종료된 요청은 동일 결과를 반환하거나 상태 오류
- 그림일기 생성: 통화방당 diary 하나만 허용
- 그림일기 retry: `FAILED`에서만 허용
- 그림일기 confirm: `COMPLETED`에서만 허용
- 최종 그림 확정: object key가 해당 통화방의 업로드 URL로 발급된 값인지 검증

## 시작해도 되는 순서

1. `openapi.yaml` 기준으로 공통 response/error, auth, parent, child, interest DTO 작성
2. Controller mock 응답과 프론트 API client 연결
3. MySQL Entity/Repository 및 Redis key/TTL 구현
4. S3 presigned upload와 drawing 확정 연결
5. LiveKit 토큰·Webhook 연결
6. WebSocket/SSE 이벤트 계약을 확정한 뒤 AI 실시간 기능 연결
