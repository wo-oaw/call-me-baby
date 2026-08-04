# 대화 제안 신호·질문 생성 비동기 큐 전환 과정

## 문서 정보

- 관련 Jira: `S15P11B101-366`
- 작업 브랜치: `feat/#366`
- 작성일: 2026-08-04
- 작업 범위: 실시간 토픽 추천 노출, 부모 선택, 후속 질문 생성을 Redis 비동기 큐로 전환
- 선행 작업: `S15P11B101-349` Redis CAS와 통화방 간 동시성 개선

## 1. 문제 상황

추천 노출과 선택 API는 프론트 요청을 받은 백엔드 스레드에서 Topic AI를 바로 호출했다. 선택 요청에서는 선택 신호 기록 뒤 후속 질문 생성까지 같은 요청 안에서 연속 수행했다.

```text
노출 요청
  → 추천 상태 Redis 저장
  → Topic AI 노출 기록 대기
  → API 응답

선택 요청
  → 추천 상태 Redis 저장
  → Topic AI 선택 기록 대기
  → Topic AI 질문 생성 대기
  → 질문 Redis 저장과 SSE 전달
  → API 응답
```

이 구조에서는 Topic AI의 지연이나 일시 장애가 부모의 버튼 요청 지연과 HTTP 503으로 바로 전파된다. 서로 다른 통화가 동시에 노출, 선택, 다이어리 생성 같은 AI 작업을 실행하면 Topic AI와 연결 자원의 부하가 사용자 요청에 그대로 영향을 준다.

선행 작업에서 전역 `synchronized`를 제거하고 Redis CAS를 적용했지만 외부 AI 통신이 요청 경로에 남아 있어 다음 문제가 계속 존재했다.

- 노출 요청이 Topic AI 호출 1회를 기다림
- 선택 요청이 Topic AI 선택 기록과 질문 생성 2회를 기다림
- AI 일시 장애가 추천 상태 API의 503으로 변환됨
- 선택 상태 저장 후 AI 실패 시 상태를 되돌리는 보상 로직이 필요함
- 요청 재시도와 AI 작업 재시도의 책임이 섞임

## 2. 목표

- 사용자 API는 Redis 상태 변경과 큐 적재까지만 처리
- 노출, 선택, 질문 생성은 요청 스레드 밖에서 실행
- 추천 상태 변경과 큐 적재 사이의 신호 유실 방지
- AI 일시 장애 자동 재시도
- 반복 실패 신호 격리
- 중복 처리에도 동일한 AI 요청 ID 사용
- 생성된 질문은 기존 SSE와 추천 조회 API로 전달

## 3. 설계 선택

### 3.1 Redis Stream 선택

별도 메시지 브로커를 추가하지 않고 현재 운영 중인 Redis에 Stream을 구성했다.

단순 `@Async`나 메모리 큐는 프로세스 종료 시 대기 작업이 사라지고 여러 백엔드 인스턴스가 작업 상태를 공유할 수 없다. Redis Stream은 신호를 서버 밖에 보존하고 소비자 그룹의 처리 대기 목록으로 완료 여부를 관리할 수 있다.

사용 키는 다음과 같다.

| 용도 | Redis 키 |
| --- | --- |
| 처리 대기 신호 | `conversation:signals` |
| 최종 실패 신호 | `conversation:signals:dead` |
| 통화방 추천 상태 | `call:suggestions:{callRoomId}` |

### 3.2 상태 변경과 큐 적재 원자화

상태를 먼저 저장하고 큐에 나중에 넣으면 두 작업 사이에 서버가 종료되었을 때 신호가 유실된다. 큐를 먼저 넣으면 상태 저장 실패에도 AI 작업이 실행될 수 있다.

이를 막기 위해 Redis Lua 스크립트 한 번으로 다음 동작을 수행한다.

```text
기존 추천 JSON이 조회 시점 값과 같은지 확인
  → 같으면 변경된 추천 JSON 저장
  → 같은 Redis 명령 안에서 Stream XADD
  → 둘을 함께 성공 처리
```

