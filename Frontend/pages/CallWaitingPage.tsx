import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  clearCallSessionStorage,
  endCallRoom,
  readParentCallSession,
  type CallRoomSession,
} from "../api/callRooms";
import { ParentCallPage } from "./ParentCallPage";
import { ROUTES } from "../constants/routes";

type ParentCallLocationState = {
  session?: CallRoomSession;
  childName?: string;
  childProfileImage?: string | null;
};

export function CallWaitingPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [callData] = useState(() => {
    const state = location.state as ParentCallLocationState | null;
    if (state?.session && state.childName) {
      return {
        session: state.session,
        childName: state.childName,
        childProfileImage: state.childProfileImage ?? null,
      };
    }

    return readParentCallSession();
  });

  useEffect(() => {
    if (!callData) navigate(ROUTES.call, { replace: true });
  }, [callData, navigate]);

  if (!callData) {
    return <div className="call-selection-state">통화방을 불러오는 중이에요…</div>;
  }

  const leaveCall = () => {
    clearCallSessionStorage();
    navigate(ROUTES.call, { replace: true });
  };

  const endCall = () => endCallRoom(callData.session.callRoomId);

  return (
    <ParentCallPage
      childName={callData.childName}
      childProfileImage={callData.childProfileImage}
      onBeforeEnd={endCall}
      onEnd={leaveCall}
      session={callData.session}
    />
  );
}
