# Diary regeneration diversity

재생성 결과가 `1 → 2 → 1`처럼 반복되지 않도록 다음 계약을 사용한다.

- Spring은 생성 시도마다 UUID가 포함된 `requestId`를 발급한다.
- 재생성 시도 번호는 `generationAttempt`로 전달한다. 최초 생성은 0, 재생성은 Redis claim 결과인 1부터 시작한다.
- Redis는 재생성 제한 시간 동안 기존 생성 결과를 `previousBodies`로 보관한다. 현재 설정에서는 최초 결과 1개와 재생성 결과 최대 3개를 보관한다.
- AI 프롬프트는 시도 번호에 따라 장면·발견·과정·느낌 중심의 서술 관점을 순환 적용한다.
- 이전 결과와 동일하거나 90% 이상 유사한 결과는 교정 요청을 한 번 더 수행한다.
- 모든 변형은 CHILD 발화와 선택된 근거 안에서만 이루어지며, 근거가 부족할 때 새로운 사실을 만들어내지 않는다.

## Redis keys

- `diary:regeneration:source:{diaryId}`: 재생성에 사용할 전사문
- `diary:regeneration:used:{diaryId}`: 재생성 claim 횟수
- `diary:regeneration:history:{diaryId}`: 생성된 body 목록

세 키의 유효 기간은 재생성 source TTL을 따른다. 운영 환경에서 확인할 때는 다음 명령으로 생성 이력을 확인할 수 있다.

```bash
docker exec callmebaby-redis redis-cli LRANGE diary:regeneration:history:<diaryId> 0 -1
docker exec callmebaby-redis redis-cli TTL diary:regeneration:history:<diaryId>
```
