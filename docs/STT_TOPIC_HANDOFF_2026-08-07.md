# STT·실시간 토픽·통화 후 관심사 개선 인수인계

> 작성일: 2026-08-07 (KST)
> 기준 브랜치: `develop`
> 기준 커밋: `df75decd` (`feat/#452-topic-alias-policy` 병합)
> 대상: 다른 개발 PC에서 STT/토픽 QA와 후속 개발을 이어갈 사람

## 1. 먼저 읽을 결론

현재 가장 큰 병목은 카탈로그보다 **STT 원문 정확도와 음성 구간 분리**다.

- 2026-08-07 최신 고정 문장 QA에서 의도 문장 4개를 STT가 정확히 전사한 경우는 `0/4`였다.
- 다만 손상된 STT에서도 핵심 단어가 남은 2개는 토픽 엔진이 올바르게 판정했다.
  - `감기`가 남은 발화 → `건강`, `STRONG_DIRECT`
  - `눈이 와요`가 남은 발화 → `날씨`, `CONTEXT_REQUIRED`
- `티라노사우루스`, `놀이공원`처럼 핵심 고유명사·복합명사가 사라진 경우에는 카탈로그가 복구할 수 없었다.
- 사용자 UI 체감은 `0/4`였지만 서버 로그상 올바른 토픽 판정 및 `topic_prompt_exposed`는 `2/4`다. 따라서 다음 QA에서는 STT·AI 판정뿐 아니라 Frontend 큐/SSE 실제 노출을 같은 `eventId`로 함께 확인해야 한다.
- `faster-whisper` 전환 코드는 `develop`에 병합됐지만 **최신 QA 서버 런타임은 아직 Transformers**다.
  - 로그 모델: `whisper-small-child-ko-v2-merged`
  - 장치: `cuda:0`
  - `no_speech_probability=None`
  - `average_log_probability=None`
  - `compression_ratio=None`
- 즉, 최신 QA는 faster-whisper 품질 비교 결과가 아니다. 서버 모델 변환 및 환경변수 전환이 최우선이다.
- WebRTC VAD는 여전히 정확히 15초인 구간을 만들고 있다. 최신 로그에도 `duration_ms=15000`인 구간이 연속 관찰됐다.

## 2. 기능 구조

```text
아이 마이크
  → 브라우저 음성 전처리
  → LiveKit
  → stt-agent-manager / WebRTC VAD
  → stt-api / Whisper
  → Backend STT 이벤트
  → interest-ai / Kiwi 직접 매칭 + 문맥 N-gram + E5
  → Backend 추천 우선순위·Redis
  → Frontend 주제 카드
  → CONTINUE 시 질문 3개
  → 통화 종료 후 관심사 후보 최대 3개
```

현재 브라우저 캡처 옵션은 이미 적용돼 있다.

```ts
autoGainControl: true
echoCancellation: true
noiseSuppression: true
```

위치는 `Frontend/components/video-call/LiveKitRoomProvider.tsx`다.

## 3. 어제부터 완료한 작업

### 3.1 `S15P11B101-429` STT 무발화 방어 및 토픽 정책 보수화

완료 및 병합됨.

- VAD 발화 시작: `60ms → 120ms`
- 최소 음성 길이: `200ms → 350ms`
- 발화 종료 무음: `600ms` 유지
- pre-roll: `200ms` 유지
- 최대 발화 길이: `15000ms` 유지
- WebRTC VAD aggressiveness:
  - 저장소 기본값: `2`
  - dev 서버 수동 설정: `3`
- STT 품질 필드를 nullable 공통 계약에 추가
  - `noSpeechProbability`
  - `averageLogProbability`
  - `compressionRatio`
- dev 전용 원문 로그 플래그 추가
  - STT: `STT_DIAGNOSTIC_RAW_TEXT_ENABLED=true`
  - 토픽: `AI_DIAGNOSTIC_RAW_TEXT_ENABLED=true`
- E5 실시간 정책:
  - `0.80 이상`: 실시간 후보 가능
  - `0.60~0.79`: 실시간 노출 금지, 진단·세션 누적만
- 부정 또는 선호 충돌 토픽 노출 금지
- 통화 후 관심사 최대 3개

