# 그림일기 재생성 API 테스트

## 요청

```http
POST {{baseUrl}}/api/diaries/{{diaryId}}/regenerate
Authorization: Bearer {{accessToken}}
```

재생성 API는 보호자 본인의 `COMPLETED` 그림일기만 대상으로 합니다. 초기 AI 생성이 성공하면 전사문 원본이 Redis에 300초 동안 저장됩니다.

## 기대 결과

- 첫 요청: `202 Accepted`, 일기 상태 `PENDING`
- 같은 일기의 두 번째 요청: `409 DIARY_REGENERATION_ALREADY_USED`
- Redis 원본 만료 후 요청: `410 DIARY_REGENERATION_EXPIRED`
- 다른 보호자의 일기: `404 RESOURCE_NOT_FOUND`

전사문은 DB와 API 응답에 저장하거나 노출하지 않습니다. AI 생성이 완료되면 일기 상세 조회 API에서 갱신된 본문을 확인합니다.
