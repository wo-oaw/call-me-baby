#!/usr/bin/env node

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const METRICS = [
  { path: "rendering.averageFps", label: "렌더링 평균 FPS", direction: "higher" },
  { path: "rendering.minimumFps", label: "렌더링 최저 FPS", direction: "higher" },
  { path: "rendering.p95FrameTimeMs", label: "p95 프레임 시간(ms)", direction: "lower" },
  { path: "inference.averageFps", label: "추론 평균 FPS", direction: "higher", advisoryOnly: true },
  { path: "inference.averageTimeMs", label: "평균 추론 시간(ms)", direction: "lower" },
  { path: "inference.p95TimeMs", label: "p95 추론 시간(ms)", direction: "lower" },
  { path: "inference.maximumTimeMs", label: "최대 추론 시간(ms)", direction: "lower" },
  { path: "tracking.failureRatePercent", label: "추적 실패율(%)", direction: "lower" },
  { path: "tracking.averageRecoveryTimeMs", label: "평균 복구 시간(ms)", direction: "lower" },
  { path: "tracking.maximumRecoveryTimeMs", label: "최대 복구 시간(ms)", direction: "lower" },
  { path: "longTasks.count", label: "Long Task 개수", direction: "lower" },
  { path: "longTasks.totalTimeMs", label: "Long Task 총시간(ms)", direction: "lower" },
  { path: "longTasks.averageTimeMs", label: "Long Task 평균시간(ms)", direction: "lower" },
  { path: "longTasks.maximumTimeMs", label: "Long Task 최대시간(ms)", direction: "lower" },
  { path: "heap.increaseMb", label: "JS Heap 증가량(MB)", direction: "lower" },
];

const CONDITIONS = [
  {
    label: "원본 영상 해상도",
    read: (report) => videoResolutionSignature(report),
  },
  {
    label: "selectedStickerId",
    read: (report) => printable(report?.settings?.selectedStickerId),
  },
  {
    label: "faceInferenceIntervalMs",
    read: (report) => printable(report?.settings?.faceInferenceIntervalMs),
  },
  {
    label: "pointerMode",
    read: (report) => printable(report?.settings?.pointerMode),
  },
  {
    label: "measurementSeconds",
    read: (report) => printable(report?.measurementSeconds),
  },
  {
    label: "브라우저",
    read: (report) => printable(report?.settings?.browser),
  },
  {
    label: "화면 크기 및 DPR",
    read: (report) => printable(report?.settings?.screen),
  },
  {
    label: "remote/local video 개수",
    read: (report) => videoCountSignature(report),
  },
];

function usage() {
  return `사용법:
  node scripts/compare-face-performance.mjs \\
    --before before-1.json before-2.json \\
    --after after-1.json after-2.json \\
    [--markdown reports/face-performance.md]

옵션:
  --before     개선 전 JSON 파일(1개 이상)
  --after      개선 후 JSON 파일(1개 이상)
  --markdown   선택: Markdown 보고서를 저장할 경로
  --help       도움말 출력`;
}

function parseArguments(argv) {
  const parsed = { before: [], after: [], markdown: null, help: false };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (argument === "--help" || argument === "-h") {
      parsed.help = true;
      continue;
    }

    if (argument === "--markdown") {
      const outputPath = argv[index + 1];
      if (!outputPath || outputPath.startsWith("--")) {
        throw new Error("--markdown 뒤에 출력 파일 경로가 필요합니다.");
      }
      parsed.markdown = outputPath;
      index += 1;
      continue;
    }

    if (argument === "--before" || argument === "--after") {
      const group = argument.slice(2);
      let added = 0;

      while (index + 1 < argv.length && !argv[index + 1].startsWith("--")) {
        parsed[group].push(argv[index + 1]);
        index += 1;
        added += 1;
      }

      if (added === 0) {
        throw new Error(`${argument} 뒤에 JSON 파일 경로가 1개 이상 필요합니다.`);
      }
      continue;
    }

    throw new Error(`알 수 없는 인자입니다: ${argument}`);
  }

  if (!parsed.help && (parsed.before.length === 0 || parsed.after.length === 0)) {
    throw new Error("--before와 --after에 각각 JSON 파일이 1개 이상 필요합니다.");
  }

  return parsed;
}

