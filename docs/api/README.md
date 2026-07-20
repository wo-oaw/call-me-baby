# API 문서 사용법

이 프로젝트의 API 문서는 역할에 따라 두 파일로 나눕니다.

| 파일 | 용도 | 누가 주로 보는가 |
|---|---|---|
| `openapi.yaml` | URL, method, 인증, path/query parameter, request/response schema, HTTP status의 기계 판독 계약 | 백엔드·프론트엔드·Swagger/Redoc |
| `API_REVIEW.md` | 공통 규칙, 상태 흐름, 보안·정합성 검토와 남은 결정사항 | 개발자 전체 |

## 권장 작업 방식

1. API 이름이나 필드를 추가·변경할 때 먼저 `openapi.yaml`을 수정합니다.
2. 공통 규칙이나 상태 전이를 변경하면 `API_REVIEW.md`에도 반영합니다.
3. 백엔드는 OpenAPI의 request/response schema와 status code에 맞춰 DTO·Controller를 구현합니다.
4. 프론트는 OpenAPI의 `operationId`를 기준으로 API client 함수와 TypeScript 타입을 만듭니다.
5. 구현 후에는 실제 Controller 응답이 예시와 같은 JSON envelope을 유지하는지 통합 테스트로 확인합니다.

## 현재 문서의 기준

- Base API는 `/api/v1`입니다.
- 일반 API 응답은 `{ "success": true, "data": {}, "error": null }` 형태입니다.
- `204 No Content` 응답은 body가 없습니다.
- `/actuator/health`는 Spring Boot Actuator 기본 경로라 `/api/v1` 밖에 있습니다.
- LiveKit Webhook은 일반 Bearer 인증이 아니라 LiveKit 서명 검증을 사용합니다.
- WebSocket/SSE 이벤트 계약은 아직 별도 파일로 확정되지 않았습니다.
