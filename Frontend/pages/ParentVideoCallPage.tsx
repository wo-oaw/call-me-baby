import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";
import { useNavigate } from "react-router-dom";
import cameraIcon from "../assets/parent-video-call/camera.svg";
import drawingIcon from "../assets/parent-video-call/drawing-feature.svg";
import endCallIcon from "../assets/parent-video-call/end-call.svg";
import microphoneIcon from "../assets/parent-video-call/microphone.svg";
import recommendationPetIcon from "../assets/parent-video-call/pet-feature.svg";
import resetAltIcon from "../assets/parent-video-call/reset-alt.svg";
import speakerIcon from "../assets/parent-video-call/speaker.svg";
import stickerIcon from "../assets/parent-video-call/sticker-feature.svg";
import conversationPet from "../assets/video-call/conversation-pet.webp";
import { ConfirmModal } from "../components/common/ConfirmModal";
import { DrawingBoard } from "../components/video-call/DrawingBoard";
import {
  CameraOffPlaceholder,
  MediaStatusBadge,
} from "../components/video-call/ParentMediaStatus";
import {
  createCallStateChannel,
  type CallStateMessage,
} from "../components/video-call/callStateChannel";
import { PostCallFlow } from "../components/video-call/PostCallFlow";
import {
  StickerLayer,
  StickerStudio,
  type PlacedSticker,
  type StickerTarget,
} from "../components/video-call/StickerStudio";
import { ROUTES } from "../constants/routes";
import "../styles/parent-video-call.css";

type CallMode = "call" | "drawing" | "stickers";
type ConnectionQuality = "excellent" | "good" | "poor";
type ParentMediaState = {
  isMicEnabled: boolean;
  isCameraEnabled: boolean;
  isSpeakerEnabled: boolean;
};

type ParentVideoCallPageProps = {
  childName?: string;
};

type ControlButtonProps = {
  active?: boolean;
  controlClassName?: string;
  danger?: boolean;
  feature?: boolean;
  icon: string;
  iconClassName?: string;
  label: string;
  onClick: () => void;
  status?: string;
  toggle?: boolean;
  visibleLabel?: string;
};

const CONVERSATION_TOPICS = [
  {
    title: "아까 말해줬던 공룡에 대해서 더 말해볼래?",
    helper: "어떤 공룡이 가장 멋진지 물어보세요.",
  },
  {
    title: "오늘 그린 그림에서 가장 마음에 드는 곳은 어디야?",
    helper: "색깔이나 등장인물 이야기를 이어가 보세요.",
  },
  {
    title: "오늘 유치원에서 가장 웃겼던 일은 뭐였어?",
    helper: "친구와 함께한 순간을 천천히 기다려 주세요.",
  },
] as const;

const CONNECTION_LABELS: Record<ConnectionQuality, string> = {
  excellent: "쾌적",
  good: "양호",
  poor: "불량",
};

function CallControlButton({
  active = true,
  controlClassName = "",
  danger = false,
  feature = false,
  icon,
  iconClassName,
  label,
  onClick,
  status,
  toggle = true,
  visibleLabel,
}: ControlButtonProps) {
  const isToggle = (toggle || feature) && !danger;
  const tooltip = `${label}${status ? ` · ${status}` : ""}`;

  return (
    <button
      aria-label={tooltip}
      aria-pressed={isToggle ? active : undefined}
      className={`parent-call-control${controlClassName ? ` ${controlClassName}` : ""}${feature ? " is-feature" : ""}${active && !danger ? " is-active" : ""}${isToggle && !active ? " is-off" : ""}${danger ? " is-danger" : ""}${!toggle && !danger && !feature ? " is-action" : ""}`}
      onClick={onClick}
      type="button"
    >
      <span className="parent-call-control-icon">
        <img alt="" className={iconClassName} src={icon} />
      </span>
      {visibleLabel && (
        <span className="parent-call-control-label">{visibleLabel}</span>
      )}
      <span aria-hidden="true" className="parent-call-control-tooltip" role="tooltip">
        {tooltip}
      </span>
    </button>
  );
}

