import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { createCallRoom, saveParentCallSession } from "../api/callRooms";
import type { Child } from "../api/children";
import { Button } from "../components/common/Button";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { ROUTES } from "../constants/routes";

type CallConfirmLocationState = {
  child?: Child;
};

export function CallConfirmPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const child = (location.state as CallConfirmLocationState | null)?.child;
  const [status, setStatus] = useState<"ready" | "creating" | "error">(
    "ready",
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!child) navigate(ROUTES.call, { replace: true });
  }, [child, navigate]);

  if (!child) return null;

  const startCall = async () => {
    if (status === "creating") return;

    setStatus("creating");
    setErrorMessage(null);

    try {
      const session = await createCallRoom(child.id);
      const callData = {
        childName: child.name,
        childProfileImage: child.profileImage,
        session,
      };

      saveParentCallSession(callData);
      navigate(ROUTES.callConnecting, { state: callData });
    } catch (error: unknown) {
      setStatus("error");
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "통화방을 만들지 못했어요.",
      );
    }
  };

  return (
    <section
      className="call-selected-child-page"
      aria-labelledby="call-confirm-title"
    >
      <div className="call-selected-child">
        <div className="call-selected-child-profile">
          <img
            src={child.profileImage || FIGMA_ASSETS.registerAvatar}
            alt=""
          />
          <h1 id="call-confirm-title">{child.name}</h1>
        </div>

        <div className="call-selected-child-actions">
          <Button
            className="call-start-button"
            disabled={status === "creating"}
            onClick={() => void startCall()}
          >
            {status === "creating" ? "통화 준비 중" : "영상통화 시작"}
          </Button>
          <Button
            className="call-reselect-button"
            disabled={status === "creating"}
            onClick={() => navigate(ROUTES.call)}
            variant="secondary"
          >
            아이 다시 선택
          </Button>
          {errorMessage && (
            <p className="call-confirm-error" role="alert">
              {errorMessage}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
