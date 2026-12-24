# CallMeBaby

부모와 아이가 영상통화로 소통하고, 통화 중 아이의 그림과 이야기를 그림일기로 남기는 서비스입니다.

## 프로젝트 소개

CallMeBaby는 영상통화와 AI를 결합해 부모와 아이의 대화를 기록합니다.

- 부모·아이 간 실시간 영상통화
- 아이 음성 실시간 STT 및 대화 토픽 분석
- 부모에게 대화 이어가기 질문 추천
- 통화 중 작성한 그림의 S3 저장
- 아이의 발화와 그림을 기반으로 한 그림일기 생성
- OAuth 간편 로그인과 JWT 기반 인증
- 아이별 관심사 관리 및 AI 관심사 추천

## 주요 사용자 흐름

```text
부모 OAuth 로그인
    ↓
아이 선택 및 통화방 생성
    ↓
초대 링크 또는 QR 공유
    ↓
부모·아이 LiveKit 영상통화
    ├─ 아이 음성 → STT → 대화 토픽 분석
    ├─ 부모 화면 ← 대화 이어가기 질문 추천
    └─ 공동 그림판 → 최종 그림 S3 저장
    ↓
통화 종료
    ↓
그림과 아이 발화 기반 그림일기 비동기 생성
```

## 기술 스택

### Frontend

- React 18.3.1
- TypeScript 5.6.3
- Vite 6.0.5 계열
- LiveKit Client 2.21.0 계열
- LiveKit Components React 2.9.23 계열
- Playwright 1.62.1 계열
- Vercel 배포

### Backend

- Java 21
- Spring Boot 4.1.0
- Gradle Wrapper 9.5.1
- Spring Security OAuth2 Client 및 JWT
- Spring Data JPA
- Spring Data Redis
- Flyway
- MySQL 8.4
- Redis 7.4-alpine
- Amazon S3
- LiveKit Server 1.13.4
- Caddy 2.10-alpine

### AI

- Interest AI: FastAPI, Kiwi, Sentence Transformers(E5)
- STT: FastAPI, Whisper child voice model, LiveKit Agent
- Diary AI: FastAPI, GMS OpenAI-compatible API, `gpt-4.1`

## 시스템 아키텍처

```mermaid
flowchart LR
    U[부모 / 아이] --> F[React Frontend\nVercel]
    F -->|HTTPS REST / WSS| C[Caddy\nEC2]
    F -->|WebRTC| L[LiveKit\nEC2]
    C --> B[Spring Boot\nBackend]
    C --> L
    L -->|Webhook| B
    L -->|아이 음성 Track| S[STT GPU Server]
    S -->|확정 전사| B
    B --> M[(MySQL)]
    B --> R[(Redis)]
    B --> A[Interest AI]
    B --> D[Diary AI]
    D -->|OpenAI-compatible HTTPS| G[GMS\ngpt-4.1]
    B --> O[(Amazon S3)]
```

### 구성 요소별 역할

| 구성 요소 | 역할 |
|---|---|
| React Frontend | 인증, 아이·통화방 화면, 그림판, LiveKit 연결 |
| Caddy | HTTPS/TLS 종료, REST API 및 LiveKit WSS reverse proxy |
| Spring Boot | 인증·인가, OAuth, 부모·아이·관심사·통화방·그림일기 API |
| LiveKit | 영상·음성 전송, 참가자 상태 및 통화 Webhook |
| MySQL | 부모, 소셜 계정, 아이, 관심사, 통화방, 그림일기 영구 저장 |
| Redis | Refresh Token 회전, TTL 데이터, 통화 잠금, 재접속 유예, 임시 전사 |
| STT GPU Server | 아이 음성 인식 및 전사 |
| Interest AI | 발화 기반 토픽·관심사 분석 |
| Diary AI | 전사와 그림 정보를 기반으로 그림일기 생성 |
| GMS | 그림일기 생성을 위한 외부 LLM API |
| S3 | 최종 그림 저장 및 presigned URL 제공 |

## 핵심 구현 포인트

### 1. OAuth 기반 간편 로그인

카카오·네이버·구글 OAuth Authorization Code 흐름을 사용합니다.

