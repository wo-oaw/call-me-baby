# CallMeBaby 프로젝트 인수인계 문서

## 0. 현재 저장소 기준 보정

이 README는 `C:\Users\LeeEoJin\Downloads\콜미베이비.md`를 프로젝트 루트의 메인 README로 반영한 문서입니다. 아래 보정 내용은 현재 저장소의 실제 상태를 반영합니다.

### 현재 작업 상태

- API 설계 문서 작성 완료
- OpenAPI 계약 파일 작성 완료
- endpoint별 request schema와 response schema 작성 완료
- 공통 응답 envelope·오류·인증·저장 규칙 검토 완료
- Spring Boot 백엔드 기본 프로젝트 생성 완료: `Backend/`
- 백엔드 공통 기반과 OAuth 기반 JPA Entity·Repository 구현 완료
- OAuth 기준 Flyway V1 migration과 API 문서 수정 완료
- OAuth 기준 `SocialAccount` Entity·Repository와 기존 JPA 동기화 완료
- 프론트엔드는 화면·라우팅·API 연결을 진행 중이며 부모·아이 실제 LiveKit 통화 화면 연결이 남아 있음
- AI topic pipeline과 Redis session API는 AI 영역에 구현되어 있으나 Spring SSE와 프론트 실시간 연결은 아직 남아 있음
- JPA Entity, Repository, Flyway V1 migration 구현 완료
- Redis key/TTL과 통화방·LiveKit Token·Webhook 연동은 구현 완료
- S3 연동과 LiveKit Data Packet 기반 공동 그림판은 아직 구현 전
- 개발 프로파일에서 H2 in-memory로 애플리케이션 실행 확인 완료
- 개발 프로파일의 Redis health check는 Redis 미실행 상태에서도 기본 실행을 확인할 수 있도록 임시 비활성화

### 현재 문서 기준

API를 구현하거나 프론트 API client를 만들 때는 다음 순서로 문서를 확인합니다.

1. [`docs/api/openapi.yaml`](./docs/api/openapi.yaml): URL, method, 인증, request/response schema, HTTP status의 기계 판독 API 계약
2. [`docs/api/API_REVIEW.md`](./docs/api/API_REVIEW.md): 공통 규칙, 보안·정합성 검토, 구현 전 결정사항
3. 이 README: 프로젝트 전체 설계, ERD, 기술 스택, MVP 범위와 작업 원칙

협업 규칙과 브랜치·커밋·MR·코드 컨벤션은 [`CONTRIBUTING.md`](./CONTRIBUTING.md)를 확인합니다.

`openapi.yaml`의 `operationId`는 코드에서 사용할 영문 메소드명이고, `summary`는 Swagger 화면에 표시할 한글 기능명입니다. API 계약을 변경할 때는 OpenAPI를 먼저 수정하고, 공통 규칙이나 상태 전이는 `API_REVIEW.md`에도 반영합니다.

### 현재 API 계약 범위

- OpenAPI operation 47개
- 일반 API base path: `/api`
- Actuator health check: `/actuator/health`
- 일반 성공 응답: `{ "success": true, "data": {}, "error": null }`
- 일반 오류 응답: `{ "success": false, "data": null, "error": { "code": "...", "message": "...", "details": null } }`
- 204 응답은 body 없음
- 이미지 원본은 JSON이나 DB에 저장하지 않고 S3 presigned URL로 처리
- Access Token은 DB에 저장하지 않고 Refresh Token은 hash만 저장
- Access Token은 JSON으로 반환하고 Refresh Token은 `refresh_token` HttpOnly Cookie로 전달
- 회원가입·로그인은 카카오·네이버·구글 OAuth Authorization Code 흐름으로 처리
- OAuth 제공자 사용자 식별자는 `provider + providerUserId` 조합으로 처리하고 이메일로 자동 계정 통합하지 않음

### 다음 Codex가 작업을 시작할 때

다른 컴퓨터에서 이 저장소를 열면 먼저 이 README와 `docs/api/openapi.yaml`, `docs/api/API_REVIEW.md`를 읽습니다. 이후 작업은 다음 원칙을 따릅니다.

- 설명과 설계 문서는 한국어로 작성합니다.
- 기존 API 계약·ERD·MVP 범위와 충돌하는 변경은 임의로 확정하지 않습니다.
- 새로운 테이블이나 기술을 제안할 때 `필수 / 선택 / MVP 제외`를 구분합니다.
- API 구현 시 OpenAPI의 request/response schema와 status code를 기준으로 DTO와 Controller를 작성합니다.
- 프론트 구현 시 `operationId`를 API client 함수명과 연결하고, 응답 타입은 OpenAPI schema에서 생성하거나 동일하게 유지합니다.
- 구현 전 `API_REVIEW.md`에 적힌 OAuth callback·state, Refresh Token Cookie·CSRF, 프로필 이미지, SSE/WebSocket, LiveKit Webhook, S3 URL 정책을 확인합니다.
- 변경 후 OpenAPI lint와 관련 테스트를 실행하고, 문서와 구현의 불일치를 기록합니다.

