# 그림일기 비동기 생성 계약

`feat/#342`부터 그림일기 생성 요청은 AI 생성이 끝날 때까지 HTTP 요청을 붙잡지 않는다.

## 처리 흐름

```text
통화 종료
  -> POST /api/call-rooms/{callRoomId}/diary-generation
  -> Diary 저장(PENDING) + 메모 저장
  -> 202 Accepted 즉시 반환
  -> DB 커밋 이후 백그라운드 작업 실행
  -> PROCESSING
  -> COMPLETED 또는 FAILED
```

생성 작업은 트랜잭션 커밋 이후 이벤트로 전달된다. 따라서 요청 트랜잭션이 롤백되면 작업이 실행되지 않고, 백그라운드 작업은 `PENDING` 일기만 처리한다. 통화방 하나당 일기 하나만 허용하는 기존 중복 방지 정책도 유지된다.

## 응답과 조회

통화 시간이 60초 미만이면 그림일기 생성 요청이 거절된다. 이 경우 `Diary` 레코드와 백그라운드 작업이 생성되지 않는다.

최종 그림도 같은 60초 정책을 적용한다. 통화가 아직 진행 중이면 캔버스 스냅샷과 업로드 준비는 기존 흐름대로 처리할 수 있지만, 서버가 통화 종료를 확인한 뒤 60초 미만이면 최종 그림 업로드 URL 발급과 `PUT /api/call-rooms/{callRoomId}/drawing` 확정을 모두 `CALL_TOO_SHORT`로 거절한다. 따라서 `Diary` 레코드와 S3 최종 그림은 저장되지 않는다. 60초 이상 통화만 최종 그림 확정과 그림일기 생성을 진행한다.

```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "CALL_TOO_SHORT",
    "message": "통화 시간이 1분 미만이라 그림일기를 생성할 수 없습니다."
  }
}
```

60초 이상인 통화만 아래 비동기 생성 흐름으로 진행된다.

생성 요청과 재시도 응답의 `data.diaryStatus`는 정상적으로 접수된 경우 `PENDING`이다.

```json
{
  "success": true,
  "data": {
    "diaryId": 12,
    "callRoomId": 50,
    "diaryStatus": "PENDING",
    "requestedAt": "2026-08-03T05:00:00Z"
  },
  "error": null
}
```

프론트엔드는 홈 화면으로 즉시 이동한 뒤 다음 API로 상태를 조회한다.

```http
GET /api/diaries/{diaryId}
Authorization: Bearer {PARENT_ACCESS_TOKEN}
```

- `PENDING`: 접수됐지만 작업이 아직 시작되지 않음
- `PROCESSING`: AI 생성 중
- `COMPLETED`: 본문 생성 완료. 그림일기 상세 화면 표시 가능
- `FAILED`: 생성 실패. `POST /api/diaries/{diaryId}/retry`로 재시도 가능
- `CONFIRMED`: 보호자가 일기를 확정함

조회는 고정된 횟수보다 짧은 간격의 무한 폴링을 피하고, 예를 들어 1초 간격·최대 30초처럼 프론트 정책을 정해 사용한다. `FAILED`에서는 재시도 버튼을 표시한다.

## 운영 확인

- 생성 요청이 202를 즉시 반환하는지 확인한다.
- 응답 직후 일기 상태가 `PENDING` 또는 이미 빠르게 처리된 `PROCESSING`/`COMPLETED`일 수 있다.
- AI 서버 장애, timeout, 잘못된 응답은 `FAILED`로 저장한다.
- 재시도는 `FAILED`에서만 가능하고 재시도 요청은 다시 `PENDING`을 반환한다.
- 앱이 재시작되는 순간 이벤트 작업이 실행되지 않을 수 있으므로, 운영에서는 `PENDING` 장기 잔류 모니터링과 재시도 기준을 함께 둔다.
