# 아이 게스트 세션 기반 LiveKit 토큰 재발급

아이가 초대 링크로 통화방에 참여하면 `POST /api/call-invites/{inviteToken}/join` 응답으로
`guestSessionToken`을 받습니다. 브라우저 새로고침이나 네트워크 재연결로 기존 LiveKit 토큰을
다시 받아야 할 때 이 세션 토큰을 사용합니다.

## 요청

```http
POST {{baseUrl}}/api/call-invites/guest-session/livekit-token
X-Guest-Session-Token: {guestSessionToken}
```

요청 본문은 없습니다. 게스트 세션 토큰은 URL query/path가 아니라 헤더로 전송합니다.
이 API는 아이 게스트 세션 인증을 사용하므로 Bearer access token과 CSRF 헤더가 필요하지 않습니다.

## 검증 규칙

- Redis에 게스트 세션이 존재하고 만료되지 않아야 합니다.
- Redis 세션에 저장된 `callRoomId`와 `childId`가 같은 통화방의 아이를 가리켜야 합니다.
- 통화방 상태가 `WAITING` 또는 `ACTIVE`여야 합니다.
- 유효한 재발급에서는 게스트 세션을 회전하거나 삭제하지 않습니다. 세션 TTL이 끝날 때까지 재사용할 수 있습니다.
- 누락·위조·만료 세션은 `401 INVALID_GUEST_SESSION`을 반환합니다.
- 종료·취소·실패 통화방은 `400 INVALID_STATUS_TRANSITION`을 반환합니다.

## 성공 응답

```json
{
  "success": true,
  "data": {
    "callRoomId": 15,
    "livekitToken": "eyJ...",
    "livekitUrl": "wss://livekit.example.com",
    "participantRole": "CHILD",
    "expiresAt": "2026-08-04T04:00:00Z"
  },
  "error": null
}
```