이 섹션과 원문 본문의 내용이 충돌하면, 현재 저장소의 실제 파일과 `docs/api/openapi.yaml`·`docs/api/API_REVIEW.md`를 우선 확인합니다.

> 이 문서를 프로젝트의 현재 기준 정보(Source of Truth)로 사용해 주세요.
> 이미 확정된 결정을 특별한 문제가 없는 한 다시 원점에서 논의하지 말고, 5주 MVP 범위에서 설계와 구현을 이어가 주세요.
> 새로운 테이블이나 기술을 제안할 때는 반드시 `필수 / 선택 / MVP 제외`로 구분해 주세요.

---

## 1. 프로젝트 개요

CallMeBaby는 멀리 떨어져 있거나 잠시 떨어져 있는 부모와 아이를 위한 영상통화 서비스다.

영상통화 중 아이가 그림을 그리고 이야기하면 다음 작업을 수행한다.

1. 아이 음성만 실시간 STT 처리
2. 아이 발화에서 관심사와 대화 토픽 추출
3. 부모 화면에 이어가기 좋은 질문 2~3개 추천
4. 아이의 최종 그림 저장
5. 통화 종료 후 발화 내용과 그림을 바탕으로 그림일기 생성
6. 생성된 그림일기를 아이별로 저장하고 조회

개발 기간은 약 5주이므로 확장성이 아니라 MVP 완성이 우선이다. 불필요한 테이블과 마이크로서비스를 최대한 만들지 않는다.

---

## 2. 확정 기술 스택

### 프론트엔드

| 기술 | 버전·방향 |
|---|---|
| React | 19.2.x |
| TypeScript | 5.9.x |
| Vite | 8.x |
| Node.js | 24 LTS |
| 패키지 관리자 | npm 11.x |
| 영상통화 | LiveKit Client SDK |
| 서버 상태 관리 | TanStack Query 권장 |
| 클라이언트 상태 | Zustand 권장 |
| 그림판 | react-konva 우선 검토 |

Next.js는 사용하지 않는다. 프론트는 React SPA로 구현한다.

### 백엔드

| 기술 | 버전·방향 |
|---|---|
| Java | 21 LTS |
| Spring Boot | 4.1.0 |
| Gradle | Gradle Wrapper 9.5.1 |
| 인증 | Spring Security OAuth2 Client + 자체 JWT |
| ORM | Spring Data JPA |
| 개발 DB | H2 in-memory |
| DB | MySQL 8.4 LTS |
| 캐시 | Redis 7.4.x |
| 파일 저장 | Amazon S3 |
| 영상통화 서버 | LiveKit Cloud |
| DB 마이그레이션 | Flyway 권장 |

AI 기능도 백엔드 영역에서 처리한다. MVP에서는 Spring Boot가 외부 STT·LLM API를 호출하는 방식을 우선한다.

직접 모델을 실행하거나 Python 전용 음성 라이브러리가 꼭 필요한 경우에만 Python 3.12 기반 AI Worker를 별도로 둔다.

---

## 3. 전체 서버 구조

```text
React + TypeScript + Vite
├─ REST API ───────────────> Spring Boot
├─ SSE (fetch streaming) ──> Spring Boot
├─ Data Packet ────────────> LiveKit Cloud
└─ WebRTC ─────────────────> LiveKit Cloud
                                  │
                                  └─ 아이 음성 Track
                                         │
                                         ▼
                              STT 및 AI 처리 Worker
                                         │
                                         ▼
                                    Spring Boot

Spring Boot
├─ MySQL: 영구 데이터
├─ Redis: 임시 데이터, TTL, 통화 잠금
├─ S3: 그림 및 이미지
└─ 외부 STT·LLM API
```

### 역할 구분

| 구성 요소 | 담당 기능 |
|---|---|
| React | UI, 그림판, 장치 권한, LiveKit 연결 |
| LiveKit | 영상·음성 전송, 자동 재연결, 네트워크 품질 |
| Spring Boot | 인증, 권한, 통화 상태, 일기, 관심사, AI 요청 |
| MySQL | 회원, 아이, 관심사, 통화 기록, 그림일기 |
| Redis | 초대 링크, 통화 잠금, 임시 STT, AI 제안, 캔버스 |
| S3 | 최종 그림, 프로필 이미지 |
| AI | STT, 토픽 추출, 질문 추천, 그림일기 생성 |

