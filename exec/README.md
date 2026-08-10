# CallMeBaby 실행·빌드·배포 가이드

GitLab 저장소를 새로 클론한 뒤 로컬 빌드와 Jenkins 기반 배포까지 진행하기 위한 실행 문서입니다.

> 기준: 저장소의 `main` 브랜치와 현재 `Jenkinsfile`, `infra/*`, `Backend/*`, `AI/*` 설정
>
> 비밀값은 이 문서나 Git 저장소에 기록하지 않습니다. 아래의 `.env.example` 파일을 복사한 뒤 실제 운영 환경에서만 값을 입력합니다.

## 1. 시스템 구성과 사용 버전

### 1.1 실행 구성

| 구분 | 제품/기술 | 버전 및 설정 |
| --- | --- | --- |
| JVM | Amazon Corretto | 로컬 IntelliJ 실행 기준 `21.0.11` |
| JVM 컨테이너 | Eclipse Temurin | Backend 빌드 `eclipse-temurin:21-jdk-alpine`, 실행 `eclipse-temurin:21-jre-alpine` |
| 빌드 도구 | Gradle Wrapper | `9.5.1` (`Backend/gradle/wrapper/gradle-wrapper.properties`) |
| Backend 프레임워크 | Spring Boot | `4.1.0` |
| Backend WAS | Spring Boot embedded Tomcat | `spring-boot-starter-webmvc`의 기본 내장 서버, 포트 `8080` |
| JVM 애플리케이션 | Spring Security/JPA/Redis/Flyway | 설정은 `Backend/src/main/resources/application*.yaml` |
| Reverse proxy/Web server | Caddy | `caddy:2.10-alpine`, TLS·HTTP/2·HTTP/3·WSS·REST 라우팅 담당 |
| 실시간 미디어 서버 | LiveKit | `livekit/livekit-server:v1.13.4` |
| 관계형 DB | MySQL | `mysql:8.4`, DB명 `call_me_baby`, `utf8mb4` |
| 캐시/세션/락 | Redis | `redis:7.4-alpine`, AOF 활성화 |
| Frontend | React + TypeScript + Vite | React `18.3.1`, TypeScript `5.6.3`, Vite `6.0.5` 계열 |
| Frontend 통화 SDK | LiveKit Client | `2.21.0` 계열, Components React `2.9.23` 계열 |
| Frontend 테스트 | Playwright | `1.62.1` 계열 |
| 관심사 AI | FastAPI + Kiwi + E5 | Python `3.11-slim`, FastAPI `0.140.13`, `sentence-transformers` 사용 |
| 그림일기 AI | FastAPI + GMS | Python `3.11-slim`, GMS OpenAI-compatible API의 `gpt-4.1` 사용 |
| STT API/Agent | FastAPI + LiveKit + Whisper | GPU 이미지 PyTorch `2.11.0`/CUDA `12.6`/cuDNN `9`, Python 3. 계열 |

### 1.2 IDE와 로컬 JVM 설정

- IntelliJ IDEA 버전은 프로젝트 파일로 고정되어 있지 않습니다. IDE 버전 자체는 배포 산출물에 영향을 주지 않으며, 팀에서 사용할 경우 `Help > About`의 버전을 별도로 기록하면 됩니다.
- IntelliJ에서 `Project SDK`, `Gradle JVM`, 실행 구성의 JRE를 모두 Java 21로 맞춥니다.
- Gradle은 시스템에 설치된 Gradle을 사용하지 않고 `Backend/gradlew` 또는 `Backend/gradlew.bat`를 사용합니다.
- 로컬 실행에서 Corretto를 사용해도 Docker 배포에서는 Temurin 21을 사용하므로 Java 21 호환성만 유지하면 됩니다.

### 1.3 네트워크 역할

```text
Browser
  ├─ HTTPS REST ──> Caddy ──> Spring Boot:8080
  ├─ WSS signaling ─> Caddy ──> LiveKit:7880 또는 7890
  └─ WebRTC media ──> LiveKit TCP/UDP 포트

Spring Boot
  ├─ MySQL
  ├─ Redis
  ├─ Interest AI
  ├─ Diary AI ──> GMS API
  ├─ STT Agent Manager / STT API
  └─ S3 (그림 저장 및 presigned URL)
```

Caddy는 애플리케이션 WAS가 아닙니다. 외부 HTTPS/WSS 요청을 받아 TLS를 종료하고, REST 요청은 Spring Boot로, `/rtc` 요청은 LiveKit으로 전달하는 진입점입니다.

