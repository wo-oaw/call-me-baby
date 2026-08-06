# API 계약 검토 결과

## 결론

현재 REST·실시간 계약은 다음 구현을 시작할 수 있도록 정리되어 있습니다. 단, 아래 항목 중 통화방·LiveKit을 제외한 그림판·S3·SSE·일기 기능은 아직 백엔드 구현 전입니다.

- 카카오·네이버·구글 OAuth 로그인과 자체 JWT 발급
- Refresh Token Cookie·rotation·CSRF
- 부모 계정과 아이 CRUD, 관심사 조회·변경·AI 발견 관심사 결정
- 통화방 생성·초대 링크·종료 상태 관리
- 그림 주제·캔버스 스냅샷·S3 업로드 URL·최종 그림 확정
- 그림일기 CRUD와 생성 상태 관리
- 통화방 SSE 이벤트와 LiveKit Data Packet 공동 그림판

완료된 범위는 OAuth·JWT·부모·아이·관심사·Redis 통화방 상태·통화방 REST·LiveKit Token/Webhook입니다. 남은 항목은 프론트 LiveKit 화면 연결, 그림판·S3·SSE·AI·일기 외부 연동과 통합 테스트입니다.

아이 CRUD와 관심사 API는 구현되어 있습니다. MVP에서는 `GET /children/callable`을 만들지 않습니다.
부모가 일반 `GET /children`에서 아이를 선택하고 통화방 생성을 요청하면, Service의 아이별 Redis lock이
중복 통화를 최종 검증합니다. `GET /children/{childId}/drawing-topics`는 그림 주제 기능 단계에서 구현할
미래 계약입니다.

## 공통 API 규칙

### 기본 경로와 인증

- 일반 API Base URL은 `/api`입니다.
- Spring Boot Actuator health check만 예외로 `/actuator/health`를 사용합니다.
- 일반 로그인 필요 API는 `Authorization: Bearer {accessToken}`을 사용합니다.
- 아이 초대 참여 후 API는 `Authorization: Bearer {guestSessionToken}`을 사용할 수 있습니다.
- OAuth authorize·callback은 provider 인증 과정이므로 별도 Bearer 인증 없이 시작합니다.
- OAuth provider Client Secret은 백엔드 환경 변수에만 보관합니다.
- OAuth provider 사용자는 `provider + provider_user_id`로 식별하고 이메일로 자동 계정 통합하지 않습니다.
- OAuth 최초 가입 시 provider 동의와 별도로 CallMeBaby 서비스 약관 동의를 받습니다.
- 로그인 완료 후 Access Token은 JSON으로 반환하고 Refresh Token은 `HttpOnly` Cookie로 설정합니다.
- `/auth/refresh`와 `/auth/logout`은 request body 없이 `refresh_token` Cookie를 사용합니다.
- Cookie 기반 refresh·logout 요청은 `CookieCsrfTokenRepository`와 `X-XSRF-TOKEN` 요청 헤더 방식으로 CSRF를 방어합니다.
- 운영 환경에서는 `XSRF-TOKEN` Cookie를 `.callmebaby.kro.kr` 공통 도메인으로 발급해 `www` 프론트가 읽을 수 있도록 하며, 프론트는 `/api/auth/csrf`를 `credentials: include`로 먼저 호출합니다.
- Bearer access token 기반 통화방 API(`/api/call-rooms/**`)와 LiveKit 서명 검증 Webhook(`/api/webhooks/livekit`)은 CSRF 예외로 처리합니다. 두 요청은 각각 Bearer 또는 LiveKit 서명으로 인증되며 브라우저 Cookie 인증을 사용하지 않습니다.
- Postman과 프론트가 Cookie 기반 요청을 준비할 수 있도록 `GET /api/auth/csrf`가 XSRF-TOKEN Cookie와 `X-XSRF-TOKEN` 헤더 이름을 발급합니다.
- Refresh Token은 원문이 아니라 SHA-256 hash만 저장하며, refresh 성공 시 기존 토큰을 폐기하고 같은 token family의 새 토큰으로 회전합니다.
- 폐기된 Refresh Token이 다시 제출되면 `REFRESH_TOKEN_REUSED`로 판단하고 해당 token family의 활성 토큰을 모두 폐기합니다.
- 동일 부모 계정의 새 OAuth 로그인 성공 시 기존 활성 Refresh Token을 모두 폐기하고 새 세션만 유지합니다. Access Token의 세션 ID도 Redis의 현재 세션과 매 요청 비교하므로 기존 기기의 Access Token을 즉시 무효화합니다.
- 로그아웃은 현재 기기의 Refresh Token만 폐기하고 `refresh_token` Cookie를 만료시킵니다.
- LiveKit Webhook은 Bearer 인증이 아니라 LiveKit 서명 검증을 사용합니다.
- LiveKit Webhook은 `Authorization` JWT의 issuer/API key와 본문 SHA-256 claim을 검증합니다. `call-room-{callRoomId}` 형식의 방만 처리하며, 참가자 입장·퇴장 상태는 `call:participants:{callRoomId}` Redis Set에 기록합니다.
- `room_finished` 또는 마지막 참가자 퇴장(`numParticipants=0`)을 받으면 통화방을 `ENDED`로 동기화하고 아이별 통화 lock과 참가자 Set을 정리합니다. 중복 Webhook은 상태 전이와 Redis 연산의 멱등성으로 안전하게 처리합니다.
- 부모만 LiveKit에 연결된 상태는 `WAITING`으로 유지합니다. 아이 초대 참여 요청은 통화방 행을 비관적 잠금으로 보호하며 `WAITING`인 경우에만 `ACTIVE`로 전환하고 아이용 LiveKit 토큰을 발급합니다. 이미 `ACTIVE`인 방의 두 번째 참여 요청은 `409 CHILD_ALREADY_IN_CALL`로 거부하므로 기존 아이의 LiveKit identity가 새 참가자에 의해 끊기지 않습니다.