function ConnectionIndicator({ quality }: { quality: ConnectionQuality }) {
  const label = CONNECTION_LABELS[quality];

  return (
    <div
      aria-label={`연결 상태 ${label}`}
      className={`parent-call-connection-indicator is-${quality}`}
      data-connection-quality={quality}
      role="status"
      tabIndex={0}
    >
      <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
        <path d="M3.8 8.8a12.2 12.2 0 0 1 16.4 0" />
        <path d="M6.9 12.1a7.8 7.8 0 0 1 10.2 0" />
        <path d="M10 15.4a3.3 3.3 0 0 1 4 0" />
        <circle cx="12" cy="18.5" r="1.35" />
      </svg>
      <span aria-hidden="true" className="parent-call-connection-tooltip">
        {label}
      </span>
    </div>
  );
}

function formatDuration(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds]
    .map((value) => value.toString().padStart(2, "0"))
    .join(":");
}

export function ParentVideoCallPage({ childName = "서윤" }: ParentVideoCallPageProps) {
  const navigate = useNavigate();
  const activeChildName = childName.trim() || "서윤";
  const [duration, setDuration] = useState(12 * 60 + 48);
  const [mediaState, setMediaState] = useState<ParentMediaState>({
    isMicEnabled: true,
    isCameraEnabled: true,
    isSpeakerEnabled: true,
  });
  const [childMicrophoneOn, setChildMicrophoneOn] = useState(true);
  const [mode, setMode] = useState<CallMode>("call");
  const [petOpen, setPetOpen] = useState(true);
  const [topicIndex, setTopicIndex] = useState(0);
  const [stickers, setStickers] = useState<PlacedSticker[]>([]);
  const [endCallPending, setEndCallPending] = useState(false);
  const [postCallOpen, setPostCallOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const callStateChannelRef = useRef<BroadcastChannel | null>(null);
  const callLayoutRef = useRef<HTMLElement | null>(null);
  const remoteTileRef = useRef<HTMLDivElement | null>(null);
  const { isMicEnabled, isCameraEnabled, isSpeakerEnabled } = mediaState;
  const microphoneOnRef = useRef(isMicEnabled);
  const connectionQuality: ConnectionQuality = "excellent";

  useEffect(() => {
    microphoneOnRef.current = isMicEnabled;
    callStateChannelRef.current?.postMessage({
      participant: "parent",
      type: "state",
      microphoneOn: isMicEnabled,
    } satisfies CallStateMessage);
  }, [isMicEnabled]);

  useEffect(() => {
    const channel = createCallStateChannel();
    if (!channel) return;

    callStateChannelRef.current = channel;
    channel.onmessage = (event: MessageEvent<CallStateMessage>) => {
      const message = event.data;
      if (!message || message.participant !== "child") return;

      if (message.type === "request") {
        channel.postMessage({
          participant: "parent",
          type: "state",
          microphoneOn: microphoneOnRef.current,
        } satisfies CallStateMessage);
        return;
      }

      setChildMicrophoneOn(message.microphoneOn);
    };
    channel.postMessage({ participant: "parent", type: "request" } satisfies CallStateMessage);

    return () => {
      channel.close();
      callStateChannelRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const layout = callLayoutRef.current;
    const remoteTile = remoteTileRef.current;
    if (!layout || !remoteTile || typeof ResizeObserver === "undefined") return;

    const updateVideoAspectRatio = () => {
      const { width, height } = remoteTile.getBoundingClientRect();
      if (width > 0 && height > 0) {
        layout.style.setProperty("--parent-call-video-aspect", `${width} / ${height}`);
      }
    };

    const observer = new ResizeObserver(updateVideoAspectRatio);
    observer.observe(remoteTile);
    updateVideoAspectRatio();

    return () => {
      observer.disconnect();
      layout.style.removeProperty("--parent-call-video-aspect");
    };
  }, [mode, petOpen]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setDuration((currentDuration) => currentDuration + 1);
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const closeModeWithEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && mode !== "call" && !endCallPending) {
        if (mode === "stickers") setStickers([]);
        setMode("call");
      }
    };
    window.addEventListener("keydown", closeModeWithEscape);
    return () => window.removeEventListener("keydown", closeModeWithEscape);
  }, [endCallPending, mode]);

  const updateDevice = (
    device: "microphone" | "camera" | "speaker",
    label: string,
  ) => {
    const deviceKeys = {
      microphone: "isMicEnabled",
      camera: "isCameraEnabled",
      speaker: "isSpeakerEnabled",
    } as const;
    const stateKey = deviceKeys[device];

    setMediaState((currentState) => {
      const isOn = currentState[stateKey];
      setAnnouncement(`${label}가 ${isOn ? "꺼졌어요" : "켜졌어요"}.`);
      return { ...currentState, [stateKey]: !isOn };
    });
  };

  const openMode = (nextMode: CallMode) => {
    if (nextMode === "call" && mode === "stickers") {
      setStickers([]);
    }
    setMode(nextMode);
    setAnnouncement(
      nextMode === "drawing"
        ? "함께 그리는 그림판을 열었어요."
        : nextMode === "stickers"
          ? "스티커 모드를 열었어요."
          : "영상 통화 화면으로 돌아왔어요.",
    );
  };

  const togglePet = () => {
    const nextOpen = !petOpen;
    setPetOpen(nextOpen);
    setAnnouncement(
      nextOpen
        ? "대화추천 펫을 열었어요."
        : "대화추천 펫을 닫고 아이 화면을 넓혔어요.",
    );
  };

  const conversationPetPanel = (
    <ConversationPetPanel
      open={petOpen}
      topicIndex={topicIndex}
      onNext={() =>
        setTopicIndex(
          (current) => (current + 1) % CONVERSATION_TOPICS.length,
        )
      }
    />
  );

  if (postCallOpen) {
    return <PostCallFlow onComplete={() => navigate(ROUTES.home)} />;
  }

  return (
    <main className={`parent-video-call-page is-${mode}-mode`}>
      <div aria-live="polite" className="sr-only">{announcement}</div>

      <header className="parent-call-session-bar">
        <div className="parent-call-session-meta">
          <ConnectionIndicator quality={connectionQuality} />
          <time className="parent-call-duration" dateTime={`PT${duration}S`}>
            {formatDuration(duration)}
          </time>
        </div>
      </header>

      {mode === "drawing" && (
        <DrawingBoard
          childName={activeChildName}
          conversationPet={conversationPetPanel}
          conversationPetOpen={petOpen}
          cameraOn={isCameraEnabled}
          microphoneOn={isMicEnabled}
          remoteMicrophoneOn={childMicrophoneOn}
        />
      )}

      {mode === "stickers" && (
        <StickerStudio
          cameraOn={isCameraEnabled}
          childName={activeChildName}
          conversationPet={conversationPetPanel}
          conversationPetOpen={petOpen}
          microphoneOn={isMicEnabled}
          remoteMicrophoneOn={childMicrophoneOn}
          stickers={stickers}
          onChange={setStickers}
        />
      )}

      {mode === "call" && (
        <>
          <section
            aria-label="영상 통화"
            className={`parent-call-main-layout${petOpen ? " is-pet-open" : " is-pet-closed"}`}
            ref={callLayoutRef}
          >
            <VideoTile
              className="is-remote"
              label={activeChildName}
              microphoneOn={childMicrophoneOn}
              stickers={[]}
              target="child"
              tileRef={remoteTileRef}
            />

            <aside className="parent-call-side-column">
              <VideoTile
                cameraOn={isCameraEnabled}
                className="is-local"
                label="나"
                microphoneOn={isMicEnabled}
                stickers={[]}
                target="parent"
              />

              {conversationPetPanel}
            </aside>
          </section>
        </>
      )}

      <nav aria-label="영상 통화 제어" className="parent-call-toolbar">
        <div className="parent-call-toolbar-group is-device-group">
          <CallControlButton
            active={isMicEnabled}
            controlClassName="is-microphone-control"
            icon={microphoneIcon}
            iconClassName="is-microphone-icon"
            label="마이크"
            onClick={() => updateDevice("microphone", "마이크")}
            status={isMicEnabled ? "켜짐" : "꺼짐"}
          />
          <CallControlButton
            active={isCameraEnabled}
            icon={cameraIcon}
            iconClassName="is-camera-icon"
            label="비디오"
            onClick={() => updateDevice("camera", "비디오")}
            status={isCameraEnabled ? "켜짐" : "꺼짐"}
          />
          <CallControlButton
            active={isSpeakerEnabled}
            icon={speakerIcon}
            iconClassName="is-speaker-icon"
            label="사운드"
            onClick={() => updateDevice("speaker", "사운드")}
            status={isSpeakerEnabled ? "켜짐" : "꺼짐"}
          />
          <CallControlButton
            danger
            icon={endCallIcon}
            iconClassName="is-end-call-icon"
            label="통화 종료"
            onClick={() => setEndCallPending(true)}
          />
        </div>

        <span aria-hidden="true" className="parent-call-toolbar-divider" />

        <div className="parent-call-toolbar-group is-feature-group">
          <CallControlButton
            active={mode === "drawing"}
            feature
            icon={drawingIcon}
            label="그림판"
            onClick={() => openMode(mode === "drawing" ? "call" : "drawing")}
            status={mode === "drawing" ? "닫기" : "함께 그리기"}
            visibleLabel="그림판 열기"
          />
          <CallControlButton
            active={mode === "stickers"}
            feature
            icon={stickerIcon}
            label="스티커"
            onClick={() => openMode(mode === "stickers" ? "call" : "stickers")}
            status={mode === "stickers" ? "닫기" : `${stickers.length}개 적용`}
            visibleLabel="스티커"
          />
          <CallControlButton
            active={petOpen}
            feature
            icon={recommendationPetIcon}
            label="대화추천 펫"
            onClick={togglePet}
            status={petOpen ? "추천 중" : "꺼짐"}
            visibleLabel="대화추천 펫"
          />
        </div>
      </nav>

      <ConfirmModal
        open={endCallPending}
        title="통화를 종료할까요?"
        description="통화가 끝나면 오늘의 대화를 메모하고 관심사를 저장할 수 있어요."
        cancelLabel="계속 통화하기"
        confirmLabel="통화 종료"
        onCancel={() => setEndCallPending(false)}
        onConfirm={() => {
          setEndCallPending(false);
          setPostCallOpen(true);
        }}
      />
    </main>
  );
}