중요: 품질 필드 경로는 구현됐지만 Transformers가 값을 채우지 않아 현재 서버 로그에는 전부 `None`이다.

### 3.2 `S15P11B101-430` 우선순위 큐와 20초 만료

완료 및 병합됨.

- 기존 FIFO 제거
- 우선순위: 강한 직접 매칭 > 문맥 매칭 > 의미 매칭
- 동일 `topicKey`는 중복 카드 대신 최신 근거로 갱신
- 미노출 토픽은 20초 후 폐기
- 이미 노출된 토픽과 질문은 20초 만료 대상에서 제외
- 통화 후 분석 근거는 실시간 카드 만료와 무관하게 보존

### 3.3 `S15P11B101-431` 주제·질문 UI 분리

완료 및 병합됨.

- 주제 화면:
  - “공룡 이야기를 더 해볼까요?”
  - 아이 발화 근거
  - `이 주제 질문 보기`
  - `다른 주제`
- 질문 화면:
  - 질문 3개 동시 표시
  - 질문별 `이 질문 사용` 제거
  - `다른 주제 보기` 카드
- Backend 질문 응답을 question set 단위 3개로 변경
- 질문을 선택하는 상태 없이 읽기 전용으로 노출

### 3.4 `S15P11B101-449` AI Hub 기반 카탈로그 v1.1

완료 및 병합됨. 커밋 `2fb1d020`.

- 데이터 위치(기존 PC 로컬, Git 미포함):
  - `C:\Users\SSAFY\Documents\CallMeBabyAI\Datasets\자유대화 음성(소아, 유아)`
- 서비스 연령 3~7세 라벨 `11,467건` 분석
- 8~10세 `90,041건`은 별칭 반영 근거에서 제외
- 개인정보·원문·녹음자 식별자는 저장소에 보존하지 않고 집계만 저장
- 단순 정규화 별칭 포함률:
  - v1.0: `4,521 / 11,467 = 39.43%`
  - v1.1: `4,800 / 11,467 = 41.86%`
  - 변화: `+279건`, `+2.43%p`
- 추가 예:
  - 건강: 치과 49, 콧물 20, 기침 15
  - 음식: 우유 84, 햄버거 58, 주스 45, 떡볶이 36, 젤리 13, 와플 8
  - 작품: 만화 20, 만화영화 8
  - QA 기반: 티니핑
- 안정적인 저장 이름과 짧은 실시간 이름을 분리
  - `건강·안전 → 건강`
  - `블록·구조물 만들기 → 블록`
  - `놀이공원·체험시설 → 놀이공원`
- DB key, 기존 저장 이름, 부모 관심사 선택 구조는 유지
- 신규 관심사 후보로만 남긴 표현:
  - 학교 277, 학원 135, 숙제 130, 옷 112, 버스 61, 지하철 21, 자동차 13

분석 리포트: `AI/interest/poc/samples/aihub_catalog_v1_1_report.md`

### 3.5 `S15P11B101-451` faster-whisper GPU 전환 코드

코드는 병합됐지만 서버 전환 완료 조건은 아직 미충족이다.

관련 커밋:

- `170c2b37` GPU STT faster-whisper 전환 지원
- `c77de854` faster-whisper GPU 디코딩 보강
- `f9cf8d05` Whisper 변환 파일 검증 보강
- 병합 커밋: `bc34557b`

구현 내용:

- `faster-whisper==1.2.1`
- 기존 아동 Whisper 병합 가중치를 CTranslate2로 별도 변환하는 스크립트
- CUDA FP16, beam size 1
- `condition_on_previous_text=false`
- `vad_filter=false`
  - upstream WebRTC VAD와 내부 Silero VAD를 중복 적용하지 않기 위함
- 품질 지표를 로그와 API 응답에 집계
- raw 품질 분포를 먼저 보기 위해 아래 차단은 아직 비활성화
  - `no_speech_threshold=None`
  - `log_prob_threshold=None`
  - `compression_ratio_threshold=None`
- STT 회귀 테스트 `42개` 통과

소스 모델 서버 경로:

```text
/opt/callmebaby/models/stt/whisper-small-child-ko-v2-merged
```

