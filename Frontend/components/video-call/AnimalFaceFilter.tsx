import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { AnimalFilterId } from "./animalFilterConfig";
import type { FaceAnchorPoint, TrackedFace } from "./faceLandmarker";

export type AnimalFacePartId = "ears" | "nose" | "cheeks";

export type AnimalFacePartSetting = {
  enabled: boolean;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotationOffset: number;
};

export type AnimalFaceFilterSettings = Record<AnimalFacePartId, AnimalFacePartSetting>;
export type AnimalFaceFilterSettingsMap = Record<AnimalFilterId, AnimalFaceFilterSettings>;

const setting = (
  scale: number,
  rotationOffset = 0,
): AnimalFacePartSetting => ({
  enabled: true,
  offsetX: 0,
  offsetY: 0,
  scale,
  rotationOffset,
});

export const DEFAULT_ANIMAL_FACE_FILTER_SETTINGS: AnimalFaceFilterSettingsMap = {
  "animal-pig": { ears: setting(0.27), nose: setting(0.3), cheeks: setting(0.18) },
  "animal-rabbit": { ears: setting(0.25), nose: setting(0.13), cheeks: setting(0.17) },
  "animal-dog": { ears: setting(0.34), nose: setting(0.22), cheeks: setting(0.16) },
  "animal-cat": { ears: setting(0.29), nose: setting(0.13), cheeks: setting(0.15) },
  "animal-elephant": { ears: setting(0.48), nose: setting(0.25), cheeks: setting(0.17) },
};

export function createDefaultAnimalFaceFilterSettings(): AnimalFaceFilterSettingsMap {
  return Object.fromEntries(
    Object.entries(DEFAULT_ANIMAL_FACE_FILTER_SETTINGS).map(([animalId, parts]) => [
      animalId,
      Object.fromEntries(
        Object.entries(parts).map(([partId, partSetting]) => [partId, { ...partSetting }]),
      ),
    ]),
  ) as AnimalFaceFilterSettingsMap;
}

const ANIMAL_LABELS: Record<AnimalFilterId, string> = {
  "animal-pig": "돼지",
  "animal-rabbit": "토끼",
  "animal-dog": "강아지",
  "animal-cat": "고양이",
  "animal-elephant": "코끼리",
};

const ANIMAL_IDS = Object.keys(ANIMAL_LABELS) as AnimalFilterId[];

const PARTS: Array<{ id: AnimalFacePartId; label: string }> = [
  { id: "ears", label: "귀" },
  { id: "nose", label: "코" },
  { id: "cheeks", label: "볼터치" },
];

type AnimalGeometry = {
  cheekOutset: number;
  cheekY: number;
  earOutset: number;
  earTilt: number;
  earY: number;
  noseX: number;
  noseY: number;
};

const ANIMAL_GEOMETRY: Record<AnimalFilterId, AnimalGeometry> = {
  "animal-pig": { cheekOutset: 0.01, cheekY: 0.02, earOutset: 0.06, earTilt: 18, earY: -0.17, noseX: 0, noseY: 0 },
  "animal-rabbit": { cheekOutset: 0, cheekY: 0.02, earOutset: -0.08, earTilt: 7, earY: -0.25, noseX: 0, noseY: 0.01 },
  "animal-dog": { cheekOutset: 0.01, cheekY: 0.03, earOutset: 0.09, earTilt: 16, earY: 0.08, noseX: 0, noseY: 0.01 },
  "animal-cat": { cheekOutset: 0, cheekY: 0.02, earOutset: 0.03, earTilt: 10, earY: -0.17, noseX: 0, noseY: 0.01 },
  "animal-elephant": { cheekOutset: 0.01, cheekY: 0.03, earOutset: 0.13, earTilt: 4, earY: 0.03, noseX: 0, noseY: 0.08 },
};

function offsetFromAnchor(
  face: TrackedFace,
  anchor: FaceAnchorPoint,
  offsetX: number,
  offsetY: number,
) {
  const angle = (face.rotation * Math.PI) / 180;
  const horizontal = offsetX * face.faceWidthPixels;
  const vertical = offsetY * face.faceWidthPixels;
  const pixelX = Math.cos(angle) * horizontal - Math.sin(angle) * vertical;
  const pixelY = Math.sin(angle) * horizontal + Math.cos(angle) * vertical;

  return {
    x: anchor.x + (pixelX / Math.max(1, face.geometry.overlayWidth)) * 100,
    y: anchor.y + (pixelY / Math.max(1, face.geometry.overlayHeight)) * 100,
  };
}