---

## 4. 핵심 설계 결정

### 저장하지 않는 데이터

다음 데이터는 MySQL 테이블을 만들지 않는다.

| 데이터 | 저장 위치 |
|---|---|
| 초대 링크 토큰 | Redis TTL |
| 통화 대기 만료 | Redis TTL |
| 아이별 통화 잠금 | Redis |
| 캔버스 복구 스냅샷 | Redis |
| 임시 STT 전사 | Redis |
| 실시간 토픽 | Redis |
| 부모 대화 제안 | Redis |
| AI 작업 상태 | Redis |
| LiveKit 참여 세션 | JWT 또는 Redis |
| 음성 원본 | MVP에서는 저장하지 않음 |

따라서 다음 테이블은 만들지 않는다.

```text
call_invites
call_sessions
guest_sessions
canvas_snapshots
call_topics
suggestions
drawing_analyses
media_objects
ai_jobs
consents
parent_memos
```

### 영구 저장 데이터

| 데이터 | 저장 위치 |
|---|---|
| 부모 계정 | MySQL |
| OAuth 계정 연결(`provider`, `provider_user_id`) | MySQL |
| Refresh Token Hash | MySQL |
| 아이 프로필 | MySQL |
| 관심사 사전 | MySQL |
| 아이와 관심사 관계 | MySQL |
| 통화 기록 | MySQL |
| 그림일기 | MySQL |
| 최종 그림 파일 | S3 |
| 그림 Object Key | MySQL |

### 토큰 저장

- Access Token은 DB에 저장하지 않는다.
- Refresh Token은 원문이 아닌 Hash만 DB에 저장한다.
- 새 OAuth 로그인 시 기존 Refresh Token을 모두 폐기하고, 로그아웃 시 현재 기기의 Refresh Token을 폐기한다.
- 동일 부모 계정은 하나의 활성 로그인 세션만 유지한다. Access Token에도 세션 ID를 포함해 새 로그인 시 기존 기기의 Access Token을 즉시 무효화한다.
- 카카오·네이버·구글 Access Token과 Refresh Token은 MVP에서 저장하지 않는다.
- 초대 링크 Token은 Hash 또는 안전한 임의 값을 Redis에 TTL과 함께 저장한다.

### 약관 동의

OAuth 제공자 동의 화면은 우리 서비스 약관 동의를 대신하지 않는다. OAuth 최초 가입 완료 단계에서 서비스 필수 약관 전체 동의를 별도로 받고, 서버는 동의하지 않은 신규 가입을 거절한다. MVP에서는 동의 이력을 별도 컬럼이나 테이블에 저장하지 않는다.

현재 MVP ERD에는 아이별 `consent` 테이블을 두지 않는다. 다만 실제 출시 전에는 약관 버전과 동의 증빙에 대한 법률 검토가 필요하다.

---

## 5. 영상통화 설계

### 통화방 정책

- 통화할 때마다 `call_rooms` 레코드를 하나 생성한다.
- 항상 열려 있는 고정 통화방은 사용하지 않는다.
- 별도의 `call_sessions` 테이블은 만들지 않는다.
- LiveKit 방 이름은 `call_rooms.id`를 이용해 생성할 수 있으므로 DB에 따로 저장하지 않는다.
- 초대 링크는 Redis에 저장하고 만료 시간을 TTL로 관리한다.
- 통화방 기록 자체는 MySQL에 남긴다.

### 동일 아이 중복 통화 방지

한 부모 계정을 여러 기기에서 사용할 수 있지만 동일한 아이와 동시에 두 번 통화할 수 없어야 한다.

`children` 테이블에 통화 상태를 저장하지 않는다. 실제 상태와 DB 상태가 어긋날 수 있기 때문이다.

통화방 생성 시 Redis 분산 잠금을 사용한다.

```text
Key: call:lock:child:{childId}
Value: {callRoomId}
TTL: 최대 통화 시간
```

개념적인 Redis 명령:

```text
SET call:lock:child:3 15 NX EX 7200
```

부모만 LiveKit에 연결된 상태는 `WAITING`으로 유지한다. 아이 참여 API는 통화방 행을
`PESSIMISTIC_WRITE`로 잠근 뒤 `WAITING`인 경우에만 `ACTIVE`로 전환하고 아이용 LiveKit 토큰을
발급한다. `ACTIVE`인 방도 Redis 참여자 집합에 해당 아이가 없는 경우에는 새로고침 재접속으로
간주해 기존 방에 다시 참여할 수 있다. 이미 해당 아이가 참여 중인 경우에는
`409 CHILD_ALREADY_IN_CALL`로 거부한다.

