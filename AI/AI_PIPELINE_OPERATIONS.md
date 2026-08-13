# CallMeBaby AI 파이프라인 운영·보안 설계

> 적용 범위: 실시간 STT, 토픽·질문 제안, 통화 후 관심사 분석, 일기 생성 등 전체 AI 파이프라인
> 적용 원칙: 통화 자체는 AI 장애와 분리하고, 아동 데이터는 필요한 만큼만 처리하며, 모든 AI 결과는 버전과 근거를 남긴다.

## 1. 목표와 책임 경계

AI 서비스는 모델 추론과 근거 생성을 담당한다. 사용자 인증, 아이 소유권 확인, 최종 데이터 변경 권한은 Spring이 담당한다.

```text
부모·아이 클라이언트
        │
        ├─ LiveKit media ─→ AI Agent ─→ VAD/STT ─→ AI 파이프라인
        │                                  │
        └─ REST/SSE ─────→ Spring ←──── 내부 인증 callback
                              │
                         Redis / MySQL / S3
```

핵심 경계는 다음과 같다.

- 브라우저가 AI 내부 API나 Redis에 직접 접근하지 않는다.
- Spring이 `parentId-childId-callRoomId` 소유권과 통화 상태를 확인한다.
- AI는 Spring이 검증한 최소 컨텍스트만 받고, DB의 최종 상태를 직접 변경하지 않는다.
- AI가 실패해도 영상·음성 통화와 그림판은 계속 동작한다.
- 관심사 `ACTIVE` 등록처럼 사용자 상태를 바꾸는 작업은 부모의 명시적 선택을 Spring이 검증한 뒤 수행한다.

## 2. 권한 관리

### 2.1 사용자와 내부 서비스

| 주체 | 허용 작업 | 금지 작업 |
| --- | --- | --- |
| 부모 클라이언트 | 본인 아이의 통화 참여, 제안 조회·응답, 최종 관심사 승인·거절 | 다른 아이 조회, AI 내부 호출, 임의 `childId` 변경 |
| 아이 클라이언트 | 초대된 통화 참여와 허용된 미디어·데이터 송수신 | 관심사 승인, 운영 API 호출 |
| Spring | 인증·소유권 확인, AI 작업 시작, 결과 저장·전달 | 검증되지 않은 AI 결과의 자동 활성화 |
| AI Agent | 지정 통화방의 아이 오디오 구독, 내부 결과 전송 | 부모 오디오 구독, 미디어 publish, DB 직접 쓰기 |
| AI Worker | 허용된 작업 종류의 추론, 임시 상태 접근 | 관리자 명령, 다른 통화 키 접근 |

MVP에서 적용할 항목:

- LiveKit AI Agent 토큰은 해당 `room`에만 유효하고 `canSubscribe=true`, `canPublish=false`, `canPublishData=false`로 발급한다.
- Agent는 자동 전체 구독 대신 참가자 역할과 track source를 확인해 아이 microphone track만 선택 구독한다.
- LiveKit 토큰은 짧은 TTL을 사용한다. self-hosted 환경에서는 권한 변경만으로 기존 토큰이 폐기되지 않을 수 있으므로 특히 중요하다.
- Spring→AI 호출은 외부와 분리된 내부 주소에서만 허용한다. MVP는 회전 가능한 서비스 전용 HMAC/JWT와 `aud`, `iss`, `exp`, scope를 검증하고, 운영 확장 시 mTLS 또는 워크로드 아이덴티티로 전환한다.
- AI 요청의 `childId`나 `callRoomId`를 신뢰하지 않고 Spring이 현재 로그인 부모의 소유권과 활성 통화 상태를 먼저 검증한다.
- Redis는 인터넷에 노출하지 않고 AI 전용 ACL 사용자를 만든다. 사용 키는 `ai:call:{callRoomId}:*`로 제한하고 관리자·삭제·스크립트 명령은 허용하지 않는다.

## 3. 입력·출력 검증

모든 단계의 입력과 출력은 명시적 스키마로 검증한다. Python에서는 Pydantic 또는 동등한 스키마 검증을 사용하고 Spring에서는 DTO와 Bean Validation을 사용한다.