function FacePart({
  animalId,
  face,
  partId,
  position,
  rotationOffset,
  side,
  width,
}: {
  animalId: AnimalFilterId;
  face: TrackedFace;
  partId: AnimalFacePartId;
  position: FaceAnchorPoint;
  rotationOffset: number;
  side?: "left" | "right";
  width: number;
}) {
  const animalKind = animalId.replace("animal-", "");
  const yawScale = Math.min(1, Math.max(0.76, Math.cos((face.yaw * Math.PI) / 180)));
  return (
    <span
      className={`call-animal-face-part is-${partId} is-${animalKind}${side ? ` is-${side}` : ""}`}
      style={{
        "--animal-yaw-scale": yawScale,
        left: `${position.x}%`,
        top: `${position.y}%`,
        transform: `translate(-50%, -50%) rotate(${face.rotation + rotationOffset}deg)`,
        width: `${Math.max(1, width)}px`,
      } as CSSProperties}
    >
      <i className="call-animal-face-shape"><b /><em /></i>
    </span>
  );
}

export function AnimalFaceFilterVisual({
  animalId,
  face,
  settings,
  stickerScale = 1,
  visible,
}: {
  animalId: AnimalFilterId;
  face: TrackedFace;
  settings: AnimalFaceFilterSettings;
  stickerScale?: number;
  visible: boolean;
}) {
  const geometry = ANIMAL_GEOMETRY[animalId];
  const earWidth = face.faceWidthPixels * settings.ears.scale * stickerScale;
  const cheekWidth = face.faceWidthPixels * settings.cheeks.scale * stickerScale;

  const leftEar = offsetFromAnchor(
    face,
    face.leftTemple,
    -(geometry.earOutset + settings.ears.offsetX),
    geometry.earY + settings.ears.offsetY,
  );
  const rightEar = offsetFromAnchor(
    face,
    face.rightTemple,
    geometry.earOutset + settings.ears.offsetX,
    geometry.earY + settings.ears.offsetY,
  );
  const nose = offsetFromAnchor(
    face,
    face.nose,
    geometry.noseX + settings.nose.offsetX,
    geometry.noseY + settings.nose.offsetY,
  );
  const leftCheek = offsetFromAnchor(
    face,
    face.leftCheek,
    -(geometry.cheekOutset + settings.cheeks.offsetX),
    geometry.cheekY + settings.cheeks.offsetY,
  );
  const rightCheek = offsetFromAnchor(
    face,
    face.rightCheek,
    geometry.cheekOutset + settings.cheeks.offsetX,
    geometry.cheekY + settings.cheeks.offsetY,
  );

  return (
    <div aria-hidden="true" className={`call-animal-face-filter${visible ? " is-tracking-visible" : ""}`}>
      {settings.ears.enabled && (
        <>
          <FacePart animalId={animalId} face={face} partId="ears" position={leftEar} rotationOffset={settings.ears.rotationOffset - geometry.earTilt} side="left" width={earWidth} />
          <FacePart animalId={animalId} face={face} partId="ears" position={rightEar} rotationOffset={settings.ears.rotationOffset + geometry.earTilt} side="right" width={earWidth} />
        </>
      )}
      {settings.nose.enabled && (
        <FacePart animalId={animalId} face={face} partId="nose" position={nose} rotationOffset={settings.nose.rotationOffset} width={face.faceWidthPixels * settings.nose.scale * stickerScale} />
      )}
      {settings.cheeks.enabled && (
        <>
          <FacePart animalId={animalId} face={face} partId="cheeks" position={leftCheek} rotationOffset={settings.cheeks.rotationOffset} side="left" width={cheekWidth} />
          <FacePart animalId={animalId} face={face} partId="cheeks" position={rightCheek} rotationOffset={settings.cheeks.rotationOffset} side="right" width={cheekWidth} />
        </>
      )}
    </div>
  );
}

const SLIDERS: Array<{
  key: keyof Omit<AnimalFacePartSetting, "enabled">;
  label: string;
  min: number;
  max: number;
  step: number;
  suffix: string;
}> = [
  { key: "offsetX", label: "offsetX", min: -0.4, max: 0.4, step: 0.01, suffix: " fw" },
  { key: "offsetY", label: "offsetY", min: -0.5, max: 0.5, step: 0.01, suffix: " fw" },
  { key: "scale", label: "scale", min: 0.06, max: 0.65, step: 0.01, suffix: " fw" },
  { key: "rotationOffset", label: "rotationOffset", min: -90, max: 90, step: 1, suffix: "°" },
];

