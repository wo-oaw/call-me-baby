# CallMeBaby 개발 결정사항 및 구현 순서

이 문서는 `develop` 브랜치의 설계 문서를 기준으로, CallMeBaby MVP를 실제로 구현하기 위한 결정사항과 작업 순서를 정리한 문서다.

## 1. 먼저 확인할 기준 문서

작업을 시작하기 전에 다음 문서를 순서대로 확인한다.

1. [`../README.md`](../README.md): 전체 서비스, ERD, 기술 스택, 저장 정책
2. [`../docs/api/openapi.yaml`](../docs/api/openapi.yaml): REST API의 URL, method, request/response, status code
3. [`../docs/api/API_REVIEW.md`](../docs/api/API_REVIEW.md): 공통 응답, 보안, 상태 전이, 미확정 항목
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

5주 MVP에서는 위 핵심 흐름을 먼저 완성한다. 관리자 기능, 소셜 로그인, 음성 원본 저장, 복잡한 그림 분석, 별도 AI Worker, 다중 사용자 협업 확장은 MVP 범위에서 제외한다.

## 3. 다시 결정해야 하는 항목

아래 항목은 구현 전에 팀에서 확정해야 한다. 특히 1~5번은 API와 프론트 구현 방식에 영향을 주므로 먼저 결정한다.

### 3.1 Refresh Token 전달 방식

HttpOnly Cookie 방식으로 확정한다. Refresh Token은 API request body나 JSON response에 포함하지 않는다.

확정 규칙은 다음과 같다.

- Access Token: 로그인 응답 JSON으로 전달하고 프론트 메모리에 저장
- Refresh Token: `HttpOnly`, `Secure`, `SameSite` Cookie로 전달
- DB: Refresh Token 원문이 아닌 hash만 저장
- 재발급: 기존 Refresh Token 폐기 후 새 Refresh Token 발급
- 로그아웃: DB의 hash 삭제와 Cookie 만료 처리

Cookie 설정:

권장 기본값:

```text
Access Token: 15분
Refresh Token: 14일
Cookie name: refresh_token
Refresh Token Cookie: HttpOnly, 운영 환경 Secure, SameSite=Lax, Path=/api/auth
```

추가로 구현 전에 다음을 확정한다.

- 여러 기기 로그인을 허용할지
- 로그아웃 시 현재 기기만 로그아웃할지, 전체 기기를 로그아웃할지
- Cookie 인증을 사용하는 `/refresh`, `/logout` 요청의 CSRF Token 전달 방식

### 3.2 SSE 인증 방식

AI 질문은 SSE로 부모에게 전달하는 방향을 사용한다. 다만 브라우저의 기본 `EventSource`는 임의의 `Authorization` 헤더를 설정하기 어렵다.

다음 중 하나를 선택해야 한다.

1. `fetch`의 ReadableStream으로 SSE를 직접 구현하고 Bearer Token을 헤더에 포함
2. SSE 연결 전 REST API에서 짧은 만료시간의 일회용 SSE Ticket 발급
3. Access Token을 Query String으로 전달
4. Cookie 인증으로 SSE 연결

권장 방식은 1번 또는 2번이다.

Query String에 Access Token을 직접 넣는 방식은 서버 로그, 브라우저 기록, 프록시 로그에 남을 수 있으므로 사용하지 않는다.

결정할 내용:

- SSE endpoint 경로
- SSE 연결 인증 방식
- 통화방 참가자 검증 방식
- 연결 종료·재연결 정책
- 마지막 이벤트 재수신을 위한 `eventId` 또는 `Last-Event-ID` 사용 여부

권장 endpoint 예시:

```text
GET /api/call-rooms/{callRoomId}/events
```

권장 이벤트:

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

공동 그림판의 실시간 전송 수단은 Spring WebSocket이 아니라 LiveKit Data Packet을 우선 사용한다.

LiveKit Data Packet은 참가자 간 데이터를 `reliable` 또는 `lossy` 방식으로 전달할 수 있다. Reliable Packet은 순서와 재전송을 지원하지만, 연결이 끊긴 동안의 데이터를 서버에 보관해 주지는 않는다. 따라서 스냅샷 복구가 반드시 필요하다.

결정할 내용:

- Data Packet의 topic 이름
- 그림 이벤트 종류
- 점 좌표를 한 점씩 보낼지, 여러 점을 묶어서 보낼지
- Reliable과 Lossy 적용 범위
- 이벤트 중복 제거 방식
- 이벤트 순서 관리 방식
- 재접속 시 스냅샷과 누락 이벤트 처리 방식

권장 기본값:

```text
topic: canvas
operationId: UUID
strokeId: UUID
sequence: 통화방 기준 증가 번호
```

권장 이벤트 종류:

```text
STROKE_STARTED
STROKE_POINTS
STROKE_ENDED
CANVAS_CLEARED
CURSOR_MOVED        # 선택 사항
```

권장 전송 규칙:

