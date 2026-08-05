# 통화 복귀·그림 보존 E2E

이 디렉터리는 브라우저 mock 회귀 테스트와 실제 LiveKit 통합 테스트를 분리한다. 두 종류 모두 실제 React 라우트, sessionStorage, IndexedDB, 캔버스와 API 호출 순서를 실행한다. mock 모드는 Vite의 `e2e` 모드에서만 LiveKit SDK 모듈을 테스트 대역으로 치환하며 운영 빌드에는 포함되지 않는다.

## 요구 환경

- Node.js 22
- 프로젝트에서 사용하는 npm
- Chromium: `npx playwright install chromium`

설치 후 Frontend 디렉터리에서 실행한다.

```powershell
npm ci
npx playwright install chromium
npm run test:e2e
```

headed/UI 모드와 통화 재접속 묶음만 실행하는 명령은 다음과 같다.

```powershell
npm run test:e2e:headed
npm run test:e2e:ui
npm run test:e2e:call-reconnect
```

mock 테스트는 각 테스트가 독립 BrowserContext와 고유 메모리 상태를 사용한다. 부모/아이 동시 시나리오는 서로 다른 BrowserContext를 사용한다. sessionStorage와 IndexedDB는 컨텍스트 종료로 격리되며 운영 계정, 운영 Redis, 운영 S3 데이터는 사용하지 않는다. 긴 고정 sleep 대신 API 호출 수, 연결 overlay, snapshot revision과 종료 응답을 기다린다. 캔버스 복구는 OS별 screenshot 대신 PNG data URL과 revision으로 비교한다.

## 자동 검증 범위

`e2e/mock/call-reconnect.spec.ts`는 다음을 검증한다.

- 부모/아이 저장 세션 우선 복원과 새 LiveKit 토큰 사용
- 아이 ACTIVE 방에서 초대 링크 재검증 및 `CHILD_ALREADY_IN_CALL` 회피
- 다른 방·다른 아이 guest session 폐기
- 부모/아이 순차 새로고침, 같은 callRoomId, 단일 활성 Room
- reconnecting/reconnected overlay와 종료 API 미호출
- 동시 disconnect의 토큰 재발급 single-flight
- Spring access token refresh 최종 실패의 로그인 화면 전환과 guest session 만료 UI 구분
- 일시 오류의 세션 보존 및 명확한 방 종료 코드만 종료 처리

`e2e/mock/drawing-preservation.spec.ts`는 다음을 검증한다.

- debounce snapshot 저장, 새로고침 후 최신 PNG/revision 복구, 복구 직후 중복 저장 방지
- 아이 IndexedDB fallback 복구와 부모·아이 양방향 LiveKit 그림 동기화
- 복구 후 새 그림이 더 높은 revision으로 저장됨
- 명시적 종료 시 snapshot flush → PNG URL 발급 → S3 PUT → diary drawing 연결 → 방 종료 순서
- S3 실패 시 snapshot 보존, 안내 UI, 단일 재시도 성공

mock 테스트의 S3 URL, 토큰과 API 응답은 테스트 프로세스 안에서만 생성된다. 실제 서명 URL이나 OAuth 자격증명은 사용하지 않는다.

## 실제 Backend·Redis·LiveKit 통합

실제 통합 테스트는 CI에서 실행하지 않는다. 현재 저장소 CI에는 격리된 DB seed API, 테스트 OAuth 계정, S3 버킷 정리 권한과 LiveKit webhook 대상이 제공되지 않기 때문이다. 운영 인증 우회나 테스트 전용 운영 백도어를 추가하지 않았다.

로컬 인프라는 저장소 루트의 `infra/dev/README.md` 절차를 따른다. 요약하면 다음과 같다.

```powershell
Copy-Item infra\dev\.env.example infra\dev\.env
docker compose --env-file infra/dev/.env -f infra/dev/compose.yml up -d
docker compose --env-file infra/dev/.env -f infra/dev/compose.yml ps
```

로컬 Backend에는 테스트 DB/MySQL과 Redis를 연결하고, LiveKit webhook URL을 `http://host.docker.internal:8080/api/webhooks/livekit`로 설정한다. 테스트 전용 부모로 로그인해 ACTIVE 방과 초대 링크를 만든 뒤, 브라우저 개발자 도구에서 LiveKit 토큰을 제외한 부모 session snapshot과 guest session snapshot을 준비한다. `e2e/.env.example`을 참고하여 현재 PowerShell 세션에만 값을 넣는다.

```powershell
$env:CALL_E2E_WEB_URL='https://localhost:8443'
$env:CALL_E2E_PARENT_ACCESS_TOKEN='<test-only-token>'
$env:CALL_E2E_PARENT_SESSION_JSON='<parent-session-json>'
$env:CALL_E2E_GUEST_SESSION_JSON='<guest-session-json>'
npm run test:e2e:integration
```

이 테스트는 실제 부모/아이 BrowserContext로 같은 방에 접속하고 부모와 아이를 순차 새로고침한다. 실제 45초 유예 만료 시나리오는 Backend의 테스트 환경 유예 시간을 5~10초로 주입하고 다음 상태를 조건 기반으로 확인한다.

1. 참가자 이탈 후 Redis에 재접속 유예 key가 생성된다.
2. 유예 안에 새 토큰으로 복귀하면 key가 제거되고 방은 ACTIVE를 유지한다.
3. 다시 이탈해 유예가 끝날 때까지 Redis key 소멸 또는 방 상태 ENDED를 polling한다.
4. 이후 토큰 재발급이 `INVALID_STATUS_TRANSITION`을 반환하고 종료 UI가 나타난다.

프로덕션 기본 45초 값은 변경하지 않으며 `waitForTimeout(45000)` 같은 고정 대기는 사용하지 않는다. Redis key와 방 상태를 조회할 격리된 테스트 hook이 현재 없어서 이 두 Backend 수명주기 검증은 CI 자동화 대상에서 제외되고, 브라우저의 유예 내 복귀/종료 UI 분기는 mock 회귀 테스트가 담당한다.

## CI와 실패 산출물

GitLab merge request와 develop의 Frontend 변경에서 `e2e_call_regression` job이 mock E2E를 실행한다. retry는 0으로 두어 flaky를 숨기지 않는다. 실패 시 7일 동안 다음 artifact를 보관한다.

- `playwright-report/`
- `test-results/`의 trace, screenshot, video

실패를 로컬에서 재현할 때는 HTML report를 연다.

```powershell
npx playwright show-report
```

실제 통합 테스트 데이터는 실행마다 새 ACTIVE 방/초대를 사용하고 완료 후 테스트 계정의 방·diary·S3 object와 Redis key를 별도로 정리한다. 비밀값과 생성된 `.env`는 커밋하지 않는다.