같은 통화방의 동시 요청이 충돌하면 기존 CAS 방식대로 최신 추천 상태를 다시 읽어 변경을 재계산한다. 따라서 전역 Java 잠금 없이 상태와 신호의 일관성을 유지한다.

### 3.3 최소 신호 데이터

큐 신호에는 전체 발화나 추천 목록을 복제하지 않고 후속 AI 호출에 필요한 값만 저장한다.

- `eventId`
- `type`: `EXPOSURE`, `DECISION`
- `callRoomId`, `childId`
- `suggestionId`, `topicKey`, `sourceEventId`
- `decision`: `CONTINUE`, `SKIP`
- `attempt`, `availableAt`

질문 생성은 별도 큐 신호를 추가하지 않고 `CONTINUE` 선택 신호 처리 과정에서 이어서 실행한다. 선택 기록과 질문 생성의 순서를 유지하고 현재 UI의 한 번의 선택 동작과 맞추기 위한 결정이다.

## 4. 개선 후 처리 흐름

### 4.1 노출

```text
프론트 노출 요청
  → 추천 exposedAt 변경과 EXPOSURE 신호 원자 저장
  → API 응답

Worker
  → Topic AI 노출 기록
  → 성공 시 ACK
  → 실패 시 재시도 또는 실패 큐 이동
```

질문 카드의 노출은 Topic AI 실시간 토픽 점수에 사용하는 신호가 아니므로 Redis 상태만 변경하고 큐에는 넣지 않는다.

### 4.2 이어가기 선택

```text
프론트 이어가기 선택
  → 추천 SELECTED 변경과 DECISION CONTINUE 신호 원자 저장
  → API 응답

Worker
  → Topic AI 노출 상태 멱등 보정
  → Topic AI CONTINUE 기록
  → 후속 질문 3개 생성
  → 질문 Redis CAS 저장
  → 기존 SSE로 질문 전달
  → 성공 시 ACK
```

선택 신호 처리 전에 노출 기록을 다시 호출한다. 노출 신호와 선택 신호의 처리 순서가 바뀌거나 노출 처리만 일시 실패해도 선택 처리가 필요한 선행 상태를 스스로 복구하기 위한 방식이다.

### 4.3 다른 주제 선택

```text
프론트 다른 주제 선택
  → 추천 HIDDEN 변경과 DECISION SKIP 신호 원자 저장
  → API 응답

Worker
  → Topic AI 노출 상태 멱등 보정
  → Topic AI SKIP 기록
  → 질문 생성 없이 ACK
```

## 5. 실패 처리와 멱등성

### 5.1 재시도

기본 설정은 최대 3회 처리다.

| 실패 횟수 | 다음 처리 시점 |
| --- | --- |
| 1회 | 1초 후 |
| 2회 | 2초 후 |
| 3회 | `conversation:signals:dead` 이동 |

재시도 대기 신호가 있어도 같은 묶음의 남은 처리량으로 새 신호를 함께 읽는다. 한 건의 지연 신호가 전체 큐를 막지 않게 한다.

### 5.2 멱등 ID

Redis Stream은 장애 상황에서 같은 작업이 한 번 이상 처리될 수 있는 `at-least-once` 방식이다. 중복 실행의 영향을 줄이기 위해 추천 ID로 AI 요청 ID를 고정한다.

- 노출 ID: 기존 `suggestionId`
- 결정 ID: `dec_{suggestionId suffix}`
- 질문 묶음 ID: `qset_{suggestionId suffix}`
- 생성 질문 ID: AI `questionId` 기반 결정적 해시

질문이 이미 Redis에 있으면 다시 추가하거나 SSE로 중복 발행하지 않는다.

처리가 끝난 신호는 Lua 스크립트로 `XACK`와 `XDEL`을 함께 수행한다. 처리 대기 Stream에는 길이 제한을 두지 않아 AI 장기 장애 때 오래된 미처리 신호가 잘리는 일을 막고, 완료 신호는 즉시 제거해 정상 상황의 Stream 크기를 제한한다.

