import { useState } from "react";
import type { GuestCallSession } from "../api/callRooms";
import { LiveKitRoomProvider } from "../components/video-call/LiveKitRoomProvider";
import { ParentVideoCallExperience } from "./ParentVideoCallPage";

type ChildCallPageProps = {
  session: GuestCallSession;
  childName: string;
  parentName?: string;
  onEnd: () => void;
};

export function ChildCallPage({
  session,
  childName,
  parentName,
  onEnd,
}: ChildCallPageProps) {
  const [error, setError] = useState<string | null>(null);

  if (session.participantRole !== "CHILD") {
    return (
      <div className="role-call-error" role="alert">
        <strong>아이 통화 권한을 확인할 수 없어요.</strong>
        <span>초대 링크를 다시 열어 주세요.</span>
        <button onClick={onEnd} type="button">초대 화면으로</button>
      </div>
    );
  }

  return (
    <>
      <LiveKitRoomProvider
        livekitToken={session.livekitToken}
        livekitUrl={session.livekitUrl}
        onError={(livekitError) => setError(livekitError.message)}
        role="CHILD"
      >
        <ParentVideoCallExperience
          childName={childName}
          onEnd={onEnd}
          onError={(livekitError) => setError(livekitError.message)}
          parentName={parentName}
          viewerRole="CHILD"
        />
      </LiveKitRoomProvider>
      {error && <p className="role-call-toast" role="status">{error}</p>}
    </>
  );
}