LiveKit 참가자가 일시적으로 모두 나가면 즉시 종료하지 않고 Redis에 재접속 유예 만료 시각을
저장한다. 유예 시간 안에 참가자 입장 웹훅이 오면 대기 상태를 취소하고, 유예가 만료된 뒤에만
스케줄러가 DB 상태를 `ENDED`로 전환한다. 부모의 명시적 종료·취소 API는 즉시 처리한다.

- 성공: 통화방 생성
- 실패: 이미 해당 아이가 통화 중
- 정상 종료: 잠금 삭제
- 비정상 종료: TTL로 자동 해제

프론트의 통화 가능 여부 표시는 참고용이다. 최종 중복 방지는 반드시 통화방 생성 API에서 원자적으로 검사한다.

### 아이 음성만 STT 처리

LiveKit 참여 토큰에 역할 정보를 넣는다.

```text
PARENT
CHILD
AI_AGENT
```

AI Agent는 `CHILD` 역할의 오디오 Track만 구독한다. 부모 음성은 STT 대상으로 처리하지 않는다.

### 네트워크 상태

- 프론트는 LiveKit의 연결 상태와 네트워크 품질 이벤트를 사용한다.
- 일시적인 네트워크 단절은 LiveKit 자동 재연결을 사용한다.
- 별도의 `/reconnect` API는 만들지 않는다.
- 토큰이 만료된 경우에만 LiveKit Token 재발급 API를 호출한다.
- 백엔드는 LiveKit Webhook을 통해 참가·퇴장·방 종료 상태를 보정한다.

---

## 6. AI 파이프라인

```text
아이 음성 Track
    ↓
VAD: 발화 시작과 종료 감지
    ↓
Streaming STT
    ↓
임시 전사 Redis 저장
    ↓
핵심 명사 및 관심사 추출
    ↓
신뢰도·쿨다운·중복 검사
    ↓
부모 질문 2~3개 생성
    ↓
fetch 기반 SSE로 부모에게 전달
    ↓
통화 종료
    ↓
    전사 + 그림 + 날짜 + 부모 메모
    ↓
그림일기 본문 생성
    ↓
MySQL diaries 저장
```

### AI 처리 원칙

- 일기 내용은 아이 발화를 우선한다.
- 그림 분석 결과를 별도 테이블에 저장하지 않는다.
- MVP에서는 복잡한 이미지 분석이 필수는 아니다.
- 최종 그림은 대표 이미지로 사용한다.
- STT 전사와 실시간 토픽은 MySQL에 영구 저장하지 않는다.
- 질문 추천은 부모 화면에만 표시한다.
- 낮은 신뢰도에서는 추천하지 않는다.
- 추천 질문은 일정 시간 쿨다운을 둔다.
- 이미 제안한 질문은 Redis에서 중복 방지한다.

---

## 7. 현재 확정 ERD

### 공통 원칙

- 모든 PK는 `INT AUTO_INCREMENT`
- `BIGINT`를 사용하지 않음
- 불필요한 `created_at`, `updated_at`, `deleted_at`을 두지 않음
- 필요한 시간만 저장
- MySQL `utf8mb4` 사용
- 시간은 UTC 기준으로 저장
- `memo_content`는 `diaries`에 포함
- 그림일기 본문은 AI 생성 결과로 저장하며 생성 전에는 `NULL`일 수 있음
- 그림일기에 최종 토픽을 저장하거나 표시하지 않음