이 디렉터리는 Hugging Face Transformers 형식이다. `model.safetensors`를 faster-whisper가 직접 읽을 수 없으므로 JSON을 수동 편집하지 말고 CTranslate2 변환본을 별도 생성해야 한다.

목표 변환 경로:

```text
/opt/callmebaby/models/stt/whisper-small-child-ko-v2-ct2-fp16
```

### 3.6 `S15P11B101-452` 별칭·UI 표시명·통화 후 정책 v4

완료 및 `develop` 병합됨. 커밋 `793dab6c`, 병합 `df75decd`.

- UI `topicName`은 항상 카탈로그 `realtimeName` 사용
- 원문 매칭 별칭은 `evidence.matchedAliases`에만 보존
- 새 직접 매칭 타입:
  - `STRONG_DIRECT`
  - `CONTEXT_REQUIRED`
- 기존 Redis 세션의 `DIRECT`도 롤링 배포 중 계속 인정
- 의미 매칭만 반복된 토픽은 통화 후 후보에서 제외
  - 제외 사유: `SEMANTIC_ONLY_REPETITION`
- 고유사도 의미 매칭은 아래가 결합될 때만 통화 후 후보 가능
  - 명시적 긍정
  - 부모 `CONTINUE`
- `SKIP`은 부정 또는 제외 근거가 아닌 중립 신호
- AI interest 테스트 `94개` 통과
- Backend 우선순위·클라이언트 연동 테스트 통과

최신 서버 로그에서 `STRONG_DIRECT`, `post-call-interest-v4`, 짧은 `topicName`이 확인되므로 #452 배포는 반영된 상태다.

## 4. 현재 정책값

### 4.1 STT/VAD

| 항목 | 저장소 기본값 | dev 서버에서 확인한 값 |
| --- | ---: | ---: |
| VAD | WebRTC | WebRTC |
| aggressiveness | 2 | 3 |
| speech start | 120ms | 120ms |
| minimum speech | 350ms | 350ms |
| silence end | 600ms | 600ms |
| pre-roll | 200ms | 200ms |
| maximum utterance | 15,000ms | 15,000ms |

### 4.2 E5

파일: `AI/interest/e5_hybrid_config_v1.json`

| 항목 | 값 |
| --- | ---: |
| config version | 1.1.1 |
| 후보 수집 하한 | 0.60 |
| 단일 의미 추천 하한 | 0.80 |
| 기존 관심사 관계 기준 | 0.84 |
| Top1-Top2 margin | 0.01 |

현재 QA 결과상 `0.80`만으로는 실시간 의미 추천 품질이 부족하다. 실제 무관 발화도 0.82~0.85가 자주 발생했다.

### 4.3 통화 후 관심사

- 최대 3개
- 동일 ACTIVE 관심사 제외
- 명시적 부정·충돌 제외
- 직접 매칭 + 긍정/서로 다른 발화 반복/부모 CONTINUE 중 하나
- 의미 매칭 + 유사도 0.80 이상 + 긍정 또는 부모 CONTINUE
- 의미 매칭 반복만으로는 제외
- SKIP은 중립

## 5. 2026-08-07 최신 QA 정량 결과

통화방 `1116`, child `57`의 고정 문장 QA다.

### 5.1 의도 문장별 결과

| 의도한 문장 | STT 결과 | 음성/전체 길이 | STT 추론 | 토픽 결과 | 판정 |
| --- | --- | ---: | ---: | --- | --- |
| 오늘 감기 걸린 것 같아요 | `붕을 감기에 걸리는 것 같아요` | 2,240/3,300ms | 180ms | `건강`, `STRONG_DIRECT`, prompt exposed | 토픽 성공, STT 부분 실패 |
| 티라노사우루스가 좋아요 | `필라고사오 뉴스가 좋아요` | 2,180/3,080ms | 189ms | 후보 없음 | 실패 |
| 겨울에 눈이 내려요 | `여울에 눈이 와요` | 1,560/2,900ms | 145ms | `날씨`, `CONTEXT_REQUIRED+SEMANTIC`, prompt exposed | 토픽 성공, STT 부분 실패 |
| 오늘 놀이공원에 갔어요 | `오늘 우리 방을 갔어요` | 1,220/2,360ms | 144ms | `생활습관`, semantic 0.8253, prompt exposed | 의미 오탐 |

