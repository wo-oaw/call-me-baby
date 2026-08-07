# LiveKit 아이 음성 STT Agent

지정 통화방에 구독 전용 Agent로 접속하고 아이 microphone audio track만 선택 구독한다.
WebRTC VAD로 발화 시작·종료를 판정하고 발화 단위 PCM 버퍼를 만든다.
별도 FastAPI는 병합된 `whisper-small-child-ko-v2-merged` 모델을 서버 시작 시 한 번 로드하고
내부 파일 업로드 요청을 STT 텍스트로 변환한다.

## 현재 흐름

```text
LiveKit call-room-{callRoomId}
  → child-{childId}-room-{callRoomId} 참가자 확인
  → KIND_AUDIO + MICROPHONE track만 구독
  → 16 kHz mono 오디오 프레임 콜백
  → WebRTC VAD 발화 구간 판정
  → 발화 단위 PCM 버퍼 생성
  → 메모리에서 WAV 인코딩
  → STT FastAPI에서 확정 문장 생성
  → Spring /internal/call-rooms/{callRoomId}/stt-events 전달
  → Spring 토픽 분석과 부모 SSE
```

Agent는 `auto_subscribe=False`로 접속한다. 부모 참가자, 화면 공유 오디오, 카메라와 data track은 구독하지 않는다.
발화는 제한된 큐에서 순서대로 처리하므로 STT 요청 중에도 다음 오디오 프레임을 계속 수신한다.
STT 또는 Spring 요청 실패는 해당 발화에만 격리하며, 같은 발화의 재시도에는 동일한 `eventId`를 사용한다.

## 토큰 권한

- 지정 `call-room-{callRoomId}`만 입장
- `can_publish=false`
- `can_subscribe=true`
- `can_publish_data=false`
- `hidden=true`
- 기본 TTL 10분

MVP에서는 Agent가 환경 변수의 LiveKit API Key와 Secret으로 짧은 토큰을 직접 발급한다.
운영에서 Agent 프로세스와 LiveKit 비밀키를 분리해야 하면 Spring 또는 전용 Token Broker가 같은 권한의 토큰을 발급하도록 교체한다.

## 실행

```powershell
python -m pip install -r AI/stt/requirements.txt
python -m AI.stt.main
```

### 통화 생명주기 자동 관리

운영에서는 Agent를 통화마다 수동 실행하지 않고 `stt-agent-manager`가 프로세스를 관리한다.
Spring은 통화방 활성화와 종료 트랜잭션이 커밋된 뒤 전용 비동기 큐로 Manager를 호출한다.
트랜잭션이 롤백되면 시작·종료 요청을 보내지 않으며, Manager 응답 대기는 통화 API 응답과 분리된다.
전용 큐는 단일 실행기로 구성해 빠르게 시작·종료되는 통화에서도 요청 순서를 유지한다.

```text
통화방 활성화 커밋
  → POST /internal/stt-agents
  → STT_CALL_ROOM_ID와 STT_CHILD_ID를 주입한 Agent 실행

통화방 종료 커밋
  → POST /internal/stt-agents/{callRoomId}/stop
  → SIGTERM 전송 후 제한 시간 초과 시 강제 종료
```

같은 통화방과 같은 아이의 중복 시작 요청은 현재 Agent를 반환한다.
같은 통화방에 다른 아이 ID가 들어오면 잘못된 음성 연결을 막기 위해
`409 STT_AGENT_CHILD_MISMATCH`를 반환한다.

GPU 서버에서는 다음 서비스와 환경 변수를 함께 설정한다.

```bash
docker compose -f AI/stt/compose.gpu.yml up -d stt-api stt-agent-manager
```

- GPU 서버: `STT_AGENT_MANAGER_INTERNAL_API_KEY`, `STT_AGENT_SHUTDOWN_TIMEOUT_SECONDS`
- Spring: `STT_AGENT_MANAGER_ENABLED=true`, `STT_AGENT_MANAGER_BASE_URL`, `STT_AGENT_MANAGER_INTERNAL_API_KEY`
- 상태 확인: `GET /health/ready`
- 실행 목록 확인: `GET /internal/stt-agents`
- 시작 로그: `event=stt_agent_start_requested`
- 종료 로그: `event=stt_agent_stop_requested`
- 실패 로그: `event=stt_agent_start_failed`, `event=stt_agent_stop_failed`