```sql
CREATE TABLE `parents` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `account_status` BOOLEAN NOT NULL DEFAULT TRUE,

    PRIMARY KEY (`id`)
);

CREATE TABLE `social_accounts` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `parent_id` INT NOT NULL,
    `provider` ENUM('KAKAO', 'NAVER', 'GOOGLE') NOT NULL,
    `provider_user_id` VARCHAR(255) NOT NULL,

    PRIMARY KEY (`id`),
    UNIQUE KEY `UK_social_accounts_provider_user` (`provider`, `provider_user_id`),
    UNIQUE KEY `UK_social_accounts_parent_provider` (`parent_id`, `provider`),
    KEY `IX_social_accounts_parent_id` (`parent_id`),

    CONSTRAINT `FK_parents_TO_social_accounts`
        FOREIGN KEY (`parent_id`)
        REFERENCES `parents` (`id`)
        ON DELETE CASCADE
);

CREATE TABLE `refresh_tokens` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `parent_id` INT NOT NULL,
    `token_hash` VARCHAR(255) NOT NULL,
    `expires_at` TIMESTAMP NOT NULL,

    PRIMARY KEY (`id`),
    UNIQUE KEY `UK_refresh_tokens_token_hash` (`token_hash`),

    CONSTRAINT `FK_parents_TO_refresh_tokens`
        FOREIGN KEY (`parent_id`)
        REFERENCES `parents` (`id`)
        ON DELETE CASCADE
);

CREATE TABLE `children` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `parent_id` INT NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `birth_date` DATE NOT NULL,
    `gender` ENUM('MALE', 'FEMALE') NULL,
    `profile_image_key` VARCHAR(500) NULL,

    PRIMARY KEY (`id`),

    CONSTRAINT `FK_parents_TO_children`
        FOREIGN KEY (`parent_id`)
        REFERENCES `parents` (`id`)
        ON DELETE CASCADE
);

CREATE TABLE `interests` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `interest_name` VARCHAR(100) NOT NULL,
    `category` VARCHAR(100) NULL,
    `is_default` BOOLEAN NOT NULL DEFAULT FALSE,
    `is_active` BOOLEAN NOT NULL DEFAULT TRUE,

    PRIMARY KEY (`id`),
    UNIQUE KEY `UK_interests_interest_name` (`interest_name`)
);

CREATE TABLE `child_interests` (
    `child_id` INT NOT NULL,
    `interest_id` INT NOT NULL,
    `source` ENUM('DEFAULT', 'USER', 'AI')
        NOT NULL DEFAULT 'USER',
    `status` ENUM('PENDING', 'ACTIVE', 'REJECTED')
        NOT NULL DEFAULT 'ACTIVE',
    `confidence` DECIMAL(5, 4) NULL,

    PRIMARY KEY (`child_id`, `interest_id`),

    CONSTRAINT `FK_children_TO_child_interests`
        FOREIGN KEY (`child_id`)
        REFERENCES `children` (`id`)
        ON DELETE CASCADE,

    CONSTRAINT `FK_interests_TO_child_interests`
        FOREIGN KEY (`interest_id`)
        REFERENCES `interests` (`id`)
        ON DELETE RESTRICT
);

CREATE TABLE `call_rooms` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `child_id` INT NOT NULL,
    `room_status` ENUM(
        'WAITING',
        'ACTIVE',
        'ENDED',
        'CANCELLED',
        'FAILED'
    ) NOT NULL DEFAULT 'WAITING',
    `started_at` TIMESTAMP NULL,
    `ended_at` TIMESTAMP NULL,

    PRIMARY KEY (`id`),

    KEY `IX_call_rooms_child_status`
        (`child_id`, `room_status`),

    CONSTRAINT `FK_children_TO_call_rooms`
        FOREIGN KEY (`child_id`)
        REFERENCES `children` (`id`)
        ON DELETE CASCADE
);

CREATE TABLE `diaries` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `call_room_id` INT NOT NULL,
    `body` TEXT NULL,
    `diary_date` DATE NOT NULL,
    `diary_status` ENUM(
        'PENDING',
        'PROCESSING',
        'COMPLETED',
        'FAILED',
        'CONFIRMED'
    ) NOT NULL DEFAULT 'PENDING',
    `drawing_object_key` VARCHAR(500) NULL,
    `memo_content` TEXT NULL,

    PRIMARY KEY (`id`),
    UNIQUE KEY `UK_diaries_call_room_id` (`call_room_id`),

    CONSTRAINT `FK_call_rooms_TO_diaries`
        FOREIGN KEY (`call_room_id`)
        REFERENCES `call_rooms` (`id`)
        ON DELETE CASCADE
);
```

S3 파일은 외래키 `ON DELETE CASCADE`로 삭제되지 않는다. 아이나 일기를 삭제할 때 Spring Service에서 관련 S3 객체도 삭제해야 한다.

---

## 8. 관심사 처리 방식

`interests`는 전체 관심사 사전이고, `child_interests`는 아이와 관심사의 N:M 연결 테이블이다.

```text
interests
1 공룡
2 자동차
3 우주

child_interests
child_id=7, interest_id=1
child_id=7, interest_id=2
```

다음 요청은 `interests` 테이블을 수정하는 것이 아니다.

```http
PUT /api/children/7/interests
```

```json
{
  "interestIds": [2, 3]
}
```

처리 결과:

- `(7, 1)` 관계 삭제
- `(7, 2)` 관계 유지
- `(7, 3)` 관계 추가
- `interests` 사전은 변경하지 않음

AI가 발견한 `PENDING`, `REJECTED` 관계까지 전부 삭제하면 안 된다. PUT은 최종 `ACTIVE` 관심사 목록을 맞추되 AI 제안 이력의 보존 여부를 명확히 처리한다.

