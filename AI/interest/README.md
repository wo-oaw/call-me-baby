# 관심사 카탈로그 v1

> `#145`부터 실시간 기능은 관심사를 자동 확정하지 않고 토픽 후보와
> 부모의 현재 대화 선호를 수집한다. 변경된 제품 프로세스와 단계별 구현
> 범위는 [실시간 토픽·관심사 후보 파이프라인 명세](TOPIC_PIPELINE_SPEC.md)를
> 따른다.

현재 최소 구현은 단일 발화 분석, 통화 세션 누적, FastAPI 내부 API와
Redis 영속화를 포함한다. 세션 계층은 중복 이벤트, 토픽별 발화·선호,
부모 `CONTINUE/SKIP`, 토픽 쿨다운을 다룬다. 인메모리 구현은 도메인 규칙과
단위 테스트에 남겨두고 실제 API 요청은 같은 계약을 Redis에 저장한다.

## 폴더 구조

```text
interest/
├─ topic_*.py      실시간 토픽 분석·세션·FastAPI 서비스
├─ redis_*.py      Redis 세션 저장소
├─ poc/            실험 스크립트와 평가 데이터·결과
├─ tools/          개인정보를 남기지 않는 데이터 집계 도구
├─ tests/service/  실시간 서비스 계층 테스트
└─ *.py, *.json    서비스 추출기와 버전 고정 설정
```

## 목적

3~7세 아이의 STT 발화에서 서비스가 지원하는 관심사 후보를 찾기 위한 기준 목록이다.
모델 학습 데이터가 아니라 Kiwi 별칭 매칭과 multilingual-E5 의미 검색에서 공통으로 사용한다.

카탈로그 v1은 10개 대분류와 51개 세부 관심사로 구성한다. 모든 항목은 MVP 기본 제공 목록이므로 백엔드 시드 시 `is_default=true`, `is_active=true`를 사용한다. 여기서 `is_default`는 시스템이 제공하는 카탈로그라는 의미이며, 아이에게 해당 관심사가 자동 선택되었다는 의미가 아니다.

## 분류 구성 근거

10개 대분류와 51개 세부 관심사는 특정 교육과정의 항목을 그대로 옮긴 공식 분류가 아니라, 서비스 목적에 맞게 재구성한 제품 분류 체계다. 각 자료는 다음 역할로 사용한다.

### 교육과정: 관심 영역 누락 방지

- 교육부·보건복지부의 [2019 개정 누리과정](https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=312&boardSeq=79419&lev=0)은 3~5세를 대상으로 `신체운동·건강`, `의사소통`, `사회관계`, `예술경험`, `자연탐구`의 다섯 영역을 제시한다. 이 다섯 영역을 관심 영역의 누락을 방지하는 기준으로 사용한다.
- 누리과정만으로 직접 포괄하기 어려운 6~7세 범위는 교육부의 [2022 개정 초등학교 교육과정](https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=141&boardSeq=93458&lev=0&searchType=null&statusYN=W) 중 저학년 통합교과인 `바른 생활`, `슬기로운 생활`, `즐거운 생활`을 보조 기준으로 사용한다.

### 미디어 조사: 디지털 관심 영역 포함