### OAuth Authorization Code 흐름

```text
GET  /api/auth/oauth/{provider}/authorize
  ↓  provider 로그인·동의 화면
GET  /api/auth/oauth/{provider}/callback?code=...&state=...
  ↓  백엔드가 code를 provider token으로 교환하고 사용자 정보 조회
  ↓  Redis에 짧은 TTL의 일회용 loginCode 저장
302  프론트 callback 화면으로 loginCode만 redirect
  ↓
POST /api/auth/oauth/exchange
  ↓
Access Token JSON + refresh_token HttpOnly Cookie
```

- callback URL query에 자체 Access Token이나 Refresh Token을 넣지 않습니다.
- `state`는 OAuth 요청 시작 시 Redis 또는 보안 Cookie에 저장하고 callback에서 검증합니다.
- `code`와 `loginCode`는 일회성으로 처리하고 재사용을 거절합니다.
- provider Access Token은 사용자 정보 조회에만 사용하고 MVP에서는 저장하지 않습니다.
- provider별 사용자 정보 응답은 공통 내부 모델(`provider`, `providerUserId`, `name`)로 변환합니다. 이메일은 DB 회원 식별자나 필수 회원 필드로 사용하지 않습니다.
- provider가 이메일을 제공하지 않는 경우에는 가입을 중단하거나 별도 프로필 입력을 요구하는 정책을 적용합니다.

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

대표 오류 코드는 `INVALID_REQUEST`, `UNAUTHORIZED`, `FORBIDDEN`, `RESOURCE_NOT_FOUND`, `DUPLICATE_RESOURCE`, `SOCIAL_LOGIN_FAILED`, `SOCIAL_ACCOUNT_ALREADY_LINKED`, `CHILD_ALREADY_IN_CALL`, `INVITE_EXPIRED`, `INVALID_STATUS_TRANSITION`, `TOO_MANY_REQUESTS`, `INTERNAL_SERVER_ERROR`입니다.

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
- OAuth provider Access Token·Refresh Token은 MVP에서 DB에 저장하지 않습니다.
- Refresh Token은 원문이 아니라 hash만 저장합니다.
- Refresh Token Cookie 이름은 `refresh_token`으로 사용합니다.
- Refresh Token Cookie는 운영 환경에서 `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/api/auth`를 사용합니다.
- Cookie를 자동 전송하는 `/auth/refresh`, `/auth/logout`은 CSRF 방어를 적용해야 합니다.
- `/auth/refresh` 성공 응답은 새 Access Token과 회전된 `refresh_token` Cookie를 반환합니다.
- `/auth/logout`은 저장된 토큰을 삭제하지 않고 폐기 상태로 기록해 재사용 감지를 가능하게 합니다.
- OAuth `state`, callback `code`, 일회용 `loginCode`는 Redis TTL 또는 보안 Cookie로만 임시 관리합니다.
- 초대 링크, 게스트 세션, 캔버스 스냅샷, 실시간 제안, 임시 STT 데이터는 Redis TTL로 관리합니다.
- 부모·아이·일기 삭제 시 연결된 S3 객체는 Spring Service에서 별도로 삭제합니다.
- 동일 아이의 중복 통화는 `POST /call-rooms`에서 Redis 분산 lock으로 원자적으로 방지합니다.
- `POST /call-rooms/{callRoomId}/livekit-token`은 인증된 부모만 호출할 수 있으며, 부모가 소유한 `WAITING` 또는 `ACTIVE` 통화방에 대해서만 짧은 만료의 부모 토큰을 발급합니다.

## DB와 계정 정합성

OAuth 전환으로 `social_accounts` 테이블을 영구 데이터에 포함합니다.

```text
social_accounts
- id INT AUTO_INCREMENT
- parent_id INT NOT NULL
- provider ENUM('KAKAO', 'NAVER', 'GOOGLE') NOT NULL
- provider_user_id VARCHAR(255) NOT NULL
- UNIQUE(provider, provider_user_id)
- UNIQUE(parent_id, provider)
```

