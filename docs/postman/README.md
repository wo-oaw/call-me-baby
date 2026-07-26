# CallMeBaby Postman 설정

## Collection 생성

Postman에서 다음 순서로 `CallMeBaby` Collection을 생성합니다.

1. `Import`를 선택합니다.
2. 프로젝트의 `docs/api/openapi.yaml` 파일을 선택합니다.
3. OpenAPI를 Collection으로 가져옵니다.
4. 생성된 Collection 이름을 `CallMeBaby`로 변경하거나, 요청들을 기존 `CallMeBaby` Collection으로 이동합니다.
5. `docs/postman/CallMeBaby-Local.postman_environment.json`도 Import합니다.
6. 우측 상단 Environment를 `CallMeBaby Local`로 선택합니다.

`openapi.yaml`에는 현재 구현 API와 앞으로 구현할 API의 계약이 모두 들어 있으며, 현재 기본 서버 주소는 `http://localhost:8080`으로 설정되어 있습니다. 새 API가 추가되면 OpenAPI를 다시 Import해 Collection을 갱신합니다.

OpenAPI에 정의된 향후 API는 현재 서버에서 아직 구현되지 않았으므로, Import 후 요청은 준비되지만 실제 실행 결과는 `401` 또는 `404`일 수 있습니다.

## Local 실행

```powershell
cd Backend
$env:SPRING_PROFILES_ACTIVE = "dev"
$env:JAVA_HOME = "C:\Users\SSAFY\.jdks\corretto-21.0.11"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
.\gradlew.bat bootRun
```

기본 API 주소는 `http://localhost:8080`입니다. EC2나 개발 서버를 테스트할 때는 Environment의 `baseUrl`만 변경합니다.

OAuth 로그인 테스트 전에는 Redis가 실행 중이어야 합니다. 개발 인프라를 사용하는 경우 다음 명령으로 Redis를 함께 실행합니다.

```powershell
docker compose --env-file infra/dev/.env -f infra/dev/compose.yml up -d redis
```

Health API는 `/api` 공통 prefix가 없어서 `http://localhost:8080/actuator/health`로 생성됩니다.

LiveKit 테스트 토큰 요청은 OpenAPI Import 후 `CallMeBaby > livekit > test-token`에서 확인할 수 있습니다. `dev` 프로필에서만 동작하며 LiveKit 설정이 필요합니다.

## 현재 바로 테스트 가능한 API

| API | Method | URL | 설명 |
|---|---:|---|---|
| Health | GET | `{{baseUrl}}/actuator/health` | 서버 상태 확인 |
| OAuth 로그인 시작 | GET | `{{baseUrl}}/api/auth/oauth/{provider}/authorize` | provider 로그인 화면으로 redirect |
| OAuth 로그인 완료 | POST | `{{baseUrl}}/api/auth/oauth/exchange` | callback의 일회용 loginCode를 Access/Refresh Token으로 교환 |
| LiveKit 테스트 토큰 | GET | `{{baseUrl}}/api/livekit/test-token?roomName={{roomName}}&identity={{identity}}` | dev 프로필에서 LiveKit 토큰 발급 |
| Refresh Token 재발급 | POST | `{{baseUrl}}/api/auth/refresh` | Cookie의 Refresh Token 회전 및 Access Token 재발급 |
| 로그아웃 | POST | `{{baseUrl}}/api/auth/logout` | 현재 Refresh Token 폐기 및 Cookie 삭제 |

## Refresh Token 테스트 주의사항

- Postman Cookie Jar에 `refresh_token` Cookie가 있어야 합니다.
- `/refresh`와 `/logout`은 CSRF 보호 대상이므로 `X-XSRF-TOKEN: {{csrfToken}}` 헤더가 필요합니다.
- OAuth 최초 로그인은 브라우저에서 authorize 요청을 시작한 뒤, provider callback이 프론트 callback URL로 전달한 `loginCode`를 exchange 요청 body에 넣어 테스트합니다.
- 신규 회원은 `termsAgreed: true`를 보내야 `parents`와 `social_accounts`가 생성됩니다. 기존 회원 로그인에는 약관 값이 필요하지 않습니다.
- Refresh 성공 시 기존 Cookie가 새 토큰으로 교체됩니다. 기존 토큰을 다시 보내면 `401 REFRESH_TOKEN_REUSED`가 반환되어야 합니다.

## 자동 검증

```powershell
cd Backend
.\gradlew.bat test `
  --tests "com.callmebaby.auth.service.RefreshTokenServiceTest" `
  --tests "com.callmebaby.auth.controller.RefreshTokenControllerTest"
```
