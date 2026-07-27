# API 문서 사용법

이 프로젝트의 API 문서는 역할에 따라 두 파일로 나눕니다.

| 파일 | 용도 | 누가 주로 보는가 |
|---|---|---|
| `openapi.yaml` | URL, method, 인증, path/query parameter, request/response schema, HTTP status의 기계 판독 계약 | 백엔드·프론트엔드·Swagger/Redoc |
| `API_REVIEW.md` | OAuth·공통 응답·상태 흐름·보안·정합성 검토와 구현 기준 | 개발자 전체 |

## 권장 작업 방식

1. API 이름이나 필드를 추가·변경할 때 먼저 `openapi.yaml`을 수정합니다.
2. OAuth 흐름, 공통 규칙, 상태 전이를 변경하면 `API_REVIEW.md`에도 반영합니다.
3. 백엔드는 OpenAPI의 request/response schema와 status code에 맞춰 DTO·Controller를 구현합니다.
4. 프론트는 OpenAPI의 `operationId`를 기준으로 API client 함수와 TypeScript 타입을 만듭니다.
5. 구현 후에는 실제 Controller 응답이 예시와 같은 JSON envelope을 유지하는지 통합 테스트로 확인합니다.

## 현재 문서의 기준

- Base API는 `/api`입니다.
- 일반 API 응답은 `{ "success": true, "data": {}, "error": null }` 형태입니다.
- `204 No Content` 응답은 body가 없습니다.
- `/actuator/health`는 Spring Boot Actuator 기본 경로라 `/api` 밖에 있습니다.
- 회원가입·로그인은 카카오·네이버·구글 OAuth Authorization Code 흐름을 사용합니다.
- OAuth callback에는 자체 Access Token을 query string으로 넣지 않고 일회용 로그인 코드만 전달합니다.
- OAuth provider 사용자 식별은 `provider + provider_user_id` 조합으로 합니다.
- OAuth 계정은 자동으로 병합하거나 서로 다른 provider를 기존 부모 계정에 연결하지 않습니다. 카카오·네이버·구글 계정은 각각 `provider + provider_user_id`로 별도의 부모 계정을 식별하며, 이메일도 병합 기준으로 사용하지 않습니다. DB의 `(parent_id, provider)` unique 제약은 동일 provider의 중복 연결을 방어합니다.
- 부모 탈퇴는 `DELETE /api/parents/me`로 처리하며 데이터를 보존한 채 계정을 비활성화하고 Refresh Token을 폐기합니다.
- 그림일기 응답에는 AI 생성 제목 `title`이 포함되며 최대 100자입니다. 생성 전에는 `title`과 `body`가 `null`일 수 있습니다.
- LiveKit Webhook은 일반 Bearer 인증이 아니라 LiveKit 서명 검증을 사용합니다.
- SSE와 LiveKit Data Packet의 상세 계약은 [`../realtime/REALTIME_CONTRACT.md`](../realtime/REALTIME_CONTRACT.md)를 따릅니다.
