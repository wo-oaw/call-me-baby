# CallMeBaby 아이 화면 UI 규격

아이에게 부모가 전달한 링크로 노출되는 공개 영상통화 화면의 디자인 토큰과 레이아웃 규격입니다.

## 1. 적용 범위

- 경로: `/room/:roomToken`
- Figma 원본: [아이가 보는 화면 섹션](https://www.figma.com/design/iqjVoiyCQc3jseMbxS66Nv/%EC%BD%9C%EB%AF%B8%EB%B2%A0%EC%9D%B4%EB%B9%84-CallMeBaby?node-id=1279-5421)
- 화면: 링크 입장, 기본 통화, 화면 꺼짐, 그림판, 스티커판
- 대상: 태블릿을 사용하는 아이

이 화면은 부모 서비스의 인증된 관리 화면과 다른 공개 경험입니다. 따라서 `CALLMEBABY_COMMON_UI_SPEC.md`의 공통 폰트·간격·라운드 규칙은 상속하지만, 부모 화면 전용 GNB와 페이지 셸은 상속하지 않습니다.

## 2. 공통 규격과의 상속 규칙

### 재사용

- 폰트: `Pretendard, "Noto Sans KR", Inter, sans-serif`
- 공통 간격: 4, 8, 12, 16, 24, 32, 48px
- 공통 라운드: 8, 12, 20, 999px
- `box-sizing: border-box`

### 아이 화면에서 제외

- GNB 높이 188px
- 부모 페이지의 좌우 여백 60px
- 부모 서비스의 `AppShell`, 인증 가드, 메뉴 활성 상태
- 부모 대시보드용 카드·페이지 배경

아이 화면은 Figma의 1920×1080 프레임을 기준으로 전체 뷰포트를 사용합니다.

## 3. 아이 화면 색상 토큰

| 토큰 | 값 | 용도 |
| --- | --- | --- |
| `--cmb-child-page` | `#FEF8EF` | 통화·그림판·스티커판 배경 |
| `--cmb-child-entry-page` | `#FFF9EE` | 링크 입장 배경 |
| `--cmb-child-surface` | `#FFFFFF` | 모달·종이판·도구판·버튼 |
| `--cmb-child-character` | `#FFD95A` | 링크 입장 캐릭터 영역 |
| `--cmb-child-brand` | `#FFC505` | 주요 강조색·선택 상태 |
| `--cmb-child-action-soft` | `#FFE89E` | 저장·닫기 버튼 |
| `--cmb-child-danger` | `#F04033` | 통화 종료 |
| `--cmb-child-danger-hover` | `#D93429` | 통화 종료 hover |
| `--cmb-child-text` | `#242629` | 기본 본문·도구 텍스트 |
| `--cmb-child-text-secondary` | `#666666` | 보조 버튼·설명 |
| `--cmb-child-text-muted` | `#888888` | 비활성 통화 도구 |
| `--cmb-child-border` | `#E6E6E6` | 도구판 테두리 |
| `--cmb-child-board-border` | `rgb(255 197 5 / 20%)` | 그림판 테두리 |
| `--cmb-child-sticker-selected` | `#00BDA9` | 선택된 스티커 테두리 |

## 4. 버튼 규격

### 그림판 왼쪽 액션 버튼

Figma 그림판 프레임 `1279:5494`의 1920×1080 기준 규격입니다.

| 항목 | 값 |
| --- | --- |
| 왼쪽 패널 폭 | `402px` |
| 버튼 폭 | `100%` (`402px`) |
| 저장·닫기·종료 버튼 높이 | `84px` |
| 저장·닫기 버튼 사이 간격 | `20px` |
| 닫기·통화 종료 사이 추가 간격 | `90px` |
| 버튼 라운드 | `20px` |
| 버튼 내부 아이콘 | `40×40px` |
| 통화 종료 아이콘 영역 | `50×50px`, 전화 아이콘 `28×12px` |
| 버튼 라벨 | Pretendard Medium `24px / 34px` |
| 버튼 좌우 패딩 | `24px` |
| 저장·닫기 배경 | `--cmb-child-action-soft` |
| 통화 종료 배경 | `--cmb-child-danger` |

버튼 액션 그룹은 세로 `flex` 컨테이너이며, 버튼 사이 간격은 컨테이너의 `gap`으로 관리합니다.

그림판은 기본 진입 시 흰색 종이판으로 시작합니다. Figma에 있는 가족 그림은 디자인 참고용 샘플이며, 실제 `canvas` 배경에 합성하지 않습니다.

### 나머지 버튼

| 버튼 종류 | 크기 |
| --- | --- |
| 링크 입장 버튼 | 높이 `64px`, 라운드 `16px` |
| 통화 조작 버튼 | 폭 `100px`, 아이콘 `80×80px` |
| 그림판 도구 버튼 | `90×80px`, 아이콘 `30×30px` |
| 스티커판 액션 영역 | `393×290px`, 버튼 사이 `16px` |
| 스티커판 액션 버튼 | 각 `137px`, 라운드 `20px` |

버튼은 `styles/variables.css`의 `--cmb-child-entry-button-*`, `--cmb-child-action-*`, `--cmb-child-call-action-*`, `--cmb-child-toolbar-*` 토큰을 사용합니다. Figma 기준 프레임에서는 위의 고정값을 사용하고, 작은 화면에서는 미디어 쿼리로 축소합니다.

실제 값은 `styles/variables.css`에 선언하고, `styles/child-room.css`에서 `var(--cmb-child-...)`로 사용합니다. MD 파일을 브라우저가 직접 읽어 색상을 적용하는 것은 아닙니다.

## 5. 화면별 레이아웃

### 링크 입장

- 배경: `--cmb-child-entry-page`
- 중앙 모달: 흰색, 20px 라운드
- 캐릭터 패널: `--cmb-child-character`
- 수락 버튼: `--cmb-child-brand`

### 통화 기본·화면 꺼짐

- 기준 프레임: 1920×1080
- 바깥 배경: `--cmb-child-page`
- 통화 영상 스테이지는 뷰포트에 맞춰 축소
- 카메라·마이크·화면 전환·그림판·스티커판 도구는 하단에 배치
- 화면 끄기 상태에서도 통화 종료와 화면 켜기 동작은 항상 접근 가능해야 함
- 개발 화면에서 보호자 영상 꺼짐 상태 확인: `/room/demo?remote=off`

### 그림판

- 기준 프레임: 1920×1080
- 왼쪽: 부모 영상 402×268px, 아이 영상 402×268px, 저장·닫기·통화 종료 버튼
- 오른쪽: 흰 종이판, Figma 기준 x=482, y=46, w=1378, h=968
- 그림판은 흰색으로 시작하며 캔버스에 입력한 선만 저장한다.
- 그림 입력: 마우스와 터치 포인터를 모두 지원
- 도구 순서: 펜 → 굵기 → 색상 → 지우개 → 실행 취소 → 다시 실행 → 전체 삭제

### 스티커판

- 상단: 부모·아이 영상 2개
- 하단: 흰 스티커 선택판과 저장·닫기·통화 종료 버튼
- 액션 영역: x=60, y=718, w=393, h=290, 버튼 간격 `16px`
- 스티커판 닫기: `--cmb-child-action-soft`, 텍스트 `--cmb-child-text-secondary`
- 통화 종료: `--cmb-child-danger`, 흰색 텍스트
- 선택 스티커 테두리: `--cmb-child-sticker-selected`

## 6. 구현 체크리스트

- [ ] 아이 링크 화면에서 GNB가 노출되지 않는다.
- [ ] 색상은 `child-room.css`에 새 hex를 반복해서 작성하지 않고 토큰을 사용한다.
- [ ] 부모 화면의 `--color-primary`와 아이 화면의 `--cmb-child-brand`를 혼용하지 않는다.
- [ ] 그림판은 태블릿 touch/pointer 입력으로 그려진다.
- [ ] 화면 끄기 후에도 다시 켜기와 통화 종료가 가능하다.
- [ ] 1920×1080 기준 레이아웃이 작은 뷰포트에서 비율을 유지하며 축소된다.
