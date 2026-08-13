# CallMeBaby 개발 결정사항 및 구현 순서

이 문서는 `develop` 브랜치의 설계 문서를 기준으로, CallMeBaby MVP를 실제로 구현하기 위한 결정사항과 작업 순서를 정리한 문서다.

## 1. 먼저 확인할 기준 문서

작업을 시작하기 전에 다음 문서를 순서대로 확인한다.

1. [`../README.md`](../README.md): 전체 서비스, ERD, 기술 스택, 저장 정책
2. [`../docs/api/openapi.yaml`](../docs/api/openapi.yaml): REST API의 URL, method, request/response, status code
3. [`../docs/api/API_REVIEW.md`](../docs/api/API_REVIEW.md): 공통 응답, 보안, 상태 전이, 구현 기준
4. [`../CONTRIBUTING.md`](../CONTRIBUTING.md): 브랜치, 커밋, MR, Java/Spring 규칙

API를 변경할 때는 항상 다음 순서를 따른다.

```text
openapi.yaml 수정
    ↓
API_REVIEW.md의 공통 규칙·상태 전이 수정
    ↓
백엔드 DTO·Controller·Service 구현
    ↓
프론트 API client와 타입 반영
    ↓
통합 테스트
```

## 2. 현재 MVP의 목표 흐름

최종적으로 다음 흐름이 동작해야 한다.

```text
부모 회원가입·로그인
        ↓
아이 등록·관심사 선택
        ↓
부모가 통화방 생성
        ↓
초대 링크로 아이 참여
        ↓
부모·아이 LiveKit 영상통화
        ↓
LiveKit Data Packet으로 공동 그림판 동기화
        ↓
아이 음성만 STT 처리
        ↓
SSE로 부모에게 AI 질문 전달
        ↓
최종 그림을 S3에 저장
        ↓
통화 내용과 그림으로 그림일기 생성
```

5주 MVP에서는 위 핵심 흐름을 먼저 완성한다. 관리자 기능, 음성 원본 저장, 복잡한 그림 분석, 별도 AI Worker, 다중 사용자 협업 확장은 MVP 범위에서 제외한다. 부모 인증은 카카오·네이버·구글 OAuth만 사용한다.

## 3. 1단계에서 확정한 구현 기준

아래 기준을 MVP의 공통 계약으로 사용한다. 구현 중 계약을 바꿔야 하면 `openapi.yaml`, `API_REVIEW.md`, 실시간 계약 문서를 함께 수정한다.

### 3.1 OAuth 인증과 Refresh Token 전달 방식

부모 회원가입·로그인은 카카오·네이버·구글 OAuth Authorization Code 흐름으로 확정한다. OAuth provider의 인증 결과를 그대로 서비스 인증으로 사용하지 않고, 백엔드가 provider 사용자 정보를 확인한 뒤 자체 JWT를 발급한다.

확정 흐름:

```text
GET /api/auth/oauth/{provider}/authorize
    ↓
OAuth provider 로그인·동의
    ↓
GET /api/auth/oauth/{provider}/callback?code=...&state=...
    ↓
provider token·사용자 정보 확인
    ↓
Redis에 일회용 loginCode 저장 후 프론트 callback으로 redirect
    ↓
POST /api/auth/oauth/exchange
    ↓
Access Token JSON + refresh_token HttpOnly Cookie
```

확정 규칙은 다음과 같다.

- OAuth provider 식별자는 `provider + provider_user_id`로 저장한다.
- 이메일은 프로필 정보이며 provider 사용자 식별자나 계정 병합 키로 사용하지 않는다. 서로 다른 provider 계정을 하나의 부모 계정으로 연결하거나 기존 부모 계정을 병합하지 않는다.
- OAuth provider Client Secret은 백엔드 환경 변수에만 저장한다.
- provider Access Token과 Refresh Token은 MVP에서 저장하지 않는다.
- callback URL query에는 자체 Access Token이나 Refresh Token을 넣지 않는다.
- `state`, authorization code, loginCode는 검증·일회성·TTL 정책을 적용한다.
- OAuth 최초 가입 시 provider 동의와 별도로 서비스 약관 동의를 받는다.
- OAuth exchange 응답은 `parentId`와 `isNewAccount`를 함께 반환해 프론트가 기존 로그인과 탈퇴 후 신규 가입을 구분한다.
- `OAUTH_FORCE_REAUTHENTICATION=false`를 기본으로 사용하며, 평소에는 provider 자동 로그인을 허용한다. 회원탈퇴 직후에만 재인증 쿠키를 발급하고 다음 OAuth 요청에 Google·Kakao는 `prompt=login`, Naver는 `auth_type=reauthenticate`를 적용한다.

HttpOnly Cookie 방식도 유지한다. Refresh Token은 API request body나 JSON response에 포함하지 않는다.

```text
Access Token: 15분
Refresh Token: 14일
Cookie name: refresh_token
Refresh Token Cookie: HttpOnly, 운영 환경 Secure, SameSite=Lax, Path=/api/auth
```

동일 부모 계정은 하나의 활성 로그인 세션만 유지한다. 새 OAuth 로그인이 성공하면 기존 Refresh Token을 모두 폐기하고 새 Refresh Token만 발급한다. Access Token에는 세션 ID를 포함하며 요청마다 Redis의 현재 세션과 비교하므로 이전 기기의 Access Token도 즉시 무효화된다. 따라서 이전 기기의 Refresh Token 재발급 요청도 실패한다. 로그아웃은 현재 세션을 폐기하며, Cookie 인증 요청에는 Spring Security의 `CookieCsrfTokenRepository`를 사용한다. 프론트는 `XSRF-TOKEN` Cookie 값을 `X-XSRF-TOKEN` 헤더로 전송한다.

Refresh Token은 32바이트 이상의 암호학적으로 안전한 난수로 발급하고 DB에는 SHA-256 hash만 저장한다. 재발급 요청이 성공하면 기존 토큰을 즉시 폐기하고 같은 token family의 새 토큰을 HttpOnly Cookie로 회전한다. 이미 폐기된 토큰이 다시 제출되면 재사용 공격으로 판단해 해당 token family의 활성 토큰을 모두 폐기하고 `REFRESH_TOKEN_REUSED`를 반환한다. 로그아웃은 현재 Cookie의 토큰만 폐기하며 Cookie를 만료시킨다.

### 3.2 SSE 인증 방식

AI 질문은 `fetch`의 ReadableStream을 이용한 SSE로 부모에게 전달한다. 기본 `EventSource` 대신 `fetch`를 사용하는 이유는 `Authorization: Bearer {accessToken}` 헤더를 직접 설정하기 위해서다.

확정 규칙:

```text
GET /api/call-rooms/{callRoomId}/events
Authorization: Bearer {accessToken}
Accept: text/event-stream
```

서버는 통화방 참가자 권한을 확인한 뒤 이벤트를 전송한다. Access Token이 만료되면 프론트는 `/api/auth/refresh`로 재발급받고 SSE를 다시 연결한다. Access Token을 Query String이나 URL에 넣지 않는다. MVP에서는 이벤트 재생을 구현하지 않으며, 재연결 직후 현재 질문 목록을 REST로 다시 조회한다.

