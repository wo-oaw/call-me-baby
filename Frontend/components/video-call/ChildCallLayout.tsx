import { useEffect, useState } from "react";
import { useRemoteParticipants } from "@livekit/components-react";
import type { CallMode } from "./CallControls";
import { CallControls } from "./CallControls";
import { CallTools } from "./CallTools";
import { LocalVideo } from "./LocalVideo";
import { RemoteVideo } from "./RemoteVideo";

type ChildCallLayoutProps = {
  childName: string;
  parentName?: string;
  onEnd: () => void;
};

function formatDuration(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `00:${minutes}:${seconds}`;
}

export function ChildCallLayout({ childName, parentName = "부모님", onEnd }: ChildCallLayoutProps) {
  const [mode, setMode] = useState<CallMode>("call");
  const [duration, setDuration] = useState(0);
  const remoteParticipants = useRemoteParticipants();
  const parentJoined = remoteParticipants.length > 0;

  useEffect(() => {
    const timer = window.setInterval(() => setDuration((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <main className="role-call-page role-call-child">
      <header className="role-call-header">
        <div className="role-call-brand-lockup">
          <span className="role-call-mark is-child" aria-hidden="true">♡</span>
          <div>
            <span className="role-call-kicker">MY CALL</span>
            <h1>{parentName}과 영상통화</h1>
          </div>
        </div>
        <div className="role-call-header-meta">
          <span className={`role-call-status${parentJoined ? " is-live" : ""}`}>
            <i aria-hidden="true" />
            {parentJoined ? "연결됐어요" : "부모님 화면을 기다리는 중"}
          </span>
          <time dateTime={`PT${duration}S`}>{formatDuration(duration)}</time>
        </div>
      </header>

      <section className="role-call-stage-grid" aria-label="아이 통화 화면">
        <div className="role-call-remote-card">
          <RemoteVideo label={parentName} />
          <div className="role-call-video-caption">
            <span>{parentName}</span>
            <small>{parentJoined ? "부모님 화면" : "잠시만 기다려 주세요"}</small>
          </div>
        </div>

        <aside className="role-call-side-rail">
          <div className="role-call-local-card">
            <LocalVideo label="나" />
            <span className="role-call-local-label">나 · {childName}</span>
          </div>
          <div className="role-call-kind-card">
            <span className="role-call-kicker">READY TO PLAY?</span>
            <strong>오늘은 어떤 이야기를<br />나눠 볼까요?</strong>
            <span>그림판과 스티커로 마음을 표현해 보세요.</span>
          </div>
        </aside>
      </section>

      <CallTools mode={mode} onClose={() => setMode("call")} />
      <CallControls mode={mode} onEnd={onEnd} onModeChange={setMode} />
    </main>
  );
}