### 5.3 실패 큐

최대 횟수를 초과한 신호는 다음 정보와 함께 실패 Stream으로 이동한다.

- 원본 `payload`
- 예외 종류 `errorType`
- 최종 실패 시각 `failedAt`

사용자의 추천 선택 상태는 유지한다. AI 장애 때문에 이미 성공한 사용자 선택을 `AVAILABLE`로 되돌리지 않는다.

## 6. 전후 비교

| 항목 | 개선 전 | 개선 후 |
| --- | --- | --- |
| 노출 API 대기 범위 | Redis + AI 호출 1회 | Redis Lua 1회 |
| 선택 API 대기 범위 | Redis + AI 호출 2회 | Redis Lua 1회 |
| AI 장애의 API 영향 | 503 직접 반환 가능 | 큐 재시도로 분리 |
| 상태와 신호 일관성 | 상태 저장과 AI 호출 분리 | 상태 변경과 큐 적재 원자 처리 |
| 재시도 주체 | 프론트 요청 또는 수동 대응 | Worker 최대 3회 자동 처리 |
| 최종 실패 확인 | 일반 애플리케이션 로그 | 실패 Stream과 구조화 로그 |
| 질문 표시 | 선택 응답 완료 전 생성 | 생성 완료 후 SSE 전달 |
| 프로세스 재시작 | 메모리 작업 보장 없음 | Redis 처리 대기 신호 유지 |

설정된 AI 읽기 제한은 호출당 최대 10초다. 기존 선택 요청은 AI 호출 2회가 직렬로 배치되어 AI 구간만 최대 약 20초까지 요청 경로에 포함될 수 있었다. 개선 후 사용자 API 경로에서는 이 두 원격 호출이 제거된다. 실제 응답 시간과 큐 처리 지연은 배포 후 로그로 측정한다.

## 7. 운영 설정

| 환경 변수 | 기본값 | 설명 |
| --- | ---: | --- |
| `CONVERSATION_SIGNAL_QUEUE_ENABLED` | 운영 `true` | Worker 활성화 |
| `CONVERSATION_SIGNAL_QUEUE_POLL_DELAY` | `500ms` | 큐 조회 간격 |
| `CONVERSATION_SIGNAL_QUEUE_RETRY_BACKOFF` | `1s` | 첫 재시도 대기 |
| `CONVERSATION_SIGNAL_QUEUE_BATCH_SIZE` | `20` | 한 번에 읽는 최대 신호 수 |
| `CONVERSATION_SIGNAL_QUEUE_MAX_ATTEMPTS` | `3` | 최대 처리 횟수 |
| `CONVERSATION_SIGNAL_QUEUE_DEAD_LETTER_MAX_LENGTH` | `10000` | 실패 Stream 근사 최대 길이 |

기본 프로필에서는 안전한 단계적 적용을 위해 Worker가 비활성화되어 있고 `prod` 프로필과 배포 Compose에서는 기본 활성화된다. 로컬에서 실제 Worker 흐름을 확인할 때는 `CONVERSATION_SIGNAL_QUEUE_ENABLED=true`를 지정한다.

## 8. 관측 로그

Worker는 발화 내용 없이 신호 식별자와 처리 결과만 구조화 로그로 남긴다.

```text
event=conversation_signal_processed
event=conversation_signal_retry
event=conversation_signal_dead_lettered
event=conversation_signal_invalid
event=conversation_signal_poll_failed
```

확인할 주요 값은 `signalId`, `signalType`, `callRoomId`, `suggestionId`, `attempt`, `durationMs`, `errorType`이다.

배포 후 다음 지표를 수집한다.

- 노출·선택 API p50, p95, p99 응답 시간
- 큐 신호 생성부터 처리 완료까지의 지연
- 분당 재시도 수
- 실패 Stream 증가량
- 질문 생성 완료까지의 시간
- Topic AI 5xx와 시간 초과 비율

## 9. 검증 내용