## 2. 저장소 클론과 로컬 빌드

### 2.1 소스 클론

```powershell
git clone <GitLab-repository-url>
cd S15P11B101
git switch main
git pull --ff-only origin main
```

### 2.2 Backend 단독 빌드 및 테스트

```powershell
cd Backend
java -version                 # Java 21인지 확인
.\gradlew.bat clean test bootJar --no-daemon --max-workers=1
```

생성 산출물은 `Backend/build/libs/*.jar`입니다.

로컬에서 IntelliJ로 실행할 때는 다음을 사용합니다.

- Active profile: `dev`
- 기본 DB: H2 메모리 DB
- Redis: `localhost:6379`
- Backend: `http://localhost:8080`
- H2 Console: `http://localhost:8080/h2-console`
- H2 JDBC URL: `jdbc:h2:mem:callmebaby`
- H2 사용자: `sa`
- H2 비밀번호: 빈 값

OAuth·LiveKit·S3를 실제로 테스트하려면 실행 구성의 환경변수에 `infra/backend/.env.example`의 필요한 값을 입력합니다. IntelliJ의 환경변수 칸에는 `.env` 파일 경로가 아니라 `KEY=value;KEY2=value2` 형식의 값이 들어갑니다.

### 2.3 Frontend 빌드

```powershell
cd Frontend
npm ci
npm run build
```

개발 서버와 테스트 명령은 `Frontend/package.json`의 scripts가 기준입니다.

```powershell
npm run dev
npm test
npm run test:e2e:mock
```

Node.js 버전은 저장소에서 강제하지 않으므로 팀 공통 Node.js LTS를 사용하고, `npm ci`로 `package-lock.json`을 재현합니다.

### 2.4 AI 이미지 빌드

관심사 AI와 그림일기 AI는 저장소 루트에서 Dockerfile을 빌드합니다.

```powershell
docker build -f AI/interest/Dockerfile -t callmebaby-interest-ai:local .
docker build -f AI/diary/Dockerfile -t callmebaby-diary-ai:local .
```

STT는 GPU 서버에서 다음 이미지를 사용합니다.

```powershell
docker build -f AI/stt/Dockerfile.gpu -t callmebaby-stt-api:local .
docker build -f AI/stt/Dockerfile.agent -t callmebaby-stt-agent-manager:local .
```

## 3. 환경변수와 설정 파일

### 3.1 환경변수 파일의 원칙

| 환경 | Compose 파일 | 환경변수 파일 위치 | 목적 |
| --- | --- | --- | --- |
| Backend 로컬/개발 | `infra/backend/compose.yml` | `infra/backend/.env` | EC2 개발 배포 또는 Backend·AI·MySQL·Redis 실행 |
| LiveKit/Caddy 개발 | `infra/dev/compose.yml` | `infra/dev/.env` | LiveKit dev/prod와 Caddy 실행 |
| STT 개발 | `AI/stt/compose.gpu.yml` | GPU 서버의 `/opt/callmebaby/stt/.env` | 개발 STT API·Agent 실행 |
| STT 운영 | `AI/stt/compose.gpu.yml` | GPU 서버의 `/opt/callmebaby/stt-prod/.env` | 운영 STT API·Agent 실행 |
| Backend 운영 | `infra/prod/compose.yml` | 운영 EC2의 배포 디렉터리 `.env` | 운영 Backend·DB·Redis·AI 실행 |

`infra/backend/.env.example`, `infra/dev/.env.example`, `AI/stt/.env.example`을 템플릿으로 사용합니다. `AI/diary/.env.example`, `AI/interest/.env.example`, `Frontend/e2e/.env.example`도 각 컴포넌트의 개별 실행·테스트 설정을 확인하는 기준입니다.

### 3.2 빌드에 직접 영향을 주는 값

#### Backend/Compose

