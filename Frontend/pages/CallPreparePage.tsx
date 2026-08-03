import { useState } from "react";
import { useNavigate } from "react-router-dom";
import cameraIcon from "../assets/parent-video-call/camera.svg";
import parentCameraOffProfile from "../assets/parent-video-call/parent-camera-off-profile.png";
import { Button } from "../components/common/Button";
import { MicrophoneLevelIcon } from "../components/common/MicrophoneLevelIcon";
import { PageHeading } from "../components/common/PageHeading";
import { mockChildren } from "../data/mockChildren";
import { ROUTES } from "../constants/routes";
import { usePreviewMicrophoneLevel } from "../hooks/useLocalMicrophoneLevel";
import "../styles/call-prepare.css";

export function CallPreparePage() {
  const navigate = useNavigate();
  const [selected, setSelected] = useState(mockChildren[0]);
  const [microphoneOn, setMicrophoneOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const microphoneLevel = usePreviewMicrophoneLevel(microphoneOn);
  const devicesReady = microphoneOn && cameraOn;

  return (
    <div className="page-stack call-prepare-page">
      <PageHeading
        eyebrow="VIDEO CALL"
        title="아이와 통화할 준비를 해볼까요?"
        description="카메라와 마이크를 확인하고, 통화할 아이를 선택해주세요."
      />

      <div aria-label="통화 준비 단계" className="call-prepare-steps">
        <div className="call-prepare-step is-active">
          <span>1</span>
          <strong>장치 확인</strong>
        </div>
        <span aria-hidden="true" className="call-prepare-step-line" />
        <div className="call-prepare-step">
          <span>2</span>
          <strong>아이 선택</strong>
        </div>
        <span aria-hidden="true" className="call-prepare-step-line" />
        <div className="call-prepare-step">
          <span>3</span>
          <strong>통화 시작</strong>
        </div>
      </div>

      <div className="call-prepare-grid">
        <section
          aria-labelledby="call-preview-heading"
          className="prepare-preview-card call-preview-card"
        >
          <div className="call-card-heading">
            <div>
              <p className="section-label">MY CAMERA</p>
              <h2 id="call-preview-heading">통화 전 미리보기</h2>
            </div>
            <span className={`ready-badge${devicesReady ? "" : " is-warning"}`}>
              {devicesReady ? "준비됐어요" : "확인이 필요해요"}
            </span>
          </div>

          <div
            aria-label={cameraOn ? "내 카메라 미리보기" : "카메라가 꺼져 있음"}
            className={`call-preview${cameraOn ? "" : " is-camera-off"}`}
            role="img"
          >
            {cameraOn ? (
              <div
                className="call-preview-livekit-slot"
                data-livekit-video-slot="preview"
              >
                <span aria-hidden="true">나</span>
              </div>
            ) : (
              <div className="call-preview-off-state">
                <span aria-hidden="true" className="call-preview-off-icon">
                  <img alt="" src={parentCameraOffProfile} />
                </span>
                <strong>카메라가 꺼져 있어요</strong>
                <span>통화 전에 카메라를 켜주세요.</span>
              </div>
            )}
            <div className="call-preview-overlay">
              <span className="call-preview-label">
                내 화면
              </span>
              <span className="call-preview-note">연결 후 실제 영상으로 바뀌어요</span>
            </div>
          </div>

          <div aria-label="장치 설정" className="device-controls">
            <button
              aria-pressed={microphoneOn}
              className={`device-toggle${microphoneOn ? " is-on" : ""}`}
              onClick={() => setMicrophoneOn((isOn) => !isOn)}
              type="button"
            >
              <span className="device-toggle-icon">
                <MicrophoneLevelIcon level={microphoneLevel} />
              </span>
              <span className="device-toggle-copy">
                <strong>마이크</strong>
                <small>{microphoneOn ? "켜짐" : "꺼짐"}</small>
              </span>
            </button>
            <button
              aria-pressed={cameraOn}
              className={`device-toggle${cameraOn ? " is-on" : ""}`}
              onClick={() => setCameraOn((isOn) => !isOn)}
              type="button"
            >
              <span className="device-toggle-icon">
                <img alt="" src={cameraIcon} />
              </span>
              <span className="device-toggle-copy">
                <strong>카메라</strong>
                <small>{cameraOn ? "켜짐" : "꺼짐"}</small>
              </span>
            </button>
          </div>

          <p className={`device-status-message${devicesReady ? " is-ready" : ""}`}>
            {!devicesReady && <span aria-hidden="true">!</span>}
            {devicesReady
              ? "카메라와 마이크가 준비됐어요. 이제 아이를 선택해볼까요?"
              : "카메라와 마이크를 켜면 아이가 더 편하게 만날 수 있어요."}
          </p>
        </section>

        <section
          aria-labelledby="call-child-heading"
          className="selected-child-card call-child-card"
        >
          <div className="call-child-card-heading">
            <div>
              <p className="section-label">CALL WITH</p>
              <h2 id="call-child-heading">누구와 통화할까요?</h2>
            </div>
            <span aria-hidden="true" className="call-child-sparkle">✦</span>
          </div>

          <div className="selected-child-main">
            <div className={`avatar avatar-large accent-${selected.accent}`}>
              {selected.name.slice(0, 1)}
            </div>
            <div>
              <span className="selected-child-label">선택된 아이</span>
              <h3>{selected.name}</h3>
              <p>{selected.nickname}</p>
            </div>
          </div>

          <div className="call-child-select-wrap">
            <label className="field" htmlFor="call-child-select">
              <span>통화할 아이</span>
              <select
                id="call-child-select"
                value={selected.id}
                onChange={(event) =>
                  setSelected(
                    mockChildren.find((child) => child.id === Number(event.target.value)) ??
                      mockChildren[0],
                  )
                }
              >
                {mockChildren.map((child) => (
                  <option key={child.id} value={child.id}>
                    {child.name} · {child.nickname}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="check-list" aria-label="통화 기능 안내">
            <p><span aria-hidden="true">•</span> 아이와 얼굴을 보며 이야기할 수 있어요.</p>
            <p><span aria-hidden="true">•</span> 통화 중 그림판을 함께 사용할 수 있어요.</p>
          </div>

          <Button
            className="call-prepare-primary"
            size="large"
            onClick={() => navigate(ROUTES.call)}
          >
            {selected.name}과 통화 시작
            <span aria-hidden="true" className="call-prepare-primary-arrow">→</span>
          </Button>
          <p className="helper-text">
            시작하면 {selected.name}에게 연결 요청이 전달돼요.
          </p>
        </section>
      </div>
    </div>
  );
}
