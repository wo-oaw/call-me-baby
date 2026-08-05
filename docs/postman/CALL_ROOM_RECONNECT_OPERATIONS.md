# 통화방 재접속 운영 점검표

이 문서는 `feat/#395`의 통화방 재접속 API와 비정상 종료 보정 기능을 배포 환경에서 확인하기 위한 운영 문서입니다.

## 운영 환경변수

| 변수 | 기본값 | 의미 |
|---|---:|---|
| `CALL_ROOM_RECONNECTION_GRACE_EXPIRATION_SECONDS` | `45` | LiveKit 참가자 이탈 후 재접속을 기다리는 시간(초) |
| `CALL_ROOM_RECONNECTION_FINALIZER_INTERVAL_MILLIS` | `1000` | 재접속 유예 만료 방을 정리하는 주기(밀리초) |
| `CALL_ROOM_ORPHAN_RECONCILIATION_MIN_AGE_SECONDS` | `90` | Webhook 누락 방을 보정 대상으로 삼기 전 최소 경과 시간 |
| `CALL_ROOM_ORPHAN_RECONCILIATION_INTERVAL_MILLIS` | `30000` | 고아 통화방 보정 작업 주기(밀리초) |
| `LIVEKIT_API_URL` | 환경별 설정 | 백엔드 컨테이너가 LiveKit 참가자 목록을 조회하는 내부 HTTP 주소 |
| `LIVEKIT_URL` | 환경별 설정 | 브라우저가 접속하는 LiveKit WebSocket 주소 |

EC2 Docker 배포에서 `LIVEKIT_API_URL`은 보통 `http://host.docker.internal:7880`, `LIVEKIT_URL`은 `wss://dev.callmebaby.kro.kr`처럼 브라우저 접근 가능한 주소로 설정합니다. 두 주소를 혼동하지 않습니다.

## 부모 재접속 흐름

1. 부모가 최초 통화방 생성 응답의 `callRoomId`와 `childId`를 보관합니다.
2. 브라우저 종료·새로고침·재로그인 후 새 통화방을 만들기 전에 다음 API를 호출합니다.

```http
POST {{baseUrl}}/api/call-rooms/reconnect
Authorization: Bearer {{accessToken}}
Content-Type: application/json

{
  "childId": 2
}
```

3. `200`이면 응답의 `callRoomId`가 기존 방과 같은지 확인하고, 새 `livekitToken`으로 같은 LiveKit 방에 재접속합니다.
4. `404 RESOURCE_NOT_FOUND`이면 복구할 `WAITING/ACTIVE` 방이 만료된 것이므로 `POST /api/call-rooms`로 새 통화방을 생성합니다.
5. `409 CHILD_ALREADY_IN_CALL`이면 해당 아이의 다른 통화방이 실제로 사용 중인지 DB·Redis·LiveKit을 함께 확인합니다.

## 아이 재접속 흐름

아이는 최초 초대 링크로 `POST /api/call-invites/{inviteToken}/join`을 호출하고, 응답의 `guestSessionToken`을 세션 저장소에 보관합니다. 새로고침 또는 일시적인 네트워크 단절 후에는 초대 링크를 다시 생성하지 않고 다음 API로 토큰만 재발급합니다.

```http
POST {{baseUrl}}/api/call-invites/guest-session/livekit-token
X-Guest-Session-Token: <guestSessionToken>
```

재발급된 `livekitUrl`·`livekitToken`으로 동일한 LiveKit 방에 재접속합니다. 게스트 세션이 만료되거나 방이 `ENDED`이면 기존 링크로 복귀할 수 없으므로 새 초대 링크를 발급해야 합니다.

## Redis 점검

EC2에서 실제 `callRoomId`로 실행합니다.

```bash
docker exec callmebaby-redis redis-cli TTL call:reconnect:pending:<callRoomId>
docker exec callmebaby-redis redis-cli GET call:reconnect:pending:<callRoomId>
docker exec callmebaby-redis redis-cli SMEMBERS call:participants:<callRoomId>
docker exec callmebaby-redis redis-cli SISMEMBER call:reconnect:pending:index <callRoomId>
```

판정 기준:

- 한 명이 비정상 이탈한 직후에는 재접속 대기 키의 TTL이 `0`보다 커야 합니다.
- 유예 시간 안에 재접속하면 대기 키가 삭제되고 참가자 identity가 다시 기록됩니다.
- 양측 모두 이탈하고 유예가 만료되면 DB 상태가 `ENDED`가 되고 대기 키·참가자 Set·아이 통화 lock이 정리됩니다.
- Redis 대기 인덱스에 값이 남아도 개별 대기 키 TTL과 DB 상태를 우선 확인합니다.

## 로그 및 DB 점검

```bash
docker logs --since 10m callmebaby-backend 2>&1 \
  | grep -E 'LiveKit|webhook|reconnect|orphan|diary|ERROR'
```

```sql
SELECT id, child_id, room_status, started_at, ended_at
FROM call_rooms
WHERE id = <callRoomId>;
```

정상 종료 버튼을 누른 경우에는 유예를 기다리지 않고 즉시 `ENDED`가 되어야 합니다. 브라우저 종료·네트워크 단절인 경우에만 재접속 유예가 적용됩니다.

## 회귀 시나리오

| 시나리오 | 기대 결과 |
|---|---|
| 부모만 비정상 종료 후 유예 안에 `/reconnect` | 기존 `callRoomId` 재사용, `200` |
| 아이만 비정상 종료 후 기존 guest session으로 토큰 재발급 | 같은 방 재접속, `200` |
| 양측 비정상 종료 후 유예 만료 | `call_rooms.room_status = ENDED` |
| 정상 종료 버튼을 한쪽에서 클릭 | 양측 연결 종료, 방 `ENDED` |
| 만료된 방에 재접속 | `404` 또는 도메인별 만료 오류 |
| 다른 부모의 `callRoomId`로 부모 재접속 | 소유권 오류 또는 `404` |
| 중복 `participant_left`·지연 `room_finished` Webhook | 상태·그림일기 후속 처리가 중복되지 않음 |

Postman 자동 요청은 [`CallMeBaby-Call-Room-Reconnect.postman_collection.json`](./CallMeBaby-Call-Room-Reconnect.postman_collection.json)을 사용합니다.