- `SPRING_PROFILES_ACTIVE`: 로컬은 보통 `dev`, 운영은 반드시 `prod`.
- `BACKEND_IMAGE`, `INTEREST_AI_IMAGE`, `DIARY_AI_IMAGE`: 배포할 Docker 이미지 이름과 태그.
- `BACKEND_PORT`, `MYSQL_PORT`: 호스트에 노출할 포트. 운영 Compose 기본값은 Backend `8081`, MySQL `3307`입니다.
- `JAVA_OPTS`: 컨테이너 JVM 옵션. 메모리가 작은 서버에서는 힙 크기 제한을 지정합니다.
- `DB_USERNAME`, `DB_PASSWORD`, `MYSQL_ROOT_PASSWORD`: MySQL 계정 정보.
- `JWT_SECRET`: 충분히 긴 랜덤 비밀값. 운영에서 변경하면 기존 JWT가 무효화될 수 있습니다.
- `AWS_REGION`, `AWS_S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`: 그림 S3 업로드와 presigned URL 생성에 사용.
- `DIARY_LLM_PROVIDER_MODE=gms`, `DIARY_LLM_BASE_URL`, `DIARY_LLM_API_KEY`, `DIARY_LLM_MODEL=gpt-4.1`: 그림일기 생성용 GMS 설정.
- `AI_DIARY_ENABLED=true`, `AI_DIARY_BASE_URL=http://diary-ai:8002`: Spring Boot가 Diary AI를 호출하도록 하는 설정.
- `AI_TOPIC_BASE_URL=http://interest-ai:8001`: 관심사 분석 AI 주소.
- `AI_INTERNAL_API_KEY`, `REALTIME_AGENT_INTERNAL_API_KEY`: 내부 서비스 인증키. 호출하는 쪽과 받는 쪽이 동일해야 합니다.

#### OAuth

다음 9개 값은 각 OAuth 개발자 콘솔의 앱 설정과 정확히 일치해야 합니다.

```text
KAKAO_CLIENT_ID / KAKAO_CLIENT_SECRET / KAKAO_REDIRECT_URI
NAVER_CLIENT_ID / NAVER_CLIENT_SECRET / NAVER_REDIRECT_URI
GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI
```

Redirect URI는 로컬과 운영을 따로 등록합니다. 운영 예시는 다음과 같습니다.

```text
https://<backend-domain>/api/auth/oauth/kakao/callback
https://<backend-domain>/api/auth/oauth/naver/callback
https://<backend-domain>/api/auth/oauth/google/callback
```

`FRONTEND_OAUTH_CALLBACK_URL`은 OAuth 제공자 callback이 아니라, 백엔드가 로그인 성공 후 프론트로 이동시키는 주소입니다.

#### Cookie/CORS

- `CORS_ALLOWED_ORIGINS`: 실제 프론트 origin만 입력합니다. 끝의 `/`나 API path를 넣지 않습니다.
- 운영 `CSRF_COOKIE_SECURE=true`, `REFRESH_TOKEN_COOKIE_SECURE=true`.
- 프론트와 API가 같은 상위 도메인을 사용할 때 `CSRF_COOKIE_DOMAIN=.callmebaby.kro.kr`처럼 설정합니다.
- `CSRF_COOKIE_SAME_SITE`, `REFRESH_TOKEN_COOKIE_SAME_SITE`는 현재 운영 기본값이 `Lax`입니다.

#### 통화/재접속/그림일기

- `CALL_ROOM_INVITE_BASE_URL`: 초대 링크를 만들 프론트 주소.
- `CALL_ROOM_INVITE_EXPIRATION_SECONDS`: 초대 링크 유효시간.
- `CALL_ROOM_GUEST_SESSION_EXPIRATION_SECONDS`: 아이 게스트 세션 유효시간.
- `CALL_ROOM_LIVEKIT_TOKEN_EXPIRATION_SECONDS`: LiveKit 토큰 유효시간.
- `CALL_ROOM_RECONNECTION_GRACE_EXPIRATION_SECONDS=45`: 비정상 이탈 후 재접속 유예시간.
- `CALL_ROOM_ORPHAN_RECONCILIATION_MIN_AGE_SECONDS=90`: 고아 통화방 정리 기준.
- `CALL_ROOM_DIARY_REGENERATION_EXPIRATION_SECONDS=600`: 그림일기 재생성 원본 보관시간 10분.
- `CALL_ROOM_DIARY_REGENERATION_MAX_ATTEMPTS=3`: 그림일기 재생성 최대 횟수.

### 3.3 LiveKit 설정