`parents`에는 이메일을 저장하지 않습니다. 따라서 provider가 이메일을 제공하더라도 이메일로 계정을 자동 병합하지 않습니다. 현재 정책에서는 서로 다른 provider 계정을 하나의 부모 계정으로 연결하거나 기존 계정을 병합하지 않습니다. 각 provider 계정은 `provider + provider_user_id` 조합으로 별도의 부모 계정을 생성하거나 기존 부모 계정을 식별합니다. `(parent_id, provider)` unique 제약은 동일 부모 계정에 같은 provider가 중복 연결되는 상황을 방어합니다.

서비스 약관 동의는 OAuth provider 약관 동의와 별개로 OAuth exchange 단계에서 확인합니다. 신규 회원은 `termsAgreed=true`인 경우에만 `Parent`를 생성하며, 현재 MVP에서는 `terms_agreed` 컬럼이나 동의 여부를 회원 테이블에 저장하지 않습니다.

`GET/PATCH /api/parents/me`의 부모 정보 응답에는 로그인에 사용한 OAuth provider를 소문자로 정규화한 `provider` 필드(`kakao`, `naver`, `google`)가 포함됩니다. 기존 데이터에 연결된 소셜 계정이 없는 경우에만 `null`일 수 있으며, 프론트는 이 값을 `authProvider` 저장소 동기화에 사용합니다.

## 확인된 정합성

| 점검 항목 | 결과 |
|---|---|
| API operation | OAuth authorize·callback·exchange를 포함한 47개 |
| HTTP method와 path | OAuth 흐름을 포함한 현재 API 목록과 일치 |
| PK 형식 | `INT` 기준 |
| 계정 식별 | `provider + provider_user_id` 기준 |
| 서로 다른 provider 계정의 자동 병합 | 지원하지 않음. 이메일을 포함한 provider 프로필 정보로 계정을 병합하지 않음 |
| 동일 부모의 provider 중복 연결 | `(parent_id, provider)` unique |
| 임시 OAuth 상태 | Redis TTL 또는 보안 Cookie |
| Refresh Token | hash 저장·rotation·HttpOnly Cookie |
| 일시 데이터 저장 위치 | Redis/S3와 MySQL 역할 구분 유지 |
| 동일 아이 중복 통화 | 통화방 생성 시 Redis lock으로 처리 |
| 그림 파일 처리 | JSON에 원본을 넣지 않고 presigned URL 사용 |
| Actuator 경로 | `/actuator/health` |
| 일기 생성 상태 | DB 기본 `PENDING`에서 비동기 처리 |
| 통화 가능한 아이 사전 조회 | MVP 제외. 일반 아이 목록 선택 후 통화방 생성·Redis lock 단계에서 검증 |

## 상태 전이와 중복 요청

다음 요청은 네트워크 재시도로 중복될 수 있으므로 Service에서 현재 상태를 검사해야 합니다.

- OAuth callback: `state`, authorization code, loginCode 재사용 차단
- OAuth 계정 생성: `(provider, provider_user_id)`와 `(parent_id, provider)` unique 제약 및 Service 중복 검사
- 통화방 생성: 동일 아이 Redis lock 원자 획득
- 통화방 종료·취소: 이미 종료된 요청은 동일 결과를 반환하거나 상태 오류
- 그림일기 생성: 통화방당 diary 하나만 허용
- 그림일기 retry: `FAILED`에서만 허용
- 그림일기 confirm: `COMPLETED`에서만 허용
- 최종 그림 확정: object key가 해당 통화방의 업로드 URL로 발급된 값인지 검증

### 그림일기 재생성

- `POST /api/diaries/{diaryId}/regenerate`는 보호자 본인의 `COMPLETED` 일기만 대상으로 합니다.
- 초기 AI 생성에 사용한 전사문은 DB에 저장하지 않고 Redis `diary:regeneration:source:{diaryId}`에 300초 동안만 보관합니다.
- 재생성 사용 키는 Redis 원자 연산으로 선점하므로 같은 일기는 최대 1회만 재생성할 수 있습니다.
- 원본이 만료되면 `410 DIARY_REGENERATION_EXPIRED`, 이미 사용했으면 `409 DIARY_REGENERATION_ALREADY_USED`를 반환합니다.

## 그림일기 운영 정책

- `CONFIRMED` 상태를 사용합니다.
- 응답은 `body`만 제공하며 최대 378자이고 AI 생성 전에는 `NULL`일 수 있습니다.
- 그림일기 본문 직접 수정은 MVP에서 제외합니다.
- `FAILED` 상태에서만 부모가 retry할 수 있습니다.
- `COMPLETED` 상태에서만 부모가 confirm할 수 있습니다.
- 통화방 하나당 그림일기 하나만 허용합니다.

## 시작해도 되는 순서

1. `openapi.yaml`과 OAuth·실시간 계약 기준으로 공통 response/error, OAuth auth, parent, child, interest DTO 작성
2. OAuth provider mock과 Controller mock 응답으로 callback·exchange 흐름 테스트
3. `social_accounts` Entity/Repository와 JWT·Refresh Token 구현
4. MySQL migration과 Redis key/TTL 구현
5. 부모·아이·관심사 API 구현
6. S3 presigned upload와 drawing 확정 연결
7. LiveKit 토큰·Webhook·Data Packet 연결
8. SSE 이벤트와 AI 실시간 기능 연결