- 소셜 계정 식별자는 `provider + provider_user_id` 조합으로 관리
- Access Token은 DB에 저장하지 않음
- Refresh Token은 Hash만 저장
- Refresh Token 회전 및 재사용 감지
- JWT 기반 API 인증
- 동일 부모 계정의 동시 로그인 제한

### 2. 통화방 상태와 재접속 처리

LiveKit Webhook과 Redis TTL을 이용해 정상 종료와 비정상 이탈을 구분합니다.

- 정상 통화 종료 시 양쪽 참가자 통화 종료
- 브라우저 종료·일시적 네트워크 단절 시 45초 재접속 유예
- 유예 기간 안에 재접속하면 기존 통화방 복구
- 두 참가자가 모두 돌아오지 않으면 통화방 자동 종료
- 동일 아이에 대한 중복 통화방 생성 방지
- 통화 종료 후 1분 미만이면 그림과 그림일기를 저장하지 않음

### 3. 비동기 그림일기 생성

통화 종료 응답과 그림일기 생성을 분리해 사용자가 즉시 화면을 나갈 수 있도록 구성했습니다.

- 통화 종료 시 그림 Object Key와 전사 데이터를 기반으로 생성 작업 요청
- Diary AI가 GMS `gpt-4.1`을 호출
- 생성 결과는 MySQL에 저장
- 생성 중·완료·실패 상태 제공
- Redis에 전사 원본을 10분간 보관
- 그림일기 재생성은 최대 3회 지원
- 보호자가 생성된 일기를 직접 수정 가능

### 4. 안전한 이미지 처리

그림 파일 자체는 Backend나 DB에 저장하지 않고 S3 presigned URL을 사용합니다.

- Backend가 업로드용 presigned URL 발급
- Frontend가 S3에 직접 업로드
- DB에는 S3 Object Key 저장
- 조회 시 만료 시간이 있는 다운로드 URL 발급

### 5. 데이터 정합성 관리

- MySQL 영구 데이터와 Redis 임시 데이터의 역할 분리
- Flyway migration으로 운영 DB 스키마 관리
- MySQL `utf8mb4`로 한글 저장
- 도메인별 Entity·DTO·Repository·Service·Controller 구조
- API 공통 응답 및 예외 포맷 적용

## 데이터 모델

주요 테이블은 다음과 같습니다.

```text
parents ───── social_accounts
   │
   ├──── refresh_tokens
   │
   └──── children ───── child_interests ───── interests
              │
              └──── call_rooms ───── diaries
```

- `parents`: 부모 계정 및 활성 상태
- `social_accounts`: OAuth 제공자와 사용자 식별자
- `refresh_tokens`: Refresh Token Hash와 회전 이력
- `children`: 부모가 관리하는 아이 프로필
- `interests`: 관심사 카탈로그
- `child_interests`: 아이 관심사와 출처·상태·신뢰도
- `call_rooms`: 아이별 통화방 상태와 시작·종료 시각
- `diaries`: 통화 기반 그림일기와 S3 Object Key

## 저장소 구조

```text
S15P11B101/
├─ Backend/       Spring Boot API 서버
├─ Frontend/      React 웹 애플리케이션
├─ AI/
│  ├─ diary/      그림일기 생성 AI
│  ├─ interest/   관심사 분석 AI
│  └─ stt/        STT API 및 LiveKit Agent
├─ infra/         Docker Compose, Caddy, LiveKit 설정
├─ docs/          API, Postman, 실시간 통신 문서
├─ exec/          실행·빌드·배포 가이드
└─ Jenkinsfile    CI/CD 파이프라인
```

## 실행 및 배포

실제 환경변수, Docker Compose, Jenkins, EC2, GPU 서버 배포 절차는 다음 문서를 참고합니다.

- [실행·빌드·배포 가이드](./exec/실행-빌드-배포%20가이드.md)
- [API 문서](./docs/api/README.md)
- [OpenAPI 명세](./docs/api/openapi.yaml)
- [Postman 테스트 가이드](./docs/postman/README.md)
- [실시간 통신 계약](./docs/realtime/REALTIME_CONTRACT.md)

## 라이선스

본 프로젝트는 SSAFY 교육 과정의 팀 프로젝트입니다.