- 브라우저가 접근하는 주소는 `LIVEKIT_URL`의 공개 `wss://` 주소입니다.
- Spring Boot가 LiveKit Admin API를 호출하는 주소는 `LIVEKIT_API_URL`의 내부 HTTP 주소입니다. 같은 Docker Compose 네트워크 안에서는 LiveKit 서비스명과 포트를 사용하고, 호스트에서 실행하는 LiveKit이면 `http://host.docker.internal:7880` 같은 내부 주소를 사용합니다.
- `LIVEKIT_API_KEY`와 `LIVEKIT_API_SECRET`은 LiveKit 서버 설정과 Spring Boot가 동일해야 합니다.
- 개발 Compose는 LiveKit dev/prod 인스턴스를 별도 포트로 실행합니다. 기본 매핑은 dev `7880/7881/7882(UDP)`, prod `7890/7891/7892(UDP)`입니다.
- WebRTC가 연결되지 않으면 TCP/UDP 포트와 EC2 보안 그룹, Docker 포트 매핑, `LIVEKIT_NODE_IP`를 함께 확인합니다.

### 3.4 STT GPU 서버 설정

STT GPU 서버는 EC2와 별도 서버입니다. `AI/stt/.env.example`을 복사하여 GPU 서버에만 둡니다.

- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`: STT Agent가 LiveKit에 접속할 값.
- `STT_MODEL_HOST_PATH`: GPU 서버 호스트의 Whisper 모델 경로.
- `STT_MODEL_PATH`: 컨테이너 내부 모델 경로.
- `STT_MODEL_DEVICE=cuda:0`, `STT_COMPUTE_TYPE=float16`: GPU 추론 설정.
- `BACKEND_API_BASE_URL`, `BACKEND_INTERNAL_API_KEY`: 확정 STT를 Spring Boot로 전달할 주소와 내부 인증키.
- `STT_AGENT_MANAGER_BIND_ADDRESS=0.0.0.0`을 사용할 때는 반드시 방화벽에서 Spring Boot 서버만 허용합니다.

## 4. 배포 절차

### 4.1 Jenkins 자동 배포 흐름

`Jenkinsfile`은 GitLab 브랜치와 변경 경로를 기준으로 배포 대상을 결정합니다.

| 브랜치 | 환경 | EC2 디렉터리 | Compose | Health check |
| --- | --- | --- | --- | --- |
| `main` | prod | `/opt/callmebaby/prod` | `infra/prod/compose.yml` | `http://localhost:8081/actuator/health` |
| 그 외 브랜치 | dev | `/opt/callmebaby/backend` | `infra/backend/compose.yml` | `http://localhost:8080/actuator/health` |

기본 흐름은 다음과 같습니다.

1. Jenkins가 소스를 checkout합니다.
2. Backend가 변경되었으면 `./gradlew clean test bootJar --no-daemon --max-workers=1`을 실행합니다.
3. Backend, Interest AI, Diary AI Docker 이미지를 빌드하고 Docker Hub에 `BUILD_NUMBER` 및 환경 alias 태그로 push합니다.
4. `AI/stt/`가 변경되었으면 GPU용 STT API와 Agent Manager 이미지도 빌드·push합니다.
5. EC2에 Compose 파일을 복사합니다.
6. EC2에서 새 이미지로 `docker compose pull` 후 `docker compose up -d`를 실행합니다.
7. GPU 서버에 STT Compose를 복사하고, STT 이미지 pull/up을 수행합니다.
8. 각 health endpoint를 최대 3회 확인합니다.
9. 실패하면 컨테이너 상태, inspect 정보, Compose 로그를 Jenkins 로그로 출력합니다.
10. Frontend 변경 시 Vercel production deployment를 실행합니다.

### 4.2 Jenkins에 필요한 자격증명

Jenkins Credentials에 다음 ID가 정의되어 있어야 합니다. 실제 비밀값은 Jenkins에만 저장합니다.

| Credential ID | 용도 |
| --- | --- |
| `dockerhub-credentials` | Docker Hub 로그인 및 이미지 push |
| `ec2-ssh-key` | EC2 Compose 배포와 health check |
| `gcp-stt-ssh-key` | 별도 STT GPU 서버 배포 |
| `vercel-token` | Frontend Vercel 배포 |
| `mattermost-webhook` | 배포 결과 알림 |

Jenkins 파라미터 `DEPLOY_TARGET`은 `auto`, `backend`, `frontend`, `stt`, `all`을 지원합니다. 일반적인 브랜치 배포는 `auto`를 사용하고, 변경 감지를 우회해야 할 때만 대상을 명시합니다.

### 4.3 EC2 수동 확인 명령