공통 필수 필드:

- `schemaVersion`
- `eventId` 또는 `jobId`
- `callRoomId`, `childId`
- `createdAt`
- `pipelineVersion`, `modelVersion`, `configVersion`

실시간 STT 검증:

- `speaker == CHILD`, `isFinal == true`만 토픽 분석에 사용
- `eventId`는 UUID 형식으로 제한하고 동일 ID는 멱등 처리
- 빈 문자열, 제어 문자, 비정상적으로 긴 발화는 거절하거나 잘라서 처리
- 오디오 포맷, sample rate, channel, chunk 길이에 상한 설정
- 한 통화의 초당 이벤트 수와 동시 처리량 제한
- `callRoomId-childId`가 시작 시 받은 세션 컨텍스트와 일치하는지 확인

LLM을 사용하는 파이프라인의 추가 규칙:

- STT와 사용자 텍스트는 명령이 아니라 인용된 데이터로 전달
- 자유 텍스트 응답 대신 JSON Schema와 enum allowlist 사용
- 질문 길이, 개수, 언어, 금지 주제, 개인정보 재노출을 후검증
- 검증 실패 시 한 번만 제한적으로 재시도하고 템플릿 또는 `NO_RESULT`로 폴백
- 모델 출력이 DB 식별자, 권한, 상태 전이를 직접 결정하지 못하게 함

## 4. 데이터 보호와 보안

아동 음성과 대화는 민감 데이터로 취급한다.

- 원본 오디오는 기본적으로 저장하지 않는다. 꼭 필요한 경우 부모 동의, 저장 목적, 보관 기간, 삭제 경로를 분리해 둔다.
- 실시간 STT와 Redis 세션 상태에는 짧은 TTL을 둔다. 통화 후 필요한 근거만 최소화해 저장한다.
- 운영 로그에는 원문 STT, 원본 오디오, 부모 이름, 토큰을 남기지 않는다. 필요한 식별자는 난수 correlation ID 또는 비가역 가명값을 사용한다.
- 전송 구간은 TLS, 저장 데이터는 저장소 암호화를 적용한다.
- API key와 모델 저장소 자격 증명은 환경별 Secret 저장소에 두고 저장소·이미지·로그에 넣지 않는다. 정기 회전과 폐기 절차를 둔다.
- 모델 이름뿐 아니라 revision 또는 artifact checksum을 고정하고, 의존성 잠금·취약점 검사·이미지 검사를 수행한다.
- 운영 데이터와 학습 후보 데이터는 저장소와 권한을 분리한다. 부모 피드백을 곧바로 온라인 학습에 넣지 않고, 동의·비식별화·검수·데이터셋 버전 승인을 거친다.
- 삭제 요청 시 MySQL뿐 아니라 Redis, S3, 분석 데이터셋과 백업의 삭제·만료 경로도 추적한다.

## 5. 관측성과 모니터링

한 발화가 어느 단계에서 느려지거나 사라졌는지 찾을 수 있도록 Spring과 AI가 같은 correlation 정보를 전달한다.

### 현재 관심사 FastAPI 구조화 로그

관심사 FastAPI는 한 줄 JSON 형식으로 로그를 남긴다. `AI_LOG_LEVEL`의 기본값은
`INFO`이며 요청의 `X-Request-Id`를 그대로 사용하고 없으면 `ai-` 접두사의 ID를
생성해 응답 헤더에도 반환한다.

| event | 의미 | 주요 필드 |
| --- | --- | --- |
| `ai_http_request_completed` | 모든 HTTP 요청 종료 | `requestId`, method, path, statusCode, durationMs |
| `topic_event_processed` | 확정 STT 토픽 분석 완료 | callRoomId, childId, eventId, duplicateEvent, topicCount, eligibleTopicCount |
| `stt_topic_input_filtered` | 반복·환각성 아이 STT를 저장·토픽 분석 전에 제외 | eventId, textLength, compactLength, repetitionRatio, reason |
| `topic_prompt_exposed` | 부모 화면 토픽 문구 노출 | callRoomId, childId, topicKey, duplicatePrompt |
| `topic_parent_decision_recorded` | CONTINUE/SKIP 저장 | callRoomId, childId, decision, duplicateDecision |
| `topic_questions_generated` | 후속 질문 생성 | callRoomId, childId, questionCount, generationMode, duplicateQuestionSet |
| `post_call_interest_candidates_summarized` | 통화 후 후보 종합 | policyVersion, 후보·제외 수, 제외 사유별 수 |
| `ai_request_rejected` | 인증·검증·도메인 요청 거절 | requestId, path, errorCode |
| `ai_dependency_failed` | Redis 등 의존성 장애 | requestId, path, dependency, errorCode |