이벤트 형식:

```json
{
  "event": "CONVERSATION_SUGGESTION_CREATED",
  "eventId": "evt-1001",
  "callRoomId": 15,
  "data": {
    "suggestionId": "sug_101",
    "question": "공룡은 어디에서 살고 있을까?"
  }
}
```

### 3.3 공동 그림판 메시지 규격

공동 그림판의 실시간 전송 수단은 Spring WebSocket이 아니라 LiveKit Data Packet을 사용한다.

LiveKit Data Packet은 참가자 간 데이터를 `reliable` 또는 `lossy` 방식으로 전달할 수 있다. Reliable Packet은 순서와 재전송을 지원하지만, 연결이 끊긴 동안의 데이터를 서버에 보관해 주지는 않는다. 따라서 스냅샷 복구가 반드시 필요하다.

상세 payload와 복구 규칙은 [`../docs/realtime/REALTIME_CONTRACT.md`](../docs/realtime/REALTIME_CONTRACT.md)를 단일 기준으로 사용한다.

확정 기본값:

```text
topic: canvas
operationId: UUID
strokeId: UUID
senderSequence: 참가자별 증가 번호
```

확정 이벤트 종류:

```text
STROKE_STARTED
STROKE_POINTS
STROKE_ENDED
CANVAS_CLEARED
```

전송 규칙:

- 모든 MVP 이벤트는 Reliable
- `STROKE_POINTS`: 여러 좌표를 짧게 묶어서 전송
- Data Packet payload는 12 KiB 이하를 목표로 함
- 모든 이벤트에 `operationId`와 참가자별 `senderSequence`를 부여
- 서버의 전역 순서 번호는 두지 않으며, 재접속은 스냅샷으로 복구