사용자 직접 입력 관심사는 `interests`에 `is_default = false`로 생성한 뒤 `child_interests`로 연결할 수 있다. 기본 관심사 전체 조회에서는 다음 조건만 노출한다.

```sql
WHERE is_default = TRUE
  AND is_active = TRUE
```

직접 입력 관심사는 연결된 아이를 조회할 때만 반환한다.

---

## 9. API 설계 원칙

| Method | 기준 |
|---|---|
| `GET` | 조회 |
| `POST` | 생성 또는 동작 실행 |
| `PUT` | 자원 전체 교체 또는 생성·수정 통합 |
| `PATCH` | 일부 필드 수정 |
| `DELETE` | 실제 자원 삭제 |

기본 API Prefix:

```text
/api
```

---

## 10. 현재 API 목록

### 회원 및 인증

| 기능 | Method | URL |
|---|---|---|
| OAuth 로그인 시작 | GET | `/auth/oauth/{provider}/authorize` |
| OAuth callback | GET | `/auth/oauth/{provider}/callback` |
| OAuth 로그인 완료·토큰 발급 | POST | `/auth/oauth/exchange` |
| 토큰 재발급 | POST | `/auth/refresh` |
| 로그아웃 | POST | `/auth/logout` |
| 회원 정보 조회 | GET | `/parents/me` |
| 회원 정보 수정 | PATCH | `/parents/me` |
| 회원 탈퇴 | DELETE | `/parents/me` |

### 아이 및 관심사

| 기능 | Method | URL | 구현 상태 |
|---|---|---|---|
| 아이 목록 조회 | GET | `/children` | 구현 완료 |
| 아이 생성 | POST | `/children` | 구현 완료 |
| 아이 상세 조회 | GET | `/children/{childId}` | 구현 완료 |
| 아이 수정 | PATCH | `/children/{childId}` | 구현 완료 |
| 아이 삭제 | DELETE | `/children/{childId}` | 구현 완료 |
| 통화 가능한 아이 사전 조회 | - | - | MVP 제외. 일반 `/children`에서 선택 후 통화방 생성 단계에서 검증 |
| 기본 관심사 조회 | GET | `/interests?default=true&active=true` | 구현 완료 |
| 아이 관심사 조회 | GET | `/children/{childId}/interests` | 구현 완료 |
| 아이 관심사 전체 변경 | PUT | `/children/{childId}/interests` | 구현 완료 |
| AI 발견 관심사 조회 | GET | `/children/{childId}/interest-suggestions` | 구현 완료 |
| AI 발견 관심사 승인·거절 | PATCH | `/children/{childId}/interest-suggestions/{interestId}` | 구현 완료 |
| 오늘의 그림 주제 조회 | GET | `/children/{childId}/drawing-topics` | 향후 구현 |

프로필 이미지가 프론트의 고정 이미지라면 별도의 이미지 목록 API를 만들지 않는다.

### 통화방

| 기능 | Method | URL |
|---|---|---|
| 통화방 생성 | POST | `/call-rooms` |
| 통화방 초대 링크 재생성 | POST | `/call-rooms/{callRoomId}/retry` |
| 통화방 정보 조회 | GET | `/call-rooms/{callRoomId}` |
| 초대 링크 유효성 확인 | GET | `/call-invites/{inviteToken}` |
| 아이의 통화방 참여 | POST | `/call-invites/{inviteToken}/join` |
| LiveKit 토큰 재발급 | POST | `/call-rooms/{callRoomId}/livekit-token` |
| 통화방 취소 | POST | `/call-rooms/{callRoomId}/cancel` |
| 통화방 종료 | POST | `/call-rooms/{callRoomId}/end` |

통화방 참여 API는 다음을 한 번에 반환한다.

```json
{
  "callRoomId": 15,
  "guestSessionToken": "서비스 임시 세션 토큰",
  "livekitToken": "LiveKit 참여 토큰",
  "livekitUrl": "wss://example.livekit.cloud",
  "participantRole": "CHILD"
}
```

### 그림 및 캔버스

| 기능 | Method | URL |
|---|---|---|
| 그림 주제 선택 | PUT | `/call-rooms/{callRoomId}/drawing-topic` |
| 캔버스 스냅샷 저장 | PUT | `/call-rooms/{callRoomId}/canvas-snapshot` |
| 캔버스 스냅샷 조회 | GET | `/call-rooms/{callRoomId}/canvas-snapshot` |
| S3 업로드 URL 발급 | POST | `/call-rooms/{callRoomId}/drawing/upload-url` |
| 최종 그림 확정 | PUT | `/call-rooms/{callRoomId}/drawing` |

