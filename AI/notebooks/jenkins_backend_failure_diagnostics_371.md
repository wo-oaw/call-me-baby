# Jenkins 백엔드 배포 실패 진단 개선

## 문서 정보

- 관련 Jira: `S15P11B101-371`
- 선행 롤백 Jira: `S15P11B101-370`
- 작업 브랜치: `feat/#371`
- 작성일: 2026-08-04
- 작업 범위: 백엔드 헬스 체크 실패 시 Jenkins 진단 로그 자동 수집

## 1. 문제 상황

`S15P11B101-366` 병합 배포에서 Gradle 테스트, `bootJar`, Docker 이미지 생성과 푸시는 성공했다. EC2에서 Compose 컨테이너도 시작됐지만 Jenkins의 백엔드 헬스 체크는 다음 오류를 반복하다가 5분 뒤 중단됐다.

```text
curl: (56) Recv failure: Connection reset by peer
curl: (52) Empty reply from server
Timeout has been exceeded
Finished: ABORTED
```

기존 Jenkinsfile은 헬스 체크 단계의 `post { failure }`에서 컨테이너 로그를 수집했다. 그러나 타임아웃 결과가 `FAILURE`가 아니라 `ABORTED`로 분류되어 진단 블록이 실행되지 않았다.

Compose가 백엔드 컨테이너를 다시 만들면서 장애가 발생했던 이전 컨테이너 로그도 사라졌다. 롤백 후 확인한 현재 컨테이너는 `healthy`, `exitCode=0`, `oomKilled=false`, `restartCount=0`이었으므로 당시 장애 원인을 사후 확정할 수 없었다.

## 2. 기존 방식

```text
헬스 체크 실패 반복
  → 5분 타임아웃
  → Jenkins 결과 ABORTED
  → post failure 조건 불충족
  → 컨테이너 상태와 로그 미수집
```

기존 진단 명령도 실행 중인 컨테이너 중심의 `docker compose ps`와 최근 로그만 확인했다. 종료된 컨테이너, 종료 코드, OOM 여부, 재시작 횟수와 순간 자원 사용량은 확인하지 않았다.

## 3. 개선 방식

### 3.1 비정상 결과 전체 처리

`post { failure }`를 `post { unsuccessful }`로 변경했다.

`unsuccessful`은 정상 성공이 아닌 다음 결과에서 실행된다.

- `FAILURE`
- `ABORTED`
- `UNSTABLE`

이번과 같은 헬스 체크 타임아웃에서도 진단 정보가 Jenkins 로그에 남는다.

### 3.2 전체 컨테이너 상태

```bash
docker compose ps -a
```

`-a`를 사용해 실행 중인 컨테이너뿐 아니라 종료됐거나 시작에 실패한 컨테이너도 출력한다.

### 3.3 종료 상태

`docker inspect`로 다음 값을 수집한다.

| 값 | 의미 |
| --- | --- |
| `status` | 실행, 종료, 재시작 상태 |
| `exitCode` | 컨테이너 프로세스 종료 코드 |
| `oomKilled` | 메모리 부족 강제 종료 여부 |
| `restartCount` | Docker 자동 재시작 횟수 |
| `error` | Docker 런타임 오류 |

수집 대상은 백엔드, Redis, 관심사 AI, 다이어리 AI다.

### 3.4 자원 사용량

```bash
docker stats --no-stream
```

CPU, 메모리, 네트워크, 디스크 입출력과 프로세스 수를 한 번 출력한다. `--no-stream`을 사용하므로 Jenkins 작업을 계속 점유하지 않는다.

### 3.5 최근 로그

```bash
docker compose logs --no-color --timestamps --tail=200 \
  backend redis interest-ai diary-ai
```

색상 제어 문자를 제거하고 시각을 포함한 최근 200줄을 수집한다. 여러 컨테이너의 오류 시점을 비교할 수 있다.

각 진단 명령에는 `|| true`를 적용했다. 일부 컨테이너가 존재하지 않거나 진단 명령 하나가 실패해도 나머지 자료 수집을 계속하기 위한 처리다.

진단 블록 전체에는 2분 제한을 적용했다. EC2 SSH나 Docker 명령이 응답하지 않더라도 Jenkins 후처리가 무기한 대기하지 않는다.

## 4. 전후 비교

| 항목 | 개선 전 | 개선 후 |
| --- | --- | --- |
| 타임아웃 로그 수집 | 실행되지 않음 | `ABORTED`에서도 실행 |
| 종료 컨테이너 확인 | 제한적 | `ps -a`로 확인 |
| 종료 원인 | 애플리케이션 로그 추정 | 종료 코드와 OOM 정보 확인 |
| 재시작 반복 | Jenkins 연결 오류로만 표시 | 재시작 횟수 확인 |
| 자원 상태 | 확인 불가 | CPU와 메모리 순간값 확인 |
| 관련 서비스 비교 | 일부 로그 100줄 | 4개 서비스 로그 200줄과 시각 확인 |

## 5. 기대 효과

이 변경은 장애를 자동 복구하지 않는다. 배포 실패 순간의 상태를 Jenkins 빌드 로그에 보존해 다음 원인들을 구분할 수 있게 한다.

- Spring 애플리케이션 기동 실패
- 설정 바인딩과 Bean 생성 실패
- Redis 연결 또는 명령 실패
- JVM 또는 컨테이너 메모리 부족
- 백엔드 자동 재시작 반복
- AI나 Redis 선행 서비스 장애
- 단순 헬스 체크 시점 부족

진단 명령은 헬스 체크 단계가 비정상 종료됐을 때만 실행되는 읽기 작업이므로 정상 배포 경로와 서비스 데이터에는 영향을 주지 않는다.

## 6. 검증 방법

Jenkinsfile 변경 자체만으로는 운영 컨테이너를 의도적으로 실패시켜 검증하지 않는다. 다음 백엔드 배포에서 헬스 체크가 정상 통과하면 진단 블록은 실행되지 않아야 한다.

추후 개발 환경에서 헬스 체크 URL을 일시적으로 존재하지 않는 경로로 지정한 검증 작업을 별도로 실행하면 다음 제목이 Jenkins 로그에 출력되는지 확인할 수 있다.

```text
=== container status ===
=== container exit state ===
=== container resource usage ===
=== recent container logs ===
```

## 7. 비동기 큐 후속 적용 순서

비동기 큐는 진단 개선을 먼저 병합한 뒤 별도 Jira와 브랜치에서 진행한다.

```text
큐 코드 배포와 Worker 비활성화
  → 백엔드 기동과 헬스 체크 확인
  → Worker만 활성화
  → Redis Stream과 재시도 로그 확인
  → 노출·선택 API 큐 적재 활성화
```

코드 배포, Worker 활성화와 API 전환을 나누면 어느 단계에서 장애가 발생했는지 구분할 수 있다.

## 8. 알게 된 점

Jenkins의 `FAILURE`와 `ABORTED`는 서로 다른 결과다. 타임아웃을 사용하는 단계에서는 `failure` 조건만으로 장애 진단을 보장할 수 없다.

컨테이너에 자동 재시작 정책이 있으면 외부에서는 연결 재설정만 반복되어 애플리케이션 오류가 숨겨질 수 있다. 종료 코드와 재시작 횟수를 애플리케이션 로그와 함께 남겨야 한다.

장애 로그는 컨테이너 교체 전에 수집해야 한다. 재배포 후 정상 컨테이너의 로그만으로는 이전 장애 원인을 복원할 수 없다.
