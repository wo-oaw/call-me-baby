import { useEffect, useState } from "react";
import { useRemoteParticipants } from "@livekit/components-react";
import parentCameraOffProfile from "../../assets/parent-video-call/parent-camera-off-profile.png";
import type { CallMode } from "./CallControls";
import { CallControls } from "./CallControls";
import { CallTools } from "./CallTools";
import { LocalVideo } from "./LocalVideo";
import { RemoteVideo } from "./RemoteVideo";

type ParentCallLayoutProps = {
  childName: string;
  childProfileImage: string | null;
  inviteUrl: string;
  copyLabel: string;
  onCopyInvite: () => void;
  onBeforeEnd?: () => Promise<void>;
  onEnd: () => void;
};

function formatDuration(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `00:${minutes}:${seconds}`;
}

export function ParentCallLayout({
  childName,
  childProfileImage,
  inviteUrl,
  copyLabel,
  onCopyInvite,
  onBeforeEnd,
  onEnd,
}: ParentCallLayoutProps) {
  const [mode, setMode] = useState<CallMode>("call");
  const [duration, setDuration] = useState(0);
  const remoteParticipants = useRemoteParticipants();
  const childJoined = remoteParticipants.length > 0;

  useEffect(() => {
    const timer = window.setInterval(() => setDuration((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <main className="role-call-page role-call-parent">
      <header className="role-call-header">
        <div className="role-call-brand-lockup">
          <span className="role-call-mark" aria-hidden="true">✦</span>
          <div>
            <span className="role-call-kicker">PARENT ROOM</span>
            <h1>{childName}와 영상통화</h1>
          </div>
        </div>
        <div className="role-call-header-meta">
          <span className={`role-call-status${childJoined ? " is-live" : ""}`}>
            <i aria-hidden="true" />
            {childJoined ? "아이와 연결됨" : "아이 입장 대기 중"}
          </span>
          <time dateTime={`PT${duration}S`}>{formatDuration(duration)}</time>
        </div>
      </header>

      <section className="role-call-stage-grid" aria-label="부모 통화 화면">
        <div className="role-call-remote-card">
          <RemoteVideo label={childName} profileImage={childProfileImage} />
          <div className="role-call-video-caption">
            <span>{childName}</span>
            <small>{childJoined ? "아이 화면" : "초대 링크를 보내 주세요"}</small>
          </div>
        </div>

        <aside className="role-call-side-rail">
          <div className="role-call-local-card">
            <LocalVideo label="나" profileImage={parentCameraOffProfile} />
            <span className="role-call-local-label">나 · 부모</span>
          </div>

          <section className="role-call-invite-card" aria-labelledby="invite-card-title">
            <div className="role-call-invite-heading">
              <div>
                <span className="role-call-kicker">INVITE LINK</span>
                <h2 id="invite-card-title">아이에게 초대 보내기</h2>
              </div>
              <span className="role-call-invite-icon" aria-hidden="true">↗</span>
            </div>
            <p>링크를 열면 아이가 바로 통화에 참여할 수 있어요.</p>
            <button className="role-call-invite-url" onClick={onCopyInvite} type="button">
              <span>{inviteUrl}</span>
              <b aria-hidden="true">⧉</b>
            </button>
            <div className="role-call-invite-actions">
              <button onClick={onCopyInvite} type="button">{copyLabel}</button>
              <button
                onClick={() => {
                  if (navigator.share) {
                    void navigator.share({ title: `${childName}와 영상통화`, url: inviteUrl });
                  } else {
                    onCopyInvite();
                  }
                }}
                type="button"
              >공유하기</button>
            </div>
          </section>
        </aside>
      </section>

      <CallTools mode={mode} onClose={() => setMode("call")} />
      <CallControls
        mode={mode}
        onBeforeEnd={onBeforeEnd}
        onEnd={onEnd}
        onModeChange={setMode}
      />
    </main>
  );
}
