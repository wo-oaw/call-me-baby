import { useEffect, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import {
  replaceActiveCallRoom,
  saveParentCallSession,
} from "../api/callRooms";
import { getChildren, type Child } from "../api/children";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { ROUTES } from "../constants/routes";
import "../styles/call-selection.css";

const CHILD_NAME_LINE_LENGTH = 8;

function splitChildName(name: string) {
  const characters = Array.from(name);

  return Array.from(
    { length: Math.ceil(characters.length / CHILD_NAME_LINE_LENGTH) },
    (_, index) =>
      characters
        .slice(
          index * CHILD_NAME_LINE_LENGTH,
          (index + 1) * CHILD_NAME_LINE_LENGTH,
        )
        .join(""),
  );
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

    setStatus("creating");
    setErrorMessage(null);

    try {
      const session = await replaceActiveCallRoom(selectedChild.id);
      const callData = {
        childName: selectedChild.name,
        childProfileImage: selectedChild.profileImage,
        session,
      };

      saveParentCallSession(callData);
      // Keep LiveKit credentials out of browser history. The connecting page
      // reads and validates the session-scoped copy saved immediately above.
      navigate(ROUTES.callConnecting);
    } catch (error: unknown) {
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
                <strong>
                  {splitChildName(child.name).map((line, lineIndex) => (
                    <span key={`${child.id}-name-${lineIndex}`}>{line}</span>
                  ))}
                </strong>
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