[한국언론진흥재단 어린이 미디어 이용 조사](https://www.kpf.or.kr/front/research/consumerDetail.do?mode=W&seq=591511)는 어린이의 미디어 기기와 온라인 동영상 이용이 일상 경험의 일부임을 보여준다. 이를 근거로 전통적인 놀이·교육 영역만으로 분류하지 않고 `디지털게임·기술`, `캐릭터·작품 세계`, `사진·영상 만들기` 등 미디어 기반 관심사를 카탈로그에 포함한다.

### AI-Hub: 어휘 및 데이터 검증

[AI-Hub 아동 자유대화 음성 데이터](https://aihub.or.kr/aihubdata/data/view.do?aihubDataSe=data&currMenu=115&dataSetSn=108&topMenu=100)는 카탈로그 v1.1의 별칭 범위를 점검하는 데 사용했다. 서비스 대상인 3~7세 라벨만 집계하고, 원문 발화·파일명·녹음자 식별자는 결과에 저장하지 않는다.

- 실제 아동 발화에 등장하는 관심 주제와 표현 확인
- 별칭, 유아 표현, STT 표기 변형 보완
- 관심사별 탐지 재현율과 오탐률 검증
- 실제 데이터에 따른 관심사 병합·분리

AI-Hub의 대화 주제는 수집 과정에서 주어진 주제일 수 있으므로, 발화에 등장했다는 사실만으로 아이의 지속 관심사 정답으로 사용하지 않는다. 반복 빈도가 높더라도 기존 관심사에 의미가 명확하게 귀속되지 않는 `학교`, `학원`, `숙제` 같은 표현은 다른 항목에 억지로 매핑하지 않는다.

집계 도구는 다음과 같이 실행한다.

```bash
python tools/analyze_aihub_catalog.py "/path/to/자유대화 음성(소아, 유아)" \
  --candidate 우유 --candidate 치과 --candidate 기침 \
  --output /tmp/catalog-analysis.json
```

## 관심사 추출이 필요한 이유

Hidi와 Renninger의 [관심 발달 4단계 모형](https://doi.org/10.1207/S15326985EP4102_4)은 관심을 `촉발된 상황적 관심`, `유지된 상황적 관심`, `발달 중인 개인적 관심`, `잘 발달된 개인적 관심`으로 구분한다. 이에 따르면 한 번 등장한 대화 주제와 반복적으로 유지되는 개인의 관심은 동일하지 않다.

따라서 이 기능의 목적은 단어 출현 횟수만 세는 것이 아니라, 부모가 알려준 사전 관심사와 아이의 선호 표현, 통화 내 반복, 여러 통화에 걸친 재등장을 함께 관찰하여 일시적인 대화 주제와 비교적 지속적인 관심사를 구분하는 것이다.

## 관심사 판단 기준

- `사전 관심사`: 부모가 직접 등록하고 확인한 관심사. 가장 강한 사전 정보로 사용한다.
- `최근 주제`: 이번 통화에서 등장했지만 선호나 지속성이 확인되지 않은 사건·대상
- `관심사 후보`: 아이가 명시적으로 좋아한다고 표현했거나, 서로 다른 통화에서 자발적으로 반복한 주제
- `지속 관심사`: 부모가 승인한 관심사 또는 여러 관찰 근거가 누적된 관심사

MVP에서는 다음 원칙을 사용한다.

| 관찰 근거 | MVP 처리 |
| --- | --- |
| 부모가 사전에 등록 | `USER / ACTIVE` 관심사로 사용 |
| 아이가 “좋아해”, “또 하고 싶어”처럼 선호를 명시 | `AI / PENDING` 후보로 제안 |
| 서로 다른 통화에서 같은 주제를 반복 | `AI / PENDING` 후보로 제안 |
| 한 통화에서만 여러 번 언급하고 선호 표현은 없음 | 최근 주제로만 기록 |
| 한 번 우연히 언급 | 관심사로 등록하지 않음 |
| “싫어”, “안 하고 싶어”처럼 부정 선호를 표현 | 긍정 관심사 후보에서 제외 |

같은 통화 안의 반복 횟수는 현재 대화의 중요도를 보여줄 수 있지만, 지속성을 증명하지는 않는다. 부모의 사전 등록과 아이 본인의 명시적 선호는 서로 다른 근거로 보존한다.

```text
"레고가 제일 좋아"              -> 명시적 선호가 있는 관심사 후보
"오늘 동물원에 갔어"            -> 한 번의 체험 주제이므로 보류
서로 다른 통화에서 공룡을 반복   -> 지속 가능성이 있는 관심사 후보
"축구는 싫어"                   -> 긍정 관심사 후보에서 제외
부모만 "야구 좋아해?"라고 질문  -> 아이의 긍정 응답 없이는 점수에 반영하지 않음
```

## MVP 추출 흐름

1. Kiwi가 STT 문장을 형태소로 분리하고 명사·고유명사·동사 원형 등을 추출한다.
2. 추출 결과를 대표 명칭과 별칭에 매칭하여 관심사 후보를 빠르게 만든다.
3. multilingual-E5-small이 별칭의 완전 일치 여부와 별개로 전체 발화와 관심사 `name + description`의 의미 유사도를 계산한다. 별칭 포함 passage 실험에서는 여기에 `aliases`를 추가한다.
4. 선호·부정 표현, 화자, 통화 내 빈도와 이전 통화의 재등장 여부를 규칙으로 합산한다.
5. 기준을 넘은 항목만 부모 승인 대상인 `PENDING` 후보로 전달한다.

Kiwi는 형태소와 품사를 찾는 도구이므로 `눈`이 신체인지 날씨인지와 같은 서비스 관심사 의미를 최종 결정하지 않는다. E5는 전체 문장의 의미를 반영할 수 있지만, 짧거나 문맥이 부족한 발화에서는 의미를 안정적으로 구분하기 어렵다.

## Kiwi 후보 추출 PoC

### 구현 범위

`interest_extractor.py`는 아이의 확정 STT 한 문장을 입력받아 다음 결과를 반환한다.

- Kiwi 형태소 분석 결과
- 대표 명칭과 별칭에 일치하는 모든 관심사 후보
- 부모 화면에서 사용할 세부 관심사명과 카테고리명
- 일치한 별칭과 출현 횟수

동일한 별칭이 여러 관심사에 포함되면 하나를 임의로 선택하지 않고 모두 반환한다. 예를 들어 `의사`는 `건강·안전`과 `직업·지역사회` 후보를 함께 반환한다.

이번 PoC는 형태소 기반 후보 생성만 담당한다. E5 유사도, 선호·부정 표현, 화자 문맥, 통화 간 누적과 `PENDING` 판정은 포함하지 않는다. 따라서 `축구가 싫어`에서도 `공놀이·구기운동`을 어휘 후보로 반환하며, 후속 단계가 부정 선호를 판정해야 한다.

### 로컬 실행

Python 3.11 이상 환경에서 실행한다.

```bash
cd AI/interest
python -m venv .venv
```

Windows:

```bash
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe interest_extractor.py --text "나는 레고로 우주선을 만드는 게 제일 좋아."
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

Linux:

```bash
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python interest_extractor.py --text "나는 레고로 우주선을 만드는 게 제일 좋아."
.venv/bin/python -m unittest discover -s tests -v
```

전체 샘플을 한 번에 확인할 수도 있다.

```bash
python interest_extractor.py --sample-file poc/samples/sample_utterances.json
```

### 출력 예시

```json
{
  "text": "나는 커서 의사가 되고 싶어.",
  "candidates": [
    {
      "interestKey": "HEALTH_SAFETY",
      "interestName": "건강·안전",
      "categoryCode": "SELF_SOCIAL",
      "categoryName": "나·감정·관계",
      "matchedAliases": [
        {
          "alias": "의사",
          "methods": ["MORPHEME"],
          "occurrenceCount": 1
        }
      ],
      "totalOccurrences": 1
    },
    {
      "interestKey": "JOBS_COMMUNITY",
      "interestName": "직업·지역사회",
      "categoryCode": "SELF_SOCIAL",
      "categoryName": "나·감정·관계",
      "matchedAliases": [
        {
          "alias": "의사",
          "methods": ["MORPHEME"],
          "occurrenceCount": 1
        }
      ],
      "totalOccurrences": 1
    }
  ]
}
```

샘플 실행 결과와 현재 한계는 [PoC 검증 결과](poc/samples/poc_result.md)에 기록한다.

한 글자 후보의 2~3어절 문맥 N-gram 비교 실험은 다음 명령으로 재현한다.

```bash
python -m poc.ngram_experiment --repeat 50
```

비교 실험은 기존 Kiwi 후보 추출 결과를 변경하지 않고, 동일한 20개 문장에 기본 방식과 문맥 N-gram 방식을 각각 적용한다.

## 최종 Kiwi MVP 판정

현재 `#115` 범위는 E5 연결 전의 Kiwi 기반 후보 생성과 규칙 판정이다. 전체 관심사 파이프라인에서 multilingual-E5-small은 이후 의미 유사도 단계로 추가한다.

- 입력: 아이의 확정 STT만 사용
- `STRONG_DIRECT`: 두 글자 이상 대표 명칭·별칭이 형태소 단위로 명확히 일치
- `CONTEXT_REQUIRED`: 한 글자 명사가 2~3어절 안의 구분 문맥과 일치
- `POSITIVE`: `좋아하다`, `제일/가장 좋다`, `재미있다`, `또/계속 하고 싶다`처럼 명확한 선호
- `NEGATIVE`: `싫다`, `안 좋아하다`, `좋아하지 않다`, `하고 싶지 않다`처럼 명확한 비선호
- `UNKNOWN`: 관심사는 추출됐지만 긍정·부정을 확정할 수 없음
- `eligibleForPending`: `POSITIVE` 1회 또는 `UNKNOWN`이 서로 다른 아이 발화에서 2회 등장

`NEGATIVE`와 긍정·부정 충돌은 `PENDING` 대상에서 제외한다. 같은 발화에서 여러 번 나온 관심사는 반복 1회로 계산한다. 이는 부모에게 확인할 후보를 만드는 기준이며 관심사를 자동으로 `ACTIVE`로 바꾸는 기준이 아니다.

```bash
python mvp_interest_extractor.py --text "공룡 좋아해." --text "티라노를 또 봤어."
python -m poc.mvp_experiment --repeat 100 --summary
```

고정 테스트셋은 `poc/samples/mvp_interest_test_v1.json`에 있으며, E5 정확도나 최종 통합 파이프라인 정확도를 평가하는 데이터가 아니다.

## E5 의미 후보와 하이브리드 판정

`e5_interest_retriever.py`는 아이 발화를 `query:`, 51개 관심사 문서를 `passage:`로 임베딩한다. 관심사 벡터는 Worker 시작 시 한 번 계산해 메모리에 보관하고, 요청에서는 아이 발화 벡터만 생성한다. 51개 규모이므로 Redis나 벡터 DB는 사용하지 않는다.

`hybrid_interest_extractor.py`는 절별로 다음 순서를 수행한다.

1. Kiwi 별칭 후보와 E5 Top 3 검색 결과 생성
2. Kiwi 직접 후보는 유지하고, E5-only 후보는 유사도 0.60 이상인 Top 1만 채택
3. 후보 합집합 생성
4. 합친 후보에 선호·부정·반복 규칙을 한 번 적용

E5 자체는 감정 모델이 아니므로 유사도 점수로 긍정·부정을 결정하지 않는다. 다만 E5-only 후보도 최종 하이브리드 단계에서 같은 절의 선호 표현과 연결한다.

```bash
python e5_interest_retriever.py --text "아주 옛날의 거대한 생물이 궁금해"
python hybrid_interest_extractor.py --text "아주 옛날의 거대한 생물을 좋아해"
python -m poc.e5_experiment --repeat 3 --summary
python -m poc.hybrid_holdout_experiment --summary
```

현재 `e5_hybrid_config_v1.json`은 유사도 0.70 이상을 단일 발화 추천, 0.60~0.69를 서로 다른 두 발화 누적 추천으로 구분한다. Top 1·2위 점수 차는 후보 제외 조건에서 제거했지만 진단 로그에는 계속 기록한다. 두 유사도 기준은 운영 확정값이 아니며 개발 로그 분포를 바탕으로 재보정한다.

## 별칭 정책

별칭은 대표 명칭, 일상적인 동의어, 유아 표현, 흔한 표기 변형과 일부 대표 작품·브랜드명으로 구성한다. 별칭이 많아지면 탐지 범위는 넓어지지만, 일반적이거나 중의적인 표현이 늘어나면 오탐도 증가하므로 개수 자체를 목표로 하지 않는다.

- 두 글자 이상의 명확한 별칭만 MVP의 단독 매칭 근거로 사용한다.
- 한 글자 별칭은 MVP 카탈로그에서 제외한다.
- 여러 관심사에 들어갈 수 있는 별칭은 삭제할 필요는 없지만, 해당 별칭 하나만으로 관심사를 확정하지 않는다.
- `눈`, `새`, `달`과 같은 중의적 표현은 추후 문맥 판별 모델을 도입할 때 약한 별칭으로 다시 추가할 수 있다.
- E5에는 별칭만 입력하지 않고 관심사 이름과 설명을 함께 임베딩한다.

## 저장 이름과 실시간 표시 이름

- `name`: 관심사 선택 UI, MySQL 관심사 마스터, 통화 후 관심사 저장에 사용하는 안정적인 이름
- `realtimeName`: 직접·문맥·의미 매칭 방식과 무관하게 실시간 추천 제목에 사용하는 짧은 이름
- 매칭된 원문 별칭은 `evidence.matchedAliases`에만 보존하고 부모 UI에는 노출하지 않는다.
- `catalogInterestName`과 `key`는 실시간 표시 이름과 무관하게 유지하므로 기존 DB와 Redis 계약을 바꾸지 않는다.

## 추후 문맥 판별 단계

실시간 지연 시간이 검증된 문맥 판별 모델을 추가할 경우에도 모든 관심사를 처음부터 모델에 질의하지 않는다. Kiwi와 E5가 상위 후보를 먼저 좁힌 뒤, 문맥 모델이 아이의 현재 발화와 앞뒤 대화, 화자, 후보 관심사를 함께 보고 다음을 판정한다.

- 어떤 의미로 사용된 표현인지
- 아이 자신의 관심인지 부모가 제시한 질문인지
- 긍정 선호, 부정 선호 또는 단순 경험 언급인지
- 일시적인 대화 주제인지 관심사 후보인지

이 단계가 추가되면 한 글자·중의적 별칭은 후보를 확정하는 규칙이 아니라 문맥 모델에 검토를 요청하는 약한 신호로 복원한다. 문맥 모델의 응답이 늦어지면 실시간 대화 경로를 막지 않고, 발화 묶음 또는 통화 종료 후 비동기로 처리한다.

## 데이터 사용 규칙

- 관심사 점수는 아이의 확정 STT를 중심으로 계산한다.
- 부모 STT는 아이의 짧은 대답을 해석하거나 부모가 먼저 제시한 주제를 구분하는 문맥으로만 사용한다.
- AI는 카탈로그에 없는 새 관심사를 임의로 생성하지 않는다.
- AI 결과는 자동으로 활성화하지 않고 부모 승인 대상인 `PENDING` 후보로만 전달한다.
- 이미 `ACTIVE` 또는 `REJECTED`인 관심사는 새 후보에서 제외한다.

## 식별자 연결

`key`는 AI 설정에서 사용하는 안정적인 식별자다. MySQL의 숫자 `interestId`를 이 파일에 고정하지 않는다.

통화 시작 시 Spring이 활성 관심사 목록을 전달하면 AI Worker가 `name`을 기준으로 카탈로그의 설명과 별칭을 연결한다.

```json
{
  "interestId": 5,
  "name": "블록·구조물 만들기",
  "category": "놀이·구성"
}
```

## 실행 환경

카탈로그 작성, Kiwi 형태소 분석과 별칭 매칭은 로컬 CPU에서 개발한다.

E5 임베딩을 연결하는 단계부터 GPU 서버에서 정확도와 추론 지연 시간을 확인한다. 문맥 판별 모델은 MVP 필수 범위에 포함하지 않으며, 후보 수를 제한한 뒤 실시간 또는 통화 종료 후 비동기 처리 가능성을 검증한다.

### FastAPI·Redis 실행

개발 의존성을 설치한 뒤 Redis를 실행하고 내부 API를 시작한다.

```powershell
python -m pip install -r requirements-dev.txt
$env:AI_INTERNAL_API_KEY="32자-이상의-임의-서비스-전용-키로-교체한다"
$env:AI_REDIS_URL="redis://localhost:6379/0"
python -m uvicorn topic_api:create_default_app --factory --host 127.0.0.1 --port 8001
```

주요 설정은 `.env.example`에 정리한다. 실행 환경에서는 API 키를 저장소나
로그에 남기지 않고 Secret으로 주입한다. 기본 Redis 세션 TTL은 2시간이며
상태 변경 시 갱신한다. 통화 종료 시 DELETE API로 즉시 정리한다.

내부 API는 `X-Internal-Api-Key` 헤더를 요구하며 다음 경로를 제공한다.

- `POST /internal/ai/topic-sessions/events`: 확정 아이 STT 분석·누적
- `POST /internal/ai/topic-sessions/{callRoomId}/prompts`: 실제 질문 노출 기록
- `POST /internal/ai/topic-sessions/{callRoomId}/decisions`: 부모 응답 기록
- `POST /internal/ai/topic-sessions/{callRoomId}/questions`: `CONTINUE` 토픽 후속 질문 생성
- `POST /internal/ai/topic-sessions/{callRoomId}/interest-candidates`: 통화 후 관심사 후보 종합
- `GET /internal/ai/topic-sessions/{callRoomId}`: 현재 세션 조회
- `DELETE /internal/ai/topic-sessions/{callRoomId}`: 통화 종료 상태 삭제
- `GET /health/live`, `GET /health/ready`: 프로세스·Redis 준비 상태 확인

Redis 키는 `ai:call:{callRoomId}:topic-session:v1` 형식을 사용한다. 운영 Redis는
외부에 노출하지 않고 이 키 범위만 허용하는 AI 전용 ACL 계정을 사용한다.

## 토픽 후속 질문 생성 MVP

부모가 토픽 확인 문구에서 `CONTINUE`를 선택한 뒤 보여 줄 질문은 우선
`TemplateQuestionService`가 생성한다. 질문 풀은 `question_templates_v1.json`으로
버전을 고정한다.

- 검증된 관계별 질문, 카테고리별 질문, 공통 질문 순서로 2~3개 선택
- `RELATED_TO_ACTIVE`는 E5 유사도만으로 비교 가능성을 보장하지 않으므로 기존 관심사를 질문에 넣지 않음
- 모든 토픽에 적용 가능한 공통 질문을 최소 5개 유지해 "다른 질문" 흐름 지원
- 카테고리 전체에 자연스러운 템플릿만 사용하고 `을/를`, `이/가`, `과/와`는 받침에 맞춰 처리
- 최근 사용 질문과 정규화한 문장을 비교해 중복 제외
- 아이 근거 발화는 결과 근거에 남기되 템플릿 문장에 직접 삽입하지 않음
- 질문 길이, 제어문자, 개인정보를 묻는 금지 표현 검증
- 질문 풀이 소진되면 반복 질문을 만들지 않고 `QuestionPoolExhaustedError` 반환

질문 생성 계약은 `QuestionService`로 분리한다. 현재 운영 모드는
`TEMPLATE_ONLY`이며 이후 `TEMPLATE_PRIMARY_LLM_SHADOW`,
`LLM_PRIMARY_TEMPLATE_FALLBACK`을 같은 계약으로 추가한다. 소형 LLM을 연결해도
출력 질문은 동일한 후검증을 통과해야 하며, shadow 결과가 충분히 검토되기 전에는
부모 화면에 직접 노출하지 않는다.

질문 생성 API는 `childId`, 토픽 확인용 `promptId`, `questionSetId`, 생성 개수만
받는다. 토픽명, 근거 발화, 카테고리, 기존 관심사 관계는 Redis 세션에서 복원하므로
Spring이 AI 내부 문맥을 다시 조립하지 않는다. `questionSetId`를 멱등 키로 사용해
재시도에는 저장된 결과를 반환한다. 생성 질문은 토픽별로 누적하고 다음 질문 생성 시
최근 질문에서 제외한다.

## 통화 후 관심사 후보 종합 MVP

통화 종료 시 Redis 토픽 세션을 읽어 부모가 최종 확인할 후보만 종합한다. 이
연산은 세션을 변경하지 않으므로 같은 상태로 재호출하면 같은 후보와 점수를 반환한다.

후보 포함 기준은 다음 중 하나다.

- 대표 명칭·별칭이 직접 매칭되고 명시적 긍정·서로 다른 발화 반복·부모 `CONTINUE` 중 하나가 있음
- E5 최대 유사도가 0.80 이상이고 명시적 긍정 또는 부모 `CONTINUE`가 함께 있음

`SAME_AS_ACTIVE`, 긍정·부정 충돌, 명시적 부정만 있는 토픽은 제외한다.
의미 매칭만 여러 번 반복된 토픽은 관심사 후보에서 제외하고 진단 근거로만 남긴다.
후보 자격을 얻은 뒤 `CONTINUE`, 명시적 긍정, 반복, `RELATED_TO_ACTIVE`는 정렬 점수를 보강한다.
`SKIP`은 후보 포함 여부와 점수에 영향을 주지 않는다.

초기 점수는 `post-call-interest-score-v2`로 고정한다. 정확도 보증값이 아니라 부모
검토 후보의 정렬값이며 최종 승인 기준으로 사용하지 않는다.

| 신호 | 점수 |
| --- | ---: |
| `CONTINUE` 한 번 이상 | +0.05 |
| 명시적 긍정 한 번 이상 | +0.10 |
| 서로 다른 발화 2회 이상 | +0.25 |
| 3회째부터 추가 반복 | 회당 +0.05, 최대 +0.10 |
| `RELATED_TO_ACTIVE` | +0.05 |
| E5 최대 유사도 | 유사도 × 0.05 |
| `SKIP` 한 번 이상 | 0 |

최종 값은 0~1로 제한하고 소수 넷째 자리까지 반환한다. 부모 승인·거절 데이터가
쌓이면 버전을 올려 가중치를 재조정하고 기존 결과의 재현성을 유지한다.

응답에는 점수뿐 아니라 발화·부모 응답·기존 관심사 관계와 제외 사유를 함께 담는다.
AI는 관심사를 자동으로 `ACTIVE`로 만들지 않으며 Spring이 `PENDING`으로 저장한 뒤
부모의 승인 또는 거절을 받는다.

### Spring 저장 연결 최소 구현

부모 종료 요청 또는 LiveKit `room_finished`로 통화가 처음 `ENDED`가 되면 Spring이
종료 이벤트를 발행한다. 통화 트랜잭션 커밋 뒤 다음 순서로 처리한다.

1. `POST /internal/ai/topic-sessions/{callRoomId}/interest-candidates` 호출
2. `catalogInterestName`으로 Backend의 활성 관심사 마스터 조회
3. 기존 아이-관심사 관계가 없는 항목만 `source=AI`, `status=PENDING`으로 저장
4. AI의 `score`를 `child_interests.confidence`에 저장
5. 부모가 기존 공개 API에서 승인하거나 거절

이미 관계가 있으면 상태가 `ACTIVE`, `PENDING`, `REJECTED` 중 무엇이든 덮어쓰지 않는다.
Backend 활성 관심사 마스터에서 이름을 찾지 못한 후보도 임의 생성하지 않고 제외하며
운영 로그의 `missingCatalogCount`로 남긴다.

현재 DB에는 점수만 저장하고 AI 응답의 상세 근거 발화와 점수 버전은 저장하지 않는다.
근거를 부모 화면에 제공하고 학습 데이터로 보존하는 작업은 별도 후보·근거 테이블과
보관·삭제 정책을 정한 뒤 추가한다. AI Redis 세션 삭제도 근거 영속화 이후에 수행한다.
