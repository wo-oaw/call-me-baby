import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "../components/common/Button";
import { CallControlButton } from "../components/common/CallControlButton";
import { Placeholder } from "../components/common/Placeholder";
import { ROUTES } from "../constants/routes";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { getStoredChildren } from "../data/childrenStorage";

const STICKERS = [
  "⭐", "♥", "🐷", "👑", "🕶", "🎀", "🙂", "🦋", "🍭",
  "🦄", "🌵", "😎", "😍", "💕", "🤍", "👍", "👀", "🕶",
];

const AI_TOPICS = [
  "아까 말해줬던 공룡에 대해서 더 말해봐줘",
  "오늘 가장 재미있었던 일은 뭐였어?",
  "요즘 좋아하는 놀이가 있니?",
];

export function VideoCallPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const selectedChildId = (location.state as { childId?: number } | null)?.childId;
  const selectedChild = getStoredChildren().find((child) => child.id === selectedChildId) ?? null;
  const [microphoneOn, setMicrophoneOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [stickerPanelOpen, setStickerPanelOpen] = useState(false);
  const [selectedSticker, setSelectedSticker] = useState<string | null>(null);
  const [petPanelOpen, setPetPanelOpen] = useState(false);
  const [topicIndex, setTopicIndex] = useState(0);
  const [isCallStarted, setIsCallStarted] = useState(false);

  const endCall = () => navigate(ROUTES.diary);

  const selectSticker = (sticker: string) => {
    setSelectedSticker(sticker);
  };

  if (selectedChild && !isCallStarted) {
    return (
      <div className="call-page call-selected-child-page">
        <section className="call-selected-child" aria-labelledby="selected-child-title">
          <div className="call-selected-child-profile">
            <img
              src={selectedChild.profileImage || FIGMA_ASSETS.registerAvatar}
              alt=""
            />
            <h1 id="selected-child-title">{selectedChild.name}</h1>
          </div>
          <div className="call-selected-child-actions">
            <Button
              className="call-start-button"
              onClick={() => setIsCallStarted(true)}
            >
              영상통화 시작
            </Button>
            <Button
              className="call-reselect-button"
              variant="secondary"
              onClick={() => navigate(ROUTES.callChildren)}
            >
              아이 다시 선택
            </Button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="call-page">
      <section className="call-screen" aria-label="영상통화 화면">
        <div className="video-stage">
          <Placeholder
            className="remote-video"
            icon="☼"
            label="아이 화면"
            description="LiveKit 영상 연결 후 아이의 화면이 표시됩니다."
          />
          <span className="call-timer" aria-label="통화 시간">00:12:48</span>
          <div className="self-video">
            <Placeholder label="내 화면" icon="◉" />
            <span className="self-video-name">나</span>
          </div>
          {selectedSticker && (
            <span className="floating-sticker" aria-label={`보낸 스티커 ${selectedSticker}`}>
              {selectedSticker}
            </span>
          )}
          {petPanelOpen && (
            <aside className="call-ai-panel" aria-label="대화추천 펫">
              <div className="call-ai-panel-heading">
                <span className="call-ai-badge">대화추천 펫</span>
                <span className="call-pet-avatar" aria-hidden="true">♣</span>
              </div>
              <p>{AI_TOPICS[topicIndex]}</p>
              <button
                type="button"
                className="call-ai-next"
                onClick={() => setTopicIndex((index) => (index + 1) % AI_TOPICS.length)}
              >
                다른 주제
              </button>
            </aside>
          )}
        </div>

        {stickerPanelOpen ? (
          <div className="sticker-mode-bar" aria-label="스티커 보관함">
            <div className="sticker-mode-actions">
              <Button
                variant="soft"
                className="sticker-close-button"
                onClick={() => setStickerPanelOpen(false)}
              >
                × 스티커 닫기
              </Button>
              <Button variant="danger" onClick={endCall}>
                ☎ 통화 종료
              </Button>
            </div>
            <div className="sticker-grid">
              {STICKERS.map((sticker) => (
                <button
                  key={sticker}
                  type="button"
                  className={`sticker-option ${selectedSticker === sticker ? "is-selected" : ""}`}
                  aria-label={`${sticker} 스티커 선택`}
                  aria-pressed={selectedSticker === sticker}
                  onClick={() => selectSticker(sticker)}
                >
                  {sticker}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="call-action-bar">
            <div className="call-controls-primary" aria-label="통화 제어">
              <CallControlButton
                icon={<span className="call-glyph call-glyph-mic" />}
                label="마이크"
                active={microphoneOn}
                aria-pressed={microphoneOn}
                onClick={() => setMicrophoneOn((value) => !value)}
              />
              <CallControlButton
                icon={<span className="call-glyph call-glyph-camera" />}
                label="영상"
                active={cameraOn}
                aria-pressed={cameraOn}
                onClick={() => setCameraOn((value) => !value)}
              />
              <CallControlButton
                icon={<span className="call-glyph call-glyph-sound" />}
                label="사운드"
                active={soundOn}
                aria-pressed={soundOn}
                onClick={() => setSoundOn((value) => !value)}
              />
              <CallControlButton
                icon={<span className="call-glyph call-glyph-end">☎</span>}
                label="통화 종료"
                variant="danger"
                onClick={endCall}
              />
            </div>

            <div className="call-controls-utility" aria-label="통화 부가 기능">
              <Button variant="ghost" className="call-utility-link" to={ROUTES.drawing}>
                <span className="call-utility-icon" aria-hidden="true">✿</span>
                <span>그림판 열기</span>
              </Button>
              <CallControlButton
                icon="★"
                label="스티커"
                variant="utility"
                active={false}
                aria-expanded={stickerPanelOpen}
                onClick={() => setStickerPanelOpen(true)}
              />
              <CallControlButton
                icon="♣"
                label="대화추천 펫"
                variant="utility"
                active={petPanelOpen}
                aria-pressed={petPanelOpen}
                onClick={() => setPetPanelOpen((value) => !value)}
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