수치 요약:

- STT 완전 일치: `0/4 = 0%`
- 의도 토픽 정답: `2/4 = 50%`
- 의미 오탐: `1/4 = 25%`
- 후보 미생성: `1/4 = 25%`
- 사용자 UI 체감 성공: `0/4`
- 서버의 올바른 `topic_prompt_exposed`: `2/4`
- 평균 전체 오디오 구간: `2,910ms`
- 평균 WebRTC 음성 판정 길이: `1,800ms`
- 평균 provider inference: `164.5ms`
- 평균 STT API total: `185.8ms`
- 평균 Backend/interest 처리 대기: 약 `482ms`
- 평균 end-to-end STT pipeline: 약 `674ms`
- 품질 지표가 숫자로 기록된 대상: `0/4`

해석:

1. 속도는 당장 병목이 아니다. 4문장 provider inference 평균은 약 165ms다.
2. `감기`, `눈`처럼 핵심 토큰이 남으면 직접/문맥 규칙은 동작한다.
3. `티라노사우루스`, `놀이공원`처럼 핵심 토큰이 사라지면 현재 카탈로그·E5만으로 복구하기 어렵다.
4. 사용자가 0/4로 느꼈는데 서버는 2건을 노출 처리했으므로 Frontend 큐, 카드 전환 시점, SKIP/노출 API 순서도 함께 봐야 한다.

### 5.2 추가 오탐 사례

| STT 원문 | 잘못 나온 결과 | 원인 후보 |
| --- | --- | --- |
| `이거는 한 개 걸릴 것 같아요` | 반려동물 semantic 0.8365, SAME_AS_ACTIVE | E5 고유사도 단독 노출 과민 |
| `엄마 ... 티라노스는 진짜 좋아요 ...` | 가족 STRONG_DIRECT | STT가 공룡 별칭은 훼손하고 `엄마`만 정확히 남김 |
| `필하고 사고 면 쓸까 좋아요` | 한글 STRONG_DIRECT, 건강 semantic | 범용 동사·손상 STT가 강한 직접/의미 후보 생성 |
| `여기서 좋아한다고 영어 박수 올려달래` | 영어 + 음식 | `영어` 직접 매칭, `달다`가 음식 STRONG_DIRECT로 오탐 |
| `몸을 많이 많이 넣으면 더 맛있을 것 같아요` | 음식 | `맛있다`가 STRONG_DIRECT |
| `얼 무리한 ... 싫어요` | 과학·실험 | `얼다`가 STRONG_DIRECT |

핵심 문제: #452에서 출력 타입을 `STRONG_DIRECT`와 `CONTEXT_REQUIRED`로 구분했지만, **카탈로그의 다글자 범용 동사·형용사를 실제로 재분류하는 작업은 아직 남아 있다.** 현재 대부분의 일반 별칭은 여전히 STRONG_DIRECT가 된다.

### 5.3 VAD/무발화 관찰

최신 로그에서 다음처럼 정확히 15초로 잘린 구간이 연속 발생했다.

```text
duration_ms=15000 speech_ms=12580 text='두 번째는 아아'
duration_ms=15000 speech_ms=13480 text='몇'
```

이는 현재 WebRTC VAD가 일부 배경음·지속음을 음성으로 계속 판단해 `STT_VAD_MAX_UTTERANCE_MS=15000`에서 강제로 자른다는 신호다.

과거 QA에서도 다음 무발화·소음 환각이 있었다.

- 말하지 않은 `아`
- 책상 충격 → `뽑뽑뽑`, `끝끝끝끝`
- 기침 → `예쁘`
- 말하지 않은 `감사합니다`
- 긴 `아아아...`

## 6. 현재 서버 상태와 배포 확인

### 6.1 최신 QA가 Transformers였다는 근거

로그 예:

```text
model=whisper-small-child-ko-v2-merged
device=cuda:0
no_speech_probability=None
average_log_probability=None
compression_ratio=None
```

따라서 #451의 코드 병합과 실제 런타임 전환을 구분해야 한다.

### 6.2 faster-whisper 목표 환경변수

서버 파일: `/opt/callmebaby/stt/.env`

