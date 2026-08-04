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
값이 없으면 Compose가 실행되지 않도록 필수값으로 처리되어 있습니다.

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