그림 주제와 캔버스 스냅샷은 Redis에 저장한다. 그림 주제를 `call_rooms`에 영구 저장하지 않는다.
공동 그림 이벤트는 LiveKit Data Packet의 `canvas` topic으로 전달하고, 캔버스 스냅샷만 REST·Redis에 저장한다.

### AI 대화 제안

| 기능 | Method | URL |
|---|---|---|
| 현재 대화 제안 조회 | GET | `/call-rooms/{callRoomId}/conversation-suggestions` |
| 제안 선택·숨기기 | PATCH | `/call-rooms/{callRoomId}/conversation-suggestions/{suggestionId}` |
| 사용한 제안 목록 조회 | GET | `/call-rooms/{callRoomId}/used-suggestions` |
| 실시간 AI 이벤트 구독 | GET | `/call-rooms/{callRoomId}/events` |

상태 예시:

```json
{
  "status": "SELECTED"
}
```

```json
{
  "status": "HIDDEN"
}
```

새로운 질문은 fetch 기반 SSE로 전달한다. 공동 그림판은 LiveKit Data Packet을 사용한다.

### 그림일기

| 기능 | Method | URL |
|---|---|---|
| 그림일기 목록 조회 | GET | `/children/{childId}/diaries` |
| 그림일기 상세 조회 | GET | `/diaries/{diaryId}` |
| 그림일기 본문 수정 | PATCH | `/diaries/{diaryId}` |
| 그림일기 삭제 | DELETE | `/diaries/{diaryId}` |
| 그림일기 생성 요청 | POST | `/call-rooms/{callRoomId}/diary-generation` |
| 그림일기 생성 재시도 | POST | `/diaries/{diaryId}/retry` |
| 그림일기 확정 | POST | `/diaries/{diaryId}/confirm` |
| 부모 메모 조회 | GET | `/diaries/{diaryId}/memo` |
| 부모 메모 저장 | PUT | `/diaries/{diaryId}/memo` |
| 부모 메모 삭제 | DELETE | `/diaries/{diaryId}/memo` |

부모 메모는 일기당 하나이므로 POST와 PATCH를 나누지 않고 PUT으로 생성과 수정을 모두 처리한다.

### 내부 연동

| 기능 | Method | URL |
|---|---|---|
| LiveKit Webhook | POST | `/webhooks/livekit` |
| 서버 상태 확인 | GET | `/actuator/health` |

---

## 11. 삭제하거나 통합한 API

| 기존 후보 | 현재 결정 |
|---|---|
| 통화방 참여 토큰 별도 발급 | 참여 API 응답에 통합 |
| 통화방 재접속 API | `POST /api/call-rooms/reconnect` 사용; 부모가 로그인·브라우저 재시작 후 기존 WAITING/ACTIVE 방을 복구 |
| 통화방 취소 DELETE | `POST /cancel` 사용 |
| 이메일·비밀번호 회원가입·로그인 | OAuth 로그인으로 통합 |
| 비밀번호 재설정·변경 | OAuth 전용 서비스이므로 제거 |
| 메모 POST와 PATCH | PUT 하나로 통합 |
| 토픽 선택과 숨기기 API 분리 | 상태 변경 PATCH로 통합 |
| 프로필 이미지 목록 API | 고정 이미지면 제거 |
| 아이 데이터 전체 삭제 | 아이 삭제와 의미가 같으면 제거 |

---

## 12. 아직 확정되지 않은 사항

다음은 구현 전에 팀에서 선택해야 한다.

1. STT 제공 업체
2. 그림일기 생성 LLM
3. 실시간 질문 전달을 WebSocket과 SSE 중 무엇으로 할지
4. 사용자 직접 입력 관심사를 전역 `interests`에 저장할지
5. 초대 링크만 사용할지 숫자 초대코드도 제공할지
6. 일기 `CONFIRMED` 단계를 실제로 사용할지
7. 부모가 생성된 그림일기 본문을 수정할 수 있게 할지
8. AI Worker를 Spring Boot 내부에 둘지 별도 Python 서버로 분리할지
9. 배포 환경과 CI/CD 방식

OAuth 인증 방식은 다음과 같이 확정했다.

- 카카오·네이버·구글 OAuth만 사용한다.
- 백엔드 Authorization Code 흐름으로 provider 토큰을 교환한다.
- OAuth callback에서 provider 사용자 정보를 확인한 뒤 `social_accounts`를 조회·생성한다.
- OAuth provider의 Access Token과 Refresh Token은 MVP에서 저장하지 않는다.
- OAuth callback query에는 자체 Access Token을 넣지 않고, 일회용 로그인 코드로 교환한다.
- 이메일은 프로필 정보일 뿐 로그인 식별자가 아니며, 이메일로 자동 계정 통합하지 않는다.
- OAuth 최초 가입 시 서비스 약관 동의를 별도로 받고, 동의하지 않으면 계정을 생성하지 않는다. MVP에서는 동의 이력을 저장하지 않는다.