type VideoTileProps = {
  cameraOn?: boolean;
  className?: string;
  label: string;
  microphoneOn: boolean;
  stickers: PlacedSticker[];
  target: StickerTarget;
  tileRef?: Ref<HTMLDivElement>;
};

function VideoTile({
  cameraOn = true,
  className = "",
  label,
  microphoneOn,
  stickers,
  target,
  tileRef,
}: VideoTileProps) {
  return (
    <div
      aria-label={`${label} 영상`}
      className={`parent-call-video-tile ${className}`}
      data-livekit-video-slot={target === "parent" ? "local" : "remote"}
      ref={tileRef}
    >
      <div className="parent-call-livekit-slot">
        {cameraOn ? (
          <div aria-hidden="true" className="parent-call-video-placeholder">
            <span>{label === "나" ? "나" : label.slice(0, 1)}</span>
          </div>
        ) : (
          <CameraOffPlaceholder label={label} />
        )}
      </div>

      <span className="call-video-name">{label}</span>
      <MediaStatusBadge enabled={microphoneOn} kind="microphone" label={`${label} 마이크`} />

      {stickers.length > 0 && (
        <div
          aria-label={`${label} MediaPipe 얼굴 오버레이`}
          className="call-mediapipe-layer"
          data-mediapipe-overlay={target}
        >
          <StickerLayer stickers={stickers.filter((sticker) => sticker.target === target)} />
        </div>
      )}
    </div>
  );
}

type ConversationPetPanelProps = {
  open: boolean;
  topicIndex: number;
  onNext: () => void;
};

function ConversationPetPanel({
  open,
  topicIndex,
  onNext,
}: ConversationPetPanelProps) {
  const topic = CONVERSATION_TOPICS[topicIndex];

  return (
    <section
      aria-hidden={!open}
      aria-labelledby="conversation-pet-title"
      className={`conversation-pet-panel${open ? "" : " is-hidden"}`}
    >
      <div className="conversation-pet-content">
        <div className="conversation-pet-badges">
          <span>대화주제 추천</span>
        </div>
        <h2 id="conversation-pet-title">{topic.title}</h2>
        <p>{topic.helper}</p>
        <button
          aria-label="다른 주제"
          className="conversation-pet-next"
          disabled={!open}
          onClick={onNext}
          type="button"
        >
          <img aria-hidden="true" src={resetAltIcon} alt="" />
          <span>다른 주제</span>
        </button>
      </div>
      <img alt="대화 주제를 추천하는 여우 펫" className="conversation-pet-image" src={conversationPet} />
    </section>
  );
}
