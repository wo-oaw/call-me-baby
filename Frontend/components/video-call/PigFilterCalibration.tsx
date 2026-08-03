import { useState, type CSSProperties } from "react";
import type { TrackedFace } from "./faceLandmarker";

export type PigFilterPartId =
  | "nose"
  | "leftEar"
  | "rightEar"
  | "leftCheek"
  | "rightCheek";

export type PigFilterPartSetting = {
  enabled: boolean;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotationOffset: number;
};

export type PigFilterSettings = Record<PigFilterPartId, PigFilterPartSetting>;

export const DEFAULT_PIG_FILTER_SETTINGS: PigFilterSettings = {
  nose: { enabled: true, offsetX: 0, offsetY: 0, scale: 0.3, rotationOffset: 0 },
  leftEar: { enabled: true, offsetX: 0, offsetY: 0, scale: 0.28, rotationOffset: -18 },
  rightEar: { enabled: true, offsetX: 0, offsetY: 0, scale: 0.28, rotationOffset: 18 },
  leftCheek: { enabled: true, offsetX: 0, offsetY: 0, scale: 0.18, rotationOffset: -4 },
  rightCheek: { enabled: true, offsetX: 0, offsetY: 0, scale: 0.18, rotationOffset: 4 },
};

export function createDefaultPigFilterSettings(): PigFilterSettings {
  return Object.fromEntries(
    Object.entries(DEFAULT_PIG_FILTER_SETTINGS).map(([part, setting]) => [part, { ...setting }]),
  ) as PigFilterSettings;
}

const PARTS: Array<{ id: PigFilterPartId; label: string; shortLabel: string }> = [
  { id: "nose", label: "돼지코", shortLabel: "코" },
  { id: "leftEar", label: "왼쪽 귀", shortLabel: "왼쪽 귀" },
  { id: "rightEar", label: "오른쪽 귀", shortLabel: "오른쪽 귀" },
  { id: "leftCheek", label: "왼쪽 볼", shortLabel: "왼쪽 볼" },
  { id: "rightCheek", label: "오른쪽 볼", shortLabel: "오른쪽 볼" },
];

const PART_BASE_OFFSETS: Record<PigFilterPartId, { x: number; y: number }> = {
  nose: { x: 0, y: 0 },
  leftEar: { x: -0.48, y: -0.12 },
  rightEar: { x: 0.48, y: -0.12 },
  leftCheek: { x: -0.28, y: 0.1 },
  rightCheek: { x: 0.28, y: 0.1 },
};

function getPartPosition(
  face: TrackedFace,
  partId: PigFilterPartId,
  setting: PigFilterPartSetting,
) {
  const baseOffset = PART_BASE_OFFSETS[partId];
  const anchor = partId.includes("Ear") ? face.forehead : face.nose;
  const angle = (face.rotation * Math.PI) / 180;
  const rightX = Math.cos(angle);
  const rightY = Math.sin(angle);
  const downX = -Math.sin(angle);
  const downY = Math.cos(angle);
  const horizontal = (baseOffset.x + setting.offsetX) * face.faceWidthPixels;
  const vertical = (baseOffset.y + setting.offsetY) * face.faceWidthPixels;

  return {
    x: anchor.x + ((rightX * horizontal + downX * vertical) / Math.max(1, face.geometry.overlayWidth)) * 100,
    y: anchor.y + ((rightY * horizontal + downY * vertical) / Math.max(1, face.geometry.overlayHeight)) * 100,
  };
}

export function PigFilterVisual({
  face,
  settings,
  stickerScale = 1,
  visible,
}: {
  face: TrackedFace;
  settings: PigFilterSettings;
  stickerScale?: number;
  visible: boolean;
}) {
  const yawScale = Math.min(1, Math.max(0.78, Math.cos((face.yaw * Math.PI) / 180)));

  return (
    <div aria-hidden="true" className={`call-pig-filter${visible ? " is-tracking-visible" : ""}`}>
      {PARTS.map(({ id }) => {
        const setting = settings[id];
        if (!setting.enabled) return null;
        const position = getPartPosition(face, id, setting);
        const width = Math.max(1, face.faceWidthPixels * setting.scale * stickerScale);
        return (
          <span
            className={`call-pig-part is-${id}`}
            key={id}
            style={{
              "--pig-yaw-scale": yawScale,
              left: `${position.x}%`,
              top: `${position.y}%`,
              transform: `translate(-50%, -50%) rotate(${face.rotation + setting.rotationOffset}deg)`,
              width: `${width}px`,
            } as CSSProperties}
          >
            <i className="call-pig-part-shape"><b /><em /></i>
          </span>
        );
      })}
    </div>
  );
}

