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
  → 현재는 길이 메타데이터만 로그
```

Agent는 `auto_subscribe=False`로 접속한다. 부모 참가자, 화면 공유 오디오, 카메라와 data track은 구독하지 않는다.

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

응답에는 원문 음성 없이 인식 텍스트, 음성 길이, 순수 추론 시간, 모델과 device만 포함한다.
기본 입력 제한은 파일 10 MiB, 발화 길이 0.2~15초다. GPU 추론은 한 프로세스 안에서
직렬화하여 동시에 같은 모델을 조작하지 않도록 한다.

CPU에서는 merged 모델을 CTranslate2 INT8로 한 번 변환하고
`STT_MODEL_BACKEND=faster-whisper`, `STT_MODEL_DEVICE=cpu`,
`STT_COMPUTE_TYPE=int8`을 사용한다. GPU에서는 원본 merged 모델에
`STT_MODEL_BACKEND=transformers`, `STT_MODEL_DEVICE=cuda:0`을 사용한다.
Docker, 외부 GPU 서버, 로컬 터널 실행 방법은 [`DEPLOYMENT.md`](DEPLOYMENT.md)를 따른다.

```powershell
python -m unittest discover -s AI/stt/tests -p "test_*.py"
```

필수 환경 변수는 [`.env.example`](.env.example)을 따른다. 로그에는 오디오 원문이나 STT 문장을 남기지 않는다.

## 현재 서비스와 통합 확인

로컬 LiveKit과 Spring 실행 방법은 [`Backend/LIVEKIT_VERIFICATION.md`](../../Backend/LIVEKIT_VERIFICATION.md)를 따른다.

1. LiveKit과 Spring을 실행한다.
2. Agent에 Spring과 동일한 `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`을 설정한다.
3. 실제 통화의 `callRoomId`, `childId`를 `STT_CALL_ROOM_ID`, `STT_CHILD_ID`에 설정하고 Agent를 실행한다.
4. 아이 화면에서 해당 통화에 입장해 마이크로 말한다.
5. Agent 로그의 `Child utterance detected duration_ms=... speech_ms=...`를 확인한다.

로컬 검증 페이지를 사용할 때는 방 이름을 `call-room-{callRoomId}`, 참가자 identity를
`child-{childId}-room-{callRoomId}`로 맞춘다. 운영 LiveKit 비밀키는 로컬 파일이나 저장소에 기록하지 않는다.

이 단계에서는 LiveKit 연결, 아이 트랙 필터, 발화 구간까지만 확인한다. STT 문장과 Spring 내부 API 호출은 확인할 수 없다.

## VAD 기준값

- WebRTC 민감도: `2` (`0`은 덜 엄격, `3`은 가장 엄격)
- 발화 시작: 음성 `60ms` 연속 감지
- 발화 종료: 무음 `600ms` 연속 감지
- 최소 음성: `200ms` 미만은 잡음으로 제외
- 프리롤: 발화 직전 최대 `200ms` 포함
- 최대 발화: `15초`에서 강제 분할

기준값은 MVP 러프값이다. 실제 아이 음성, 주변 소음, 기기별 테스트 결과로 조정한다.

## 다음 최소 단계

1. LiveKit VAD 발화 PCM을 STT 추론 계층 또는 API에 연결
2. 확정 STT를 Spring 내부 API로 전달
3. 같은 발화 재시도에서 동일 eventId 유지
4. timeout·재연결·실패 격리 E2E 검증

## 공식 참고

- [LiveKit Python RTC SDK](https://docs.livekit.io/reference/python/livekit/rtc/)
- [Track 관리와 선택 구독](https://docs.livekit.io/intro/basics/rooms-participants-tracks/tracks/)
- [Python AccessToken](https://docs.livekit.io/reference/python/livekit/api/access_token.html)
