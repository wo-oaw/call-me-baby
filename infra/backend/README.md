# Backend 운영 배포 설정

## 통화방 초대 URL

통화방 생성 응답의 `inviteUrl`은 백엔드 컨테이너에 주입된
`CALL_ROOM_INVITE_BASE_URL`을 기준으로 생성됩니다.

EC2의 `infra/backend/.env`에 프론트엔드의 초대 경로를 설정합니다.

```env
CALL_ROOM_INVITE_BASE_URL=https://www.callmebaby.kro.kr/call/invites
```

새로고침 재접속을 위한 통화방 종료 유예 시간은
`CALL_ROOM_RECONNECTION_GRACE_EXPIRATION_SECONDS`로 설정합니다(기본값 45초).
LiveKit 참가자가 일시적으로 모두 나가면 이 시간 동안 Redis에 종료 대기 상태를
보관하고, 재접속이 없을 때만 백엔드 스케줄러가 통화방을 종료합니다.

`infra/backend/compose.yml`은 이 값을 백엔드 컨테이너의 환경변수로 전달합니다.

재접속 회귀를 운영에서 확인할 때는 다음 Redis 키를 사용합니다.

```bash
docker exec callmebaby-redis redis-cli TTL call:reconnect:pending:<callRoomId>
docker exec callmebaby-redis redis-cli SMEMBERS call:participants:<callRoomId>
docker exec callmebaby-redis redis-cli GET call:reconnect:pending:<callRoomId>
docker logs --since 10m callmebaby-backend 2>&1 | grep -E 'webhook|reconnect|ERROR'
```

`participant_left` 또는 `room_finished` 직후에는 개별 대기 키의 TTL이 남아 있어야 하며,
그 안에 `participant_joined`가 수신되면 대기 키가 취소됩니다. 유예가 만료된 경우에만
DB 통화방이 `ENDED`가 되고 참가자 Set과 아이별 통화 lock이 정리됩니다. 상세 시나리오는
[`docs/postman/CALL_ROOM_TEST.md`](../../docs/postman/CALL_ROOM_TEST.md)를 참고합니다.
값이 없으면 Compose가 실행되지 않도록 필수값으로 처리되어 있습니다.

## LiveKit webhook 누락 방어

브라우저 종료나 네트워크 단절로 LiveKit webhook이 누락되면 DB의 `ACTIVE` 상태가
남을 수 있습니다. 백엔드는 `CALL_ROOM_ORPHAN_RECONCILIATION_INTERVAL_MILLIS` 주기로
오래된 `ACTIVE` 방의 실제 LiveKit 참가자를 조회합니다. 참가자가 없는 방에 대해서만
기존 재접속 유예를 시작하고, 유예가 끝난 뒤 `ENDED`로 변경합니다. LiveKit 조회가
실패하거나 참가자가 남아 있으면 방을 정리하지 않으므로 정상 통화가 강제로 종료되지 않습니다.

기본값은 활성화 후 90초가 지난 방을 30초마다 확인하는 것입니다.

```env
CALL_ROOM_ORPHAN_RECONCILIATION_MIN_AGE_SECONDS=90
CALL_ROOM_ORPHAN_RECONCILIATION_INTERVAL_MILLIS=30000
```

## 설정 변경 후 반영

환경변수 변경은 실행 중인 컨테이너에 자동으로 반영되지 않습니다.
설정 파일이 있는 디렉터리에서 백엔드 컨테이너를 재생성합니다.

```bash
cd ~/S15P11B101/infra/backend
docker compose --env-file .env -f compose.yml up -d --force-recreate backend
```

컨테이너에 실제로 주입되었는지 확인합니다.

```bash
docker exec callmebaby-backend printenv CALL_ROOM_INVITE_BASE_URL
```

이후 새 통화방을 생성하여 응답의 `inviteUrl`이 다음 형식인지 확인합니다.

```text
https://www.callmebaby.kro.kr/call/invites/{inviteToken}
```

기존 통화방 생성 응답에 이미 반환된 URL은 변경되지 않으므로, 설정 반영 후 새 통화방을 생성해야 합니다.
