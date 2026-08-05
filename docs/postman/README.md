# CallMeBaby Postman 설정

## Collection 가져오기

아이·관심사 API를 바로 테스트하려면 다음 컬렉션을 가져옵니다.

1. Postman에서 `Import`를 선택합니다.
2. `docs/postman/CallMeBaby-Child-Interest.postman_collection.json`을 선택합니다.
3. `docs/postman/CallMeBaby-Local.postman_environment.json`도 Import합니다.
4. 우측 상단 Environment를 `CallMeBaby Local`로 선택합니다.
5. Environment의 `accessToken`, `csrfToken`을 입력하고 순서대로 요청합니다.

실제 배포 서버를 테스트할 때는 Environment의 `baseUrl`을 `https://dev.callmebaby.kro.kr`로 변경합니다. 통화방 테스트 순서는 [`CALL_ROOM_TEST.md`](./CALL_ROOM_TEST.md)를 참고합니다.

통화방 재접속을 Postman에서 바로 검증하려면 다음 컬렉션도 Import합니다.

1. `docs/postman/CallMeBaby-Call-Room-Reconnect.postman_collection.json`을 Import합니다.
2. 같은 `CallMeBaby Local` Environment를 선택합니다.
3. `accessToken`을 입력하고 `1. 준비`부터 순서대로 실행합니다.
4. `통화방 생성`은 `callRoomId`, `inviteToken`, 부모 LiveKit 토큰을 자동 저장합니다.
5. 부모가 비정상 종료한 상황은 `부모 재접속 - 기존 방 복구`로 기존 방이 재사용되는지 확인합니다.
6. 아이는 `아이 초대 링크 참여` 후 발급된 `guestSessionToken`으로 `아이 게스트 LiveKit 토큰 재발급`을 실행합니다.

재접속 유예·Redis·LiveKit Webhook의 운영 점검 명령은 [`CALL_ROOM_RECONNECT_OPERATIONS.md`](./CALL_ROOM_RECONNECT_OPERATIONS.md)에 정리되어 있습니다.

전체 API 계약에서 Collection을 생성하려면 `docs/api/openapi.yaml`을 Import하면 됩니다. 새로 생성된 요청은 기존 `CallMeBaby` Collection으로 이동할 수 있습니다.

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

CSRF 토큰은 `GET {{baseUrl}}/api/auth/csrf`로 발급받을 수 있습니다. 응답의 `data.token`을 `csrfToken`에 저장하고 Postman Cookie Jar의 `XSRF-TOKEN` Cookie도 유지합니다.

## 아이·관심사 API 테스트 순서

1. `아이 생성`을 실행해 `childId`를 저장합니다. 이미 아이가 있으면 Environment의 `childId`를 직접 입력해도 됩니다.
2. `기본 관심사 조회`를 실행해 `interestId`를 저장합니다.
3. `아이 관심사 전체 변경`으로 아이에게 기본 관심사를 연결합니다.
4. `아이 관심사 조회`로 연결 결과를 확인합니다.
5. AI Worker 또는 테스트 데이터로 `source=AI`, `status=PENDING` 관계가 있어야 `AI 발견 관심사 조회`와 승인·거절 요청을 실행할 수 있습니다.
6. 승인과 거절은 같은 `PENDING` suggestion에 중복 실행하지 않습니다. 승인 후에는 `ACTIVE`, 거절 후에는 `REJECTED`가 되어 재처리할 수 없습니다.

아이 변경 API에는 `X-XSRF-TOKEN: {{csrfToken}}` 헤더가 필요합니다. Postman에서 CSRF Cookie를 먼저 발급받지 않았다면 해당 값과 Cookie Jar를 준비해야 합니다.

## 현재 바로 테스트 가능한 API

