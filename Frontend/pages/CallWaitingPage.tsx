import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "../components/common/Button";
import { CallControlButton } from "../components/common/CallControlButton";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { ROUTES } from "../constants/routes";
import { getStoredChildren } from "../data/childrenStorage";
import type { MockChild } from "../data/mockChildren";

export function CallWaitingPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const childId = (location.state as { childId?: number } | null)?.childId;
  const child: MockChild | null = getStoredChildren().find((item) => item.id === childId) ?? null;
  const [microphoneOn, setMicrophoneOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);

  useEffect(() => {
    if (!child) navigate(ROUTES.callChildren, { replace: true });
  }, [child, navigate]);

  if (!child) {
    return null;
  }

  const profileImage = child.profileImage || FIGMA_ASSETS.registerAvatar;
  const roomLink = `callmebaby.kr/room/${child.nickname}`;

  return (
    <div className="call-page call-waiting-page">
      <header className="call-waiting-heading">
        <div className="call-waiting-child">
          <img src={profileImage} alt="" />
          <h1>{child.name}와 연결중</h1>
        </div>
        <span className="call-loading-dots" aria-label="연결 중" />
      </header>

      <section className="call-waiting-content" aria-label="영상통화 대기 화면">
        <div className="call-waiting-video">
          <div className="call-waiting-video-art">
            <img src={profileImage} alt={`${child.name} 프로필`} />
          </div>
          <div className="call-waiting-video-controls">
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
          </div>
        </div>

        <div className="call-waiting-link-card">
          <strong>영상통화 방 링크</strong>
          <button
            type="button"
            onClick={() => navigator.clipboard?.writeText(roomLink)}
          >
            <span aria-hidden="true">▣</span>
            <u>{roomLink}</u>
          </button>
        </div>

        <Button
          className="call-waiting-end-button"
          onClick={() => navigate(ROUTES.callChildren)}
        >
          종료
        </Button>
      </section>
    </div>
  );
}