- `STROKE_STARTED`, `STROKE_ENDED`, `CANVAS_CLEARED`: Reliable
- `STROKE_POINTS`: 여러 좌표를 짧게 묶어서 전송
- 고빈도 중간 좌표는 Lossy를 사용할 수 있으나, 최종 선 모양은 스냅샷으로 보정
- 하나의 Data Packet에 너무 많은 좌표를 넣지 않음
- 모든 이벤트에 `operationId`를 부여해 중복 적용 방지

LiveKit Data Packet 참고: [LiveKit Data Packets](https://docs.livekit.io/transport/data/packets/)

### 3.4 캔버스 저장·복구 정책

Data Packet은 실시간 전달용이지 영구 저장소가 아니다. 현재 설계대로 Redis에 캔버스 스냅샷을 저장하고, 통화 종료 시 최종 그림을 S3에 저장한다.

결정할 내용:

- 스냅샷 저장 주기
- 스냅샷 저장 시점
- 캔버스 `version` 증가 규칙
- 재접속 시 최신 스냅샷을 가져오는 방법
- 마지막 저장 이후의 Data Packet을 복구할지 여부
- 통화 종료 중 저장 요청이 중복될 때의 처리

권장 기본값:

- 그림 이벤트 발생 후 1~2초 debounce하여 Redis 저장
- 통화방 입장 직후 Redis 스냅샷 조회
- 브라우저 이탈·통화 종료 직전에 한 번 더 저장
- `version`과 `savedAt`을 함께 관리
- 최종 그림 확정 시 S3 object key와 통화방 소유권 검증

### 3.5 LiveKit Token 권한

부모와 아이의 Token에 어떤 권한을 넣을지 확정해야 한다.

권장 기본값:

| 역할 | Publish Media | Subscribe Media | Publish Data |
|---|---:|---:|---:|
| PARENT | 가능 | 가능 | 가능 |
| CHILD | 가능 | 가능 | 가능 |
| AI_AGENT | 불필요 | 아이 오디오만 | 불필요 |

AI Agent는 부모 오디오를 STT 처리하지 않고, 아이 역할의 오디오 Track만 구독한다.

### 3.6 그림일기 상태 전이

다음 상태 전이를 확정해야 한다.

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

결정할 내용:

- `CONFIRMED` 상태를 실제로 사용할지
- 생성 완료 후 부모 확인 없이 바로 노출할지
- 그림일기 본문 수정 기능을 넣을지
- AI 생성 실패 시 자동 재시도할지
- 통화 내용과 임시 STT를 언제 삭제할지

MVP 권장값:

- `CONFIRMED` 사용
- 본문 직접 수정은 제외
- 실패 시 부모가 수동 retry
- 일기 생성에 필요한 임시 STT만 처리 후 삭제

## 4. 다시 결정하지 않아도 되는 항목

다음 항목은 현재 설계를 유지한다.

- 공동 그림판의 영상·음성 전달은 LiveKit 사용
- 공동 그림판 실시간 이벤트는 LiveKit Data Packet 사용
- AI 질문 전달은 SSE 우선 검토
- 별도의 Spring WebSocket은 MVP에서 만들지 않음
- 그림 원본은 DB가 아니라 S3 저장
- 캔버스 임시 스냅샷은 Redis 저장
- 통화 잠금은 Redis 분산 lock 사용
- Access Token은 DB에 저장하지 않음
- Refresh Token은 DB에 hash만 저장
- Refresh Token은 `refresh_token` HttpOnly Cookie로 전달
- 모든 ID는 `INT`
- 운영 DB 스키마 변경은 Flyway 사용
- 프로필 이미지는 MVP에서 고정 이미지 식별자 사용
- 음성 원본은 MVP에서 저장하지 않음
- 별도 AI Worker는 MVP에서 만들지 않음
- `call_sessions`, `suggestions`, `canvas_snapshots` 같은 임시 데이터용 MySQL 테이블은 만들지 않음

## 5. 전체 개발 순서

### 0단계. 기반 상태 정상화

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

### 1단계. API 계약과 결정사항 확정

작업:

- Refresh Token Cookie의 CSRF 전달 방식 확정
- SSE 인증 방식 확정
- SSE endpoint와 이벤트 schema 추가
- LiveKit Data Packet topic과 payload 확정
- 캔버스 snapshot version 정책 확정
- LiveKit Token 권한 확정
- 그림일기 상태 전이 확정
- `openapi.yaml` 수정
- `API_REVIEW.md` 수정

이 단계가 끝나기 전에는 프론트와 백엔드가 서로 다른 실시간 계약으로 구현하지 않는다.

### 2단계. Spring 공통 기반

패키지 구조:

```text
com.callmebaby
├─ common
│  ├─ config
│  ├─ exception
│  ├─ response
│  ├─ security
│  └─ redis
├─ auth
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

### 3단계. 데이터베이스와 JPA

Flyway migration과 Entity를 만든다.

권장 순서:

1. `parents`
2. `refresh_tokens`
3. `children`
4. `interests`
5. `child_interests`
6. `call_rooms`
7. `diaries`

작업:

- Flyway V1 migration 작성
- JPA Entity 작성
- Repository 작성
- Entity enum 매핑
- Foreign Key와 Unique 제약 확인
- H2와 MySQL의 schema 차이 확인
- Repository 테스트 작성

주의:

- 운영 환경에서 `ddl-auto: create`나 `update`를 사용하지 않음
- 불필요한 `created_at`, `updated_at`, `deleted_at`을 습관적으로 추가하지 않음
- S3 파일은 DB Cascade만으로 삭제되지 않으므로 Service에서 삭제 처리

### 4단계. 인증·부모 API

구현 순서:

1. 회원가입
2. 로그인
3. Access Token 발급
4. Refresh Token 저장·rotation
5. 토큰 재발급
6. 로그아웃
7. 내 정보 조회
8. 내 정보 수정
9. 비밀번호 변경
10. 회원 탈퇴
11. 비밀번호 재설정

필수 보안 테스트:

- 중복 이메일
- 잘못된 비밀번호
- 만료된 Access Token
- 폐기된 Refresh Token
- Refresh Token 재사용
- 다른 부모의 리소스 접근
- 탈퇴한 계정 접근
- Cookie·CORS·CSRF 동작

### 5단계. 아이·관심사 API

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

핵심 규칙:

- 부모는 자신의 아이만 조회·수정·삭제 가능
- 관심사 사전과 아이-관심사 연결을 분리
- `PUT /children/{childId}/interests`는 최종 관심사 목록을 맞추는 동작
- `PENDING`, `ACTIVE`, `REJECTED` 상태를 임의로 삭제하지 않음

### 6단계. Redis 기반 통화방 상태

구현할 Redis 기능:

```text
call:lock:child:{childId}
call:invite:{inviteToken}
call:guest-session:{token}
call:canvas:{callRoomId}
call:suggestions:{callRoomId}
call:stt:{callRoomId}
```

작업:

- Redis key prefix 상수화
- TTL 상수화
- 아이별 분산 lock 구현
- 초대 링크 만료 구현
- 게스트 세션 발급·검증 구현
- 캔버스 snapshot 저장·조회 구현
- 임시 STT·제안 저장 구현

필수 테스트:

- 같은 아이의 동시 통화방 생성
- 만료된 초대 링크
- 잘못된 초대 링크
- 정상 종료 후 lock 해제
- 비정상 종료 후 TTL 만료
- Redis에 없는 캔버스 조회

### 7단계. 통화방 REST API와 LiveKit Token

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

### 9단계. LiveKit Data Packet 공동 그림판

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

- 부모와 아이 모두 Data Packet publish 권한 보유
- `topic=canvas`로 그림 이벤트 구분
- 이벤트를 받은 즉시 상대 캔버스에 반영
- `operationId` 중복 제거
- `sequence` 순서 검사
- 1~2초 debounce snapshot 저장
- 통화 종료 전 최종 snapshot 저장
- 재접속 시 snapshot 우선 복구
- 최종 그림은 S3 업로드 후 확정

MVP에서 그림 이벤트를 Spring WebSocket으로 중계하지 않는다. LiveKit Data Packet에서 해결하기 어려운 문제가 확인될 때만 Spring WebSocket을 추가한다.

### 10단계. S3 최종 그림 저장

구현 순서:

1. 업로드 URL 발급
2. 파일명·Content-Type·크기 검증
3. 프론트에서 S3 직접 업로드
4. 업로드 object key 검증
5. 통화방의 최종 그림 확정
6. 조회 시 presigned GET URL 발급
7. 삭제 시 S3 object 삭제

보안 규칙:

- 사용자가 임의의 object key를 확정하지 못하게 함
- object key에 통화방·부모 식별자를 포함
- 허용 Content-Type은 PNG/JPEG로 제한
- 파일 크기 제한
- S3 Bucket은 private 유지
- 조회 URL은 짧은 만료시간 사용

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

중복 요청 처리:

- 통화방 하나당 그림일기 하나만 생성
- 생성 중인 일기에 다시 생성 요청하지 않음
- `FAILED` 상태에서만 retry 허용
- `COMPLETED` 상태에서만 confirm 허용
- 통화방이 다른 일기 ID를 조작하지 못하게 함

### 13단계. 통합 테스트와 배포 준비

최종 Happy Path:

```text
회원가입
→ 로그인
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

## 6. 5주 권장 일정

| 주차 | 목표 |
|---|---|
| 1주차 | 미확정 항목 결정, H2 테스트 수정, 공통 응답·예외·Security, 프론트 초기화 |
| 2주차 | Flyway, Entity, 인증, 부모·아이·관심사 API |
| 3주차 | Redis, 통화방, 초대 링크, LiveKit Token, 기본 영상통화 |
| 4주차 | LiveKit Data Packet 공동 그림판, S3, SSE Mock, AI 질문 연결 |
| 5주차 | 그림일기, 전체 통합 테스트, 보안·예외 처리, 배포·발표 준비 |

## 7. 병렬 작업 기준

### 백엔드

- 공통 응답과 인증을 먼저 구현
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
