# CallMeBaby Frontend 개발 안내

프론트엔드는 **React + TypeScript + Vite**로 구성된 SPA입니다.

```text
React          UI 컴포넌트
TypeScript     타입 안정성
Vite           개발 서버와 프로덕션 빌드
React Router   클라이언트 라우팅
```

실행 명령은 `npm install` 후 `npm run dev`입니다. Next.js 전용 파일 기반 라우팅이나 서버 컴포넌트는 사용하지 않으며, 백엔드 API와 분리된 프론트엔드로 동작합니다.

프론트엔드는 React SPA로 구현한다. 회원가입·로그인은 이메일·비밀번호가 아니라 카카오·네이버·구글 OAuth만 사용한다.

## 인증 흐름

1. 로그인 버튼이 백엔드의 다음 URL로 이동한다.

   ```text
   GET /api/auth/oauth/{provider}/authorize
   ```

2. 백엔드가 OAuth provider 로그인·동의 화면으로 redirect한다.
3. 백엔드 callback이 provider 사용자 정보를 확인하고 프론트 callback 화면으로 일회용 `loginCode`만 전달한다.
4. 프론트 callback 화면이 다음 API를 호출한다.

   ```text
   POST /api/auth/oauth/exchange
   ```

5. 응답 JSON의 Access Token은 메모리에만 저장하고, `refresh_token` HttpOnly Cookie는 브라우저가 관리한다.

OAuth Client Secret이나 provider Access Token을 프론트에 저장하지 않는다. Access Token이 만료되면 `POST /api/auth/refresh`를 호출하고 SSE 연결을 다시 만든다.

## API 기준

- URL, method, request/response 타입은 [`docs/api/openapi.yaml`](../docs/api/openapi.yaml)을 따른다.
- 공통 응답은 `{ success, data, error }` envelope을 사용한다.
- OAuth callback query에는 자체 Access Token을 넣지 않는다.
- API client 함수명은 OpenAPI `operationId`와 연결한다.

## 이후 구현 순서

1. OAuth 로그인 버튼과 callback 화면
2. Access Token 메모리 저장 및 refresh 처리
3. 부모·아이 관리 화면
4. LiveKit 영상통화
5. LiveKit Data Packet 공동 그림판
6. SSE 기반 AI 질문 표시
7. 그림일기 조회 및 AI 생성 `body` 표시

그림일기 본문은 AI 생성 전까지 `null`일 수 있으므로, 생성 상태가 `PENDING` 또는 `PROCESSING`인 경우 로딩 상태를 표시합니다. 본문은 최대 378자이며, 상세 화면은 원고지 행을 동적으로 확장해 표시합니다.