```dotenv
STT_MODEL_HOST_PATH=/opt/callmebaby/models/stt/whisper-small-child-ko-v2-ct2-fp16
STT_MODEL_PATH=/models/stt-model
STT_MODEL_BACKEND=faster-whisper
STT_MODEL_DEVICE=cuda
STT_COMPUTE_TYPE=float16
STT_BEAM_SIZE=1
```

원본 Transformers 롤백값:

```dotenv
STT_MODEL_HOST_PATH=/opt/callmebaby/models/stt/whisper-small-child-ko-v2-merged
STT_MODEL_PATH=/models/stt-model
STT_MODEL_BACKEND=transformers
STT_MODEL_DEVICE=cuda:0
STT_COMPUTE_TYPE=float16
```

`STT_MODEL_HOST_PATH`는 호스트 `/opt/...` 경로이고, `STT_MODEL_PATH`는 컨테이너 내부 `/models/stt-model` 경로다.

### 6.3 변환 명령

```bash
cd /opt/callmebaby/repo/AI/stt

docker compose \
  -p callmebaby-stt-dev \
  --env-file /opt/callmebaby/stt/.env \
  -f compose.gpu.yml \
  run --rm --no-deps \
  --entrypoint bash \
  -v /opt/callmebaby/models/stt/whisper-small-child-ko-v2-merged:/source:ro \
  -v /opt/callmebaby/models/stt:/converted \
  stt-api \
  /app/AI/stt/scripts/convert_merged_model.sh \
  /source \
  /converted/whisper-small-child-ko-v2-ct2-fp16 \
  float16
```

변환 결과에는 최소한 다음 파일이 있어야 한다.

```text
model.bin
config.json
tokenizer.json
```

그 후 `.env`를 목표값으로 바꾸고:

```bash
docker compose \
  -p callmebaby-stt-dev \
  --env-file /opt/callmebaby/stt/.env \
  -f compose.gpu.yml \
  up -d --force-recreate stt-api
```

확인:

```bash
docker compose \
  -p callmebaby-stt-dev \
  --env-file /opt/callmebaby/stt/.env \
  -f compose.gpu.yml \
  exec stt-api sh -lc \
  'env | grep -E "^STT_(MODEL_BACKEND|MODEL_PATH|MODEL_DEVICE|COMPUTE_TYPE|BEAM_SIZE)=" | sort'
```

실제 발화 로그에서 세 품질값이 숫자로 나와야 전환 완료다.

## 7. 다른 PC에서 시작하는 방법

### 7.1 저장소

```bash
git clone <GitLab 저장소 URL>
cd S15P11B101
git switch develop
git pull --ff-only origin develop
git log -5 --oneline
```

`develop` HEAD가 최소 `df75decd` 이상인지 확인한다.

현재 `main`의 확인된 HEAD `78347405`는 #451/#452 병합 전이므로 후속 작업은 `develop`에서 시작한다.

### 7.2 로컬 데이터셋

AI Hub 원본은 Git에 포함되지 않는다. 기존 PC의 아래 디렉터리를 별도 보안 경로로 옮겨야 원본 재분석이 가능하다.

```text
C:\Users\SSAFY\Documents\CallMeBabyAI\Datasets\자유대화 음성(소아, 유아)
```

원본을 옮기지 못해도 저장소의 익명 집계 리포트와 카탈로그는 사용할 수 있다.

### 7.3 테스트

AI interest:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s AI/interest/tests -q
```

기대: `94 tests OK` 이상.

STT:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s AI/stt/tests -q
```

기대: `42 tests OK` 이상.

Backend 핵심 연동:

```powershell
cd Backend
.\gradlew.bat test `
  --tests "com.callmebaby.conversation.ConversationSuggestionPriorityTest" `
  --tests "com.callmebaby.conversation.AiTopicClientTest"
```

## 8. 실시간 로그 명령

### 8.1 Backend/interest-ai

서버의 실제 저장소 경로가 `/opt/callmebaby/repo/infra/backend`가 아닐 수 있다. 최신 QA에서 해당 `cd`는 실패했지만 현재 디렉터리에 `compose.yml`이 있어 로그는 출력됐다. 경로에 의존하지 않으려면 컨테이너명을 직접 사용한다.

관심사 AI:

