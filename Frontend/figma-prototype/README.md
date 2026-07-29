# CallMeBaby Figma Prototype

## 1. 구현한 피그마 페이지 및 프레임

- 요청 대상 캔버스: `🖍️디자인` (`980:3719`)
- 캔버스 크기: `59,915 × 22,735px` — 여러 사용자 흐름과 화면을 포함한 보드입니다.
- 코드로 정상 추출되어 구현한 하위 데스크톱 홈 프레임: `980:4461` (`1920 × 1080px`)
- 구현 화면: CallMeBaby 홈 — GNB, 인사말, `영상통화 하기` 카드, `그림일기 보기` 카드

`980:3719`는 Figma MCP의 디자인 컨텍스트 요청에서 “선택된 레이어 없음”을 반환해 전체 보드를 코드로 해석할 수 없었습니다. 반면 하위 홈 프레임 `980:4461`은 레이아웃, 텍스트, 색상, 크기, 원본 에셋을 확인할 수 있어 이 폴더의 구현 기준으로 사용했습니다. 전체 보드의 모든 흐름을 추측해 추가하지 않았습니다.

## 2. 생성한 폴더와 파일

```text
figma-prototype/
├── README.md
├── dist/                     # 독립 Vite 빌드 결과
├── index.ts
├── index.html
├── package.json
├── preview.tsx
├── vite.config.ts
├── assets/
│   ├── arrow-next.svg
│   ├── call-me-baby-logo.png
│   ├── diary-rabbit.png
│   ├── nav-child-management.svg
│   ├── nav-diary.svg
│   ├── nav-my.svg
│   ├── nav-video-call.svg
│   ├── video-call-preview.png
│   └── design-overview.png
├── components/
│   ├── common/
│   │   ├── IconButton.tsx
│   │   └── NavigationItem.tsx
│   └── page/
│       ├── FeatureCard.tsx
│       └── Header.tsx
├── design-system/
│   ├── colors.ts
│   ├── spacing.ts
│   ├── tokens.ts
│   └── typography.ts
├── mock/
│   └── mockData.ts
├── pages/
│   └── HomeDashboard.tsx
└── styles/
    ├── dashboard.css
    ├── globals.css
    └── variables.css
```

`design-overview.png`은 `980:3719` 전체 보드의 Figma 내보내기 미리보기이며, 코드에서 렌더링하지 않는 검토용 레퍼런스입니다.

독립 미리보기는 기존 앱을 건드리지 않고 다음 명령으로 열 수 있습니다. `figma-prototype` 폴더 안에서 실행해야 합니다.

```bash
cd figma-prototype
npm run dev
```

## 3. 화면별 컴포넌트 구조

```text
HomeDashboard
├── Header
│   └── NavigationItem × 4
└── FeatureCard × 2
    └── IconButton
```

## 4. 사용한 디자인 토큰

- 색상: 배경 `#fbfbfb`, 표면 `#ffffff`, 본문 `#2b2b2b`, 보조 텍스트 `#888888`, 테두리 `#e2e2e2`, 강조 `#ffc505`
- 타이포그래피: Pretendard / Noto Sans KR fallback, 54.629px 디스플레이, 40px 카드 제목, 22.348px 본문, 20px GNB
- 레이아웃: 데스크톱 1920px, 헤더 188px, 콘텐츠 폭 1628px, 카드 495×555px, 카드 radius 20px
- 효과: 화살표 버튼 `0 4px 10px rgba(0,0,0,.1)`, 그림일기 카드 `0 0 100px rgba(255,197,5,.3)`

TypeScript 토큰은 `design-system/`, CSS 변수는 `styles/variables.css`에 같은 의미로 정리했습니다.

## 5. 피그마와 동일하게 구현한 부분

