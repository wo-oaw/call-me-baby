# 통화방·LiveKit Postman 테스트

실제 배포 서버에서 부모 access token으로 통화방 API와 LiveKit 토큰 발급 흐름을 확인하는 절차입니다.

## Environment

```text
baseUrl = https://dev.callmebaby.kro.kr
accessToken = 로그인 후 발급받은 access token
csrfToken =
childId =
callRoomId =
inviteToken =
parentLivekitUrl =
parentLivekitToken =
childLivekitUrl =
childLivekitToken =
```

`accessToken` 값에는 `Bearer` 접두사를 넣지 않습니다. Postman Authorization 탭에서 Bearer Token을 선택하고 `{{accessToken}}`을 사용합니다.

## 1. 서버와 인증 확인

```http
GET {{baseUrl}}/actuator/health
GET {{baseUrl}}/api/parents/me
Authorization: Bearer {{accessToken}}
```

두 요청이 각각 `UP`, `200`이면 배포 서버와 부모 access token이 정상입니다.

## 2. CSRF 토큰 준비

통화방 API와 LiveKit Webhook은 Bearer 또는 서버 서명 인증을 사용하므로 CSRF 헤더가 필요하지 않습니다. 다만 refresh/logout 및 다른 CookieCsrfTokenRepository 보호 API를 테스트할 때는 다음 요청을 사용할 수 있습니다.

```http
GET {{baseUrl}}/api/auth/csrf
```

응답의 `data.token`을 `csrfToken`에 저장하고, Postman Cookie Jar의 `XSRF-TOKEN` Cookie도 보관합니다.

보호된 Cookie 요청에는 다음 헤더를 함께 보냅니다.

```http
X-XSRF-TOKEN: {{csrfToken}}
```

## 3. 아이 확인

```http
GET {{baseUrl}}/api/children
Authorization: Bearer {{accessToken}}
```

본인이 소유한 아이의 `id`를 `childId`에 저장합니다.

## 4. 통화방 생성

```http
POST {{baseUrl}}/api/call-rooms
Authorization: Bearer {{accessToken}}
Content-Type: application/json
```

```json
{
  "childId": {{childId}}
}
```

응답에서 `callRoomId`, `inviteToken`, `livekitUrl`, `livekitToken`을 각각 저장합니다. 생성 직후 방 상태는 `WAITING`이어야 합니다.

## 5. 비정상 종료 후 부모 통화방 재접속

부모 브라우저가 닫혔거나 로그인 세션이 새로 복구된 뒤에는 새 통화방을 만들기 전에 같은 아이의 기존 방을 복구합니다.

```http
POST {{baseUrl}}/api/call-rooms/reconnect
Authorization: Bearer {{accessToken}}
Content-Type: application/json
```

```json
{
  "childId": {{childId}}
}
```

성공하면 새 `callRoomId`가 아니라 기존 `callRoomId`와 새 부모 `livekitToken`이 반환됩니다. 기존 방이 없으면
`404 RESOURCE_NOT_FOUND`이므로 그때 `POST /api/call-rooms`로 새 방을 생성합니다. 이 API는 Redis의 stale 아이
참가 기록과 실제 LiveKit 참가자 목록을 대조해, 아이가 실제로 나간 상태라면 같은 방 재입장을 허용합니다.

## 6. 초대 링크 실패 시 통화방 재생성

프론트에서 초대 주소가 만료되었거나 통화방 생성·접속이 실패한 경우, 최초 생성 응답의 `callRoomId`로 새 통화방을 요청합니다.

```http
POST {{baseUrl}}/api/call-rooms/{{callRoomId}}/retry
Authorization: Bearer {{accessToken}}
```

성공하면 기존 생성 API와 같은 형식의 새 `callRoomId`, `inviteToken`, `inviteUrl`, `livekitUrl`, `livekitToken`을 반환합니다. 프론트는 기존 주소 대신 새 `inviteUrl`을 사용해야 합니다.