LiveKit Data Packet 참고: [LiveKit Data Packets](https://docs.livekit.io/transport/data/packets/)

### 3.4 캔버스 저장·복구 정책

Data Packet은 실시간 전달용이지 영구 저장소가 아니다. Redis에는 캔버스 스냅샷만 저장하고, 통화 종료 시 최종 그림을 S3에 저장한다.

확정 규칙:

- 통화방 입장 직후 최신 Redis 스냅샷을 조회한 다음 Data Packet을 구독
- 부모를 기본 snapshot writer로 사용
- 부모가 나가면 아이가 snapshot writer를 이어받음
- 그림 이벤트가 끝난 뒤 2초 debounce하여 snapshot 저장
- 서버가 `version`을 증가시키고 더 오래된 version의 저장 요청은 거절
- version 충돌 시 클라이언트가 최신 스냅샷을 다시 조회
- 통화 종료·최종 그림 확정 전에 마지막 snapshot을 저장

### 3.5 LiveKit Token 권한

역할별 Token grant는 다음과 같이 고정한다.

| 역할 | Publish Media | Subscribe Media | Publish Data |
|---|---:|---:|---:|
| PARENT | 가능 | 가능 | 가능 |
| CHILD | 가능 | 가능 | 가능 |
| AI_AGENT | 불필요 | 아이 오디오만 | 불필요 |

AI Agent는 부모 오디오를 STT 처리하지 않고 아이 역할의 오디오 Track만 구독한다. 부모와 아이는 영상·음성 Media와 Data Packet을 publish하고 서로의 Media를 subscribe한다.

### 3.6 그림일기 상태 전이

그림일기는 다음 상태 전이를 사용한다.

```text
PENDING
  ↓
PROCESSING
  ├─ COMPLETED
  │    ↓
  │  CONFIRMED
  └─ FAILED
       ↓
    PROCESSING  # retry
```

MVP 확정값:

- `CONFIRMED` 사용
- 생성 완료 후 부모가 확인하면 `CONFIRMED`
- 본문 직접 수정은 제외
- `FAILED` 상태에서만 부모가 수동 retry
- `COMPLETED` 상태에서만 confirm
- 통화방 하나당 그림일기 하나만 생성
- 일기 생성에 필요한 임시 STT만 처리 후 삭제

## 4. 계속 유지할 공통 설계

다음 항목은 현재 설계를 유지한다.

- 공동 그림판의 영상·음성 전달은 LiveKit 사용
- 공동 그림판 실시간 이벤트는 LiveKit Data Packet 사용
- AI 질문 전달은 fetch 기반 SSE
- 별도의 Spring WebSocket은 MVP에서 만들지 않음
- 그림 원본은 DB가 아니라 S3 저장
- 캔버스 임시 스냅샷은 Redis 저장
- 통화 잠금은 Redis 분산 lock 사용
- Access Token은 DB에 저장하지 않음
- Refresh Token은 DB에 hash만 저장
- Refresh Token은 `refresh_token` HttpOnly Cookie로 전달
- OAuth provider 계정은 `social_accounts`에 저장
- OAuth provider 토큰은 MVP에서 저장하지 않음
- OAuth callback의 state·loginCode는 Redis TTL 또는 보안 Cookie로 관리
- 모든 ID는 `INT`
- 운영 DB 스키마 변경은 Flyway 사용
- 프로필 이미지는 MVP에서 고정 이미지 식별자 사용
- 음성 원본은 MVP에서 저장하지 않음
- 별도 AI Worker는 MVP에서 만들지 않음
- `call_sessions`, `suggestions`, `canvas_snapshots` 같은 임시 데이터용 MySQL 테이블은 만들지 않음

## 5. 전체 개발 순서

### 0단계. 기반 상태 정상화 — 완료

먼저 개발 환경과 테스트가 정상이어야 한다.

작업:

- H2 테스트 런타임 의존성 확인
- `./gradlew.bat test` 통과
- `./gradlew.bat build` 통과
- Java 21, Gradle Wrapper 9.5.1 확인
- `.env.example` 작성
- Secret을 Git에 저장하지 않는지 확인
- 개발·운영 프로파일 설정 확인

완료 기준:

```text
Backend test 성공
Backend build 성공
개발 프로파일 bootRun 성공
Actuator health가 UP 반환
```

### 1단계. API 계약과 결정사항 확정 — 완료

작업:

- Refresh Token Cookie, CSRF 전달 방식 확정
- SSE 인증 방식, endpoint, 재연결 규칙 확정
- SSE endpoint와 이벤트 schema 추가
- LiveKit Data Packet topic과 payload 확정
- 캔버스 snapshot version·복구 정책 확정
- LiveKit Token 권한 확정
- 그림일기 상태 전이와 운영 정책 확정
- `openapi.yaml`, `API_REVIEW.md`, `REALTIME_CONTRACT.md` 반영

이 단계의 문서 작업은 완료되었다. 이제 프론트와 백엔드는 위 계약을 기준으로 병렬 구현할 수 있다.

### 2단계. Spring 공통 기반 — 완료

공통 패키지와 도메인별 계층 구조:

```text
com.callmebaby
├─ common
│  ├─ config
│  ├─ exception
│  ├─ response
│  ├─ security
│  └─ redis
├─ auth
│  ├─ controller
│  ├─ dto
│  ├─ entity
│  ├─ repository
│  └─ service
├─ parent
├─ child
├─ interest
├─ callroom
├─ diary
└─ integration
   ├─ ai
   ├─ livekit
   └─ s3
```

`social`, `parent`, `child`, `interest`, `callroom`, `diary`도 동일하게 `controller`, `dto`, `entity`, `repository`, `service`를 둔다.

작업:

- 공통 `ApiResponse` 구현
- 공통 오류 응답 구현
- ErrorCode enum 구현
- GlobalExceptionHandler 구현
- Validation 오류 처리
- UTC ISO-8601 직렬화 설정
- CORS 설정
- 기본 SecurityFilterChain 설정
- 요청 추적용 로그 규칙 작성

완료 기준:

- Controller가 Entity를 직접 반환하지 않음
- 모든 일반 API가 공통 envelope 사용
- `204 No Content`는 body를 반환하지 않음
- Validation 오류가 동일한 형식으로 반환됨

현재 상태:

- 공통 `ApiResponse`·`ApiError` 구현 완료
- `BusinessException`·`ErrorCode`·`GlobalExceptionHandler` 구현 완료
- CORS와 Stateless Security 기본 설정 완료
- 인증 실패·인가 실패도 공통 오류 응답으로 변환
- Cookie 기반 CSRF 토큰 저장소와 프론트용 CORS 헤더 설정 완료

위 공통 기반을 바탕으로 3단계 데이터베이스·JPA 구현을 진행한다.

### 3단계. 데이터베이스와 JPA — 완료

Flyway migration과 Entity를 만든다.

권장 순서:

1. `parents`
2. `social_accounts`
3. `refresh_tokens`
4. `children`
5. `interests`
6. `child_interests`
7. `call_rooms`
8. `diaries`

작업:

- OAuth 기준 Flyway V1 migration 수정
- `Parent`에서 password·email 기반 필드 제거
- `SocialAccount` Entity·Repository 추가
- 기존 JPA Entity·Repository를 OAuth 스키마에 맞게 수정
- Entity enum 매핑
- Foreign Key와 Unique 제약 확인
- H2와 MySQL의 schema 차이 확인
- Repository 테스트 작성

주의:

- 운영 환경에서 `ddl-auto: create`나 `update`를 사용하지 않음
- 불필요한 `created_at`, `updated_at`, `deleted_at`을 습관적으로 추가하지 않음
- S3 파일은 DB Cascade만으로 삭제되지 않으므로 Service에서 삭제 처리

현재 상태:

- OAuth 기준 SQL, API 문서, Java Entity·Repository·H2 테스트 동기화 완료
- `Parent`에는 email·password·terms 동의 상태를 저장하지 않음
- `Diary`에는 생성 전 `NULL`을 허용하는 `body TEXT`가 있음
- Flyway V1, JPA Entity·Repository, 관계·Unique 제약 검증 완료
- 4단계 인증·부모 API 구현으로 진행 완료

### 4단계. 인증·부모 API — 완료

구현 순서:

1. OAuth authorize redirect
2. provider callback과 state 검증
3. provider 사용자 정보 정규화
4. `social_accounts` 조회·생성
5. OAuth 최초 가입 약관 동의 확인
6. Access Token 발급
7. Refresh Token 저장·rotation
8. 토큰 재발급
9. 로그아웃
10. 내 정보 조회
11. 내 정보 수정
12. 회원 탈퇴

필수 보안 테스트:

- 중복 `(provider, providerUserId)`
- 잘못된 state
- authorization code 재사용
- 일회용 loginCode 재사용
- provider 사용자 정보 누락
- 약관 미동의 신규 가입
- 만료된 Access Token
- 폐기된 Refresh Token
- Refresh Token 재사용
- 다른 부모의 리소스 접근
- 탈퇴한 계정 접근
- Cookie·CORS·CSRF 동작

현재 상태:

- OAuth authorize·callback·provider 사용자 정규화·social account upsert 완료
- JWT Access Token, Refresh Token rotation·재사용 감지·로그아웃 완료
- 부모 내 정보 조회·수정·비활성화 API와 인증·소유권 테스트 완료
- `GET/PATCH /api/parents/me` 응답에 OAuth provider(`kakao`, `naver`, `google`) 포함 완료
- `S15P11B101-240` 기준 OpenAPI·API 검토 문서·Postman Collection 업데이트 완료

### 5단계. 아이·관심사 API — 완료

구현 순서:

1. 아이 목록 조회
2. 아이 생성
3. 아이 상세 조회
4. 아이 수정
5. 아이 삭제
6. 기본 관심사 조회
7. 아이 관심사 조회
8. 아이 관심사 전체 변경
9. AI 발견 관심사 조회
10. 관심사 승인·거절

현재 구현 상태:

- 위 10개 아이·관심사 API는 백엔드 Controller·Service·Repository와 인증·소유권 검증까지 구현 완료
- 아이 생성 시 부모별 최대 4명 제한을 `ChildCreationPolicy`로 적용
- 아이 API의 비인증·타 부모 접근·최대 4명 제한 테스트 완료
- MVP에서는 `GET /children/callable` 사전 조회를 구현하지 않는다. 부모는 일반 `GET /children`에서 아이를 선택하고, 통화 가능 여부와 중복 통화는 통화방 생성 단계에서 최종 검증한다.
- `GET /children/{childId}/drawing-topics`는 오늘의 그림 주제 기능이 필요해질 때 구현할 미래 계약으로 남긴다.

핵심 규칙:

- 부모는 자신의 아이만 조회·수정·삭제 가능
- 부모 한 명당 아이는 최대 4명까지 등록 가능하며, 아이 생성 전에 `ChildCreationPolicy`를 호출한다.
- 관심사 사전과 아이-관심사 연결을 분리
- `PUT /children/{childId}/interests`는 최종 관심사 목록을 맞추는 동작
- `PENDING`, `ACTIVE`, `REJECTED` 상태를 임의로 삭제하지 않음

## 5.1 단계별 진행 현황

완료 표시는 구현 코드뿐 아니라 관련 테스트와 API 문서까지 반영된 단계에만 붙인다. 기능이 완료될 때마다 해당 단계 제목의 `— 완료` 표시와 아래 현황을 함께 갱신한다.

<details>
<summary>완료된 단계 (0~6단계)</summary>

- [x] 0단계. 기반 상태 정상화
- [x] 1단계. API 계약과 결정사항 확정
- [x] 2단계. Spring 공통 기반
- [x] 3단계. 데이터베이스와 JPA
- [x] 4단계. 인증·부모 API
- [x] 5단계. 아이·관심사 API 핵심 범위
- [x] 6단계. Redis 기반 통화방 상태
- [x] MVP 정책 정리. 일반 아이 목록 선택 후 통화방 생성, 아이별 Redis lock으로 중복 통화 방지

</details>

<details open>
<summary>현재 작업</summary>

- [x] `feat/#86` 통화 상태 Redis key·TTL 정책 구현
  - `app.call-room` 설정, 환경변수 샘플, key prefix·TTL 정책 반영
  - LiveKit 방 이름과 participant identity 규칙 반영
- [x] `feat/#87` 통화 상태 전이 및 중복 요청 방지 구현
  - `CallRoom` 상태 전이 검증과 terminal 상태 중복 요청 no-op 처리
  - 아이별 Redis lock 획득·조회·값 일치 기반 해제 구현
- [x] `feat/#88` Redis 통합 테스트 및 장애 처리 구현
  - 초대 링크, 게스트 세션, 캔버스, 질문, STT 임시 Redis 저장소 구현
  - Redis 장애를 공통 `BusinessException`으로 변환
  - Redis 서비스 단위 테스트와 Redis 가용 시 실행되는 통합 테스트 반영

</details>

<details>
<summary>다음 작업</summary>

- [x] 7단계. 통화방 REST API와 LiveKit Token
- [ ] 8단계. 부모·아이 실제 영상통화 화면 연결
- [x] 9단계. LiveKit Data Packet 공동 그림판 백엔드 지원과 Redis 캔버스 스냅샷
- [x] 10단계. S3 최종 그림 업로드·확정
- [ ] 11단계. SSE 기반 AI 질문 추천 연결
- [x] 12단계. STT·그림·대화 내용을 이용한 그림일기 생성
- [ ] 13단계. 프론트·백엔드·AI·LiveKit 통합 테스트와 배포 검증

</details>

<details>
<summary>완료된 작업 요약</summary>

- [x] 기반·공통 응답·예외 처리·프로필 구성
- [x] MySQL/H2 JPA Entity·Repository·Flyway migration
- [x] 카카오·네이버·구글 OAuth provider adapter, callback, social account/parent upsert
- [x] JWT Access Token, Spring Security 인증, Refresh Token rotation·재사용 감지·로그아웃
- [x] 부모 정보 조회·수정·비활성화·탈퇴 및 인증·소유권 테스트
- [x] 아이 CRUD, 부모별 최대 4명 제한, 인증·소유권 테스트
- [x] 기본 관심사·아이 관심사 조회/변경, AI 발견 관심사 승인·거절
- [x] Redis 기반 OAuth 임시 상태와 통화방 lock·초대·게스트 세션·상태 저장
- [x] 통화방 생성·조회·초대 링크·아이 참여·종료·취소 API
- [x] 부모·아이 LiveKit Token 발급, Webhook 상태 동기화, 2인 통합 테스트
- [x] Bearer 통화방 API CSRF 예외, Cookie refresh/logout CSRF 보호, Postman 검증 문서
- [x] 초대 URL 환경변수화 및 MVP 통화방 흐름 문서 정리
- [x] LiveKit Data Packet 발행 권한, 캔버스 스냅샷 저장·조회 API, Redis version 충돌 방지와 장애 테스트
- [x] S3 최종 그림 presigned PUT URL 발급, object key 확정, 조회용 presigned GET URL 연동
- [x] 그림일기·영상통화 연동 회귀 테스트 및 목록·상세 조회 계약 문서화
- [x] 그림일기 생성 요청 즉시 반환, 커밋 후 백그라운드 생성, 실패·재시도 상태 처리
- [x] 1분 미만 통화의 그림일기 생성 차단 및 `CALL_TOO_SHORT` 오류 계약
- [x] 1분 미만 통화의 최종 그림 업로드 URL·확정 및 그림일기 저장 차단

</details>

### 5.2 다음 개발 순서와 완료 조건

1. **영상통화 화면 연결**: 프론트가 통화방 생성 응답의 `livekitUrl`·`livekitToken`으로 부모 화면을 입장시키고, 초대 링크 참여 응답으로 아이 화면을 입장시킨다.
2. **공동 그림판**: 백엔드는 LiveKit Data Packet 발행 권한과 Redis snapshot 저장·조회·version 충돌 방지를 제공한다. 프론트는 LiveKit Data Packet으로 실시간 선 데이터를 전달하고, Redis snapshot을 재접속 복구에 사용한다.
3. **최종 그림 저장**: 백엔드는 최종 이미지를 업로드할 presigned PUT URL 발급, S3 object key 확정, Diary 조회용 presigned GET URL 발급을 제공한다. 프론트는 통화 종료 전후에 최종 이미지를 S3에 직접 업로드하고 확정 API를 호출한다.
4. **AI 질문 추천**: 우선 mock 이벤트와 SSE 연결을 완성한 뒤, 현재 AI topic pipeline/Redis session API를 실제 이벤트 생산자로 연결한다.
5. **그림일기 생성 (feat/#342 완료)**: 최종 그림과 STT/대화 데이터를 이용해 비동기 `PENDING → PROCESSING → COMPLETED/FAILED` 흐름을 제공한다. 생성 요청은 `202 Accepted`로 즉시 반환하고, 프론트는 상세 조회로 상태를 확인한다.
6. **통합 검증·배포**: OAuth, 부모·아이 권한, 통화방 재시도/중복, LiveKit 재접속·Webhook, S3·AI 장애를 테스트하고 운영 환경을 검증한다.

MVP에서 제외한 항목:

- `GET /children/callable`: 일반 아이 목록에서 선택한 뒤 통화방 생성 시 검증하므로 별도 사전 조회 API를 만들지 않는다.
- 서로 다른 OAuth provider 계정 자동 병합: `provider + provider_user_id`별 별도 계정 정책을 유지한다.

### 6단계. Redis 기반 통화방 상태 — 완료

구현한 Redis 기능:

```text
call:lock:child:{childId}
call:invite:{inviteToken}
call:guest-session:{token}
call:canvas:{callRoomId}
call:suggestions:{callRoomId}
call:stt:{callRoomId}
call:participants:{callRoomId}
```

완료 작업:

- `app.call-room` 설정과 환경변수 샘플 추가
- Redis key prefix와 TTL 정책 상수화
- LiveKit 방 이름 `call-room-{callRoomId}` 규칙 추가
- 부모·아이·AI Agent participant identity 규칙 추가
- 아이별 Redis lock 획득·조회·값 일치 기반 해제 구현
- 중복 lock 요청 시 `CHILD_ALREADY_IN_CALL` 반환 기반 구현
- `CallRoom` 상태 전이 검증 구현
- 동일 terminal 상태 중복 요청은 no-op으로 처리
- 초대 링크 저장·조회·삭제와 TTL 만료 기반 구현
- 게스트 세션 저장·조회·삭제와 TTL 만료 기반 구현
- 캔버스 snapshot 저장·조회 구현
- 임시 STT·제안 저장·조회 구현
- Redis 장애를 공통 `INTERNAL_SERVER_ERROR` 응답으로 변환할 수 있게 `BusinessException` 처리

검증:

- Redis key·TTL 정책 단위 테스트
- 통화방 상태 전이 단위 테스트
- Redis child lock 중복 요청과 값 일치 기반 해제 단위 테스트
- 초대 링크·게스트 세션·캔버스·임시 STT·제안 저장소 단위 테스트
- Redis 장애 처리 단위 테스트
- Redis 가용 환경에서 child lock, 초대 링크 TTL 만료, 잘못된 초대 링크, Redis에 없는 캔버스 조회를 확인하는 통합 테스트

남은 연결 작업:

- 통화방 REST API에서 Redis lock과 초대 링크 저장소 사용
- 종료·취소 API에서 Redis lock, invite, guest session 정리
- LiveKit Webhook에서 participant 상태와 통화방 상태 보정
- 공동 그림판 프론트에서 Redis canvas snapshot 저장·조회 API 연결

### 7단계. 통화방 REST API와 LiveKit Token — 완료

<details>
<summary>feat/#90 완료 범위</summary>

- [x] 부모의 통화방 생성 API 구현
- [x] 부모의 통화방 조회 API 구현
- [x] 초대 링크 유효성 확인 API 구현
- [x] 초대 링크 기반 아이 통화방 참여 API 구현
- [x] 통화방 종료·취소 API 구현
- [x] 인증된 부모의 LiveKit Token 재발급 API 구현
- [x] 아이별 Redis lock과 통화방 생명주기 상태 연동
- [x] 통화방 API의 부모 소유권·활성 계정 검증
- [x] 생성·조회·중복 생성·종료 서비스 테스트 추가
- [x] 운영 프로필의 LiveKit 환경변수 바인딩 추가

</details>

<details>
<summary>feat/#91 완료 범위</summary>

- [x] LiveKit Webhook JWT와 본문 SHA-256 서명 검증
- [x] `participant_joined` 수신 시 Redis 참가자 기록 및 아이 참가 시에만 `ACTIVE` 전환
- [x] `participant_left` 수신 시 Redis 참가자 제거 및 마지막 참가자 이탈 처리
- [x] `room_finished` 수신 시 통화방 `ENDED` 전환과 child lock·참가자 Set 정리
- [x] 중복 Webhook과 존재하지 않는 방을 안전하게 처리하는 테스트 추가
- [x] Webhook API 명세·Redis key·운영 설정 문서화

</details>

<details>
<summary>feat/#92 완료 범위</summary>

- [x] 부모의 통화방 생성 API와 LiveKit Token 발급 흐름 통합 검증
- [x] 아이의 초대 링크 참여 API와 LiveKit Token 발급 흐름 통합 검증
- [x] 부모·아이 토큰이 같은 `call-room-{callRoomId}` 방을 사용하고 서로 다른 identity를 갖는지 검증
- [x] `room_finished` Webhook으로 통화방 `ENDED` 상태 동기화 검증
- [x] 실제 LiveKit 서버 없이 H2·Spring Boot·LiveKit SDK 계약을 재현하는 통합 테스트 추가

</details>

7단계의 통화방 REST API, 부모·아이 LiveKit Token, Webhook 상태 동기화 및 2인 통합 테스트가 완료되었다. 다음 구현 단계는 LiveKit Data Packet 공동 그림판이다.

#### S15P11B101-340 통화 중인 통화방 중복 입장 차단 — 완료

- [x] 부모만 입장한 상태는 `WAITING`으로 유지
- [x] 아이 참여 API에 통화방 행 `PESSIMISTIC_WRITE` 잠금 적용
- [x] 아이 최초 참여 시 `WAITING → ACTIVE` 원자적 전환
- [x] 이미 `ACTIVE`인 방의 두 번째 참여를 `409 CHILD_ALREADY_IN_CALL`로 차단
- [x] 순차·동시 참여 요청에서 기존 아이의 LiveKit 연결이 유지되는지 검증
- [x] Flyway·OpenAPI·API 검토·Postman·README 문서 갱신

부모가 먼저 연결되어도 아이가 참여하기 전까지는 `WAITING`이며, 아이 참여 요청이 성공하는 순간 `ACTIVE`가 된다.

#### S15P11B101-357 통화방 초대 링크 실패 시 재생성 및 복구 API — 완료

- [x] `POST /api/call-rooms/{callRoomId}/retry` 재생성 API 구현
- [x] 보호자 소유권과 이전 통화방 상태 검증
- [x] `WAITING`, `CANCELLED`, `FAILED` 방만 재생성 허용
- [x] `ACTIVE` 방 또는 같은 아이의 다른 진행 중 방은 `409 CHILD_ALREADY_IN_CALL`로 거부
- [x] Redis child lock을 기존 방 ID와 비교해 원자적으로 교체하고, 다른 소유자의 lock은 덮어쓰지 않도록 처리
- [x] 새 통화방·초대 토큰·LiveKit 토큰 발급 및 기존 초대 토큰 재사용 방지
- [x] 재생성 성공·ACTIVE 방·다른 진행 중 방 테스트 추가
- [x] OpenAPI·Postman·README 문서 갱신

#### S15P11B101-407 통화 종료 webhook 누락 시 고아 ACTIVE 방 자동 정리 — 완료

- [x] 오래된 `ACTIVE` 방을 주기적으로 조회하는 fallback scheduler 추가
- [x] LiveKit Room Service API로 실제 참가자 수를 확인한 뒤 빈 방만 정리
- [x] LiveKit 조회 실패 또는 참가자 존재 시 상태를 변경하지 않도록 보호
- [x] 기존 재접속 유예를 재사용하여 즉시 종료하지 않고 재접속 기회 보장
- [x] stale Redis participant Set을 정리하고 child lock·DB 상태를 기존 종료 흐름으로 정리
- [x] webhook 누락·참가자 존재·조회 실패·유예 중복 시나리오 테스트 추가
- [x] 운영 환경변수와 배포 확인 절차 문서화

#### S15P11B101-251 보안·테스트 보완

- [x] Bearer 기반 통화방 API와 LiveKit Webhook의 CSRF 예외 설정
- [x] Cookie 기반 refresh/logout CSRF 보호 유지
- [x] `GET /api/auth/csrf` 토큰 발급 API 추가
- [x] 실제 배포 서버 Postman 통화방·LiveKit 토큰 테스트 절차 문서화

#### S15P11B101-336 OAuth 자동 갱신 403 및 CSRF 쿠키 공통 도메인 수정

- [x] 운영 `XSRF-TOKEN` Cookie에 `.callmebaby.kro.kr` 공통 도메인 적용
- [x] CSRF Cookie의 `Path=/`, `Secure`, `SameSite=Lax` 환경변수 설정 지원
- [x] 프론트의 refresh·logout·CSRF 보호 mutation 요청 전 CSRF Cookie 자동 준비
- [x] CSRF Cookie 공통 도메인 및 refresh 회귀 테스트 추가

구현 순서:

1. 통화방 생성
2. 통화방 정보 조회
3. 초대 링크 유효성 확인
4. 아이 통화방 참여
5. 부모 LiveKit Token 발급
6. 아이 LiveKit Token 발급
7. Token 재발급
8. 통화방 취소
9. 통화방 종료

LiveKit 연결 전 확인:

- 방 이름과 `callRoomId` 연결 규칙
- 부모·아이 Participant Identity 규칙
- 역할별 Token grant
- `canPublishData` 권한
- 아이 오디오 Track 식별 방법
- Webhook 서명 검증
- `participant_joined`, `participant_left`, `room_finished` 상태 전이

### 8단계. 부모·아이 영상통화

프론트와 백엔드를 연결해 실제 영상통화를 먼저 완성한다.

작업:

- 카메라 권한 요청
- 마이크 권한 요청
- LiveKit 방 입장
- 부모·아이 영상 표시
- 음소거·카메라 끄기
- 네트워크 재연결
- 통화 종료
- 통화방 상태 갱신
- LiveKit Webhook으로 서버 상태 보정

이 단계에서는 AI와 공동 그림판을 아직 연결하지 않아도 된다.

### 9단계. LiveKit Data Packet 공동 그림판 — 백엔드 지원 완료

#### 입장 시 동작

```text
통화방 입장
    ↓
Redis에서 최신 canvas snapshot 조회
    ↓
프론트 캔버스 복구
    ↓
LiveKit Data Packet 구독
```

#### 그림을 그릴 때

```text
사용자 pointer down
    ↓
STROKE_STARTED 전송
    ↓
좌표를 짧게 batch 처리
    ↓
STROKE_POINTS 전송
    ↓
pointer up
    ↓
STROKE_ENDED 전송
    ↓
debounce 후 Redis snapshot 저장
```

#### 이벤트 규칙

```json
{
  "type": "STROKE_POINTS",
  "operationId": "op-123",
  "strokeId": "stroke-456",
  "sequence": 42,
  "points": [
    { "x": 120, "y": 80 },
    { "x": 121, "y": 81 }
  ],
  "color": "#FF0000",
  "width": 4
}
```

필수 구현:

- [x] 부모와 아이 모두 Data Packet publish 권한 보유
- [ ] `topic=canvas`로 그림 이벤트 구분
- [ ] 이벤트를 받은 즉시 상대 캔버스에 반영
- [ ] `operationId` 중복 제거
- [ ] `sequence` 순서 검사
- [x] 1~2초 debounce snapshot 저장을 위한 백엔드 저장 API 제공
- [ ] 통화 종료 전 최종 snapshot 저장
- [x] 재접속 시 snapshot 우선 복구를 위한 백엔드 조회 API 제공
- [x] 최종 그림은 S3 업로드 후 백엔드 확정 API로 연결

<details>
<summary>백엔드 완료 범위</summary>

- [x] `feat/#258` LiveKit Token에 `canPublishData=true` grant 추가
  - 부모 통화방 생성 응답의 LiveKit Token과 아이 초대 링크 참여 응답의 LiveKit Token 모두 Data Packet 발행 권한을 포함한다.
  - LiveKit Token 단위 테스트와 부모·아이 2인 통합 테스트에서 `canPublishData` claim을 검증한다.
- [x] `feat/#259` 캔버스 스냅샷 저장 API 구현
  - `PUT /api/call-rooms/{callRoomId}/canvas-snapshot`
  - 인증된 부모의 활성 계정과 통화방 소유권을 검증한다.
  - `WAITING`, `ACTIVE` 상태의 통화방에만 저장을 허용한다.
  - Redis `call:canvas:{callRoomId}` key에 TTL 기반 snapshot payload를 저장한다.
  - 저장 성공 시 `callRoomId`, `version`, `savedAt`을 반환한다.
- [x] `feat/#260` 캔버스 스냅샷 조회 API 구현
  - `GET /api/call-rooms/{callRoomId}/canvas-snapshot`
  - 인증된 부모의 활성 계정과 통화방 소유권을 검증한다.
  - snapshot이 있으면 `callRoomId`, `version`, `width`, `height`, `objects`, `savedAt`을 반환한다.
  - snapshot이 없으면 OpenAPI 계약에 맞게 `data=null` 성공 응답을 반환한다.
- [x] `feat/#261` 스냅샷 version 충돌 방지 구현
  - Redis Lua script로 기존 snapshot version 조회·비교·저장을 원자적으로 처리한다.
  - 기존 version보다 큰 요청만 저장한다.
  - 같거나 낮은 version 요청은 `CANVAS_SNAPSHOT_VERSION_CONFLICT`와 `409 CONFLICT`로 거절한다.
- [x] `feat/#262` Redis 통합 테스트 및 장애 처리 보완
  - Redis 가용 환경에서 조건부 저장, 동일·낮은 version 거절, version 증가 저장을 검증한다.
  - 조건부 저장된 canvas snapshot도 TTL로 만료되는지 검증한다.
  - Redis 조회·저장 장애가 `INTERNAL_SERVER_ERROR`로 변환되는지 단위/API 통합 테스트로 검증한다.

</details>

남은 연결 작업:

- 프론트에서 LiveKit Data Packet `topic=canvas` 송수신 연결
- 프론트에서 `STROKE_STARTED`, `STROKE_POINTS`, `STROKE_ENDED`, `CANVAS_CLEARED` 처리
- 프론트에서 `operationId` 중복 제거와 `sequence` 순서 검사 적용
- 프론트에서 1~2초 debounce로 `PUT /api/call-rooms/{callRoomId}/canvas-snapshot` 호출
- 프론트 재접속 시 `GET /api/call-rooms/{callRoomId}/canvas-snapshot`으로 캔버스 복구
- 통화 종료 전 최종 snapshot 저장 후 10단계 S3 최종 그림 확정 흐름으로 연결
- 그림 주제 조회·선택 API는 MVP 범위에서 제외한다.

MVP에서 그림 이벤트를 Spring WebSocket으로 중계하지 않는다. LiveKit Data Packet에서 해결하기 어려운 문제가 확인될 때만 Spring WebSocket을 추가한다.

### 10단계. S3 최종 그림 저장 — 완료

MVP 구현 범위:

- [x] S3 최종 그림 object key 정책 정의
- [x] Presigned PUT URL 발급 API 구현
- [x] 업로드 요청 Content-Type·Content-Length 검증
- [x] 최종 그림 object key 확정 API 구현
- [x] 확정된 그림 조회용 presigned GET URL 발급 연동
- [x] 통화방 소유권·상태 검증 및 object key 위조 방지
- [x] 서비스·컨트롤러 테스트 작성
- [x] OpenAPI 계약 확인 및 개발 계획 문서 반영
- [x] 보호자 전체 그림일기 목록·아이/날짜 필터·상세 조회 계약 보완
- [x] 그림일기 목록·상세 응답에 아이 정보·통화 시각·통화 시간·메모 포함
- [x] 통화 종료부터 최종 그림 확정·그림일기 조회까지 회귀 테스트 작성

구현된 API:

```text
POST /api/call-rooms/{callRoomId}/drawing/upload-url
PUT  /api/call-rooms/{callRoomId}/drawing
GET  /api/diaries?childId={childId}&date={yyyy-MM-dd}&page=0&size=20
GET  /api/children/{childId}/diaries
GET  /api/diaries/{diaryId}
```

최종 그림 object key 정책:

```text
drawings/final/parents/{parentId}/children/{childId}/call-rooms/{callRoomId}/{uuid}.png
drawings/final/parents/{parentId}/children/{childId}/call-rooms/{callRoomId}/{uuid}.jpg
```

보안 규칙:

- 사용자가 임의의 object key를 확정하지 못하게 부모·아이·통화방 ID를 key 경로에 포함한다.
- 확정 API에서는 인증된 부모의 활성 계정, 통화방 소유권, `ENDED` 상태를 검증한다.
- 확정 요청의 object key는 서버 정책 prefix, UUID 파일명, Content-Type별 확장자가 모두 일치해야 한다.
- 허용 Content-Type은 `image/png`, `image/jpeg`로 제한한다.
- 업로드 요청 크기는 1바이트 이상 10MiB 이하로 제한한다.
- S3 Bucket은 private로 유지하고, 업로드와 조회 모두 짧은 만료시간의 presigned URL을 사용한다.
- Diary 목록·상세 조회는 `drawing_object_key`가 있는 경우에만 조회용 presigned GET URL을 `drawingUrl`로 내려준다.

완료된 Jira 작업:

- [x] `S15P11B101-273` S3 최종 그림 업로드 정책 정의
- [x] `S15P11B101-274` Presigned 업로드 URL 발급 API 구현
- [x] `S15P11B101-275` 최종 그림 확정 및 조회 URL 연동
- [x] `S15P11B101-276` 권한·검증·테스트·문서 반영

후속 고려:

- Diary 삭제 또는 그림 교체 정책이 확정되면 S3 object 삭제·정리 작업을 별도 단계로 구현한다.

### 그림일기·영상통화 연동 회귀 검증 — 완료

`feat/#289`에서 통화방과 그림일기 조회 계약이 실제 흐름으로 연결되는지 검증했다.

검증 흐름:

1. 부모 통화방 생성 및 LiveKit Token 발급
2. 아이 초대 링크 참여 및 동일 LiveKit 방·서로 다른 identity 확인
3. `room_finished` Webhook으로 통화방 `ENDED` 전환
4. 종료된 통화방의 최종 그림 확정
5. 보호자 그림일기 목록 조회에서 `callRoomId`, `childId`, `drawingUrl`, 통화 시각 확인
6. 그림일기 상세 조회에서 동일 정보와 `memoContent` 계약 확인

관련 문서:

- `docs/api/openapi.yaml`
- `docs/api/README.md`
- `docs/postman/CALL_ROOM_TEST.md`

### 11단계. SSE와 AI 질문 추천

먼저 실제 AI가 아닌 고정 테스트 이벤트로 연결한다.

```text
고정 STT 문장
    ↓
토픽 추출 Mock
    ↓
질문 Mock 생성
    ↓
SSE 전송
    ↓
부모 화면 표시
```

이후 실제 기능을 연결한다.

1. LiveKit에서 아이 오디오 Track만 구독
2. Streaming STT 호출
3. 임시 전사 Redis 저장
4. 관심사·토픽 추출
5. 신뢰도 확인
6. 중복·쿨다운 확인
7. 부모 질문 2~3개 생성
8. SSE로 전달
9. 질문 선택·숨기기
10. 사용한 질문 조회

주의:

- 부모 음성은 STT 대상에서 제외
- 낮은 신뢰도의 토픽은 질문으로 만들지 않음
- 같은 질문을 연속으로 보내지 않음
- AI API Key와 음성 원본을 로그에 남기지 않음
- 실제 AI 연결 전 Mock으로 전체 흐름을 검증

### 12단계. 그림일기 생성

구현 순서:

1. 통화 종료
2. 그림일기 생성 요청
3. `PENDING → PROCESSING`
4. 아이 발화 전사·그림·부모 메모 조합
5. 외부 LLM 호출
6. 생성 결과 저장
7. `COMPLETED` 또는 `FAILED`
8. 실패 시 retry
9. 부모 확정
10. 아이별 목록·상세 조회

생성 요청은 `PENDING` 일기를 저장하고 `202 Accepted`를 즉시 반환한다. DB 커밋 후 백그라운드 작업이 `PROCESSING`으로 전환하고, 결과에 따라 `COMPLETED` 또는 `FAILED`로 저장한다. `FAILED`에서 retry를 요청하면 다시 `PENDING`으로 전환한 뒤 같은 작업을 실행한다.

중복 요청 처리:

- 통화방 하나당 그림일기 하나만 생성
- 생성 중인 일기에 다시 생성 요청하지 않음
- `FAILED` 상태에서만 retry 허용
- `COMPLETED` 상태에서만 confirm 허용
- 통화방이 다른 일기 ID를 조작하지 못하게 함

### 13단계. 통합 테스트와 배포 준비

최종 Happy Path:

```text
OAuth 로그인
→ 서비스 약관 동의
→ 아이 등록
→ 관심사 등록
→ 통화방 생성
→ 초대 링크 참여
→ 영상통화
→ 공동 그림
→ 최종 그림 저장
→ AI 질문 수신
→ 통화 종료
→ 그림일기 생성
→ 그림일기 확정
→ 목록 조회
```

반드시 포함할 테스트:

- 인증·인가 실패
- 다른 부모의 아이 접근
- 만료된 초대 링크
- 아이 중복 통화
- LiveKit Webhook 재전송
- Data Packet 중복 수신
- 캔버스 재접속 복구
- S3 object key 위조
- AI 응답 실패
- 일기 생성 중복 요청
- 일기 retry·confirm 상태 오류

배포 전 확인:

- `./gradlew.bat test`
- `./gradlew.bat build`
- OpenAPI lint
- Docker image build
- 운영 환경 Secret 주입
- MySQL 연결
- Redis 연결
- S3 연결
- LiveKit Webhook URL
- CORS와 Cookie 설정
- Actuator health check

### 그림일기 재생성 — 구현 완료

- `POST /api/diaries/{diaryId}/regenerate` 추가
- 초기 AI 생성에 사용한 전사문을 Redis에 600초(10분) TTL로 임시 보관
- Redis 원자 카운터로 재생성 요청을 일기별 최대 3회로 제한
- `CALL_ROOM_DIARY_REGENERATION_MAX_ATTEMPTS`로 운영별 최대 횟수 설정 가능하며 기본값은 3회
- 4회째 요청은 `DIARY_REGENERATION_LIMIT_EXCEEDED` 오류를 반환
- `COMPLETED` 일기와 소유권만 허용하며, 전사문은 DB나 API 응답에 저장·노출하지 않음
- OpenAPI와 Postman 테스트 안내 갱신

### S15P11B101-363 그림일기 생성·재생성 품질 및 재생성 횟수 개선 — 구현 완료

- [x] 입력 정보량으로 결정한 문장 범위를 최초 생성과 재생성 프롬프트에 동일하게 전달
- [x] STT가 일부 어색한 경우 주변 발화와 중심 사건을 근거로 보수적으로 재구성하도록 안내
- [x] 근거 없는 사실·감정·장소를 추가하거나 분량을 채우는 반복 문장을 생성하지 않도록 검증
- [x] Redis 카운터와 API 회귀 테스트로 재생성 최대 3회 및 4회째 오류를 검증
- [x] GMS 모델에 전달되는 프롬프트 버전을 `diary-ko-v2.3`으로 갱신

### 그림일기 직접 수정 — 구현 완료

- `PATCH /api/diaries/{diaryId}`로 보호자가 본문을 직접 수정
- `COMPLETED`, `CONFIRMED` 상태의 본인 그림일기만 수정 가능
- 목록·상세 응답은 그림일기 본문만 제공
- 재생성 카운터의 2·3번째 성공 결과를 만료 오류로 잘못 매핑하던 버그 수정
- 재생성 가능 시간 기본값을 5분에서 10분으로 변경

### S15P11B101-388 통화 종료·재접속 시 그림일기 저장 상태 보장 — 구현 완료

- [x] 명시적 종료와 재접속 유예 만료 종료를 별도의 종료 원인으로 기록
- [x] 통화방 행 잠금으로 종료·취소·최종 그림 확정 요청을 직렬화
- [x] 통화방별 그림일기 조회를 잠금 처리해 중복 그림일기 생성을 방지
- [x] 지연·중복 `participant_left` Webhook이 관찰된 참가자 연결을 끊지 않은 상태에서 유예 종료를 예약하지 않도록 보정
- [x] 명시적 종료 후 재접속 유예 종료가 다시 후속 이벤트를 발행하지 않는 회귀 테스트 추가
- [x] 재접속 유예 중에는 종료 이벤트와 그림일기 후속 처리를 실행하지 않고, 유예 만료 시에만 종료 확정

### S15P11B101-389 통화방 재접속·LiveKit Webhook 회귀 테스트 및 문서 갱신 — 구현 완료

- [x] `WAITING` 부모 재접속과 `ACTIVE` 아이 재접속이 유예 안에 방을 종료하지 않는지 검증
- [x] `participant_left`와 `room_finished` 이후 재접속·유예 만료 순서를 검증
- [x] 중복·지연 Webhook과 이미 `ENDED`인 방의 늦은 재접속이 상태를 되살리지 않는지 검증
- [x] 부모 소유권과 아이 게스트 세션의 정상·만료·잘못된 방 바인딩 테스트를 확인
- [x] OpenAPI에 재접속 유예 및 Webhook 인증·상태 전이 계약 반영
- [x] Postman·운영 문서에 재접속 절차, Redis 키/TTL, 로그와 배포 후 확인 명령 추가

### S15P11B101-434 시간대 저장·표시 일관화 — 구현 완료

- [x] 영속 시각 필드는 `Instant`로 유지하고 Hibernate JDBC 바인딩 시간대를 UTC로 전역 고정
- [x] 운영 MySQL 연결의 `serverTimezone=UTC`와 Jackson UTC ISO-8601 응답 계약 유지
- [x] 프론트는 `Z`가 포함된 서버 시각을 브라우저 현지 시간대로 표시하며 특정 국가 시간대에 하드코딩하지 않음
- [x] UTC DB 바인딩·ISO-8601 직렬화·브라우저 현지 표시 회귀 테스트 추가

시간 계약:

- `Instant` 계열(`startedAt`, `endedAt`, `expiresAt`, `confirmedAt` 등)은 DB와 API에서 UTC 기준으로 처리한다.
- API의 `Instant` 응답은 `2026-08-06T03:30:00Z`처럼 UTC ISO-8601 문자열로 내려준다.
- 프론트는 이 값을 `new Date(value)`와 현지 시간대 포맷터로 표시한다. 따라서 사용자의 운영체제/브라우저 시간대에 따라 화면 시간이 달라질 수 있다.
- `diaryDate`, `birthDate` 같은 `LocalDate`는 시각이 없는 업무 날짜이므로 UTC 변환 대상이 아니다. 그림일기의 통화 시각은 `callStartedAt`을 사용해 현지 시간으로 표시한다.

## 6. 5주 권장 일정

| 주차 | 목표 |
|---|---|
| 1주차 | API·실시간 계약 확정, H2 테스트 수정, 공통 응답·예외·Security, 프론트 초기화 |
| 2주차 | OAuth 인증, social_accounts, Flyway·Entity 동기화, 부모·아이·관심사 API |
| 3주차 | Redis, 통화방, 초대 링크, LiveKit Token, 기본 영상통화 |
| 4주차 | LiveKit Data Packet 공동 그림판, S3, SSE Mock, AI 질문 연결 |
| 5주차 | 그림일기, 전체 통합 테스트, 보안·예외 처리, 배포·발표 준비 |

## 7. 병렬 작업 기준

### 백엔드

- 공통 응답과 OAuth 인증 기반을 먼저 구현
- provider별 사용자 정보는 공통 내부 모델로 정규화
- OAuth state·loginCode는 Redis TTL 또는 보안 Cookie로 관리
- Entity와 API DTO를 OpenAPI 기준으로 작성
- LiveKit 연동 전 Token·Webhook 계약 확정
- Data Packet은 백엔드가 중계하지 않고 프론트 LiveKit SDK에서 처리
- Redis에는 스냅샷·임시 상태만 저장

### 프론트엔드

- API 계약 확정 후 API client 작성
- 로그인·아이 관리 화면부터 구현
- LiveKit 영상통화 후 공동 그림판 구현
- Data Packet 수신과 캔버스 렌더링을 분리
- 캔버스 화면은 입장 시 snapshot 복구 후 실시간 이벤트 구독

### AI

- 먼저 고정 STT·질문 Mock으로 SSE 흐름 완성
- 그다음 실제 STT 연결
- 마지막으로 토픽 추출과 LLM 질문 생성을 연결
- AI 실패 시에도 통화·그림 저장이 계속되도록 분리

## 8. 완료 판단 기준

각 기능은 코드가 작성된 것만으로 완료하지 않는다. 다음 네 가지를 모두 만족해야 한다.

1. OpenAPI 계약과 실제 응답이 일치한다.
2. 정상·실패·중복 요청 테스트가 있다.
3. 권한이 없는 사용자의 접근이 차단된다.
4. 프론트에서 실제 사용자 흐름으로 확인된다.

최종 MVP의 기준은 다음 한 문장으로 판단한다.

> 부모가 통화방을 만들고, 아이가 초대 링크로 참여하고, 두 사람이 LiveKit 영상통화 중 같은 그림을 실시간으로 그린 뒤, 통화가 끝나면 그 결과로 그림일기를 확인할 수 있어야 한다.
#### S15P11B101-415 Abnormal call exit recovery — complete

- [x] Added `POST /api/call-rooms/reconnect` for parent recovery after login or browser restart.
- [x] Reuse the latest `WAITING` or `ACTIVE` room instead of creating a duplicate room for the same child.
- [x] Reconcile stale Redis child-participant state with the actual LiveKit participant list before allowing the original invite to rejoin.
- [x] Keep the existing reconnect grace period and finalize a room only after both participants are absent and the grace period expires.
- [x] Added service regression tests for parent room recovery and stale child participant recovery.
