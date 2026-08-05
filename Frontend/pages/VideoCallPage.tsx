import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useNavigate } from "react-router-dom";
import {
  CallRoomApiError,
  createCallRoom,
  reconnectCallRoom,
  saveParentCallSession,
} from "../api/callRooms";
import { getChildren, type Child } from "../api/children";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { ROUTES } from "../constants/routes";
import "../styles/call-selection.css";

function AutoFitChildName({ name }: { name: string }) {
  const nameRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const element = nameRef.current;
    if (!element) return;

    const fitName = () => {
      element.style.fontSize = "";

      const availableWidth = element.clientWidth;
      const requiredWidth = element.scrollWidth;
      if (availableWidth === 0 || requiredWidth <= availableWidth) return;

      const baseFontSize = Number.parseFloat(
        window.getComputedStyle(element).fontSize,
      );
      const fittedFontSize = Math.floor(
        baseFontSize * (availableWidth / requiredWidth) * 100,
      ) / 100;

      element.style.fontSize = `${fittedFontSize}px`;
    };

    fitName();

    const resizeObserver = new ResizeObserver(fitName);
    resizeObserver.observe(element);
    void document.fonts?.ready.then(fitName);

    return () => resizeObserver.disconnect();
  }, [name]);

  return <strong ref={nameRef}>{name}</strong>;
}

export function VideoCallPage() {
  const navigate = useNavigate();
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<number | null>(null);
  const [status, setStatus] =
    useState<"loading" | "ready" | "creating" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    void getChildren()
      .then((result) => {
        if (!active) return;

        if (result.length === 0) {
          navigate(ROUTES.children, {
            replace: true,
            state: {
              reason: "NO_REGISTERED_CHILD",
              from: ROUTES.call,
            },
          });
          return;
        }

        setChildren(result);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStatus("error");
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "아이 목록을 불러오지 못했습니다.",
        );
      });

    return () => {
      active = false;
    };
  }, [navigate]);

  const selectedChild =
    children.find((child) => child.id === selectedChildId) ?? null;

  const startCall = async () => {
    if (!selectedChild) return;

    console.info("[CallFlow] child selected", {
      childId: selectedChild.id,
    });

    setStatus("creating");
    setErrorMessage(null);

    try {
      let session;
      try {
        // A full browser restart loses the session-scoped token, but the
        // backend can recover the same WAITING/ACTIVE room by child ID.
        console.info("[CallFlow] reconnect room request started", {
          childId: selectedChild.id,
        });
        session = await reconnectCallRoom(selectedChild.id);
        console.info("[CallFlow] reconnect room response received", {
          callRoomId: session.callRoomId,
          roomStatus: session.roomStatus,
          participantRole: session.participantRole,
          hasToken: Boolean(session.livekitToken),
        });
      } catch (error) {
        console.warn("[CallFlow] reconnect room request failed", {
          childId: selectedChild.id,
          status: error instanceof CallRoomApiError ? error.status : undefined,
          code: error instanceof CallRoomApiError ? error.code : undefined,
        });
        if (!(error instanceof CallRoomApiError) || error.status !== 404) {
          throw error;
        }
        console.info("[CallFlow] no joinable room found; creating new room", {
          childId: selectedChild.id,
        });
        session = await createCallRoom(selectedChild.id);
      }
      const callData = {
        childName: selectedChild.name,
        childProfileImage: selectedChild.profileImage,
        session,
      };

      saveParentCallSession(callData);
      // Keep LiveKit credentials out of browser history. The connecting page
      // reads and validates the session-scoped copy saved immediately above.
      console.info("[CallFlow] navigating", {
        target: ROUTES.callConnecting,
      });
      navigate(ROUTES.callConnecting);
    } catch (error: unknown) {
      console.error("[CallFlow] call start failed", {
        name: error instanceof Error ? error.name : "UnknownError",
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
      setStatus("error");
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "통화방을 만들지 못했습니다.",
      );
    }
  };

  if (status === "loading") {
    return (
      <section className="call-target-page" aria-busy="true">
        <div className="call-target-state">아이 목록을 준비하고 있어요…</div>
      </section>
    );
  }

  return (
    <section className="call-target-page" aria-labelledby="call-target-title">
      <header className="call-target-heading">
        <h1 id="call-target-title">오늘은 누구와 이야기할까요?</h1>
      </header>

      {children.length > 0 ? (
        <div
          className="call-target-list"
          role="list"
          aria-label="통화할 아이 선택"
        >
          {children.map((child, index) => {
            const isSelected = child.id === selectedChildId;

            return (
              <button
                aria-pressed={isSelected}
                className={`call-target-card${isSelected ? " is-selected" : ""}`}
                key={child.id}
                onClick={() => setSelectedChildId(child.id)}
                style={{ "--call-card-index": index } as CSSProperties}
                type="button"
              >
                <span className="call-target-avatar">
                  <img
                    src={child.profileImage || FIGMA_ASSETS.registerAvatar}
                    alt=""
                  />
                </span>
                <AutoFitChildName name={child.name} />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="call-target-state" role="alert">
          {errorMessage ?? "통화할 아이를 불러오지 못했어요."}
        </div>
      )}

      <div className="call-target-action" aria-live="polite">
        {selectedChild && (
          <button
            disabled={status === "creating"}
            onClick={() => void startCall()}
            type="button"
          >
            {status === "creating" ? "통화 준비 중…" : "선택"}
          </button>
        )}
        {status === "error" && children.length > 0 && (
          <p className="call-target-error" role="alert">
            {errorMessage}
          </p>
        )}
      </div>
    </section>
  );
}
