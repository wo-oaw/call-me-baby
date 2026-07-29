import { Navigate, useParams } from "react-router-dom";
import { ROUTES } from "../constants/routes";

/**
 * Legacy room links now use the same invite flow as /call/invites/:inviteToken.
 * Keeping this redirect avoids leaving the old getUserMedia mock reachable.
 */
export function ChildRoomPage() {
  const { roomToken } = useParams<{ roomToken: string }>();

  return roomToken ? (
    <Navigate to={ROUTES.callInvite(roomToken)} replace />
  ) : (
    <Navigate to={ROUTES.landing} replace />
  );
}