| API | Method | URL | 설명 |
|---|---:|---|---|
| Health | GET | `{{baseUrl}}/actuator/health` | 서버 상태 확인 |
| OAuth 로그인 시작 | GET | `{{baseUrl}}/api/auth/oauth/{provider}/authorize` | provider 로그인 화면으로 redirect |
| OAuth 로그인 완료 | POST | `{{baseUrl}}/api/auth/oauth/exchange` | callback의 일회용 loginCode를 Access/Refresh Token으로 교환 |
| CSRF 토큰 발급 | GET | `{{baseUrl}}/api/auth/csrf` | `XSRF-TOKEN` Cookie와 요청 헤더 이름 확인 |
| Refresh Token 재발급 | POST | `{{baseUrl}}/api/auth/refresh` | Cookie의 Refresh Token 회전 및 Access Token 재발급 |
| 로그아웃 | POST | `{{baseUrl}}/api/auth/logout` | 현재 Refresh Token 폐기 및 Cookie 삭제 |
| 부모 내 정보 조회 | GET | `{{baseUrl}}/api/parents/me` | 이름·계정 상태·OAuth provider 조회 |
| 부모 내 정보 수정 | PATCH | `{{baseUrl}}/api/parents/me` | 부모 이름 수정 및 OAuth provider 확인 |
| 아이 목록 조회 | GET | `{{baseUrl}}/api/children` | 로그인한 부모의 아이 목록 |
| 아이 생성 | POST | `{{baseUrl}}/api/children` | 부모별 최대 4명 |
| 아이 상세 조회 | GET | `{{baseUrl}}/api/children/{{childId}}` | 소유권 검증 포함 |
| 아이 수정 | PATCH | `{{baseUrl}}/api/children/{{childId}}` | 소유권 검증 포함 |
| 아이 삭제 | DELETE | `{{baseUrl}}/api/children/{{childId}}` | 소유권 검증 포함 |
| 기본 관심사 조회 | GET | `{{baseUrl}}/api/interests?default=true&active=true` | 활성 기본 관심사 |
| 아이 관심사 조회 | GET | `{{baseUrl}}/api/children/{{childId}}/interests` | 아이별 연결 관계 |
| 아이 관심사 전체 변경 | PUT | `{{baseUrl}}/api/children/{{childId}}/interests` | `interestIds` 전체 교체 |
| AI 발견 관심사 조회 | GET | `{{baseUrl}}/api/children/{{childId}}/interest-suggestions` | AI 출처 관심사 |
| AI 관심사 승인·거절 | PATCH | `{{baseUrl}}/api/children/{{childId}}/interest-suggestions/{{suggestionId}}` | `PENDING`만 처리 |
| 통화방 생성 | POST | `{{baseUrl}}/api/call-rooms` | Bearer access token으로 생성; CSRF 헤더 불필요 |
| 통화방 조회 | GET | `{{baseUrl}}/api/call-rooms/{{callRoomId}}` | 부모 소유권 확인 |
| 아이 초대 링크 확인 | GET | `{{baseUrl}}/api/call-invites/{{inviteToken}}` | 초대 토큰 검증 |
| 아이 통화방 참여 | POST | `{{baseUrl}}/api/call-invites/{{inviteToken}}/join` | 아이 LiveKit Token 발급 |
| 부모 LiveKit Token 재발급 | POST | `{{baseUrl}}/api/call-rooms/{{callRoomId}}/livekit-token` | Bearer access token으로 재발급; CSRF 헤더 불필요 |
| 통화방 종료 | POST | `{{baseUrl}}/api/call-rooms/{{callRoomId}}/end` | Bearer access token으로 종료; CSRF 헤더 불필요 |
| 통화방 취소 | POST | `{{baseUrl}}/api/call-rooms/{{callRoomId}}/cancel` | Bearer access token으로 취소; CSRF 헤더 불필요 |

다음 API는 현재 백엔드가 구현되지 않은 미래 기능입니다.

- `GET {{baseUrl}}/api/children/{{childId}}/drawing-topics`

통화방 테스트에서는 먼저 `GET {{baseUrl}}/api/children`으로 `childId`를 확인한 뒤
`POST {{baseUrl}}/api/call-rooms`를 호출합니다. MVP에서는 통화 가능한 아이를 별도로 조회하지 않으며,
통화방 생성 시 아이별 Redis lock이 중복 통화를 최종 방어합니다.

## Refresh Token 테스트 주의사항

- Postman Cookie Jar에 `refresh_token` Cookie가 있어야 합니다.
- `/refresh`와 `/logout`은 CSRF 보호 대상이므로 `X-XSRF-TOKEN: {{csrfToken}}` 헤더가 필요합니다.
- 통화방 API는 Bearer access token 기반이므로 CSRF 예외입니다. LiveKit Webhook도 서버 서명 검증을 사용하므로 CSRF 예외입니다.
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