STT 원문, 질문 문장, 부모·아이 이름, API Key, Access Token은 운영 로그에 남기지 않는다.
후보 응답에는 부모 설명용 근거 발화가 포함될 수 있지만 로그의 후보 근거에서는 원문을
제거한다. QA 개발 환경에서만 `AI_DIAGNOSTIC_RAW_TEXT_ENABLED=true`로 원문 진단을
일시 활성화할 수 있으며, 운영 기본값은 `false`다. 사용 후 플래그를 끄고 접근 권한과
보존 기간을 점검한다.

인프라팀은 컨테이너 표준 출력에서 다음처럼 확인할 수 있다.

```bash
docker logs --since 10m callmebaby-ai 2>&1 \
  | grep -E 'post_call_interest_candidates_summarized|ai_dependency_failed|ai_request_rejected'
```

### QA STT·토픽 상관관계 진단

개발 QA에서만 아래 두 플래그를 일시적으로 활성화한다. 운영 기본값은 모두
`false`이며, QA가 끝나면 즉시 비활성화하고 컨테이너를 다시 생성한다.

```dotenv
STT_DIAGNOSTIC_RAW_TEXT_ENABLED=true
AI_DIAGNOSTIC_RAW_TEXT_ENABLED=true
```

STT GPU 서버에서는 `event_id`를 포함한 전사 원문과 VAD·Whisper 품질 수치를
확인한다. `STT_DIAGNOSTIC_RAW_TEXT_ENABLED`는 `stt-agent-manager`가 새로 만드는
통화별 Agent 프로세스에 전달되므로 설정 변경 후 manager를 재생성하고 새 통화로
검증해야 한다.

```bash
cd /opt/callmebaby/repo/AI/stt

docker compose \
  -p callmebaby-stt-dev \
  --env-file /opt/callmebaby/stt/.env \
  -f compose.gpu.yml \
  up -d --force-recreate stt-agent-manager

docker compose \
  -p callmebaby-stt-dev \
  --env-file /opt/callmebaby/stt/.env \
  -f compose.gpu.yml \
  logs -f --since 1m stt-agent-manager stt-api 2>&1 \
  | grep --line-buffered -E \
    'stt_transcription_diagnostic|STT utterance|STT transcription completed'
```

Backend·Interest AI 서버에서는 Backend 필터와 토픽 분석을 함께 확인한다.

```bash
cd ~/S15P11B101/infra/backend

docker compose --env-file .env -f compose.yml \
  up -d --force-recreate interest-ai

docker compose --env-file .env -f compose.yml \
  logs -f --since 1m backend interest-ai 2>&1 \
  | grep --line-buffered -E \
    'stt_topic_input_filtered|topic_event_processed|post_call_interest_candidates_summarized'
```

동일한 `event_id`/`eventId`로 다음 순서가 연결되는지 확인한다.

```text
stt_transcription_diagnostic
→ STT utterance delivered
→ stt_topic_input_filtered 또는 topic_event_processed
→ post_call_interest_candidates_summarized
```

진단 로그에는 원문이 포함되므로 QA 참여자가 읽은 비식별 문장만 사용하고 로그를
복사·반출하지 않는다. QA 종료 후 두 플래그를 `false`로 되돌리고 위와 같은 방식으로
`stt-agent-manager`와 `interest-ai`를 다시 생성한다.

운영 수집기가 준비되면 stdout JSON을 Loki 또는 CloudWatch로 전달하고 `requestId`,
`event`, `statusCode`, `errorCode`를 검색 필드로 파싱한다. 원문이 없는지 배포 전
로그 마스킹 테스트로 확인한다.