```bash
docker logs -f --since 2m --timestamps callmebaby-interest-ai 2>&1 \
  | grep --line-buffered -E \
  'topic_event_processed|topic_prompt_exposed|topic_parent_decision_recorded|post_call_interest_candidates_summarized|ERROR|WARNING'
```

Backend:

```bash
docker logs -f --since 2m --timestamps callmebaby-backend 2>&1 \
  | grep --line-buffered -E \
  'ai_internal_request|stt_topic_input_filtered|post_call_interest_analysis|ERROR|WARN'
```

원문 플래그:

```bash
docker exec callmebaby-interest-ai sh -lc \
  'env | grep -E "^AI_(DIAGNOSTIC_RAW_TEXT_ENABLED|LOG_LEVEL)="'
```

### 8.2 STT

```bash
cd /opt/callmebaby/repo/AI/stt

docker compose \
  -p callmebaby-stt-dev \
  --env-file /opt/callmebaby/stt/.env \
  -f compose.gpu.yml \
  logs -f --since 2m --timestamps stt-api stt-agent-manager 2>&1 \
  | grep --line-buffered -E \
  'stt_transcription_diagnostic|STT transcription completed|STT utterance delivered|STT utterance skipped|STT utterance failed|no_speech_probability|average_log_probability|compression_ratio|ERROR|WARNING'
```

## 9. 다음 QA 고정셋

모델이나 정책을 비교할 때 동일한 순서와 발음으로 최소 3회씩 반복한다.

정상 발화:

1. 오늘 감기 걸린 것 같아요.
2. 티라노사우루스가 좋아요.
3. 겨울에 눈이 내려요.
4. 오늘 놀이공원에 갔어요.
5. 엄마 오늘 마라탕을 먹었어요.
6. 오늘은 좀 피곤해요.
7. 요즘 자전거가 좋아요.
8. 오늘 만화영화를 봤어요.
9. 오늘 백설공주 동화책을 읽었어요.
10. 티니핑 캐릭터랑 놀았어요.
11. 율동을 배웠어요.
12. 코딩을 배우고 싶어요.
13. 피아노가 좋아요.

소음·무발화:

1. 10초 무음
2. 책상 두드리기
3. 기침
4. 키보드
5. 이어폰 마찰
6. 길게 `아`
7. 작은 목소리
8. 높은 목소리

반드시 기록할 값:

- 의도 문장
- STT 원문
- `duration_ms`, `speech_ms`
- `provider_inference_ms`, `total_ms`
- 세 품질 지표
- `topicName`, `matchTypes`, `matchedAliases`
- E5 Top1/Top2/margin
- `realtimePromptEligible`, 사유
- `topic_prompt_exposed`
- 실제 UI에 보인 카드와 시각
- 통화 후 포함/제외 및 사유

## 10. 앞으로 진행할 작업 순서

### P0-1. faster-whisper 실제 서버 전환

가장 먼저 한다.

- CT2 FP16 모델 생성
- env 전환
- 컨테이너 재기동
- 모델/장치/품질값 검증
- 기존 Transformers와 **같은 오디오**로 A/B

현재 라이브 QA 음성 WAV가 보존되지 않으므로 같은 오디오 A/B가 불가능하다. dev 전용·명시적 QA 모드로 짧은 WAV를 저장하거나, 로컬에서 고정 문장을 한 번 녹음해 두 런타임의 `/transcribe`에 동일 파일을 입력하는 도구가 필요하다. 개인정보가 포함된 실제 통화 음성은 저장하지 않는다.

### P0-2. UI 체감 0/4와 서버 노출 2/4의 차이 확인

- `eventId` 기준 STT → topic → Backend suggestion → SSE → Frontend queue를 연결
- `topic_prompt_exposed` 호출 시 실제 카드가 화면에 있었는지 확인
- SKIP과 prompt exposed 순서가 뒤집힌 사례 확인
  - 최신 로그에는 `decision=SKIP`이 `topic_prompt_exposed`보다 먼저 기록된 구간이 있음
- 20초 TTL, cooldown, 현재 노출 카드, 큐 정렬이 새 정답 토픽을 가리지 않는지 확인
- 브라우저 콘솔에 dev 전용 suggestionId/topicKey/eventId 로그 추가 고려

