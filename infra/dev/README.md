# 개발용 HTTPS/WSS 실행

이 구성은 Windows Docker Desktop에서 개발용 HTTPS와 WSS를 제공합니다.

```text
브라우저 https://192.168.31.21:8443
        │
        ├─ Caddy HTTPS/TLS
        ├─ /api, /livekit-test.html → 호스트 Spring Boot :8080
        └─ /rtc/* → LiveKit :7880

Redis :6379는 OAuth state와 일회용 loginCode 저장에 사용합니다. 백엔드를 실행해 OAuth 로그인을 테스트할 때는 `livekit redis caddy`를 함께 실행해야 합니다.
```

## 1. 환경 파일 생성

PowerShell에서 프로젝트 루트로 이동한 뒤 실행합니다.

```powershell
cd C:\Users\SSAFY\IdeaProjects\S15P11B101
Copy-Item infra\dev\.env.example infra\dev\.env
```

다른 IP를 사용한다면 `infra/dev/.env`의 두 값을 실제 개발 PC IP로 바꿉니다.

## 2. 기존 LiveKit 컨테이너 종료

```powershell
docker rm -f callmebaby-livekit
```

컨테이너가 없다는 오류가 나오면 무시해도 됩니다.

## 3. HTTPS 프록시와 LiveKit 실행

```powershell
docker compose --env-file infra/dev/.env -f infra/dev/compose.yml up -d
```

상태 확인:

```powershell
docker compose --env-file infra/dev/.env -f infra/dev/compose.yml ps
docker logs callmebaby-caddy
docker logs callmebaby-livekit
```

## 4. Spring Boot 설정

IntelliJ의 `BackendApplication` Run Configuration에 다음 환경 변수를 넣고 Spring Boot를 재시작합니다.

```text
LIVEKIT_URL=wss://192.168.31.21:8443
LIVEKIT_API_SECRET=callmebaby-livekit-local-secret-2026-07-23
```

`192.168.31.21`은 실제 개발 PC의 IP로 바꿉니다.

## 5. Caddy 인증서 신뢰

Caddy의 `tls internal`은 개발용 로컬 CA 인증서를 생성합니다. 다른 컴퓨터에서도 HTTPS를 신뢰하려면 루트 인증서를 한 번 설치해야 합니다.

호스트에서 인증서를 복사합니다.

```powershell
docker cp callmebaby-caddy:/data/caddy/pki/authorities/local/root.crt C:\Temp\callmebaby-caddy-root.crt
```

이 파일을 다른 컴퓨터로 옮긴 뒤 `certmgr.msc`를 열고 다음 위치에 가져옵니다.

```text
신뢰할 수 있는 루트 인증 기관 → 인증서
```

설치 후 브라우저를 재시작합니다. 현재 컴퓨터와 다른 컴퓨터 모두 같은 루트 인증서를 설치해야 합니다.

## LiveKit Webhook 상태 동기화 확인

현재 `infra/livekit/livekit.yaml`은 EC2 백엔드 `https://dev.callmebaby.kro.kr/api/webhooks/livekit`로 Webhook을 전송하도록 설정되어 있습니다. 설정을 바꾼 뒤에는 LiveKit 컨테이너를 재시작해야 합니다. 로컬 백엔드를 사용할 때는 이 URL을 `http://host.docker.internal:8080/api/webhooks/livekit`로 되돌리면 됩니다.

## 6. 영상통화 확인

```text
https://192.168.31.21:8443/livekit-test.html
```

두 브라우저에서 같은 방 이름과 서로 다른 identity를 사용합니다.

```text
방 이름: call-room-test
참가자 1: browser-test-1
참가자 2: browser-test-2
```

이제 `window.isSecureContext`가 `true`이고, 카메라·마이크 권한 요청이 정상적으로 표시되어야 합니다.

## 주의

이 구성은 개발용입니다. Caddy의 내부 인증서는 외부 서비스용이 아니며, 현재 LiveKit 검증 endpoint도 인증 없이 토큰을 발급합니다. 운영에서는 공인 도메인, 정식 TLS 인증서, 인증된 통화방 권한 검사를 사용해야 합니다.