async function loadReports(filePaths, groupName) {
  return Promise.all(
    filePaths.map(async (filePath) => {
      const absolutePath = path.resolve(filePath);
      let source;

      try {
        source = await readFile(absolutePath, "utf8");
      } catch (error) {
        throw new Error(`${groupName} 파일을 읽지 못했습니다: ${absolutePath}\n${error.message}`);
      }

      let report;
      try {
        report = JSON.parse(source);
      } catch (error) {
        throw new Error(`${groupName} JSON 형식이 올바르지 않습니다: ${absolutePath}\n${error.message}`);
      }

      if (!report || typeof report !== "object" || Array.isArray(report)) {
        throw new Error(`${groupName} JSON 최상위 값은 객체여야 합니다: ${absolutePath}`);
      }

      return { filePath, absolutePath, report };
    }),
  );
}

function getPathValue(object, dottedPath) {
  return dottedPath.split(".").reduce((value, key) => value?.[key], object);
}

function calculateStatistics(values) {
  if (values.length === 0) {
    return {
      count: 0,
      mean: null,
      median: null,
      minimum: null,
      maximum: null,
      range: null,
      sampleStandardDeviation: null,
    };
  }

  const sorted = [...values].sort((left, right) => left - right);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? (sorted[middle - 1] + sorted[middle]) / 2
      : sorted[middle];
  const sampleStandardDeviation =
    values.length < 2
      ? null
      : Math.sqrt(
          values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
            (values.length - 1),
        );

  return {
    count: values.length,
    mean,
    median,
    minimum: sorted[0],
    maximum: sorted[sorted.length - 1],
    range: sorted[sorted.length - 1] - sorted[0],
    sampleStandardDeviation,
  };
}

function collectMetricStatistics(entries, groupName, warnings) {
  return new Map(
    METRICS.map((metric) => {
      const values = [];
      const missingFiles = [];

      for (const entry of entries) {
        const value = getPathValue(entry.report, metric.path);
        if (typeof value === "number" && Number.isFinite(value)) {
          values.push(value);
        } else {
          missingFiles.push(entry.filePath);
        }
      }

      if (missingFiles.length > 0) {
        warnings.push(
          `[${groupName}] ${metric.path} 숫자 값이 없어 통계에서 제외된 파일: ${missingFiles.join(", ")}`,
        );
      }

      return [metric.path, calculateStatistics(values)];
    }),
  );
}

function printable(value) {
  if (value === undefined || value === null || value === "") {
    return "(없음)";
  }
  return String(value);
}

function getVideos(report) {
  return Array.isArray(report?.settings?.videos) ? report.settings.videos : [];
}

function videoResolutionSignature(report) {
  const videos = getVideos(report);
  if (videos.length === 0) {
    return "(없음)";
  }

  return videos
    .map((video, index) => {
      const source = printable(video?.source ?? `video-${index + 1}`);
      return `${source}:${printable(video?.originalWidth)}x${printable(video?.originalHeight)}`;
    })
    .sort()
    .join(", ");
}

function videoCountSignature(report) {
  const videos = getVideos(report);
  const counts = { remote: 0, local: 0, other: 0 };

  for (const video of videos) {
    const source = String(video?.source ?? "").toLowerCase();
    if (source === "remote") {
      counts.remote += 1;
    } else if (source === "local") {
      counts.local += 1;
    } else {
      counts.other += 1;
    }
  }

  return `remote=${counts.remote}, local=${counts.local}, other=${counts.other}, total=${videos.length}`;
}

function uniqueValues(entries, read) {
  return [...new Set(entries.map((entry) => read(entry.report)))];
}

function compareConditions(beforeEntries, afterEntries, warnings) {
  return CONDITIONS.map((condition) => {
    const beforeValues = uniqueValues(beforeEntries, condition.read);
    const afterValues = uniqueValues(afterEntries, condition.read);
    const beforeKey = JSON.stringify([...beforeValues].sort());
    const afterKey = JSON.stringify([...afterValues].sort());

    if (beforeValues.length > 1) {
      warnings.push(`[개선 전 내부 조건 불일치] ${condition.label}: ${beforeValues.join(" | ")}`);
    }
    if (afterValues.length > 1) {
      warnings.push(`[개선 후 내부 조건 불일치] ${condition.label}: ${afterValues.join(" | ")}`);
    }
    if (beforeKey !== afterKey) {
      warnings.push(
        `[개선 전/후 조건 불일치] ${condition.label}: 전=${beforeValues.join(" | ")} / 후=${afterValues.join(" | ")}`,
      );
    }

    return {
      condition: condition.label,
      before: beforeValues.join(" | "),
      after: afterValues.join(" | "),
      match: beforeKey === afterKey && beforeValues.length === 1 && afterValues.length === 1,
    };
  });
}

