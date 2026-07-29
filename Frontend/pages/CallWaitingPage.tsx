import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "../components/common/Button";
import { CallControlButton } from "../components/common/CallControlButton";
import { LoadingDots } from "../components/common/LoadingDots";
import cameraIcon from "../assets/parent-video-call/camera.svg";
import microphoneIcon from "../assets/parent-video-call/microphone.svg";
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
    if (!child) navigate(ROUTES.call, { replace: true });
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
        <span className="call-loading-status" role="status" aria-label="연결 중">
          <LoadingDots className="call-loading-dots" />
        </span>
      </header>

      <section className="call-waiting-content" aria-label="영상통화 대기 화면">
        <div className="call-waiting-video">
          <div className="call-waiting-video-art">
            <img src={profileImage} alt={`${child.name} 프로필`} />
          </div>
          <div className="call-waiting-video-controls">
            <CallControlButton
              icon={<img className="is-microphone-icon" src={microphoneIcon} alt="" />}
              label="마이크"
              active={microphoneOn}
              hideLabel
              tooltip={`마이크 · ${microphoneOn ? "켜짐" : "꺼짐"}`}
              aria-label={`마이크 ${microphoneOn ? "켜짐" : "꺼짐"}`}
              aria-pressed={microphoneOn}
              onClick={() => setMicrophoneOn((value) => !value)}
            />
            <CallControlButton
              icon={<img className="is-camera-icon" src={cameraIcon} alt="" />}
              label="비디오"
              active={cameraOn}
              hideLabel
              tooltip={`비디오 · ${cameraOn ? "켜짐" : "꺼짐"}`}
              aria-label={`비디오 ${cameraOn ? "켜짐" : "꺼짐"}`}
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
          onClick={() => navigate(ROUTES.call)}
        >
          종료
        </Button>
      </section>
    </div>
  );
}
