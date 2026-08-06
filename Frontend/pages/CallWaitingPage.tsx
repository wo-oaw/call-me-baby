import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  CallRoomApiError,
  clearCallSessionStorage,
  endCallRoom,
  readParentCallSession,
  type CallRoomSession,
} from "../api/callRooms";
import { ParentVideoCallPage } from "./ParentVideoCallPage";
import { ROUTES } from "../constants/routes";

type ParentCallLocationState = {
  session?: CallRoomSession;
  childName?: string;
  childProfileImage?: string | null;
};

export function CallWaitingPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [callData] = useState(() => {
    const state = location.state as ParentCallLocationState | null;
    if (state?.session && state.childName) {
      return {
        session: state.session,
        childName: state.childName,
        childProfileImage: state.childProfileImage ?? null,
      };
    }

    return null;
  });

  useEffect(() => {
    if (callData) return;
    navigate(
      readParentCallSession() ? ROUTES.callConnecting : ROUTES.call,
      { replace: true },
    );
  }, [callData, navigate]);

  if (!callData) {
    return <div className="call-selection-state">통화방을 불러오는 중이에요…</div>;
  }

  const leaveCall = () => {
    clearCallSessionStorage();
    navigate(ROUTES.home, { replace: true });
  };

  const viewDiary = () => {
    clearCallSessionStorage();
    navigate(ROUTES.diary, { replace: true });
  };

  const endCall = async () => {
    try {
      await endCallRoom(callData.session.callRoomId);
    } catch (endError) {
      if (endError instanceof CallRoomApiError && endError.status === 401) {
        clearCallSessionStorage();
        return;
      }

      throw endError;
    }
  };

  return (
    <>
      <ParentVideoCallPage
        childName={callData.childName}
        childProfileImage={callData.childProfileImage}
        onBeforeEnd={endCall}
        onEnd={leaveCall}
        onViewDiary={viewDiary}
        onError={(livekitError) => setError(livekitError.message)}
        session={callData.session}
      />
      {error && <p className="role-call-toast" role="status">{error}</p>}
    </>
  );
}