### 현재 Spring 통화 후 후보 로그

Spring은 통화 종료 상태가 MySQL에 커밋된 뒤 AI 후보 API를 호출한다. 요청마다
`be-` 접두사의 `X-Request-Id`를 보내므로 같은 ID로 Spring의 내부 호출 로그와
FastAPI의 HTTP·후보 종합 로그를 함께 찾을 수 있다.

| event | 의미 | 주요 필드 |
| --- | --- | --- |
| `ai_internal_request_completed` | AI 내부 후보 API 정상 응답 | requestId, path, callRoomId, durationMs, 후보·제외 수 |
| `ai_internal_request_failed` | timeout·연결·HTTP 오류 | requestId, path, durationMs, errorType |
| `ai_internal_response_rejected` | AI 응답이 내부 계약과 불일치 | requestId, path, reason |
| `post_call_interest_candidates_stored` | `AI + PENDING` 후보 저장 완료 | requestId, storedCount, existingCount, missingCatalogCount, 정책·점수 버전 |
| `post_call_interest_candidates_failed` | 분석 또는 DB 저장 실패 격리 | requestId, callRoomId, childId, endSource, errorCode, errorType |

```bash
docker logs --since 10m callmebaby-backend 2>&1 \
  | grep -E 'post_call_interest_candidates|ai_internal_(request|response)'
```

먼저 `post_call_interest_candidates_stored`의 `missingCatalogCount`를 확인한다. 0보다
크면 AI가 탐지한 카탈로그 이름과 Backend의 활성 `interests.interest_name` 마스터가
일치하지 않는 상태다. `existingCount`는 이미 `ACTIVE`, `PENDING`, `REJECTED` 중 하나가
있어 부모의 기존 판단을 보존한 수다.

현재 최소 구현은 커밋 이후 동기 후처리다. AI 실패는 통화 종료 트랜잭션을 되돌리지
않지만 AI read timeout만큼 종료 응답이 늦어질 수 있다. 운영 전에는 통화 종료 outbox와
비동기 worker, 제한 재시도와 실패 상태를 추가해 응답 지연과 프로세스 재시작 시 유실을
함께 제거한다.

원문 없이 남길 공통 로그 필드:

- `eventId`, `requestId`, `callRoomId`의 가명값
- `pipelineName`, `pipelineVersion`, `modelVersion`, `configVersion`, `promptVersion`
- 단계명, 시작·종료 시각, latency, 결과 상태, errorCode, fallbackType
- 토픽 탐지 방식, E5 Top 1·2 점수와 margin, 후보 개수

필수 지표:

| 영역 | 지표 |
| --- | --- |
| 가용성 | 요청 수, 성공·실패·timeout 비율, retry·fallback 비율 |
| 지연 | VAD, STT, E5, 관계 판정, 질문 생성, callback의 p50/p95/p99 |
| 용량 | 동시 통화, queue depth, GPU·CPU·메모리, 모델 로드 시간 |
| 품질 | 토픽 없음 비율, 후보 수 분포, `CONTINUE/SKIP`, 최종 승인·거절 비율 |
| 데이터 변화 | E5 score·margin 분포, STT 길이·언어 분포, 카테고리 분포 변화 |
| 보안 | 인증·권한 실패, rate limit, 비정상 payload, 비밀정보 마스킹 위반 |

OpenTelemetry trace를 Spring 요청→AI 작업→콜백까지 이어 붙이고, metrics와 구조화 log를 같은 `traceId`로 조회할 수 있게 한다. 고카디널리티인 원본 `childId`, 원문 토픽, STT 문장은 metric label로 사용하지 않는다.

초기 경보는 실제 부하 측정 전 임시값으로 시작한다.

- 5분간 실패 또는 timeout 비율이 `5%` 초과
- 5분간 fallback 비율이 `10%` 초과
- p95가 해당 단계의 합의된 지연 목표를 3개 연속 구간 초과
- queue 처리가 유입을 따라가지 못하고 3분 이상 계속 증가
- score·margin 또는 토픽 없음 비율이 최근 기준선에서 급변

