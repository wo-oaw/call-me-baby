# 협업 및 개발 컨벤션

CallMeBaby 저장소의 브랜치, 커밋, Merge Request, 코드 작성 기준을 정리한 문서입니다.
프로젝트 설계와 API의 기준은 [README.md](./README.md), API 계약은
[docs/api/openapi.yaml](./docs/api/openapi.yaml)을 우선해서 확인합니다.

## 1. 브랜치 전략

현재 기본 브랜치는 `main`과 `develop`입니다.

| 브랜치 | 용도 |
|---|---|
| `main` | 배포 가능한 안정 버전 |
| `develop` | 기능을 통합하는 개발 브랜치 |
| `feature/<scope>-<summary>` | 새로운 기능 |
| `fix/<scope>-<summary>` | 버그 수정 |
| `refactor/<scope>-<summary>` | 동작 변경 없는 구조 개선 |
| `docs/<summary>` | 문서 수정 |
| `chore/<summary>` | 설정, 의존성, 빌드 등 유지보수 |

작업 브랜치는 `develop`에서 생성하고, 일반 작업은 `develop`을 대상으로 MR을 엽니다.
`main`과 `develop`에 직접 push하지 않습니다.

예시:

```text
feature/be-auth-oauth
fix/be-call-room-lock
docs/update-contributing-guide
```

## 2. 커밋 컨벤션

커밋 메시지는 다음 형식을 사용합니다.

```text
<type>(<scope>): <summary>
```

| Type | 의미 |
|---|---|
| `feat` | 기능 추가 |
| `fix` | 버그 수정 |
| `refactor` | 리팩터링 |
| `docs` | 문서 수정 |
| `test` | 테스트 추가 또는 수정 |
| `chore` | 설정·의존성·빌드 작업 |
| `build` | 빌드 시스템 변경 |
| `ci` | CI/CD 변경 |
| `perf` | 성능 개선 |
| `style` | 포맷·import 등 동작에 영향 없는 수정 |

예시:

```text
feat(auth): add OAuth login flow
fix(call-room): release child lock when call ends
docs: update backend setup guide
chore: update Gradle wrapper
```

- 한 커밋에는 하나의 논리적인 변경만 담습니다.
- 제목은 짧고 명령형으로 작성하며, 제목 끝에 마침표를 붙이지 않습니다.
- `WIP`, 개인 메모, 비밀번호·토큰·키 등 보안 정보는 커밋하지 않습니다.
- 기능 변경 커밋에는 가능한 한 테스트를 함께 추가합니다.

## 3. Merge Request 컨벤션

### 제목

커밋과 같은 형식을 사용합니다. 필요하면 작업 영역을 scope로 표시합니다.

```text
feat(auth): add JWT login flow
fix(child): prevent duplicate call participation
```

### 본문

MR에는 다음 내용을 포함합니다.

1. 변경 목적과 배경
2. 주요 변경 사항
3. 테스트 방법과 결과
4. API·DB·환경 설정 변경 여부
5. 관련 이슈 또는 작업 번호
6. 화면/API 응답 변경이 있으면 스크린샷 또는 호출 예시

일반 기능 MR의 대상 브랜치는 `develop`, 배포·릴리스 MR의 대상 브랜치는 `main`입니다.
작성자는 변경 파일과 테스트 결과를 먼저 확인한 뒤 리뷰를 요청합니다.

리뷰어는 다음을 확인합니다.

- 요구사항과 API 계약을 만족하는가
- 예외, 인증·인가, 중복 요청을 처리하는가
- 데이터 정합성과 트랜잭션 범위가 적절한가
- 테스트가 충분하고 기존 기능을 깨뜨리지 않는가
- 로그에 개인정보·토큰·비밀번호가 노출되지 않는가
- 문서와 OpenAPI 계약이 실제 구현과 일치하는가

기본적으로 리뷰 승인 후 merge하며, 인증·인가, DB 스키마, API 계약처럼 영향 범위가 큰 변경은 담당 영역의 추가 리뷰를 받습니다.

## 4. Java 및 Spring 코드 컨벤션

### 이름과 패키지

- 클래스·enum: `PascalCase`
- 메서드·변수: `camelCase`
- 상수: `UPPER_SNAKE_CASE`
- 패키지: 모두 소문자
- Boolean 필드: `isActive`처럼 의미가 드러나는 이름 사용
- 약어는 팀에서 합의한 경우가 아니면 풀어 씁니다.