### P0-3. 범용 별칭을 실제 CONTEXT_REQUIRED로 재분류

우선 검토할 별칭:

- `맛있다`
- `달다`
- `맵다`
- `얼다`
- `녹다`
- `뜨다`
- `만들기`
- `쓰기`
- `엄마`, `아빠` 등 대화에서 호칭으로 매우 흔한 가족 별칭

방식:

- 안정적인 고유명사·구체 명사만 `STRONG_DIRECT`
- 범용 동사·형용사·호칭은 주변 대상 명사/행동 문맥이 있을 때만 `CONTEXT_REQUIRED`
- alias 원문은 진단용으로 유지
- 긴 별칭과 짧은 별칭이 같은 span에서 겹치면 긴 별칭 우선
  - `놀이공원` 안의 `공원`은 억제
  - `친구랑 놀이공원`의 `친구`와 `놀이공원`은 둘 다 독립 후보

### P0-4. 의미 매칭 실시간 정책 재검토

현재 0.80 이상 의미 매칭만으로 실시간 노출할 수 있어 무관 발화가 자주 추천된다.

최신 오탐:

- 반려동물: 0.8365
- 생활습관: 0.8253
- 잘못된 한글/건강 조합: 0.827~0.847

따라서 단순히 0.80을 0.82로 올리는 것만으로 해결되지 않는다. 다음 중 하나를 A/B한다.

1. semantic-only 실시간 노출을 금지하고 직접 매칭 실패 시 진단만 누적
2. semantic-only는 명시적 긍정과 함께 있을 때만 노출
3. 서로 다른 두 발화 또는 20초 컨텍스트 윈도우에서 같은 의미 후보가 지지될 때만 노출
4. STT 품질값까지 통과한 발화에만 의미 매칭 허용

현재 로그에선 1번 또는 2번이 가장 안전하다.

### P1-1. 품질 지표 기반 방어

faster-whisper 전환 후 분포를 먼저 모은다. 참고 시작점일 뿐 확정 임계값이 아니다.

- `no_speech_probability`가 높을수록 무음 가능성이 큼
- `average_log_probability`가 0에 가까울수록 신뢰도가 높음
- `compression_ratio`가 높을수록 반복·환각 가능성이 큼
- Whisper 일반 참고값:
  - no speech 약 0.6
  - log probability 약 -1.0
  - compression ratio 약 2.4

단일 값으로 하드 차단하지 말고 VAD 길이·세 지표·반복률을 결합한다.

### P1-2. Whisper proper noun 보조

faster-whisper에서 소수의 고가치 고유명사를 `initial_prompt` 또는 `hotwords`로 A/B한다.

예:

- 티라노사우루스
- 티니핑
- 캐치티니핑
- 로블록스
- 마인크래프트

전체 51개 카탈로그와 모든 별칭을 한 번에 넣지 않는다. 프롬프트가 일반 문장 인식을 왜곡할 수 있으므로 고정 오디오에서 CER과 토픽 정확도를 비교한다. 이는 Whisper 재학습이나 “프롬프트 튜닝 학습”이 아니라 추론 힌트 실험이다.

### P1-3. 20초 슬라이딩 윈도우

직접 매칭 실패 시에만 최근 약 20초의 확정 STT를 묶어 보조 분석한다.

- 단일 손상 발화로 E5가 튀는 것을 방지
- 여러 chunk에 나뉜 핵심 단어와 선호 표현 결합
- 단, 잘못된 STT 여러 개를 합쳐 더 강한 오탐을 만들 수 있으므로 shadow 로그부터 시작
- 기존 개별 발화 direct match 경로는 그대로 유지

### P1-4. Silero VAD

현재 WebRTC 위에 faster-whisper 내부 Silero를 겹치지 않는다.

권장 방식:

- upstream VAD를 `STT_VAD_BACKEND=webrtc|silero`로 선택 가능하게 구현
- ONNX Silero와 WebRTC를 동일 오디오로 비교
- 측정:
  - 무음/책상 충격 false trigger
  - 아이 작은·높은 목소리 miss
  - 15초 강제 chunk 비율
  - endpoint latency
  - STT 환각률