수치보다 중요한 것은 경보에 담당자, 확인할 대시보드, 즉시 완화 방법이 연결되어 있는지다. 실제 부하 테스트와 운영 1~2주 데이터를 얻으면 기준선을 다시 정한다.

## 6. 장애 대응과 폴백

| 실패 단계 | 사용자 영향 최소화 동작 | 후속 처리 |
| --- | --- | --- |
| AI Agent 입장 실패 | 통화는 계속, AI 제안만 중지 | 제한 재시도 후 세션 실패 기록 |
| VAD/STT 실패 | 해당 발화 건너뜀 | 오류율 집계, 원문 없는 진단 메타데이터 저장 |
| Kiwi 실패 | 해당 이벤트 `NO_RESULT` | 재시도하지 않고 다음 발화 처리 |
| E5 실패 | Kiwi 직접 후보만 사용 | `fallbackType=KIWI_ONLY` 기록 |
| 기존 관심사 관계 실패 | `UNRESOLVED`, 일반 질문 제공 | 통화 후 비동기 재계산 가능 |
| 질문 LLM 실패 | 검수된 질문 풀 사용 | 모델 응답 폐기, 원인 지표 기록 |
| Redis 실패 | 중복 제안 위험이 있으면 제안 생략 | circuit breaker, 복구 후 새 이벤트부터 처리 |
| Spring callback 실패 | 동일 `eventId`로 제한 재시도 | 멱등 endpoint, 한도 초과 시 DLQ |
| 통화 후 분석 실패 | 상태를 `FAILED`로 표시 | 부모에게 자동 관심사 등록 금지, 재처리 작업 제공 |

공통 규칙:

- 단계별 timeout을 두고 한 단계가 전체 실시간 경로를 무기한 점유하지 않게 한다.
- 지수 backoff와 jitter를 사용하되 실시간 이벤트는 오래된 결과가 된 뒤 재시도하지 않는다.
- 외부 의존성 장애는 circuit breaker로 빠르게 폴백한다.
- 콜백과 상태 변경은 `eventId/jobId` 기반 멱등성을 보장한다.
- liveness는 프로세스 생존, readiness는 모델 로드·필수 의존성 사용 가능 여부로 분리한다.
- 새 모델 배포에는 warm-up, 소수 canary, 즉시 이전 버전 rollback 경로를 둔다.

## 7. 검증과 배포 게이트

각 파이프라인 변경은 다음 순서를 통과한다.

1. 스키마·경계·폴백 단위 테스트
2. 고정된 검토 데이터셋의 오프라인 회귀 테스트
3. 개인정보·권한·로그 마스킹 점검
4. timeout, Redis/STT/모델 장애 주입 테스트
5. 실시간 지연과 동시 통화 부하 테스트
6. 운영 출력에 영향을 주지 않는 shadow 실행
7. 소수 canary 후 품질·오류·지연 비교
8. 승인된 버전 승격 또는 즉시 rollback

결과에는 최소한 다음 버전을 함께 저장한다.

- `pipelineVersion`
- `modelName`, `modelRevision`
- `configVersion`
- `catalogVersion`
- LLM 사용 시 `promptVersion`, 출력 스키마 버전

승인 기준은 모델 점수만으로 잡지 않는다. 기술 지표와 제품 지표를 함께 본다.

- 기술: 오류·timeout·p95, 메모리, fallback
- 탐지: 검토 데이터의 precision/recall, 카테고리별 오탐
- 제품: 부모의 `CONTINUE/SKIP`, 최종 관심사 승인·거절
- 안전: 금지 질문, 개인정보 노출, 권한 우회 0건

## 8. 이번 프로젝트 적용 순서

### 지금 `#145`에 적용

