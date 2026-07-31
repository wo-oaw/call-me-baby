import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  clearCallSessionStorage,
  joinCallInvite,
  type CallInviteInfo,
  type GuestCallSession,
  verifyCallInvite,
} from "../api/callRooms";
import { ROUTES } from "../constants/routes";
import { ChildCallPage } from "./ChildCallPage";

const CHILD_ROOM_ASSETS = {
  logo: "/images/child-room-logo.png",
  character: "/images/child-room-dog.png",
  safe: "/images/child-room-safe.svg",
} as const;

function hasFinalConsonant(value: string) {
  const lastCharacter = value.trim().slice(-1);
  if (!lastCharacter) return false;

  const codePoint = lastCharacter.charCodeAt(0);
  return codePoint >= 0xac00 && codePoint <= 0xd7a3
    ? (codePoint - 0xac00) % 28 !== 0
    : false;
}

function getWelcomeMessage(childName?: string) {
  const name = childName?.trim() || "친구";
  const vocative = hasFinalConsonant(name) ? "아" : "야";
  return `${name}${vocative}! 기다리고 있었어`;
}

function getFriendlyInviteError(error: unknown) {
  if (!(error instanceof Error)) return "초대 링크를 확인하지 못했어요.";
  return error.message === "Failed to fetch"
    ? "초대 링크를 확인하지 못했어요."
    : error.message;
}

function formatInviteExpiry(value?: string) {
  if (!value) return null;

  const expiry = new Date(value);
  if (Number.isNaN(expiry.getTime())) return null;

  return `${expiry.toLocaleString("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })}까지 유효해요.`;
}

function closeInvitePage() {
  window.close();

  window.setTimeout(() => {
    if (!window.closed) {
      window.location.replace("about:blank");
    }
  }, 100);
}

export function CallInvitePage() {
  const { inviteToken } = useParams<{ inviteToken: string }>();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<CallInviteInfo | null>(null);
  const [session, setSession] = useState<GuestCallSession | null>(null);
  const [status, setStatus] = useState<
    "loading" | "ready" | "joining" | "error"
  >("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!inviteToken) {
      setStatus("error");
      setErrorMessage("초대 링크가 올바르지 않아요.");
      return;
    }

    let active = true;
    void verifyCallInvite(inviteToken)
      .then((result) => {
        if (!active) return;
        setInvite(result);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStatus("error");
        setErrorMessage(getFriendlyInviteError(error));
      });

    return () => {
      active = false;
    };
  }, [inviteToken]);

  if (session && invite) {
    return (
      <ChildCallPage
        childName={invite.childName ?? "아이"}
        onEnd={() => {
          clearCallSessionStorage();
          setSession(null);
          navigate(ROUTES.landing, { replace: true });
        }}
        parentName={invite.parentName}
        session={session}
      />
    );
  }

  const join = async () => {
    if (!inviteToken || status === "joining") return;
    setStatus("joining");
    setErrorMessage(null);

    try {
      const result = await joinCallInvite(inviteToken);
      setSession(result);
    } catch (error: unknown) {
      setStatus("error");
      setErrorMessage(
        error instanceof Error && error.message !== "Failed to fetch"
          ? error.message
          : "영상통화를 연결하지 못했어요.",
      );
    }
  };

  const isLoading = status === "loading";
  const isError = status === "error";
  const formattedExpiry = formatInviteExpiry(invite?.expiresAt);

  return (
    <main className="child-room-page">
      <header className="child-room-header">
        <img
          className="child-room-logo"
          src={CHILD_ROOM_ASSETS.logo}
          alt="콜미베이비"
        />
        <div className="child-room-safe-badge">
          <img src={CHILD_ROOM_ASSETS.safe} alt="" />
          <span className="child-room-safe-label-full">
            보호자가 보낸 안전한 초대 링크
          </span>
          <span className="child-room-safe-label-short">안전한 초대 링크</span>
        </div>
      </header>

      <div className="child-room-dim" aria-hidden="true" />

      <section
        className="child-room-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="child-room-title"
        aria-describedby="child-room-description"
      >
        <div className="child-room-character">
          <img src={CHILD_ROOM_ASSETS.character} alt="" />
          <p>{getWelcomeMessage(invite?.childName)}</p>
        </div>

        <div className="child-room-content">
          <span className="child-room-pill">초대 링크</span>
          <h1 id="child-room-title">
            {isError ? (
              <>초대 링크를<br />확인할 수 없어요</>
            ) : isLoading ? (
              <>안전한 초대 링크를<br />확인하고 있어요</>
            ) : (
              <>링크로 영상통화를<br />연결할까요?</>
            )}
          </h1>

          <p className="child-room-description" id="child-room-description">
            {isError ? (
              <>
                {errorMessage ?? "초대 링크가 만료되었거나 올바르지 않아요."}
                <br />
                보호자에게 새 링크를 부탁해 주세요.
              </>
            ) : isLoading ? (
              <>
                보호자가 보내준 링크인지 살펴보고 있어요.
                <br />
                잠시만 기다려 주세요.
              </>
            ) : (
              <>
                보호자가 보내준 안전한 링크예요.
                <br />
                연결하면 바로 영상통화를 시작할 수 있어요.
              </>
            )}
          </p>

          <div className="child-room-info">
            <span aria-hidden="true">●</span>
            <p>
              {isError
                ? "개인정보 보호를 위해 확인된 링크로만 연결해요."
                : "연결 버튼을 누르면 보호자와 바로 만나요."}
            </p>
          </div>

          <div className="child-room-actions">
            <button
              className="child-room-secondary-button"
              type="button"
              onClick={closeInvitePage}
            >
              나중에 할래요
            </button>
            <button
              className="child-room-primary-button"
              type="button"
              disabled={isLoading || status === "joining"}
              onClick={
                isError
                  ? () => window.location.reload()
                  : () => void join()
              }
            >
              {isError
                ? "다시 확인하기"
                : status === "joining"
                  ? "연결 중..."
                  : "연결하기"}
            </button>
          </div>

          <div className="child-room-note">
            <span>언제든 통화를 종료할 수 있어요.</span>
            {formattedExpiry && invite?.expiresAt && (
              <time dateTime={invite.expiresAt}>{formattedExpiry}</time>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