Silero 공식 자체 비교에서는 WebRTC보다 높은 다중 도메인 ROC-AUC가 보고됐지만, 작은 아이나 높은 음성에서 무조건 우월하다고 간주하면 안 된다.

### P2. 모델 크기 변경

- 현재 small 아동 파인튜닝 모델: 약 244M
- 다음 후보: `openai/whisper-large-v3-turbo` zero-shot FP16 A/B
- small 파인튜닝 가중치나 LoRA를 medium/large/turbo에 그대로 옮길 수 없음
- 더 큰 모델에서 아동 특화를 유지하려면 해당 모델을 별도로 파인튜닝해야 함
- 먼저 small faster-whisper 품질과 고정 오디오 CER을 확보한 뒤 결정

### P2. 벡터 DB

당장 도입하지 않는다.

- 현재 카탈로그는 약 51개로 메모리 임베딩 캐시가 충분함
- 벡터 DB가 STT 오인식이나 잘못된 E5 유사도를 해결하지 않음
- 운영 복잡도, 스키마, 백업, 개인 데이터 수명 관리만 증가할 가능성이 큼
- 향후 개인별 열린 토픽이 수천~수만 개로 증가하거나 다회차 장기 검색이 필요할 때 재검토

## 11. 현재 Jira/브랜치 상태

| Jira | 내용 | 코드 상태 | Jira 상태 확인 필요 |
| --- | --- | --- | --- |
| #429 | 무발화 방어·정책 보수화 | 병합 | 완료 |
| #430 | 우선순위·20초 TTL | 병합 | 완료 |
| #431 | 주제/질문 3개 UI | 병합 | 완료 |
| #449 | AI Hub 카탈로그 v1.1 | 병합 | Jira 상태 확인 |
| #451 | faster-whisper 코드 | 병합, 서버 미전환 | `진행 중` 유지가 맞음 |
| #452 | 표시명·정책 v4 | 병합·서버 반영 확인 | Jira가 아직 `진행 중`이면 완료 처리 필요 |

다음 개발은 최신 `develop`에서 새 Jira 스토리를 만들고 `feat/#스토리번호-설명` 브랜치를 사용한다.

## 12. 변경 시 지켜야 할 것

- `.idea/S15P11B101.iml`은 사용자 로컬 변경이므로 커밋하지 않는다.
- 서버 `.env`, 모델 파일, AI Hub 원본 데이터는 Git에 넣지 않는다.
- DB 관심사 key/name을 바꿀 때는 Frontend 선택 UI, MySQL 마스터, Redis, 통화 후 저장을 함께 검토한다.
- `SKIP`을 부정 관심 신호로 해석하지 않는다.
- VAD, STT 모델, 품질 임계값, E5 임계값을 한 QA 회차에 동시에 바꾸지 않는다.
- 같은 오디오로 한 변수씩 비교하고 결과를 표로 남긴다.
- 카탈로그 커버리지를 높이는 것 자체를 목표로 삼지 않는다. 오탐 비용이 더 크다.

## 13. 관련 파일

- STT 배포: `AI/stt/DEPLOYMENT.md`
- STT transcriber: `AI/stt/transcriber.py`
- STT VAD: `AI/stt/vad.py`
- STT bridge/log: `AI/stt/bridge.py`, `AI/stt/pipeline.py`
- 모델 변환: `AI/stt/scripts/convert_merged_model.sh`
- 관심사 카탈로그: `AI/interest/interest_catalog_v1.json`
- 문맥 규칙: `AI/interest/context_ngram_rules_v1.json`
- E5 정책: `AI/interest/e5_hybrid_config_v1.json`
- 실시간 판정: `AI/interest/topic_pipeline.py`
- 세션/우선순위: `AI/interest/topic_session.py`
- 통화 후 정책: `AI/interest/post_call_interest.py`
- AI Hub 분석: `AI/interest/tools/analyze_aihub_catalog.py`
- 카탈로그 리포트: `AI/interest/poc/samples/aihub_catalog_v1_1_report.md`
- Backend 추천: `Backend/src/main/java/com/callmebaby/conversation/ConversationSuggestionService.java`
- Frontend 큐: `Frontend/hooks/conversationSuggestionQueue.ts`
- Frontend 화면: `Frontend/pages/ParentVideoCallPage.tsx`
