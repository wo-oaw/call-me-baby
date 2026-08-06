# CallMeBaby Backend 개발 안내

`S15P11B101` 저장소의 백엔드 프로젝트입니다.

전체 서비스 설계와 데이터 정책은 루트 [`README.md`](../README.md)를 확인하고, API 구현은 [`docs/api/openapi.yaml`](../docs/api/openapi.yaml)과 [`docs/api/API_REVIEW.md`](../docs/api/API_REVIEW.md)를 기준으로 합니다.

브랜치·커밋·MR·Java/Spring 코드 규칙은 루트 [`CONTRIBUTING.md`](../CONTRIBUTING.md)를 확인합니다.

이 문서는 백엔드 팀원이 저장소를 받은 뒤 같은 환경을 구성하고 애플리케이션을 실행할 수 있도록 정리한 실행 안내서입니다.

## 1. 현재 개발 환경

| 항목 | 값 |
|---|---|
| Java | 21 LTS |
| Spring Boot | 4.1.0 |
| Gradle | Wrapper 9.5.1 사용 |
| 빌드 | Gradle Groovy |
| 패키징 | Jar |
| 설정 파일 | YAML |
| 개발 DB | H2 in-memory |
| 운영 DB | MySQL 8.4 LTS |
| 캐시·임시 데이터 | Redis 7.4.x |
| ORM | Spring Data JPA |
| 마이그레이션 | Flyway |
| 인증 방향 | Spring Security OAuth2 Client + 자체 JWT |

패키지 루트는 `com.callmebaby`이며 현재 메인 클래스는 다음입니다.

```text
com.callmebaby.BackendApplication
```

모든 팀원은 Java 21과 Spring Boot 4.1.0을 사용합니다. Gradle은 저장소에 포함된 Wrapper를 사용합니다.

## 2. 프로젝트 열기

저장소 전체를 열어도 되지만, 백엔드를 실행할 때는 `Backend`의 Gradle 프로젝트를 IntelliJ에 연결해야 합니다.

1. `File` → `Open`
2. 다음 파일 선택

```text
C:\Users\SSAFY\IdeaProjects\S15P11B101\Backend\build.gradle
```

3. `Open as Project` 또는 Gradle 프로젝트로 가져오기를 선택합니다.
4. Gradle 동기화가 끝날 때까지 기다립니다.
5. JDK를 Java 21로 설정합니다.

루트 저장소와 `Backend`는 별도 Git 저장소가 아닙니다. `Backend` 안에 `.git`을 새로 만들지 않습니다. Git 루트는 다음 경로입니다.

```text
C:\Users\SSAFY\IdeaProjects\S15P11B101
```

## 3. 실행 방법

### IntelliJ에서 실행

`BackendApplication.java`의 실행 버튼을 누르거나 Spring Boot 실행 설정을 만듭니다.

```text
Main class: com.callmebaby.BackendApplication
Classpath module: callmebaby.main
JRE: Java 21
Working directory: ...\S15P11B101\Backend
```

`application.yaml`의 기본 프로파일이 `dev`이므로 별도 프로파일을 지정하지 않아도 개발 설정으로 실행됩니다.

### 터미널에서 실행

```powershell
cd C:\Users\SSAFY\IdeaProjects\S15P11B101\Backend
.\gradlew.bat bootRun
```

Gradle Wrapper를 사용하므로 별도의 Gradle 설치나 버전 설정이 필요하지 않습니다.

## 4. 실행 확인 주소

애플리케이션 기본 주소:

```text
http://localhost:8080
```

현재 Controller가 없으므로 `/`에서 404가 나오는 것은 정상입니다.

### Actuator 상태 확인

```text
http://localhost:8080/actuator/health
```

다음처럼 나오면 정상 실행입니다.

```json
{
  "status": "UP"
}
```

### H2 Console

개발 프로파일에서 H2 Console을 활성화해 두었습니다.

```text
http://localhost:8080/h2-console
```

접속 정보:

```text
JDBC URL: jdbc:h2:mem:callmebaby;MODE=MySQL;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE
User Name: sa
Password: 비워 둠
```

H2는 in-memory 데이터베이스이므로 애플리케이션을 재시작하면 데이터가 사라집니다. H2 Console이 Spring Security 로그인 화면으로 이동하면, 아직 H2 Console 접근을 허용하는 `SecurityConfig`를 만들지 않은 상태입니다.