MVP에서는 다음 방향을 우선한다.

- 초대 링크 사용
- 카카오·네이버·구글 OAuth 로그인
- Spring Boot에서 외부 AI API 호출
- LiveKit Cloud 사용
- 일기 본문 직접 수정 기능 제외
- 복잡한 그림 객체 분석 제외
- Kafka, RabbitMQ, 별도 `ai_jobs` 테이블 제외
- 필요한 비동기 상태는 Redis 사용

---

## 13. Codex가 작업할 때 지켜야 할 기준

1. 설명은 한국어로 한다.
2. MySQL과 Spring Boot 기준으로 작성한다.
3. ERD SQL은 ERDCloud에서 Import할 수 있는 MySQL 문법으로 작성한다.
4. 모든 ID는 `INT`를 사용한다.
5. 일시적인 데이터 때문에 MySQL 테이블을 추가하지 않는다.
6. 새로운 테이블을 제안할 때 꼭 필요한 이유를 설명한다.
7. `created_at`, `updated_at`, `deleted_at`을 습관적으로 추가하지 않는다.
8. Access Token은 저장하지 않는다.
9. 이미지 원본을 DB에 넣지 않고 S3 Object Key만 저장한다.
10. 프론트에서 LiveKit API Secret을 사용하지 않는다.
11. 동일 아이 중복 통화는 Redis 잠금으로 방지한다.
12. OAuth provider Client Secret은 백엔드에만 둔다.
13. OAuth 로그인 사용자는 `provider + provider_user_id`로 식별하고 이메일로 자동 병합하지 않는다.
14. OAuth provider 동의와 서비스 약관 동의를 구분한다.
15. 5주 MVP 범위를 넘어서는 기능은 명확하게 선택 사항이라고 표시한다.
16. 기존 설계에 문제가 있다면 무조건 동의하지 말고 구체적인 실패 상황을 들어 지적한다.
17. 설계를 평가할 때 구현 가능성, 중복 요청, 보안, 재접속, 데이터 정합성을 꼼꼼히 확인한다.

---

## 14. 현재 기준 개발 현황과 다음 순서

### 완료된 작업

- [x] Spring 공통 기반, 공통 응답·예외 처리, 프로필 구성
- [x] MySQL/H2 JPA Entity·Repository·Flyway migration
- [x] 카카오·네이버·구글 OAuth callback·provider adapter·계정 upsert
- [x] JWT 인증, Refresh Token rotation·재사용 감지·로그아웃
- [x] 부모 API와 인증·소유권·비활성화·탈퇴 테스트
- [x] 아이 CRUD, 부모별 최대 4명 제한, 인증·소유권 테스트
- [x] 기본 관심사·아이 관심사·AI 발견 관심사 API
- [x] Redis 기반 통화방 lock·초대 링크·게스트 세션·상태 저장
- [x] 통화방 CRUD 흐름, 부모·아이 LiveKit Token, Webhook 상태 동기화, 2인 통합 테스트
- [x] Bearer 통화방 API CSRF 예외와 Cookie refresh/logout CSRF 보호
- [x] 초대 URL 환경변수화 및 MVP 통화방 정책 문서화

### 앞으로의 구현 순서

1. **부모·아이 실제 LiveKit 화면 연결**: 통화방 생성/초대 참여 응답의 URL과 Token으로 역할별 화면을 입장시킨다.
2. **공동 그림판**: LiveKit Data Packet 이벤트와 Redis snapshot/version을 연결한다.
3. **S3 최종 그림 저장**: presigned URL 발급, object key 연결, 최종 그림 확정을 구현한다.
4. **SSE AI 질문 추천**: mock SSE부터 연결하고 AI topic pipeline/Redis session을 실제 이벤트 생산자로 연결한다.
5. **그림일기 생성**: STT·대화·최종 그림을 이용한 비동기 생성과 재시도/확정 상태를 구현한다.
6. **통합 테스트·배포 검증**: OAuth, 권한, 중복 통화, LiveKit 재접속/Webhook, S3·AI 장애를 검증한다.

MVP에서는 `GET /children/callable`을 만들지 않는다. 부모는 일반 아이 목록에서 선택하고,
통화방 생성 Service의 아이별 Redis lock으로 중복 통화를 최종 방어한다.

새로운 작업을 시작하기 전에 이 문서와 충돌하는 부분이 있다면 임의로 변경하지 말고 충돌 내용을 먼저 알려 주세요.
