# OAuth 로그인 확인 가이드

## 로그인 흐름

```text
프론트 로그인 버튼
  -> GET /api/auth/oauth/{provider}/authorize
  -> 카카오·네이버·구글 로그인
  -> GET /api/auth/oauth/{provider}/callback?code=...&state=...
  -> 프론트 callback URL로 loginCode redirect
  -> POST /api/auth/oauth/exchange
  -> Access Token JSON + refresh_token HttpOnly Cookie
```

`{provider}`에는 `kakao`, `naver`, `google` 중 하나를 사용합니다.

## 환경 변수

백엔드에서 다음 값을 설정합니다.

```env
KAKAO_CLIENT_ID=...
KAKAO_CLIENT_SECRET=...
KAKAO_REDIRECT_URI=http://localhost:8080/api/auth/oauth/kakao/callback

NAVER_CLIENT_ID=...
NAVER_CLIENT_SECRET=...
NAVER_REDIRECT_URI=http://localhost:8080/api/auth/oauth/naver/callback

GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=http://localhost:8080/api/auth/oauth/google/callback

FRONTEND_OAUTH_CALLBACK_URL=http://localhost:5173/oauth/callback
OAUTH_FORCE_REAUTHENTICATION=false
```

OAuth 제공자 콘솔에도 백엔드 callback URI를 동일하게 등록해야 합니다. Client Secret은 프론트에 전달하지 않습니다.

## 로컬 실행

OAuth의 `state`와 일회용 `loginCode`는 Redis에 저장합니다. 먼저 개발 인프라를 실행합니다.

```powershell
docker compose --env-file infra/dev/.env -f infra/dev/compose.yml up -d livekit redis caddy
```

그 다음 Spring Boot를 `dev` 프로필로 실행합니다. 브라우저에서 아래 주소로 이동하면 provider 로그인 페이지로 redirect됩니다.

```text
http://localhost:8080/api/auth/oauth/kakao/authorize
```

## 프론트 callback 처리

프론트 callback 페이지는 URL의 `loginCode`를 읽어서 다음 요청을 한 번만 보냅니다.

```http
POST /api/auth/oauth/exchange
Content-Type: application/json
```

```json
{
  "loginCode": "callback에서 받은 일회용 코드",
  "termsAgreed": true
}
```

신규 회원은 `termsAgreed: true`일 때만 `parents`와 `social_accounts`가 생성됩니다. 기존 회원은 약관 값이 없어도 로그인할 수 있습니다.

응답의 `data.accessToken`은 API 요청의 Bearer Token으로 사용하고, `refresh_token` Cookie는 브라우저가 보관하도록 합니다. 응답에는 다음 계정 식별 정보도 포함됩니다.

```json
{
  "accessToken": "...",
  "accessTokenExpiresIn": 900,
  "refreshTokenExpiresIn": 1209600,
  "parentId": 42,
  "isNewAccount": true
}
```

`isNewAccount=true`이면 해당 OAuth identity로 새 부모 계정을 만든 경우입니다. 탈퇴한 계정의 Access Token·Refresh Token과 소셜 연결은 복구하지 않고 새 `parentId`를 발급합니다.

`OAUTH_FORCE_REAUTHENTICATION=true`이면 모든 OAuth 로그인 요청에서 provider 재인증을 요청합니다. 일반적으로는 `false`를 사용해 기존 사용자의 자동 로그인을 허용합니다.

회원탈퇴 직후에는 백엔드가 짧은 시간 동안 재인증 필요 쿠키를 발급합니다. 이 쿠키가 있는 다음 OAuth 로그인에만 Google·Kakao는 `prompt=login`, Naver는 `auth_type=reauthenticate`를 전달합니다. 따라서 일반 로그인은 자동 로그인으로 유지하면서, 탈퇴 직후에는 기존 provider 세션이 남아 있어도 다시 인증하도록 만들 수 있습니다.