### 기본 `/login` 화면

`spring-boot-starter-security`만 추가하고 인증 설정을 만들지 않은 초기 상태에서는 Spring Security가 기본 로그인 화면을 자동으로 제공합니다.

```text
http://localhost:8080/login
```

이 화면은 애플리케이션의 회원 로그인 기능이 아닙니다. 실행 콘솔의 `Using generated security password`는 개발용 임시 인증 정보입니다. 실제 회원 로그인은 OAuth 시작 API로 구현합니다.

```text
GET /api/auth/oauth/{provider}/authorize
provider: KAKAO | NAVER | GOOGLE
```

## 5. 개발 프로파일 설정

```text
src/main/resources
├─ application.yaml
├─ application-dev.yaml
└─ application-prod.yaml
```

### `application.yaml`

공통 애플리케이션 이름과 기본 프로파일을 관리합니다.

```yaml
spring:
  application:
    name: callmebaby

  profiles:
    default: dev
```

### `application-dev.yaml`

- H2 in-memory 사용
- JPA `create-drop` 사용
- Flyway 비활성화
- Redis 주소는 `localhost:6379`
- OAuth `state`와 일회용 `loginCode`를 Redis에 저장하므로 Redis 실행이 필요

개발 환경에서는 `infra/dev/compose.yml`의 `redis` 서비스를 실행합니다. 운영 환경에서는 `infra/backend/compose.yml`이 Redis를 함께 실행하고 백엔드가 `redis:6379`로 연결합니다.

### `application-prod.yaml`

- MySQL 사용
- JPA `validate` 사용
- Flyway 활성화
- DB 접속 정보는 환경 변수 사용

필요한 환경 변수:

```text
DB_HOST
DB_USERNAME
DB_PASSWORD
JWT_SECRET
KAKAO_CLIENT_ID
KAKAO_CLIENT_SECRET
NAVER_CLIENT_ID
NAVER_CLIENT_SECRET
GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET
FRONTEND_OAUTH_CALLBACK_URL
```

OAuth Client Secret, JWT secret, S3 secret, LiveKit secret을 YAML이나 Git에 직접 작성하지 않습니다.

Flyway 파일 [`V1__create_initial_tables.sql`](src/main/resources/db/migration/V1__create_initial_tables.sql)은 현재 연결된 DB 안에서 테이블만 생성합니다. `CREATE DATABASE`와 `USE`는 Flyway migration에 넣지 않으며, DB 생성은 Docker Compose 또는 운영 DB 관리 절차에서 수행합니다. 현재 운영 DB 이름은 `call_me_baby`입니다.

현재 데이터 계층은 `parents`, `social_accounts`, `refresh_tokens`, `children`, `interests`, `child_interests`, `call_rooms`, `diaries` 8개 테이블을 기준으로 합니다. `Parent`에는 email·password·`terms_agreed`를 저장하지 않으며, OAuth provider와 provider 사용자 ID는 `social_accounts`에서 관리합니다. 그림일기 응답은 `body`만 제공하며 AI 생성 전에는 `NULL`일 수 있고 최대 378자입니다.

## 6. 현재 패키지 방향

도메인별 패키지 아래에 Controller, DTO, Entity, Repository, Service를 분리합니다. 현재 구현되지 않은 계층도 패키지를 미리 구분해 두고, 해당 도메인의 코드만 추가합니다.