다음 테스트를 추가하거나 수정했다.

- 노출 API가 AI를 직접 호출하지 않고 큐 신호를 저장하는지 확인
- 이어가기 선택이 CONTINUE 신호를 만들고 Worker가 질문 3개를 저장하는지 확인
- 다른 주제 선택이 SKIP만 기록하고 질문을 생성하지 않는지 확인
- 같은 선택 요청 재호출 시 AI 신호가 중복 생성되지 않는지 확인
- AI 실패가 사용자 선택 상태를 되돌리지 않는지 확인
- 재시도 지수 대기와 최대 실패 큐 이동 확인
- 한 통화방의 느린 Redis 변경이 다른 통화방 요청을 막지 않는지 확인
- Lua 스크립트가 추천 상태와 신호 적재를 함께 요청하는지 확인
- 실제 Redis가 있을 때 성공한 CAS만 Stream에 신호를 추가하는 통합 테스트 추가

백엔드 전체 테스트 267건 중 Redis 통합 테스트 8건을 제외한 259건이 통과했고 실패는 없었다. 로컬 검증 환경에는 Redis 프로세스가 없어 실제 Redis 통합 테스트는 자동 건너뛰었으며, 배포 전 Redis가 실행 중인 CI 또는 개발 환경에서 해당 테스트를 다시 실행해야 한다.

## 10. 알게 된 점

### 10.1 비동기화의 경계가 중요함

AI 호출만 다른 스레드로 보내는 것으로는 충분하지 않다. 사용자 상태 저장과 비동기 작업 등록 사이의 실패 구간까지 함께 설계해야 실제 신호 유실을 막을 수 있다.

### 10.2 비동기 처리는 중복을 전제로 해야 함

네트워크 단절 시 작업 성공 후 ACK만 실패할 수 있다. 정확히 한 번 처리를 가정하기보다 같은 ID로 여러 번 실행되어도 결과가 같도록 만드는 편이 현실적이다.

### 10.3 사용자 상태와 AI 학습 신호의 성공 기준은 다름

부모가 누른 선택은 Redis에 저장되는 순간 사용자 관점에서 완료된다. AI 신호 전달 실패 때문에 그 선택을 되돌리면 UI 상태가 흔들리고 사용자가 다시 눌러야 한다. AI 전달은 별도 재시도와 운영 대응 대상으로 분리하는 것이 맞다.

### 10.4 질문 UI는 최종 일관성을 허용함

현재 질문은 SSE로 추가되며 조회 API로도 다시 가져올 수 있다. 따라서 선택 응답과 질문 생성 완료를 하나의 동기 응답으로 묶을 필요가 없고, 짧은 생성 대기 동안 UI가 선택 결과를 먼저 반영할 수 있다.

## 11. 남은 개선점

- 실패 Stream 크기와 증가율 알림 구성
- 실패 신호 수동 재처리 도구 마련
- 여러 백엔드 인스턴스 운영 시 소비자별 이름과 장기 미처리 신호 자동 인계 적용
- 인메모리 SSE를 Redis Pub/Sub 또는 전용 메시지 계층으로 전환
- 배포 로그 기반 큐 조회 간격과 묶음 크기 조정
- 실시간 STT 토픽 분석 호출의 별도 비동기화 여부 검토

## 12. 복구 방법

긴급 상황에서는 `CONVERSATION_SIGNAL_QUEUE_ENABLED=false`로 Worker를 중지할 수 있다. 이 경우 새 노출과 선택 신호는 Redis Stream에 계속 적재되며 상태 API는 정상 동작한다. 원인을 해결한 뒤 Worker를 다시 활성화하면 대기 신호 처리가 재개된다.

기능 자체를 되돌릴 때는 상태 변경과 큐 적재를 함께 수행하는 Lua 경로도 이전 CAS 경로로 복구해야 한다. Worker만 끄고 장기간 방치하면 질문 생성과 Topic AI 신호 반영이 지연되므로 실패 Stream과 대기 Stream 길이를 함께 확인한다.
