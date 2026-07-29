import { useState } from "react";
import type { CallRoomSession } from "../api/callRooms";
import { CallRoomPage } from "../components/video-call/CallRoomPage";

type ParentCallPageProps = {
  session: CallRoomSession;
  childName: string;
  childProfileImage: string | null;
  onBeforeEnd?: () => Promise<void>;
  onEnd: () => void;
};

export function ParentCallPage({
  session,
  childName,
  childProfileImage,
  onBeforeEnd,
  onEnd,
}: ParentCallPageProps) {
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (session.participantRole !== "PARENT") {
    return (
      <div className="role-call-error" role="alert">
        <strong>부모 통화 권한을 확인할 수 없어요.</strong>
        <span>통화방을 다시 만들어 주세요.</span>
        <button onClick={onEnd} type="button">통화방 나가기</button>
      </div>
    );
  }

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(session.inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("초대 링크를 복사하지 못했습니다. 링크를 길게 눌러 복사해 주세요.");
    }
  };

  return (
    <>
      <CallRoomPage
        childName={childName}
        childProfileImage={childProfileImage}
        copyLabel={error ? "다시 복사" : copied ? "복사됨" : "링크 복사"}
        inviteUrl={session.inviteUrl}
        onBeforeEnd={onBeforeEnd}
        onCopyInvite={() => void copyInvite()}
        onEnd={onEnd}
        onError={(livekitError) => setError(livekitError.message)}
        role={session.participantRole}
        session={session}
      />
      {error && <p className="role-call-toast" role="status">{error}</p>}
    </>
  );
}