- 이전 방이 `WAITING`, `CANCELLED`, `FAILED`이면 재생성할 수 있습니다.
- 이전 방이 `ACTIVE`이거나 같은 아이의 다른 통화방이 진행 중이면 `409 CHILD_ALREADY_IN_CALL`을 반환합니다.
- 재생성은 기존 초대 토큰을 재사용하지 않습니다.

## 7. 아이 초대 링크 참여

```http
GET {{baseUrl}}/api/call-invites/{{inviteToken}}
POST {{baseUrl}}/api/call-invites/{{inviteToken}}/join
```

두 요청은 초대 토큰 기반 공개 API이므로 access token과 CSRF 헤더가 필요하지 않습니다. 참여 응답의 `livekitUrl`, `livekitToken`을 아이용 변수에 저장합니다.

부모가 먼저 LiveKit에 연결되어도 통화방 상태는 `WAITING`이어야 합니다. 아이가 처음
`join`하면 `ACTIVE`로 전환됩니다. 같은 `inviteToken`으로 두 번째 `POST /api/call-invites/{{inviteToken}}/join`을
호출하면 `409 Conflict`와 `CHILD_ALREADY_IN_CALL`이 반환되어야 합니다. 이때 두 번째 LiveKit
토큰은 발급되지 않고, 먼저 참여한 아이의 연결도 유지되어야 합니다.

## 8. 실제 LiveKit 연결

부모와 아이 클라이언트가 각각 자신의 `livekitUrl`과 `livekitToken`으로 LiveKit에 연결합니다.

- 두 참가자는 같은 방에 연결됩니다.
- 부모와 아이의 LiveKit token 및 identity는 서로 달라야 합니다.
- `livekitUrl`은 `wss://`로 시작하는 브라우저 접근 가능 주소여야 합니다.
- `ws://localhost:7880`이 응답되면 배포 환경변수 설정이 잘못된 것입니다.

Postman은 토큰 발급과 API 검증에 사용하고, 실제 영상·음성 송수신은 프론트 LiveKit SDK 또는 테스트 페이지에서 확인합니다.

## 9. 새로고침·네트워크 재접속 회귀 확인

통화 중 부모 또는 아이 브라우저를 새로고침하거나 네트워크를 잠시 끊었다가 복구해 다음 순서로 확인합니다.

1. 부모와 아이가 모두 입장한 뒤 `GET {{baseUrl}}/api/call-rooms/{{callRoomId}}`에서 `ACTIVE`인지 확인합니다.
2. 한쪽을 새로고침합니다. 프론트는 부모라면 `POST /api/call-rooms/{{callRoomId}}/livekit-token`, 아이면 `POST /api/call-invites/guest-session/livekit-token`으로 토큰을 재발급한 뒤 같은 `livekitUrl`과 방으로 재접속해야 합니다.
3. 재접속 유예 안에 복귀하면 방은 계속 `ACTIVE`이고, 그림일기 생성·종료 이벤트가 실행되지 않아야 합니다.
4. 양쪽을 모두 닫고 유예 시간 동안 재접속하지 않으면 방이 `ENDED`로 확정되고, 그 이후에는 새 LiveKit 토큰을 발급할 수 없어야 합니다.

중복·순서가 뒤섞인 Webhook도 확인합니다. 같은 `participant_left`를 두 번 보내거나 `room_finished` 뒤에 `participant_joined`를 보내도 유예 안에 복귀한 경우 방이 종료되면 안 됩니다. 이미 `ENDED`인 방에 늦게 도착한 `participant_joined`가 방을 되살려서도 안 됩니다.

## 10. Redis와 로그 확인

EC2에서 통화방 ID를 실제 숫자로 바꿔 실행합니다.

```bash
docker exec callmebaby-redis redis-cli TTL call:reconnect:pending:<callRoomId>
docker exec callmebaby-redis redis-cli GET call:reconnect:pending:<callRoomId>
docker exec callmebaby-redis redis-cli SMEMBERS call:participants:<callRoomId>
docker exec callmebaby-redis redis-cli SISMEMBER call:reconnect:pending:index <callRoomId>
docker logs --since 10m callmebaby-backend 2>&1 | grep -E 'LiveKit|webhook|reconnect|diary|ERROR'
```

