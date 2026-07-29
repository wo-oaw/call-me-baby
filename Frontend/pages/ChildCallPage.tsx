import { useState } from "react";
import type { GuestCallSession } from "../api/callRooms";
import { CallRoomPage } from "../components/video-call/CallRoomPage";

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
      <CallRoomPage
        childName={childName}
        onEnd={onEnd}
        onError={(livekitError) => setError(livekitError.message)}
        parentName={parentName}
        role={session.participantRole}
        session={session}
      />
      {error && <p className="role-call-toast" role="status">{error}</p>}
    </>
  );
}