export function AnimalFaceFilterDebugPanel({
  activeAnimalId,
  debugEnabled,
  onDebugEnabledChange,
  onSettingsChange,
  settings,
}: {
  activeAnimalId?: AnimalFilterId;
  debugEnabled: boolean;
  onDebugEnabledChange: (enabled: boolean) => void;
  onSettingsChange: (settings: AnimalFaceFilterSettingsMap) => void;
  settings: AnimalFaceFilterSettingsMap;
}) {
  const [selectedAnimalId, setSelectedAnimalId] = useState<AnimalFilterId>(activeAnimalId ?? "animal-pig");
  const [selectedPart, setSelectedPart] = useState<AnimalFacePartId>("ears");
  const [copyStatus, setCopyStatus] = useState("JSON 복사");
  const selectedSettings = settings[selectedAnimalId];
  const selected = selectedSettings[selectedPart];
  const json = useMemo(
    () => JSON.stringify({ [selectedAnimalId]: selectedSettings }, null, 2),
    [selectedAnimalId, selectedSettings],
  );

  useEffect(() => {
    if (activeAnimalId) setSelectedAnimalId(activeAnimalId);
  }, [activeAnimalId]);

  const updatePart = (patch: Partial<AnimalFacePartSetting>) => {
    onSettingsChange({
      ...settings,
      [selectedAnimalId]: {
        ...selectedSettings,
        [selectedPart]: { ...selected, ...patch },
      },
    });
  };

  const copyJson = async () => {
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
    <aside aria-label="동물 얼굴 필터 보정 패널" className="call-filter-calibration-panel">
      <header>
        <div>
          <span className="call-filter-calibration-kicker">DEVELOPMENT ONLY</span>
          <strong>Animal face calibration</strong>
        </div>
        <button aria-label="필터 디버그 닫기" className="call-filter-calibration-close" onClick={() => onDebugEnabledChange(false)} type="button">×</button>
      </header>
      <p className="call-filter-calibration-note">랜드마크 기준점과 얼굴 너비(faceWidth)를 사용해 각 부위를 계산합니다.</p>
      <label className="call-filter-animal-select">
        <span>동물 필터</span>
        <select value={selectedAnimalId} onChange={(event) => setSelectedAnimalId(event.target.value as AnimalFilterId)}>
          {ANIMAL_IDS.map((animalId) => <option key={animalId} value={animalId}>{ANIMAL_LABELS[animalId]}</option>)}
        </select>
      </label>
      <div aria-label="보정할 부위" className="call-filter-part-tabs" role="tablist">
        {PARTS.map(({ id, label }) => (
          <button aria-selected={selectedPart === id} className={selectedPart === id ? "is-selected" : ""} key={id} onClick={() => setSelectedPart(id)} role="tab" type="button">
            <span className={selectedSettings[id].enabled ? "is-on" : ""} aria-hidden="true" />{label}
          </button>
        ))}
      </div>
      <section className="call-filter-part-editor">
        <div className="call-filter-part-heading">
          <strong>{ANIMAL_LABELS[selectedAnimalId]} · {PARTS.find(({ id }) => id === selectedPart)?.label}</strong>
          <label className="call-filter-part-switch">
            <input checked={selected.enabled} onChange={(event) => updatePart({ enabled: event.target.checked })} type="checkbox" />
            <span aria-hidden="true" />{selected.enabled ? "표시" : "숨김"}
          </label>
        </div>
        {SLIDERS.map(({ key, label, min, max, step, suffix }) => (
          <label className="call-filter-slider" key={key}>
            <span>{label}<output>{selected[key].toFixed(key === "rotationOffset" ? 0 : 2)}{suffix}</output></span>
            <input aria-label={`${ANIMAL_LABELS[selectedAnimalId]} ${selectedPart} ${label}`} disabled={!selected.enabled} max={max} min={min} onChange={(event) => updatePart({ [key]: Number(event.target.value) })} step={step} type="range" value={selected[key]} />
          </label>
        ))}
      </section>
      <pre aria-label="현재 필터 설정 JSON" className="call-filter-json-preview">{json}</pre>
      <footer>
        <button onClick={() => onSettingsChange(createDefaultAnimalFaceFilterSettings())} type="button">전체 기본값</button>
        <button className="is-primary" onClick={() => void copyJson()} type="button">{copyStatus}</button>
      </footer>
    </aside>
  );
}