- 재접속 유예 중에는 `call:reconnect:pending:<callRoomId>`의 TTL이 0보다 큰 값이어야 합니다.
- 재접속에 성공하면 해당 키가 없어지고 참가자 identity가 `call:participants:<callRoomId>`에 다시 기록됩니다.
- 유예 만료 후에는 방 상태가 `ENDED`, 대기 키와 참가자 Set이 정리되어야 합니다.
- `call:reconnect:pending:index`에 방 ID가 남아 있어도 개별 대기 키가 이미 만료된 경우가 있으므로, 최종 판단은 개별 키 TTL과 DB 상태를 함께 확인합니다.

## 11. 상태 확인과 종료

```http
GET {{baseUrl}}/api/call-rooms/{{callRoomId}}
Authorization: Bearer {{accessToken}}
```

아이 참여 후 상태가 `ACTIVE`인지 확인합니다.

부모가 직접 종료할 때:

```http
POST {{baseUrl}}/api/call-rooms/{{callRoomId}}/end
Authorization: Bearer {{accessToken}}
```

정상 종료 후 상태는 `ENDED`입니다. 두 클라이언트가 연결을 끊은 뒤 LiveKit의 `room_finished` Webhook이 전달되어도 `ENDED`로 동기화되어야 합니다.

## 12. 최종 그림과 그림일기 조회 연동 확인

최종 그림 확정 응답의 `diaryId`를 저장한 뒤 보호자 그림일기 목록·상세 조회를 확인합니다.

```http
GET {{baseUrl}}/api/diaries?childId={{childId}}&page=0&size=20
Authorization: Bearer {{accessToken}}
```

목록의 해당 항목에서 다음 값을 확인합니다.

- `callRoomId`가 방금 종료한 통화방 ID와 같은지
- `childId`와 `childName`이 선택한 아이와 같은지
- `drawingUrl`이 비어 있지 않은지
- `callStartedAt`, `callEndedAt`, `callDurationSeconds`가 포함되는지

상세 조회:

```http
GET {{baseUrl}}/api/diaries/{{diaryId}}
Authorization: Bearer {{accessToken}}
```

상세 응답에는 목록 필드와 함께 부모 메모 `memoContent`가 포함됩니다. 다른 부모의 `childId` 또는 `diaryId`를 사용하면 `404 RESOURCE_NOT_FOUND`가 반환되어야 합니다.

## 13. 1분 미만 통화의 그림 저장 차단 확인

통화방을 만든 뒤 60초가 지나기 전에 최종 그림 저장 흐름을 호출합니다. 프론트가 통화 종료 전에 업로드 URL을 요청하는 경우도 포함합니다.

- 통화 중이거나 종료된 방에 `POST /api/call-rooms/{{callRoomId}}/drawing/upload-url`을 호출하면 `400 CALL_TOO_SHORT`가 반환되어야 합니다. 이 단계에서 S3 업로드 URL이 발급되지 않아야 합니다.
- 이미 업로드 URL을 확보했더라도 `PUT /api/call-rooms/{{callRoomId}}/drawing`은 서버 통화 시간 검증을 다시 수행하고 `400 CALL_TOO_SHORT`를 반환해야 합니다.
- 이 경우 응답의 `data`는 `null`이며, 해당 통화방의 그림일기 목록·상세 조회에 새 `Diary`가 나타나지 않아야 합니다.
- 60초 이상 통화에서는 기존처럼 업로드 URL 발급, 최종 그림 확정, 비동기 그림일기 생성이 모두 성공해야 합니다.

## 실패 시 확인

- `401`: access token 만료·오류 또는 LiveKit Webhook 서명 불일치
- `403`: 통화방 API가 아닌 Cookie 보호 API에서 CSRF 헤더·Cookie 누락
- `409`: 같은 아이가 이미 다른 통화방에 참여 중
- LiveKit 연결 실패: `LIVEKIT_URL`, WSS 프록시, TCP 7881, UDP 7882와 API key/secret 일치 여부 확인