function changeAssessment(metric, beforeMean, afterMean) {
  if (beforeMean === null || afterMean === null) {
    return "판정 불가";
  }

  const delta = afterMean - beforeMean;
  const isEqual = Math.abs(delta) < Number.EPSILON;

  if (metric.advisoryOnly) {
    if (isEqual) return "동일(참고)";
    return delta > 0 ? "상승(단독 판정 금지)" : "하락(단독 판정 금지)";
  }

  if (isEqual) return "동일";
  const improved = metric.direction === "higher" ? delta > 0 : delta < 0;
  return improved ? "개선" : "악화";
}

function buildComparisonRows(beforeStats, afterStats) {
  return METRICS.map((metric) => {
    const before = beforeStats.get(metric.path);
    const after = afterStats.get(metric.path);
    const delta =
      before.mean === null || after.mean === null ? null : after.mean - before.mean;
    const changeRate =
      delta === null || before.mean === 0 ? null : (delta / before.mean) * 100;

    return {
      metric,
      before,
      after,
      delta,
      changeRate,
      assessment: changeAssessment(metric, before.mean, after.mean),
    };
  });
}

function formatNumber(value) {
  if (value === null || !Number.isFinite(value)) {
    return "N/A";
  }
  return value.toLocaleString("ko-KR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function formatSigned(value, suffix = "") {
  if (value === null || !Number.isFinite(value)) {
    return "N/A";
  }
  const sign = value > 0 ? "+" : "";
  return `${sign}${formatNumber(value)}${suffix}`;
}

function directionLabel(metric) {
  return metric.direction === "higher" ? "높을수록 좋음" : "낮을수록 좋음";
}

function consoleStatisticsRows(statsByMetric) {
  return METRICS.map((metric) => {
    const stats = statsByMetric.get(metric.path);
    return {
      지표: metric.path,
      표본수: stats.count,
      평균: formatNumber(stats.mean),
      중앙값: formatNumber(stats.median),
      최솟값: formatNumber(stats.minimum),
      최댓값: formatNumber(stats.maximum),
      범위: formatNumber(stats.range),
      "표본 표준편차": formatNumber(stats.sampleStandardDeviation),
    };
  });
}

function printConsoleReport({ beforeEntries, afterEntries, conditions, warnings, beforeStats, afterStats, comparisons }) {
  console.log("\n얼굴 스티커 성능 비교");
  console.log(`개선 전: ${beforeEntries.map((entry) => entry.filePath).join(", ")}`);
  console.log(`개선 후: ${afterEntries.map((entry) => entry.filePath).join(", ")}`);

  console.log("\n측정 조건");
  console.table(
    conditions.map((row) => ({
      조건: row.condition,
      "개선 전": row.before,
      "개선 후": row.after,
      일치: row.match ? "예" : "아니요",
    })),
  );

  console.log("\n개선 전 기술 통계");
  console.table(consoleStatisticsRows(beforeStats));

  console.log("\n개선 후 기술 통계");
  console.table(consoleStatisticsRows(afterStats));

  console.log("\n평균값 비교");
  console.table(
    comparisons.map((row) => ({
      지표: row.metric.path,
      방향: directionLabel(row.metric),
      "개선 전 평균": formatNumber(row.before.mean),
      "개선 후 평균": formatNumber(row.after.mean),
      변화량: formatSigned(row.delta),
      변화율: formatSigned(row.changeRate, "%"),
      판정: row.assessment,
    })),
  );

  if (warnings.length > 0) {
    console.warn("\n경고");
    for (const warning of warnings) {
      console.warn(`- ${warning}`);
    }
  } else {
    console.log("\n경고: 없음");
  }

  console.log(
    "\n주의: 추론 FPS 상승은 단독 성공 기준이 아닙니다. Long Task, 프레임 시간, CPU 사용률, 추적 정확도를 함께 확인하세요.",
  );
  console.log(
    "CPU 사용률과 스티커 위치·크기 정확성은 현재 JSON 스키마의 비교 지표가 아니므로 별도로 기록·검토해야 합니다.",
  );
}

function escapeMarkdown(value) {
  return String(value).replaceAll("|", "\\|").replaceAll("\n", " ");
}

function markdownTable(headers, rows) {
  const header = `| ${headers.map(escapeMarkdown).join(" | ")} |`;
  const separator = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map(
    (row) => `| ${row.map((value) => escapeMarkdown(value)).join(" | ")} |`,
  );
  return [header, separator, ...body].join("\n");
}

function markdownStatisticsTable(statsByMetric) {
  return markdownTable(
    ["지표", "표본수", "평균", "중앙값", "최솟값", "최댓값", "범위", "표본 표준편차"],
    METRICS.map((metric) => {
      const stats = statsByMetric.get(metric.path);
      return [
        metric.path,
        stats.count,
        formatNumber(stats.mean),
        formatNumber(stats.median),
        formatNumber(stats.minimum),
        formatNumber(stats.maximum),
        formatNumber(stats.range),
        formatNumber(stats.sampleStandardDeviation),
      ];
    }),
  );
}

function buildMarkdownReport({ beforeEntries, afterEntries, conditions, warnings, beforeStats, afterStats, comparisons }) {
  const conditionTable = markdownTable(
    ["조건", "개선 전", "개선 후", "일치"],
    conditions.map((row) => [row.condition, row.before, row.after, row.match ? "예" : "아니요"]),
  );
  const comparisonTable = markdownTable(
    ["지표", "방향", "개선 전 평균", "개선 후 평균", "변화량", "변화율", "판정"],
    comparisons.map((row) => [
      row.metric.path,
      directionLabel(row.metric),
      formatNumber(row.before.mean),
      formatNumber(row.after.mean),
      formatSigned(row.delta),
      formatSigned(row.changeRate, "%"),
      row.assessment,
    ]),
  );
  const warningSection =
    warnings.length === 0 ? "- 없음" : warnings.map((warning) => `- ${warning}`).join("\n");

  return `# 얼굴 스티커 성능 비교 보고서

생성 시각: ${new Date().toISOString()}

## 입력 파일

- 개선 전: ${beforeEntries.map((entry) => `\`${entry.filePath}\``).join(", ")}
- 개선 후: ${afterEntries.map((entry) => `\`${entry.filePath}\``).join(", ")}