GPU 서버에서는 해당 GPU와 CUDA에 맞는 PyTorch 빌드를 먼저 설치하고 `torch.cuda.is_available()`과
지원 아키텍처를 확인한다. V100을 사용할 때는 `torch.cuda.get_arch_list()`에 `sm_70`이 있어야 한다.

### STT 모델 API

모델 디렉터리는 Git에 포함하지 않는다. `.env.example`을 참고해 `STT_MODEL_PATH`와
32자 이상의 `STT_INTERNAL_API_KEY`를 설정한 뒤 저장소 루트에서 실행한다.

```powershell
python -m uvicorn AI.stt.api:create_default_app --factory --host 0.0.0.0 --port 8001 --workers 1
```

GPU 모델을 프로세스당 한 번 로드하므로 worker는 반드시 1개로 둔다. 주요 API는 다음과 같다.

- `GET /health/live`: 프로세스 생존 확인
- `GET /health/ready`: 모델 로드 및 device 확인
- `POST /internal/ai/stt/transcriptions`: `audio` multipart 파일을 한국어 텍스트로 변환

```powershell
curl.exe -X POST "http://127.0.0.1:8001/internal/ai/stt/transcriptions" `
  -H "X-Internal-Api-Key: $env:STT_INTERNAL_API_KEY" `
  -F "audio=@sample.wav;type=audio/wav"
```

응답에는 원문 음성 없이 인식 텍스트, 음성 길이, 순수 추론 시간, 모델과 device를 포함한다.
faster-whisper가 제공하는 경우 `noSpeechProbability`, `averageLogProbability`,
`compressionRatio`도 nullable 진단값으로 반환한다. 이 값은 QA 분포 수집용이며 현재
전사나 추천을 차단하는 기준으로 사용하지 않는다.
기본 입력 제한은 파일 10 MiB, 발화 길이 0.2~15초다. GPU 추론은 한 프로세스 안에서
직렬화하여 동시에 같은 모델을 조작하지 않도록 한다.

CPU에서는 merged 모델을 CTranslate2 INT8로 한 번 변환하고
`STT_MODEL_BACKEND=faster-whisper`, `STT_MODEL_DEVICE=cpu`,
`STT_COMPUTE_TYPE=int8`을 사용한다. GPU에서는 별도로 변환한 CTranslate2 FP16
모델에 `STT_MODEL_BACKEND=faster-whisper`, `STT_MODEL_DEVICE=cuda`,
`STT_COMPUTE_TYPE=float16`을 사용한다. 원본 merged 모델과 Transformers
백엔드는 롤백 경로로 유지한다.
Docker, 외부 GPU 서버, 로컬 터널 실행 방법은 [`DEPLOYMENT.md`](DEPLOYMENT.md)를 따른다.

```powershell
python -m unittest discover -s AI/stt/tests -p "test_*.py"
```

필수 환경 변수는 [`.env.example`](.env.example)을 따른다. 로그에는 오디오 원문이나 STT 문장을 남기지 않는다.
개발 QA에서 STT와 토픽 결과를 연결해 진단할 때만
`STT_DIAGNOSTIC_RAW_TEXT_ENABLED=true`를 일시적으로 설정할 수 있다. 이 플래그는
전사 원문, `event_id`, 발화·음성 길이와 Whisper 품질 수치를
`event=stt_transcription_diagnostic` 로그에 남긴다. 운영 기본값은 `false`이며 QA
종료 후 즉시 비활성화한다. 전체 확인 명령과 복구 절차는
[`AI_PIPELINE_OPERATIONS.md`](../AI_PIPELINE_OPERATIONS.md)를 따른다.

## 현재 서비스와 통합 확인

로컬 LiveKit과 Spring 실행 방법은 [`Backend/LIVEKIT_VERIFICATION.md`](../../Backend/LIVEKIT_VERIFICATION.md)를 따른다.