- 1920px 데스크톱 기준 GNB의 60px 좌우 여백, 188px 높이, 80px 아이콘 및 80px GNB 간격
- 좌측 인사말과 우측 2열 카드의 556px / 68px / 1003px 구조
- 두 카드의 495×555px 크기, 테두리, 20px 반경, 제목 및 화살표 버튼 위치
- 영상통화 이미지의 `452×339px` cover 배치와 그림일기 토끼 이미지의 contain 배치
- Figma가 제공한 원본 PNG/SVG만 사용했으며 외부 이미지 URL은 사용하지 않았습니다.

## 6. 정확한 구현이 어려웠던 부분

- 상위 캔버스(`980:3719`)는 다수의 화면과 흐름을 포함하지만 하위 레이어 트리·Auto Layout·개별 화면 토큰을 Figma MCP에서 받지 못했습니다. 따라서 보드에 보이는 로그인, 온보딩, 영상통화, 그림일기, 아이관리 등의 나머지 화면은 구현하지 않았습니다.
- Figma는 Pretendard와 Noto Sans KR 사용을 알려 주었지만 글꼴 파일을 에셋으로 제공하지 않았습니다. 로컬 시스템의 해당 글꼴이 없으면 fallback 글꼴로 표시됩니다.
- 상위 보드의 전체 미리보기는 축소 렌더링이라, 개별 화면별 hover·active·disabled 상태는 확인할 수 없었습니다. 구현한 상태는 확인된 정적 UI를 해치지 않는 키보드 focus, hover, 선택 상태입니다.

## 7. 이미지 및 아이콘

| 파일 | 용도 | Figma 확인 크기 |
| --- | --- | --- |
| `call-me-baby-logo.png` | GNB 로고 | 394×131px로 표시 |
| `nav-*.svg` | GNB 아이콘 4종 | 80×80px로 표시 |
| `arrow-next.svg` | 카드 화살표 | 40×40px로 표시 |
| `video-call-preview.png` | 영상통화 카드 | 452×339px로 표시 |
| `diary-rabbit.png` | 그림일기 카드 | 351.83×392.74px로 표시 |

다른 화면에 필요한 에셋은 상위 캔버스의 레이어 정보를 얻지 못해 추출하지 않았습니다. 구현할 하위 화면을 선택해 Figma 컨텍스트를 다시 제공하면 해당 원본 에셋을 추가할 수 있습니다.

## 8. 구현한 인터랙션과 미구현 기능

- GNB 버튼: 로컬 `useState`로 현재 선택 표시
- 카드 화살표 버튼: 선택된 카드 및 GNB 상태를 로컬에서 동기화
- hover / focus-visible / active / disabled CSS 상태 및 reduced-motion 대응
- 미구현: API, 인증, 라우터, 서버 상태, WebSocket/SSE/WebRTC, 실제 파일 업로드

## 9. 실제 프로젝트에 적용할 때 필요한 작업

1. 프로젝트의 페이지 진입점에서 `CallMeBabyPrototype`을 import해 실제 라우트에 배치합니다.
2. 서비스가 보유한 Pretendard 로딩 방식과 토큰 체계에 `variables.css` 값을 통합합니다.
3. 각 카드의 실제 이동 경로와 API 데이터를 연결합니다.
4. 상위 Figma 보드의 각 하위 프레임을 선택해 나머지 화면·상태·에셋을 같은 방식으로 확장합니다.

## 10. 기존 프로젝트와 연결하지 않은 항목

- 기존 `src`, `public`, 설정 파일, 라우터, API, 인증, 전역 상태 및 `package.json`을 변경하지 않았습니다.
- 진입점은 `index.ts`의 export만 제공하며, 기존 앱에 자동으로 렌더링되거나 스타일을 주입하지 않습니다.

## 11. 검증 결과

- `vite build`: 성공
- `tsc --noEmit`(React JSX 포함): 성공
- 1920×1080px 시각 검수: 콘텐츠 시작 `x=146px`, 카드 `x=770px / 1278px`, 카드 `495×555px`, 상단 `y=327px` 확인
- 카드 선택 시 `data-node-id="980:4480"`와 GNB `그림일기` 선택 상태가 로컬 상태로 동기화됨을 확인
