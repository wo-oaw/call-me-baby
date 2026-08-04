# 얼굴 스티커 성능 비교 도구

`compare-face-performance.mjs`는 기존 성능 측정 패널이 내보낸 개선 전·후 JSON 여러 개를 같은 기준으로 집계하고 비교하는 개발용 스크립트입니다. Node.js 기본 모듈만 사용하며 production 앱에서 import되지 않습니다.

## 사용 방법

프로젝트 루트에서 실행합니다.

```powershell
node scripts/compare-face-performance.mjs `
  --before before-1.json before-2.json before-3.json `
  --after after-1.json after-2.json after-3.json
```

macOS/Linux 셸에서는 다음처럼 실행할 수 있습니다.

```bash
node scripts/compare-face-performance.mjs \
  --before before-1.json before-2.json before-3.json \
  --after after-1.json after-2.json after-3.json
```

Markdown 보고서도 저장하려면 `--markdown` 뒤에 출력 경로를 지정합니다.

```powershell
node scripts/compare-face-performance.mjs `
  --before measurements/before-1.json measurements/before-2.json `
  --after measurements/after-1.json measurements/after-2.json `
  --markdown reports/face-performance-comparison.md
```

도움말은 다음 명령으로 확인합니다.

```powershell
node scripts/compare-face-performance.mjs --help
```

## 출력 내용

각 그룹에 대해 다음 기술 통계를 출력합니다.

- 평균
- 중앙값
- 최솟값
- 최댓값
- 범위
- 표본 표준편차 (`n - 1` 기준, 표본이 1개면 `N/A`)

그 다음 개선 전·후 평균의 변화량과 변화율을 계산합니다. 변화량은 `개선 후 평균 - 개선 전 평균`, 변화율은 `변화량 / 개선 전 평균 × 100`입니다. 개선 전 평균이 0이면 변화율은 `N/A`입니다.

높을수록 좋은 지표는 렌더링 평균·최저 FPS와 추론 FPS이고, 나머지 시간·실패·Long Task·Heap 지표는 낮을수록 좋습니다. 단, 추론 FPS는 상승하더라도 메인 스레드 점유나 CPU 부담이 커질 수 있으므로 결과에 `상승(단독 판정 금지)`로 표시됩니다. 자동 출력은 전체 실험의 성공/실패를 판정하지 않습니다.

## 조건 경고

다음 값이 개선 전 그룹 내부, 개선 후 그룹 내부 또는 개선 전·후 사이에서 다르면 경고합니다.

- 원본 영상 해상도(source별 `originalWidth × originalHeight`)
- `selectedStickerId`
- `faceInferenceIntervalMs`
- `pointerMode`
- `measurementSeconds`
- 브라우저 문자열
- 화면 크기와 DPR 문자열
- remote/local/기타 video 개수

경고가 있더라도 계산은 계속하지만, 해당 결과를 통제 실험의 직접 비교값으로 사용하기 전에 차이의 영향을 확인해야 합니다.

현재 성능 측정 모듈은 페이지에서 발생한 추론 표본과 추적 실패를 source별로 나누어 보고하지 않습니다. remote와 local StickerLayer가 모두 얼굴 추론을 수행하면 추론 FPS·추론 시간·추적 실패율은 두 source의 합산 결과가 될 수 있습니다. 따라서 개선 전·후의 video 개수뿐 아니라 양쪽 영상의 얼굴 노출, 움직임, 가림 순서도 같게 유지해야 합니다.

CPU 사용률과 스티커 위치·크기·회전 정확성은 현재 JSON 스키마에 없으므로 이 스크립트가 자동 비교하지 않습니다. 동일한 DevTools 측정 방식과 육안/별도 좌표 검증 결과를 보고서에 함께 기록하세요.

## 입력 JSON 예시

기존 측정 패널에서 내보낸 JSON을 그대로 사용합니다. 아래는 필수 비교 필드를 보여주는 축약 예시입니다.

```json
{
  "schemaVersion": 1,
  "measurementSeconds": 30,
  "rendering": {
    "averageFps": 34.4,
    "minimumFps": 12.1,
    "p95FrameTimeMs": 66.6
  },
  "inference": {
    "averageFps": 26.33,
    "averageTimeMs": 27.44,
    "p95TimeMs": 45.2,
    "maximumTimeMs": 66.9
  },
  "tracking": {
    "failureRatePercent": 5.1,
    "averageRecoveryTimeMs": 120.5,
    "maximumRecoveryTimeMs": 430.2
  },
  "longTasks": {
    "count": 164,
    "totalTimeMs": 10427,
    "averageTimeMs": 63.58,
    "maximumTimeMs": 90
  },
  "heap": {
    "increaseMb": 8.2
  },
  "settings": {
    "faceInferenceIntervalMs": 32,
    "pointerMode": "fine",
    "videos": [
      {
        "source": "remote",
        "originalWidth": 1280,
        "originalHeight": 720
      },
      {
        "source": "local",
        "originalWidth": 1280,
        "originalHeight": 720
      }
    ],
    "selectedStickerId": "animal-elephant",
    "browser": "Mozilla/5.0 ... Chrome/150.0.0.0 ...",
    "screen": "1440x900 @ 2x DPR"
  }
}
```

모든 비교 지표는 숫자여야 합니다. 필드가 없거나 숫자가 아니면 그 파일의 해당 값은 통계에서 제외되고 경고가 출력됩니다. 같은 지표의 유효한 값이 하나도 없으면 통계와 비교 결과가 `N/A`가 됩니다.

## 권장 측정 절차

1. 동일한 두 노트북, 브라우저, 화면 설정과 네트워크 조건을 사용합니다.
2. remote/local 원본 해상도와 영상 개수를 각 JSON에서 확인합니다.
3. 같은 코끼리 스티커, 32ms 간격, 5초 워밍업, 30초 측정을 유지합니다.
4. 같은 얼굴 움직임과 가림 순서를 재현해 개선 전·후 각각 최소 3회 측정합니다.
5. 비교 도구의 조건 경고가 없는지 먼저 확인합니다.
6. p95 추론 시간, p95 프레임 시간, Long Task, 렌더링 FPS, 추적 실패율을 함께 평가합니다.
7. CPU 사용률과 스티커 위치·크기·회전 정확성은 별도로 기록합니다.
