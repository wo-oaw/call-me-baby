import { useEffect, useState } from "react";
import {
  PERF_MEASUREMENT_ENABLED,
  PERF_STORAGE_KEY,
  cancelActivePerformanceMeasurement,
  getPerformancePanelSnapshot,
  resetPerformanceMeasurement,
  serializePerformanceResult,
  startPerformanceMeasurement,
  subscribeToPerformancePanel,
  type PerformanceBaselineResult,
} from "./performanceMeasurement";

function Metric({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div className="call-perf-metric">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function formatMetric(value: number | "N/A", unit = "") {
  return value === "N/A" ? value : `${value}${unit}`;
}

function ResultDetails({ result }: { result: PerformanceBaselineResult }) {
  const videoSettings =
    result.settings.videos.length > 0
      ? result.settings.videos
          .map(
            (video) =>
              `${video.source}: ${video.originalWidth}×${video.originalHeight} → ${video.displayedWidth}×${video.displayedHeight}`,
          )
          .join(" / ")
      : "N/A";

  return (
    <div className="call-perf-results">
      <section>
        <h3>화면 렌더링</h3>
        <dl>
          <Metric label="평균 FPS" value={result.rendering.averageFps} />
          <Metric label="최저 FPS" value={result.rendering.minimumFps} />
          <Metric
            label="p95 프레임 시간"
            value={`${result.rendering.p95FrameTimeMs} ms`}
          />
          <Metric label="전체 프레임" value={result.rendering.totalFrames} />
        </dl>
      </section>

      <section>
        <h3>MediaPipe 얼굴 추론</h3>
        <dl>
          <Metric label="평균 추론 FPS" value={result.inference.averageFps} />
          <Metric label="전체 추론" value={result.inference.totalCount} />
          <Metric
            label="평균 추론 시간"
            value={`${result.inference.averageTimeMs} ms`}
          />
          <Metric
            label="p95 추론 시간"
            value={`${result.inference.p95TimeMs} ms`}
          />
          <Metric
            label="최대 추론 시간"
            value={`${result.inference.maximumTimeMs} ms`}
          />
        </dl>
      </section>

      <section>
        <h3>얼굴 추적</h3>
        <dl>
          <Metric
            label="랜드마크 미반환"
            value={result.tracking.missingLandmarkCount}
          />
          <Metric
            label="실패율"
            value={`${result.tracking.failureRatePercent}%`}
          />
          <Metric label="재탐지" value={result.tracking.recoveryCount} />
          <Metric
            label="평균 복구 시간"
            value={`${result.tracking.averageRecoveryTimeMs} ms`}
          />
          <Metric
            label="최대 복구 시간"
            value={`${result.tracking.maximumRecoveryTimeMs} ms`}
          />
        </dl>
      </section>

      <section>
        <h3>Long task</h3>
        <dl>
          <Metric label="50ms 이상 개수" value={result.longTasks.count} />
          <Metric
            label="총시간"
            value={formatMetric(result.longTasks.totalTimeMs, " ms")}
          />
          <Metric
            label="평균시간"
            value={formatMetric(result.longTasks.averageTimeMs, " ms")}
          />
          <Metric
            label="최대시간"
            value={formatMetric(result.longTasks.maximumTimeMs, " ms")}
          />
        </dl>
      </section>

      <section>
        <h3>JS Heap</h3>
        <dl>
          <Metric
            label="시작"
            value={formatMetric(result.heap.startMb, " MB")}
          />
          <Metric
            label="종료"
            value={formatMetric(result.heap.endMb, " MB")}
          />
          <Metric
            label="측정 중 최대"
            value={formatMetric(result.heap.maximumMb, " MB")}
          />
          <Metric
            label="증가량"
            value={formatMetric(result.heap.increaseMb, " MB")}
          />
        </dl>
      </section>

      <section>
        <h3>현재 설정</h3>
        <dl>
          <Metric
            label="추론 간격"
            value={formatMetric(result.settings.faceInferenceIntervalMs, " ms")}
          />
          <Metric label="포인터 모드" value={result.settings.pointerMode} />
          <Metric label="선택 스티커" value={result.settings.selectedStickerId} />
          <Metric label="화면 해상도" value={result.settings.screen} />
        </dl>
        <p className="call-perf-setting-detail">
          <strong>Video</strong>
          <span>{videoSettings}</span>
        </p>
        <p className="call-perf-setting-detail">
          <strong>Browser</strong>
          <span>{result.settings.browser}</span>
        </p>
      </section>
    </div>
  );
}

export function PerformanceMeasurementPanel() {
  const [snapshot, setSnapshot] = useState(getPerformancePanelSnapshot);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">(
    "idle",
  );

  useEffect(() => {
    if (!PERF_MEASUREMENT_ENABLED) return;
    const unsubscribe = subscribeToPerformancePanel(() => {
      setSnapshot(getPerformancePanelSnapshot());
    });
    return () => {
      unsubscribe();
      cancelActivePerformanceMeasurement();
    };
  }, []);

  if (!PERF_MEASUREMENT_ENABLED) return null;

  const running =
    snapshot.phase === "warmup" || snapshot.phase === "measuring";
  const remainingSeconds = (snapshot.remainingMs / 1000).toFixed(1);
  const status =
    snapshot.phase === "warmup"
      ? `워밍업 ${remainingSeconds}초`
      : snapshot.phase === "measuring"
        ? `측정 ${remainingSeconds}초`
        : snapshot.phase === "complete"
          ? "측정 완료"
          : "측정 대기";

  const copyResult = async () => {
    if (!snapshot.result) return;
    try {
      await navigator.clipboard.writeText(
        serializePerformanceResult(snapshot.result),
      );
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  };

  return (
    <aside aria-label="성능 기준 측정" className="call-perf-panel">
      <header>
        <div>
          <p>PERFORMANCE BASELINE</p>
          <h2>스티커 성능 측정</h2>
        </div>
        <output
          aria-live="polite"
          className={`call-perf-status is-${snapshot.phase}`}
        >
          {status}
        </output>
      </header>

      <p className="call-perf-description">
        5초 워밍업 후 30초 동안 측정합니다. 측정 중 스티커를 적용하고
        얼굴을 움직여 주세요.
      </p>

      {snapshot.result ? (
        <ResultDetails result={snapshot.result} />
      ) : (
        <div className="call-perf-empty">
          <span aria-hidden="true">30s</span>
          <p>
            {running
              ? "측정값을 수집하고 있습니다."
              : "측정 시작을 누르면 워밍업이 시작됩니다."}
          </p>
        </div>
      )}

      <footer>
        <button
          className="is-primary"
          disabled={running}
          onClick={() => {
            setCopyStatus("idle");
            startPerformanceMeasurement();
          }}
          type="button"
        >
          {snapshot.phase === "complete" ? "다시 측정" : "측정 시작"}
        </button>
        <button
          disabled={!snapshot.result}
          onClick={() => void copyResult()}
          type="button"
        >
          {copyStatus === "copied"
            ? "복사됨"
            : copyStatus === "failed"
              ? "복사 실패"
              : "결과 복사"}
        </button>
        <button
          disabled={snapshot.phase === "idle" && !snapshot.result}
          onClick={() => {
            setCopyStatus("idle");
            resetPerformanceMeasurement();
          }}
          type="button"
        >
          초기화
        </button>
      </footer>

      <small>저장 키: {PERF_STORAGE_KEY}</small>
    </aside>
  );
}
