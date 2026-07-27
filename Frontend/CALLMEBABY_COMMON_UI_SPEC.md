# CallMeBaby 공통 UI 규격

> 영상통화·그림일기·아이관리 기능 담당자가 공통으로 사용하는 GNB와 페이지 기본 규격
>
> 원본: [CallMeBaby Figma](https://www.figma.com/design/iqjVoiyCQc3jseMbxS66Nv/%EC%BD%9C%EB%AF%B8%EB%B2%A0%EC%9D%B4%EB%B9%84-CallMeBaby?node-id=980-3719&m=dev)  
> 기준 페이지: `🖍️ 디자인` (`node-id: 980:3719`)  
> 공통 GNB 컴포넌트: `gnb` (`node-id: 1024:6593`)  
> 마지막 확인: 2026-07-27

## 1. 적용 범위

각 기능 담당자는 페이지 내부 콘텐츠만 구현하고, 아래 요소는 공통 규격을 사용합니다.

| 담당 영역 | 구현 범위 | 반드시 공유할 요소 |
|---|---|---|
| 영상통화 | 홈 → 영상통화 화면 | GNB, 페이지 shell, 타이포그래피 |
| 그림일기 | 홈 → 그림일기 화면 | GNB, 페이지 shell, 타이포그래피 |
| 아이관리 | 홈 → 아이관리 화면 | GNB, 페이지 shell, 타이포그래피 |

권장 구조:

```jsx
<AppShell activeNav="videoCall">
  <VideoCallPage />
</AppShell>

<AppShell activeNav="diary">
  <DiaryPage />
</AppShell>

<AppShell activeNav="childManagement">
  <ChildManagementPage />
</AppShell>
```

각 페이지가 GNB를 직접 복사해 만들지 않고 `AppShell`에서 한 번만 렌더링하는 것을 기준으로 합니다.

## 2. 공통 페이지 Shell

Figma에서 주요 화면 프레임은 대부분 `1920×1080px`이고, GNB는 화면 최상단에 `188px` 높이로 배치되어 있습니다.

| 규격 | 값 |
|---|---:|
| Desktop design frame | 1920×1080px |
| GNB height | 188px |
| GNB horizontal padding | 60px |
| Main content minimum height | `calc(100vh - 188px)` |
| 기본 box sizing | `border-box` |

```css
:root {
  --cmb-gnb-height: 188px;
  --cmb-page-gutter: 60px;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

.app-shell {
  min-height: 100vh;
}

.app-main {
  min-height: calc(100vh - var(--cmb-gnb-height));
  padding-inline: var(--cmb-page-gutter);
}
```

`60px`은 공통 외곽 여백의 기준값입니다. 카드 그리드, 일러스트, 상세 콘텐츠 내부의 추가 여백은 각 기능 화면의 레이아웃에 맞춰 결정하되, GNB와 겹치거나 GNB 높이를 다시 더하지 않습니다.

## 3. GNB 규격

### 3.1 GNB 전체

Figma의 공통 `gnb` 컴포넌트에서 확인한 값입니다.

| 속성 | 값 |
|---|---:|
| Width | 1920px 기준 / 화면 너비 대응 |
| Height | 188px |
| Layout | Horizontal flex |
| Horizontal alignment | `space-between` |
| Vertical alignment | `center` |
| Padding left/right | 60px |
| Background | 별도 fill 없음, 페이지 배경 사용 |
| Logo 영역 | 394×188px |
| Logo asset 영역 | 394×131px |
| Menu/Profile 영역 | 590×188px |
| Menu group gap | 80px |

```css
.global-gnb {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  height: var(--cmb-gnb-height);
  padding-inline: var(--cmb-page-gutter);
  background: transparent;
}

.global-gnb__logo {
  flex: 0 0 394px;
  width: 394px;
  height: 188px;
  display: flex;
  align-items: center;
}

.global-gnb__logo img {
  display: block;
  width: 394px;
  height: 131px;
  object-fit: contain;
}

.global-gnb__menu {
  display: flex;
  align-items: center;
  gap: 80px;
  width: 590px;
  height: 188px;
}
```

### 3.2 GNB 메뉴 아이템

GNB에는 `영상통화`, `그림일기`, `아이관리`, `마이` 메뉴가 있습니다.

| 속성 | 값 |
|---|---:|
| Item width | 80px |
| Item height | 110px |
| Icon slot | 80×80px |
| Icon-label gap | 6px |
| Label font | Pretendard Medium |
| Label size | 20px |
| Label line-height | 24px |
| Label letter-spacing | 0% |
| Active icon radius | 10px |

```css
.global-gnb__item {
  display: flex;
  flex: 0 0 80px;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 80px;
  height: 110px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--cmb-gnb-label-muted);
  font-family: var(--cmb-font-family);
  font-size: 20px;
  line-height: 24px;
  font-weight: 500;
  letter-spacing: 0;
  cursor: pointer;
}

.global-gnb__icon {
  display: grid;
  place-items: center;
  width: 80px;
  height: 80px;
  border-radius: 10px;
}

.global-gnb__icon img,
.global-gnb__icon svg {
  width: 52px;
  height: 52px;
}

.global-gnb__item[aria-current="page"] {
  color: var(--cmb-gnb-label-active);
}

.global-gnb__item[aria-current="page"] .global-gnb__icon {
  background: var(--cmb-gnb-active-surface);
}
```

### 3.3 GNB 색상

GNB 컴포넌트에서 실제 확인한 전용 색상입니다. 일반 페이지의 primary token과 혼동하지 않도록 GNB 전용 변수로 관리합니다.

| 역할 | 값 |
|---|---|
| Inactive icon | `#DCDCDC` |
| Inactive label | `#888888` |
| Active icon | `#FFC505` |
| Active label | `#222222` |
| Active icon background | `#FFC505` 15% |

```css
:root {
  --cmb-font-family: Pretendard, "Noto Sans KR", Inter, sans-serif;
  --cmb-gnb-icon-muted: #dcdcdc;
  --cmb-gnb-label-muted: #888888;
  --cmb-gnb-icon-active: #ffc505;
  --cmb-gnb-label-active: #222222;
  --cmb-gnb-active-surface: rgb(255 197 5 / 15%);
}
```

### 3.4 GNB React 예시

```jsx
const navItems = [
  { key: "videoCall", label: "영상통화", icon: videoCallIcon },
  { key: "diary", label: "그림일기", icon: diaryIcon },
  { key: "childManagement", label: "아이관리", icon: childIcon },
  { key: "my", label: "마이", icon: myIcon },
];

function GlobalGnb({ activeNav }) {
  return (
    <header className="global-gnb">
      <a className="global-gnb__logo" href="/" aria-label="CallMeBaby 홈">
        <img src={callMeBabyLogo} alt="CallMeBaby" />
      </a>

      <nav className="global-gnb__menu" aria-label="주요 메뉴">
        {navItems.map(({ key, label, icon: Icon }) => (
          <a
            className="global-gnb__item"
            href={routes[key]}
            aria-current={activeNav === key ? "page" : undefined}
            key={key}
          >
            <span className="global-gnb__icon" aria-hidden="true">
              <Icon />
            </span>
            <span>{label}</span>
          </a>
        ))}
      </nav>
    </header>
  );
}
```

## 4. 영상통화 진입 - 통화 전 프로필 설정 모달

원본 화면: [Figma `default`](https://www.figma.com/design/iqjVoiyCQc3jseMbxS66Nv/%EC%BD%9C%EB%AF%B8%EB%B2%A0%EC%9D%B4%EB%B9%84-CallMeBaby?node-id=1175-12717&m=dev)

영상통화 메뉴를 눌렀을 때 홈 화면 위에 표시되는 모달입니다. 모달의 기준 프레임은 `1920×1080px`이며, 아래 크기는 Figma의 원본 desktop 값입니다.

| 요소 | 규격 |
|---|---:|
| Backdrop | `position: fixed`, 전체 화면, `rgba(0, 0, 0, 0.4)` |
| Modal width | `616px` |
| Modal padding | `20px 30px 40px` |
| Modal radius | `16px` |
| Modal shadow | `0 6px 15px rgba(0, 0, 0, 0.15)` |
| Modal outer gap | `40px` |
| Title row height | `70px` |
| Title | Pretendard Bold, `30px`, line-height `1.55` |
| Content gap | `40px` |
| Profile wrapper | `156×156px` |
| Profile placeholder icon | `64×66px`, wrapper 중앙 배치 |
| Profile edit button | `44×44px`, radius `18px`, white border `3px` |
| Profile edit icon | `24×24px` |
| Nickname field | height `63px`, radius `16px`, horizontal padding `16px` |
| Bottom buttons | height `63px`, gap `10px`, radius `16px` |

### 4.1 빈 프로필 상태

프로필 원형과 사람 아이콘은 하나의 이미지를 원형 전체에 확대해서 채우지 않습니다. Figma에서는 `156×156px` 원형 안에 `64×66px` 사람 아이콘을 별도 레이어로 중앙 배치합니다.

```css
.profile-setup-avatar {
  position: relative;
  width: 156px;
  height: 156px;
  border-radius: 50%;
  background: rgba(34, 34, 34, 0.1);
}

.profile-setup-avatar > img {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 64px;
  height: 66px;
  transform: translate(-50%, -50%);
}
```

### 4.2 기본 상태

- Backdrop가 홈 화면 전체를 어둡게 처리합니다.
- 닉네임이 비어 있으면 `설정 완료` 버튼은 `#F2F2F2` 배경과 `#A4A4A4` 텍스트를 사용합니다.
- `취소`, 닫기 아이콘, `Escape` 입력은 모달을 닫습니다.
- 모달은 Figma의 `Fade In + Slide Up` 전환을 사용할 수 있습니다.

### 4.3 캐릭터 선택 화면

프로필 편집 버튼을 누르면 프로필 설정 모달 위에 캐릭터 선택 모달을 겹쳐 표시합니다. 원본 노드: [Figma `1202:5374`](https://www.figma.com/design/iqjVoiyCQc3jseMbxS66Nv/%EC%BD%9C%EB%AF%B8%EB%B2%A0%EC%9D%B4%EB%B9%84-CallMeBaby?node-id=1202-5374&m=dev)

| 요소 | 규격 |
|---|---:|
| Modal width | `658px` |
| Modal padding | `20px 30px 40px` |
| Modal radius | `16px` |
| Outer gap | `60px` |
| Content inner gap | `20px` |
| Character content width | `460px` |
| Character image | `100×100px` |
| Character gap | `20px` |
| Layout | 4열 × 2행 |
| Complete button | height `63px`, radius `18px` |

선택 화면은 별도의 어두운 backdrop을 추가하지 않고, 프로필 설정 화면의 backdrop을 공유합니다. 선택 완료 후 선택한 캐릭터를 프로필 원형에 반영합니다.

### 4.4 등록된 아이가 없는 영상통화 진입 상태

프로필 설정을 완료했을 때 등록된 아이가 없다면 통화 화면으로 바로 이동하지 않고 empty state를 먼저 표시합니다. 원본 노드: [Figma `1175:10142`](https://www.figma.com/design/iqjVoiyCQc3jseMbxS66Nv/%EC%BD%9C%EB%AF%B8%EB%B2%A0%EC%9D%B4%EB%B9%84-CallMeBaby?node-id=1175-10142&m=dev)

| 요소 | 규격 |
|---|---:|
| Page background | `#FBFBFB` |
| Empty card | `900×620px`, radius `20px`, white |
| Card position | design frame 기준 `left: 510px`, `top: 280px` |
| Empty illustration | `523.286×297px`, card 내부 `left: 188px`, `top: 37px` |
| Title | Pretendard Bold, `34px`, `#263238` |
| Description | Pretendard Regular, `18px`, `#706B63` |
| Register button | `#FFC73B`, radius `18px`, padding `16px 34px`, font `20px / 600` |

`+ 아이 등록하기`는 아이 등록 화면으로 이동시키며, 아이 등록 이후에만 실제 영상통화 화면으로 진입합니다.

## 5. 공통 Typography

Figma의 실제 GNB 라벨은 `Pretendard Medium 20px / 24px`로 확인되었습니다. 공통 페이지 본문도 Pretendard를 기본으로 적용하고, 기능별 제목은 아래 공통 scale에서 선택합니다.

| 용도 | Font family | Weight | Size | Line-height |
|---|---|---:|---:|---:|
| GNB label | Pretendard | 500 | 20px | 24px |
| Display | Pretendard | 700 | 48px | 60px |
| Page H1 | Pretendard | 700 | 32px | 42px |
| Page H2 | Pretendard | 600 | 24px | 34px |
| Page H3 | Pretendard | 600 | 20px | 28px |
| Body large | Pretendard | 400 | 18px | 28px |
| Body medium | Pretendard | 400 | 16px | 24px |
| Body small | Pretendard | 400 | 14px | 20px |
| Label | Pretendard | 600 | 14px | 20px |

```css
.text-display { font-size: 48px; line-height: 60px; font-weight: 700; }
.text-h1 { font-size: 32px; line-height: 42px; font-weight: 700; }
.text-h2 { font-size: 24px; line-height: 34px; font-weight: 600; }
.text-h3 { font-size: 20px; line-height: 28px; font-weight: 600; }
.text-body-lg { font-size: 18px; line-height: 28px; font-weight: 400; }
.text-body-md { font-size: 16px; line-height: 24px; font-weight: 400; }
.text-body-sm { font-size: 14px; line-height: 20px; font-weight: 400; }
.text-label { font-size: 14px; line-height: 20px; font-weight: 600; }
```

## 6. 공통 간격·Radius

기능별 화면에서 우선 사용하는 공통 값입니다.

| 용도 | 값 |
|---|---:|
| Small gap | 4px |
| Default gap | 8px |
| Form/control gap | 12px |
| Section inner gap | 16px |
| Component gap | 24px |
| Section gap | 32px |
| Large section gap | 48px |
| Small radius | 8px |
| Control radius | 12px |
| Card radius | 20px |
| Pill radius | 999px |

```css
:root {
  --space-4: 4px;
  --space-8: 8px;
  --space-12: 12px;
  --space-16: 16px;
  --space-24: 24px;
  --space-32: 32px;
  --space-48: 48px;
  --radius-sm: 8px;
  --radius-control: 12px;
  --radius-card: 20px;
  --radius-pill: 999px;
}
```

## 7. 기능별 구현 규칙

- GNB는 공통 컴포넌트를 import하고 `activeNav`만 전달합니다.
- 각 feature page는 GNB를 포함한 전체 viewport를 다시 만들지 않고 `AppShell` 안의 `main`만 구현합니다.
- 콘텐츠의 첫 y 위치는 기능별로 다르게 정할 수 있지만 GNB 높이 `188px`과 겹치지 않아야 합니다.
- GNB의 메뉴명·아이콘 slot·라벨 크기·간격은 기능별로 변경하지 않습니다.
- 아이콘은 Figma export asset 또는 프로젝트의 동일한 아이콘 컴포넌트를 사용합니다.
- 페이지별 배경색·카드 구성·콘텐츠 내부 grid는 각 담당 영역의 책임으로 둡니다.
- 모바일·태블릿 GNB 규격은 현재 Figma 페이지에 별도 정의가 없으므로, desktop 공통 규격을 임의로 축소하지 말고 팀 합의 후 추가합니다.

## 8. PR 확인 체크리스트

- [ ] 공통 `AppShell`과 `GlobalGnb`를 사용했는가?
- [ ] `activeNav`가 현재 페이지와 일치하는가?
- [ ] GNB 높이 `188px`, 좌우 여백 `60px`을 임의로 바꾸지 않았는가?
- [ ] GNB 메뉴 아이템이 `80×110px`, 아이콘 slot이 `80×80px`인가?
- [ ] GNB 라벨이 Pretendard `500 / 20px / 24px`인가?
- [ ] 페이지 본문이 GNB 아래에서 시작하고 중복된 상단 여백을 만들지 않았는가?
- [ ] 기능별 CSS에 GNB 색상·간격·폰트 값을 다시 하드코딩하지 않았는가?