Jenkins가 성공했다고 표시되어도 서버에서 다음을 확인합니다.

```bash
cd /opt/callmebaby/backend       # dev
# 또는 cd /opt/callmebaby/prod   # main/prod

docker compose --env-file .env -f compose.yml ps
docker compose --env-file .env -f compose.yml logs backend --tail=200
curl -fsS http://localhost:8080/actuator/health   # dev
curl -fsS http://localhost:8081/actuator/health   # prod
```

이미지와 실행 컨테이너가 같은 버전을 사용하는지도 확인합니다.

```bash
docker inspect callmebaby-backend --format '{{.Config.Image}} {{.Image}} {{.Created}}'
docker image inspect wooaw/callmebaby-backend:latest --format '{{.Id}} {{.Created}}'
```

### 4.4 수동 재배포 시 주의

```bash
docker compose --env-file .env -f compose.yml pull
docker compose --env-file .env -f compose.yml up -d
docker compose --env-file .env -f compose.yml ps
```

운영에서 `docker compose down -v`, MySQL volume 삭제, Flyway history 직접 삭제를 실행하지 않습니다. 데이터가 삭제되거나 migration 이력이 깨질 수 있습니다.

## 5. 배포 특이사항 및 장애 대응

### 5.1 Flyway와 DB 스키마

- 운영 profile에서는 `ddl-auto=validate`, Flyway가 활성화됩니다.
- `Backend/src/main/resources/db/migration/V*.sql`이 배포 시 순서대로 적용됩니다.
- 이미 운영 DB에 실패한 migration 기록이 있으면 같은 migration 파일을 수정해도 자동 재시도되지 않을 수 있습니다. 실패 원인을 먼저 해결하고, 백업 후 Flyway의 공식 복구 절차를 따릅니다.
- 운영 DB는 `utf8mb4`를 사용해야 하며, 한글이 `???`로 보이면 DB·테이블·컬럼·클라이언트 연결 문자셋을 각각 확인합니다.

### 5.2 AI/GMS

- 현재 그림일기 생성은 로컬 Qwen이 아니라 Diary AI가 GMS OpenAI-compatible API의 `gpt-4.1`을 호출하는 구조입니다.
- `DIARY_LLM_API_KEY`는 절대 Git에 commit하지 않습니다.
- `DIARY_LLM_BASE_URL`은 `/v1`까지 포함한 OpenAI-compatible base URL이어야 합니다.
- Diary AI health가 `503`이면 GMS 설정, API key, model명, 외부 네트워크를 먼저 확인합니다.
- Compose에 이전 Qwen 서비스가 남아 있는지 확인하고, GMS 전환 환경에서는 실제 호출 경로가 Diary AI → GMS인지 확인합니다.

### 5.3 통화와 WebRTC

- LiveKit signaling이 연결되어도 WebRTC media가 연결되지 않을 수 있습니다. 이 경우 `7881` TCP와 `7882` UDP, LiveKit node IP, EC2 보안 그룹을 확인합니다.
- Caddy의 WSS 라우팅과 LiveKit의 공개 `LIVEKIT_URL`을 혼동하지 않습니다.
- LiveKit Webhook은 통화방 상태, 비정상 이탈 유예, STT/그림일기 후속 처리를 위해 Backend에 전달됩니다.

### 5.4 S3 그림 저장

- 그림 업로드는 Backend가 발급한 presigned URL을 사용합니다.
- AWS 자격증명에는 해당 bucket에 대한 최소한의 `PutObject`, `GetObject` 권한이 필요합니다.
- `drawing_object_key`는 DB에 저장하고, 실제 조회용 `drawing_url`은 만료되는 presigned URL입니다.
- 1분 미만 통화 등 저장 조건을 만족하지 못한 경우 그림과 그림일기를 저장하지 않는 흐름을 함께 확인합니다.

### 5.5 운영 보안

- `.env`, OAuth secret, JWT secret, LiveKit secret, GMS key, AWS secret, 내부 API key, SSH key는 commit하지 않습니다.
- `docker compose config` 결과를 로그나 이슈에 올릴 때 secret 값이 노출되지 않았는지 확인합니다.
- `/actuator`와 MySQL/Redis 포트를 인터넷에 불필요하게 공개하지 않습니다.
- Caddy가 외부 진입점이고, Backend·MySQL·Redis·AI는 Docker 내부 네트워크 또는 private network로 제한하는 것이 원칙입니다.

