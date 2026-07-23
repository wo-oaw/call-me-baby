# LiveKit 영상통화 검증

이 문서는 `feat/#63`에서 LiveKit 연결을 먼저 확인하기 위한 개발용 코드 안내입니다.

## 구현 범위

- `io.livekit:livekit-server:0.13.0`으로 서버에서 참가자 JWT를 생성합니다.
- `GET /api/livekit/test-token`이 room 이름과 참가자 identity를 받아 토큰을 반환합니다.
- `src/main/resources/static/livekit-test.html`이 LiveKit JavaScript SDK로 방에 접속하고 카메라·마이크를 publish합니다.
- 같은 방에 들어온 다른 브라우저 탭의 video/audio track을 remote 영역에 붙입니다.
- 검증용 컨트롤러와 공개 경로는 `dev` 프로필 및 `app.livekit.verification-enabled=true`일 때만 활성화됩니다.

## 로컬 LiveKit 서버 실행

LiveKit 서버를 별도로 실행해야 합니다. Docker를 사용한다면 다음 명령으로 개발 서버를 실행할 수 있습니다.

```powershell
cd C:\Users\SSAFY\IdeaProjects\S15P11B101
docker rm -f callmebaby-livekit
docker run -d --name callmebaby-livekit `
  -p 7880:7880 `
  -p 7881:7881 `
  -p 7882:7882/udp `
  -v "${PWD}\infra\livekit\livekit.yaml:/etc/livekit.yaml:ro" `
  livekit/livekit-server --config /etc/livekit.yaml --bind 0.0.0.0
```

`infra/livekit/livekit.yaml`은 로컬 테스트를 위해 WebRTC UDP mux를 `7882`로 고정합니다. Docker 실행 시 `--node-ip`로 호스트의 LAN IP를 전달하고, LiveKit과 Spring의 로컬 비밀키를 동일하게 사용합니다.

## Spring 실행 및 브라우저 확인

터미널 1에서 백엔드를 실행합니다.

```powershell
cd C:\Users\SSAFY\IdeaProjects\S15P11B101\Backend
.\gradlew.bat bootRun
```

브라우저에서 `http://localhost:8080/livekit-test.html`을 열고 다음 순서로 확인합니다.

1. 첫 번째 탭에서 `call-room-test`, `browser-test-1`로 접속합니다.
2. 카메라와 마이크 권한을 허용합니다.
3. 두 번째 탭에서 같은 방 이름과 다른 identity(`browser-test-2`)로 접속합니다.
4. 각 탭의 `내 화면`에 자신의 영상이 보이고, `상대방 화면`에 다른 탭의 영상이 보이는지 확인합니다.
5. 음성이 양방향으로 들리는지 확인한 뒤 `연결 종료`를 눌러 정리합니다.

identity가 같으면 LiveKit에서 같은 참가자로 취급될 수 있으므로 두 탭은 반드시 서로 다른 identity를 사용해야 합니다.

## API 직접 확인

```powershell
Invoke-RestMethod `
  "http://localhost:8080/api/livekit/test-token?roomName=call-room-test&identity=browser-test-1&name=Browser%20Test%201"
```

응답은 `{ success, data, error }` 형식이고, `data.serverUrl`과 `data.token`이 브라우저 LiveKit SDK의 `room.connect(serverUrl, token)`에 사용됩니다.

## 운영 전 반드시 바꿀 부분

이 endpoint는 인증 없이 임의 참가자 토큰을 발급하는 검증용 endpoint입니다. 실제 기능에서는 부모·아이·통화방 권한을 확인한 뒤, 해당 통화방에만 참여할 수 있는 토큰을 발급하는 인증된 API로 교체해야 합니다. 운영 프로필에서는 `app.livekit.verification-enabled=false`를 유지하고 개발용 페이지를 노출하지 않아야 합니다.