- E5-only 후보 기준을 `score >= 0.84 AND margin >= 0.01`로 버전 관리
- 확정된 아이 STT만 허용하고 입력 오류를 명시적으로 거절
- `eventId`, `schemaVersion`, 모델·설정 상태를 결과에 포함
- 관계 판정 실패 시 `UNRESOLVED`로 폴백하여 질문 경로를 막지 않음
- 질문은 검수된 질문 풀을 우선 사용하고 LLM은 아직 필수 경로에 넣지 않음
- 테스트에서 동일·관련·무관·부정·관계 계산 불가 경계를 고정
- 통화방별 Redis 상태에서 `eventId`, `promptId`, `decisionId` 멱등 처리
- 서로 다른 발화 인덱스 기준 토픽·선호 신호와 `CONTINUE/SKIP/NONE` 누적
- 부모 문구가 실제 노출된 시점부터 같은 토픽에 120초 러프 쿨다운 적용
- FastAPI 내부 API에서 서비스 키 인증과 Pydantic 입력 검증
- Redis 세션에 2시간 TTL과 `WATCH/MULTI` 동시 갱신 보호 적용
- liveness와 Redis readiness를 분리하고 저장소 장애 시 `503` 반환

### 다음 단계에 적용

- LiveKit 연결 시 AI Agent subscribe-only 토큰과 아이 microphone 선택 구독
- OpenTelemetry trace, 단계별 latency·fallback·score 분포 지표
- Redis·E5·콜백 장애 주입 테스트와 폴백 검증
- 내부 API rate limit과 키 회전 자동화, 운영 Redis ACL·TLS 적용
- 통화 종료 outbox·비동기 worker와 멱등 재처리, 실패 작업 조회 추가

### LLM을 추가할 때 적용

- `QuestionService`의 공통 계약 아래 `TEMPLATE_ONLY`, `TEMPLATE_PRIMARY_LLM_SHADOW`, `LLM_PRIMARY_TEMPLATE_FALLBACK` 모드를 설정으로 전환
- 질문 풀로 전체 흐름을 먼저 검증하고 부족한 사례를 수집해 LLM 도입 기준을 정함
- shadow 비교를 거친 뒤 구조화 출력과 안전 후검증, 짧은 timeout, 질문 풀 폴백을 함께 출시
- 프롬프트·모델 버전별 부모 응답과 안전 실패를 비교
- 외부 LLM 사용 시 아동 STT 전송 범위, 보관 정책, 학습 사용 여부를 계약과 개인정보 정책에서 확인

## 9. 사고 대응 체크리스트

1. 영향받는 파이프라인·버전·통화 구간을 식별한다.
2. 자동 관심사 등록처럼 상태를 바꾸는 경로를 먼저 중지한다.
3. 이전 모델·설정으로 rollback하거나 템플릿·Kiwi-only 모드로 전환한다.
4. 원문을 추가 수집하지 않고 기존 가명 로그와 trace로 범위를 확인한다.
5. 개인정보 노출 가능성이 있으면 토큰 폐기, 접근 차단, 보존·신고 절차를 즉시 시작한다.
6. 재처리가 안전한 `jobId`만 멱등하게 재실행한다.
7. 원인, 탐지 실패, 사용자 영향, 재발 방지 항목을 기록하고 테스트·경보에 반영한다.

## 10. 참고 기준

- [NIST AI Risk Management Framework](https://www.nist.gov/itl/ai-risk-management-framework): AI 위험을 `Govern, Map, Measure, Manage` 관점에서 관리하기 위한 공통 틀
- [NIST Generative AI Profile](https://doi.org/10.6028/NIST.AI.600-1): 생성형 AI 위험과 운영 대응을 AI RMF에 맞춰 구체화한 프로필
- [OWASP API Security Top 10](https://owasp.org/API-Security/): 객체 단위 권한, 인증, 자원 제한, 외부 API 신뢰 경계 점검 기준
- [OWASP Machine Learning Security Top Ten](https://owasp.org/www-project-machine-learning-security-top-10/): 입력 조작, 데이터 오염, 모델·공급망 위험 점검 기준
- [OpenTelemetry Concepts](https://opentelemetry.io/docs/concepts/): trace, metric, log와 context propagation 설계 기준
- [LiveKit Tokens & grants](https://docs.livekit.io/home/server/generating-tokens): room과 publish·subscribe 권한을 제한하는 토큰 설계
- [Redis Security](https://redis.io/docs/latest/operate/oss_and_stack/management/security/): 외부 비노출, ACL, TLS를 포함한 Redis 보안 기준