```text
src/main/java/com/callmebaby
├─ BackendApplication.java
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
├─ social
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

`social`, `parent`, `child`, `interest`, `callroom`, `diary`도 `auth`와 같은 하위 구조를 사용합니다. 전역 `controller`, `dto`, `entity`, `repository`, `service` 패키지는 만들지 않습니다.

## 7. API 구현 시 확인할 것

- 일반 API Prefix는 `/api`입니다.
- URL, HTTP method, request/response schema, status code는 OpenAPI를 기준으로 합니다.
- OpenAPI의 `operationId`는 코드의 메소드명과 연결합니다.
- 일반 성공 응답은 `{ success, data, error }` envelope을 사용합니다.
- `204 No Content` 응답에는 body를 반환하지 않습니다.
- `/actuator/health`는 일반 API envelope을 사용하지 않습니다.
- OAuth callback query에는 자체 Access Token을 넣지 않고 일회용 loginCode만 전달합니다.
- OAuth exchange 응답에는 Access Token과 `parentId`, `isNewAccount`를 JSON으로 반환하고, Refresh Token은 `refresh_token` HttpOnly Cookie로 설정합니다. `isNewAccount=true`이면 탈퇴한 provider identity가 기존 계정을 복구하지 않고 새 부모 계정으로 가입된 경우입니다.
- `OAUTH_FORCE_REAUTHENTICATION=false`이면 평소에는 provider 자동 로그인을 허용합니다. 회원탈퇴 직후에는 짧은 기간의 재인증 쿠키를 사용해 다음 OAuth 로그인에만 Google·Kakao의 `prompt=login`, Naver의 `auth_type=reauthenticate`를 추가합니다.
- OAuth 계정은 `provider + provider_user_id` 조합으로 조회하며 이메일로 자동 병합하지 않습니다. 서로 다른 provider 계정을 하나의 부모 계정으로 연결하거나 기존 부모 계정을 병합하는 기능은 제공하지 않습니다. 따라서 카카오·네이버·구글 계정은 각각 별도의 부모 계정으로 생성될 수 있으며, `(parent_id, provider)` unique 제약은 동일 provider의 중복 연결을 방어합니다.
- `DELETE /api/parents/me`는 부모 데이터를 삭제하지 않고 `account_status=false`로 비활성화하며, 모든 Refresh Token을 폐기하고 Cookie를 삭제합니다.
- 그림일기 응답은 `body`만 제공하며 최대 378자이고 AI 생성 전에는 `null`일 수 있습니다.
- 아이 생성 제한은 `app.child.max-count` 설정으로 관리하며 기본값은 부모당 최대 4명입니다. 아이 생성 서비스는 `ChildCreationPolicy`를 통해 제한을 검증합니다.
- `/api/auth/refresh`와 `/api/auth/logout`은 request body 없이 `refresh_token` Cookie를 사용합니다.
- Refresh Token 원문은 DB에 저장하지 않고 hash만 저장하며, 재발급 시 rotation합니다.
- Cookie를 자동 전송하는 refresh·logout 요청에는 CSRF 방어를 적용합니다.
- OAuth `state`와 일회용 loginCode는 Redis TTL 또는 보안 Cookie로 관리합니다.
- API 계약을 변경할 때는 `openapi.yaml`을 먼저 수정합니다.
- 공통 규칙이나 상태 전이를 변경하면 `API_REVIEW.md`도 수정합니다.

## 8. 작업 순서와 현재 상태

완료:

1. 공통 응답·전역 예외 처리·Spring 기반
2. OAuth2 Client, provider 사용자 매핑, `social_accounts`, 자체 JWT 인증
3. Refresh Token rotation·재사용 감지·로그아웃·CSRF
4. Flyway migration과 JPA Entity·Repository 동기화
5. 부모·아이·관심사 API와 인증·소유권·최대 4명 제한 테스트
6. Redis 기반 OAuth 임시 상태와 통화방 잠금·초대·게스트 세션
7. 통화방 REST API, LiveKit Token·Webhook, 부모·아이 2인 통합 테스트

다음 순서:

1. 프론트 부모·아이 LiveKit 실제 화면 연결
2. LiveKit Data Packet 공동 그림판과 Redis 캔버스 snapshot
3. S3 presigned URL과 최종 그림 확정
4. fetch 기반 SSE와 AI topic pipeline/Redis session 연결
5. AI 대화 제안과 그림일기 생성 연결
6. 전체 통합 테스트와 배포 검증

MVP에서는 별도의 통화 가능 아이 조회 API를 만들지 않는다. 일반 아이 목록에서 아이를 선택하고
통화방을 생성할 때 Service의 아이별 Redis lock으로 중복 통화를 방어한다.

처음부터 모든 API를 만들지 않고 공통 기반과 MVP 핵심 흐름을 우선 구현합니다.

## 9. 테스트와 커밋

```powershell
cd C:\Users\SSAFY\IdeaProjects\S15P11B101\Backend
.\gradlew.bat test
.\gradlew.bat build
```

Git 명령은 저장소 루트에서 실행합니다.

```powershell
cd C:\Users\SSAFY\IdeaProjects\S15P11B101
git status
git add Backend
git commit -m "feat: initialize backend project"
git push
```

다음 파일은 커밋하지 않습니다.

```text
.idea/
*.iml
.gradle/
build/
개인 비밀번호와 secret이 들어간 설정 파일
```