const SLIDERS: Array<{
  key: keyof Omit<PigFilterPartSetting, "enabled">;
  label: string;
  min: number;
  max: number;
  step: number;
  suffix: string;
}> = [
  { key: "offsetX", label: "offsetX", min: -0.5, max: 0.5, step: 0.01, suffix: " fw" },
  { key: "offsetY", label: "offsetY", min: -0.5, max: 0.5, step: 0.01, suffix: " fw" },
  { key: "scale", label: "scale", min: 0.06, max: 0.6, step: 0.01, suffix: " fw" },
  { key: "rotationOffset", label: "rotationOffset", min: -90, max: 90, step: 1, suffix: "°" },
];

export function PigFilterDebugPanel({
  debugEnabled,
  onDebugEnabledChange,
  onSettingsChange,
  settings,
}: {
  debugEnabled: boolean;
  onDebugEnabledChange: (enabled: boolean) => void;
  onSettingsChange: (settings: PigFilterSettings) => void;
  settings: PigFilterSettings;
}) {
  const [selectedPart, setSelectedPart] = useState<PigFilterPartId>("nose");
  const [copyStatus, setCopyStatus] = useState("JSON 복사");
  const selected = settings[selectedPart];
  const selectedLabel = PARTS.find(({ id }) => id === selectedPart)?.label ?? selectedPart;

  const updatePart = (partId: PigFilterPartId, patch: Partial<PigFilterPartSetting>) => {
    onSettingsChange({ ...settings, [partId]: { ...settings[partId], ...patch } });
  };

  const copyJson = async () => {
    const json = JSON.stringify(settings, null, 2);
    let copied = false;
    try {
      await navigator.clipboard.writeText(json);
      copied = true;
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = json;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      copied = document.execCommand("copy");
      textarea.remove();
    }
    setCopyStatus(copied ? "복사됨" : "복사 실패");
    window.setTimeout(() => setCopyStatus("JSON 복사"), 1400);
  };

  if (!debugEnabled) {
    return (
      <button className="call-filter-debug-launcher" onClick={() => onDebugEnabledChange(true)} type="button">
        <span aria-hidden="true" />필터 디버그
      </button>
    );
  }

  return (
    <aside aria-label="돼지 필터 보정 패널" className="call-filter-calibration-panel">
      <header>
        <div>
          <span className="call-filter-calibration-kicker">DEVELOPMENT ONLY</span>
          <strong>Pig filter calibration</strong>
        </div>
        <button aria-label="필터 디버그 닫기" className="call-filter-calibration-close" onClick={() => onDebugEnabledChange(false)} type="button">×</button>
      </header>
      <p className="call-filter-calibration-note">
        모든 위치와 크기는 현재 얼굴 너비(faceWidth)를 기준으로 계산됩니다.
      </p>
      <div aria-label="보정할 부위" className="call-filter-part-tabs" role="tablist">
        {PARTS.map(({ id, shortLabel }) => (
          <button aria-selected={selectedPart === id} className={selectedPart === id ? "is-selected" : ""} key={id} onClick={() => setSelectedPart(id)} role="tab" type="button">
            <span className={settings[id].enabled ? "is-on" : ""} aria-hidden="true" />{shortLabel}
          </button>
        ))}
      </div>
      <section className="call-filter-part-editor">
        <div className="call-filter-part-heading">
          <strong>{selectedLabel}</strong>
          <label className="call-filter-part-switch">
            <input checked={selected.enabled} onChange={(event) => updatePart(selectedPart, { enabled: event.target.checked })} type="checkbox" />
            <span aria-hidden="true" />{selected.enabled ? "표시" : "숨김"}
          </label>
        </div>
        {SLIDERS.map(({ key, label, min, max, step, suffix }) => (
          <label className="call-filter-slider" key={key}>
            <span>{label}<output>{selected[key].toFixed(key === "rotationOffset" ? 0 : 2)}{suffix}</output></span>
            <input aria-label={`${selectedLabel} ${label}`} disabled={!selected.enabled} max={max} min={min} onChange={(event) => updatePart(selectedPart, { [key]: Number(event.target.value) })} step={step} type="range" value={selected[key]} />
          </label>
        ))}
      </section>
      <footer>
        <button onClick={() => onSettingsChange(createDefaultPigFilterSettings())} type="button">기본값 복원</button>
        <button className="is-primary" onClick={() => void copyJson()} type="button">{copyStatus}</button>
      </footer>
    </aside>
  );
}
