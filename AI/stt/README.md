# LiveKit 아이 음성 STT Agent

지정 통화방에 구독 전용 Agent로 접속하고 아이 microphone audio track만 선택 구독한다.
현재 최소 단계는 WebRTC VAD로 발화 시작·종료를 판정하고 발화 단위 PCM 버퍼를 만드는 데까지 구현한다.
STT와 Spring 전달은 다음 단계에서 연결한다.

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

1. STT Provider 인터페이스 연결
2. 발화 PCM을 확정 STT로 변환
3. 확정 STT를 Spring 내부 API로 전달
4. 같은 발화 재시도에서 동일 eventId 유지

## 공식 참고

- [LiveKit Python RTC SDK](https://docs.livekit.io/reference/python/livekit/rtc/)
- [Track 관리와 선택 구독](https://docs.livekit.io/intro/basics/rooms-participants-tracks/tracks/)
- [Python AccessToken](https://docs.livekit.io/reference/python/livekit/api/access_token.html)