## 측정 조건

${conditionTable}

## 조건 및 데이터 경고

${warningSection}

## 개선 전 기술 통계

${markdownStatisticsTable(beforeStats)}

## 개선 후 기술 통계

${markdownStatisticsTable(afterStats)}

## 평균값 비교

${comparisonTable}

## 해석 주의

- 추론 FPS 상승은 단독 성공 기준이 아닙니다. Long Task, 프레임 시간, CPU 사용률, 추적 정확도를 함께 확인해야 합니다.
- CPU 사용률과 스티커 위치·크기 정확성은 현재 JSON 스키마의 비교 지표가 아니므로 별도로 기록·검토해야 합니다.
- 여러 StickerLayer가 측정에 참여하면 현재 앱의 추론 및 추적 지표는 source별 값이 아니라 합산 값일 수 있습니다. 개선 전·후의 remote/local video 개수와 동작 조건을 동일하게 유지하세요.
`;
}

async function main() {
  let args;
  try {
    args = parseArguments(process.argv.slice(2));
  } catch (error) {
    console.error(`오류: ${error.message}\n\n${usage()}`);
    process.exitCode = 1;
    return;
  }

  if (args.help) {
    console.log(usage());
    return;
  }

  try {
    const [beforeEntries, afterEntries] = await Promise.all([
      loadReports(args.before, "개선 전"),
      loadReports(args.after, "개선 후"),
    ]);
    const warnings = [];
    const conditions = compareConditions(beforeEntries, afterEntries, warnings);
    const beforeStats = collectMetricStatistics(beforeEntries, "개선 전", warnings);
    const afterStats = collectMetricStatistics(afterEntries, "개선 후", warnings);
    const comparisons = buildComparisonRows(beforeStats, afterStats);
    const report = {
      beforeEntries,
      afterEntries,
      conditions,
      warnings,
      beforeStats,
      afterStats,
      comparisons,
    };

    printConsoleReport(report);

    if (args.markdown) {
      const outputPath = path.resolve(args.markdown);
      await mkdir(path.dirname(outputPath), { recursive: true });
      await writeFile(outputPath, buildMarkdownReport(report), "utf8");
      console.log(`\nMarkdown 보고서 저장: ${outputPath}`);
    }
  } catch (error) {
    console.error(`오류: ${error.message}`);
    process.exitCode = 1;
  }
}

await main();