도메인별 패키지를 우선하고, 각 도메인 안에서 계층을 분리합니다.

```text
com.callmebaby
├─ common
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

각 도메인은 동일하게 `controller`, `dto`, `entity`, `repository`, `service` 하위 패키지를 사용한다. 전역 계층 패키지에 도메인 코드를 섞지 않는다.

### 계층별 책임

- `Controller`: HTTP 요청·응답, 인증 주체, 입력 검증과 DTO 변환
- `Service`: 업무 규칙, 트랜잭션, 여러 컴포넌트의 조합
- `Repository`: 저장소 접근
- `Entity`: 영속 상태와 도메인 규칙
- `DTO`: API 입출력 전용 데이터

Entity를 Controller 응답으로 직접 노출하지 않습니다. 요청 검증은 `@Valid`와 DTO에서 처리하고,
비즈니스 예외는 공통 예외 처리 계층에서 일관된 응답으로 변환합니다.

JPA Entity에는 무분별한 `@Data` 사용을 피하고, 필요한 접근자만 제공합니다.
Entity 생성자는 외부에서 임의로 호출하지 못하도록 제한하며, 연관관계와 양방향 탐색은 꼭 필요한 경우에만 사용합니다.

### API

- 일반 API Prefix는 `/api`입니다.
- URL은 명사와 복수형 리소스를 사용합니다. 예: `/api/children`
- 조회는 `GET`, 생성은 `POST`, 전체 변경은 `PUT`, 부분 변경은 `PATCH`, 삭제는 `DELETE`를 사용합니다.
- HTTP 상태 코드와 [OpenAPI 계약](./docs/api/openapi.yaml)을 실제 응답과 일치시킵니다.
- 일반 성공 응답은 `{ "success": true, "data": ..., "error": null }` 형식을 사용합니다.
- 일반 오류 응답은 `{ "success": false, "data": null, "error": ... }` 형식을 사용합니다.
- `204 No Content` 응답에는 body를 넣지 않습니다.
- API를 추가·변경하면 OpenAPI와 관련 문서를 함께 수정합니다.

### 데이터와 보안

- 개발 환경은 H2, 운영 환경은 MySQL을 사용합니다.
- 운영 DB 스키마 변경은 Flyway migration으로 관리합니다.
- 운영 환경에서 `ddl-auto`로 스키마를 변경하지 않습니다.
- Access Token, 비밀번호, API Secret, DB 비밀번호를 저장소에 올리지 않습니다.
- OAuth provider Client ID·Secret과 callback 설정은 환경 변수로 관리합니다.
- OAuth provider 사용자 식별은 이메일이 아니라 `provider + provider_user_id`를 사용합니다.
- 서로 다른 OAuth provider 계정의 자동 병합·연결은 지원하지 않습니다. 동일 부모 계정의 동일 provider 중복 연결은 `(parent_id, provider)` unique 제약으로 방지합니다.
- `Parent`에는 email·password·`terms_agreed`를 저장하지 않습니다. 신규 OAuth 가입의 서비스 약관 동의는 exchange 단계에서 확인합니다.
- 그림일기 `title`은 최대 100자이며 AI 생성 전에는 `NULL`일 수 있습니다. `body`도 생성 전에는 `NULL`일 수 있습니다.
- 이미지 원본은 DB에 저장하지 않고 S3 Object Key를 사용합니다.
- Redis 데이터는 용도별 Key Prefix와 TTL을 명확히 정합니다.
- 시간은 UTC 기준으로 저장하고 API 직렬화 형식을 문서와 맞춥니다.

## 5. 테스트와 로컬 검증

Backend 변경 후 다음 명령을 실행합니다.

```powershell
cd C:\Users\SSAFY\IdeaProjects\S15P11B101\Backend
.\gradlew.bat test
.\gradlew.bat build
```

API 변경 시에는 OpenAPI 계약, 성공·실패 응답, 인증이 필요한 요청, 중복·경계 상황을 함께 확인합니다.

## 6. 커밋하지 않는 파일

다음 파일은 개인 환경 또는 빌드 산출물이므로 커밋하지 않습니다.

```text
.idea/
*.iml
.gradle/
build/
개인 환경 변수 파일과 Secret 파일
```

팀 공통 설정이 필요한 경우에는 실제 Secret 대신 예시 파일과 설정 방법을 문서에 추가합니다.