1. LiveKit과 Spring을 실행한다.
2. STT FastAPI를 실행하고 `/health/ready`가 `200`인지 확인한다.
3. Agent에 Spring과 동일한 `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`을 설정한다.
4. `STT_API_BASE_URL`, `STT_INTERNAL_API_KEY`, `BACKEND_API_BASE_URL`,
   `BACKEND_INTERNAL_API_KEY`를 설정한다. `BACKEND_INTERNAL_API_KEY`는 Spring의
   `REALTIME_AGENT_INTERNAL_API_KEY`와 같은 값이어야 한다.
5. 실제 통화의 `callRoomId`, `childId`를 `STT_CALL_ROOM_ID`, `STT_CHILD_ID`에 설정하고 Agent를 실행한다.
6. 아이 화면에서 해당 통화에 입장해 마이크로 말한다.
7. Agent 로그의 `STT utterance delivered ... total_ms=...`를 확인한다.

로컬 검증 페이지를 사용할 때는 방 이름을 `call-room-{callRoomId}`, 참가자 identity를
`child-{childId}-room-{callRoomId}`로 맞춘다. 운영 LiveKit 비밀키는 로컬 파일이나 저장소에 기록하지 않는다.

로그에는 오디오 원문과 STT 문장을 남기지 않고 발화 길이, STT·Spring·전체 지연시간,
재시도 상태와 토픽 후보 개수만 남긴다.

### 배포 직후 로그 확인

GPU STT FastAPI는 표준 출력에 모델 로딩과 요청별 처리 시간을 남긴다.

```text
STT model loading backend=transformers configured_device=cuda:0 model=...
STT model ready model=... device=cuda:0 load_ms=...
STT transcription completed request_id=... bytes=... audio_ms=...
queue_wait_ms=... inference_ms=... total_ms=... model=... device=cuda:0 empty=False
```

Agent는 STT와 Spring을 모두 거친 전체 시간을 남긴다.

```text
STT utterance delivered index=... event_id=... duration_ms=... speech_ms=...
stt_ms=... provider_inference_ms=... backend_ms=... total_ms=...
eligible_topics=...
```

Docker Compose에서는 다음 명령으로 실시간 확인한다.

```bash
docker compose -f AI/stt/compose.gpu.yml logs -f --tail=200 stt-api
```

로그에는 요청 본문, 오디오 원문, 전사 문장, 내부 API Key를 기록하지 않는다.
Agent는 발화의 `eventId`를 STT와 Spring 요청의 `X-Request-Id`로 함께 보내므로
Agent·GPU API·Spring 로그를 같은 값으로 추적할 수 있다. 외부 호출에서 요청 ID가
없으면 STT 서버가 생성한다.

## VAD 기준값

- WebRTC 민감도: `2` (`0`은 덜 엄격, `3`은 가장 엄격)
- 발화 시작: 음성 `120ms` 연속 감지
- 발화 종료: 무음 `600ms` 연속 감지
- 최소 음성: `350ms` 미만은 잡음으로 제외. 기본 20ms 프레임에서는 실제 누적
  음성이 `360ms`에 도달할 때 처음 통과한다.
- 프리롤: 발화 직전 최대 `200ms` 포함
- 최대 발화: `15초`에서 강제 분할

민감도 `3` 적용과 STT 진단값 기반 차단은 실제 아이 음성, 무음, 주변 소음,
기기별 QA 분포를 확보한 뒤 별도로 결정한다.

## 남은 운영 검증

1. 배포된 LiveKit·STT·Spring 주소로 실제 통화 E2E 검증
2. STT timeout과 Spring 5xx 상황에서 재시도·실패 격리 확인
3. 장시간 통화에서 큐 적체와 지연시간 확인
4. Manager 재시작 상황에서 실행 중 Agent 정합성 확인

## 공식 참고

- [LiveKit Python RTC SDK](https://docs.livekit.io/reference/python/livekit/rtc/)
- [Track 관리와 선택 구독](https://docs.livekit.io/intro/basics/rooms-participants-tracks/tracks/)
- [Python AccessToken](https://docs.livekit.io/reference/python/livekit/api/access_token.html)