## 6. 주요 계정·프로퍼티 정의 파일 목록

실제 계정/비밀번호는 파일에 포함하지 않고, 아래 파일의 변수명과 설정 구조를 기준으로 관리합니다.

### 6.1 애플리케이션 설정

- `Backend/src/main/resources/application.yaml`: 공통 Spring, OAuth provider, JWT/통화/AI/S3 프로퍼티 기본값.
- `Backend/src/main/resources/application-dev.yaml`: H2, 로컬 Redis, 로컬 OAuth callback, 개발 LiveKit/S3, H2 Console.
- `Backend/src/main/resources/application-prod.yaml`: MySQL, Flyway, 운영 OAuth secret 주입, 운영 LiveKit/S3, CSRF/refresh cookie.
- `Backend/build.gradle`: JVM, Spring Boot, JPA, Redis, Flyway, LiveKit, AWS SDK 의존성 버전.
- `Backend/Dockerfile`: JVM 빌드/실행 이미지, 포트, health check, non-root 실행 설정.

### 6.2 DB·캐시·외부 서비스

- `infra/backend/.env.example`: DB 계정, JWT, OAuth, LiveKit, AI/GMS, AWS S3, 통화방 수명 및 재접속 설정의 기준 목록.
- `infra/backend/compose.yml`: Backend·MySQL·Redis·Interest AI·Diary AI의 서비스명, 내부 host/port, 환경변수 주입.
- `infra/prod/compose.yml`: 운영 image tag, MySQL/Redis volume, 운영 health check와 환경변수 주입.
- `infra/dev/compose.yml`: 개발 LiveKit dev/prod, Redis, Caddy의 포트와 volume.
- `infra/dev/.env.example`: `DEV_HOST`, Caddy 포트, LiveKit dev/prod 포트 및 config 경로.
- `infra/livekit/livekit-dev.yaml`, `infra/livekit/livekit-prod.yaml`: LiveKit API key/secret, node IP, RTC 포트, Webhook 등 서버 설정.
- `infra/dev/Caddyfile`: HTTPS host, REST reverse proxy, LiveKit `/rtc` WSS reverse proxy, Jenkins reverse proxy.
- `AI/stt/.env.example`: STT GPU 서버의 LiveKit, Whisper model, Backend bridge, Agent Manager 계정 및 포트.

### 6.3 스키마와 ERD

- `Backend/src/main/resources/db/migration/V1__*.sql` ~ `V7__*.sql`: Flyway가 적용하는 실제 테이블/인덱스/제약조건.
- 주요 테이블: `parents`, `social_accounts`, `refresh_tokens`, `children`, `interests`, `child_interests`, `call_rooms`, `diaries`.
- Entity 위치: `Backend/src/main/java/com/callmebaby/*/entity`.
- DB 접속 기본값: DB명 `call_me_baby`, 내부 Docker host `mysql`, 내부 port `3306`, 사용자/비밀번호는 `DB_USERNAME`/`DB_PASSWORD`.
- Redis 기본값: Docker 내부 host `redis`, port `6379`; 로컬 IntelliJ 실행 시 `localhost:6379`.

## 7. 배포 전 체크리스트

- [ ] GitLab 대상 브랜치와 Jenkins `DEPLOY_TARGET` 확인
- [ ] Java 21 및 Gradle Wrapper 빌드 성공
- [ ] `Backend` 테스트 성공
- [ ] Frontend `npm ci && npm run build` 성공
- [ ] `infra/backend/.env`에 실제 운영값이 있고 Git에 추적되지 않음
- [ ] OAuth redirect URI와 `CORS_ALLOWED_ORIGINS`가 실제 도메인과 일치
- [ ] `LIVEKIT_URL`(공개 WSS)과 `LIVEKIT_API_URL`(내부 HTTP)을 올바르게 구분
- [ ] LiveKit API key/secret이 서버·Backend·STT에서 일치
- [ ] `AI_DIARY_ENABLED`, `AI_DIARY_BASE_URL`, GMS model/key 확인
- [ ] AWS S3 bucket과 IAM 권한 확인
- [ ] MySQL volume과 Flyway migration 상태 확인
- [ ] EC2 및 STT GPU 서버의 Docker health check 통과
- [ ] Caddy TLS와 REST/WSS 라우팅 확인
- [ ] 배포 후 `/actuator/health`, `docker compose ps`, 주요 로그인·통화·그림 저장 시나리오 확인

