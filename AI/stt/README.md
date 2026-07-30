# LiveKit 아이 음성 STT Agent

지정 통화방에 구독 전용 Agent로 접속하고 아이 microphone audio track만 선택 구독한다.
현재 최소 단계는 오디오 프레임 수신까지 구현하며 VAD, STT, Spring 전달은 다음 단계에서 연결한다.

## 현재 흐름

```text
LiveKit call-room-{callRoomId}
  → child-{childId}-room-{callRoomId} 참가자 확인
  → KIND_AUDIO + MICROPHONE track만 구독
  → 16 kHz mono 오디오 프레임 콜백
  → 현재는 폐기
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

## 다음 최소 단계

1. 프레임 콜백에 VAD 연결
2. 발화 종료 단위 PCM 버퍼 생성
3. STT Provider 인터페이스 연결
4. 확정 STT를 Spring 내부 API로 전달
5. 같은 발화 재시도에서 동일 eventId 유지

## 공식 참고

- [LiveKit Python RTC SDK](https://docs.livekit.io/reference/python/livekit/rtc/)
- [Track 관리와 선택 구독](https://docs.livekit.io/intro/basics/rooms-participants-tracks/tracks/)
- [Python AccessToken](https://docs.livekit.io/reference/python/livekit/api/access_token.html)

