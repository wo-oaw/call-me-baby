import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  clearCallSessionStorage,
  joinCallInvite,
  type CallInviteInfo,
  type GuestCallSession,
  verifyCallInvite,
} from "../api/callRooms";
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
}

export function CallInvitePage() {
  const { inviteToken } = useParams<{ inviteToken: string }>();
  const [invite, setInvite] = useState<CallInviteInfo | null>(null);
  const [session, setSession] = useState<GuestCallSession | null>(null);
  const [status, setStatus] = useState<
    "loading" | "ready" | "joining" | "error"
  >("loading");
  const [errorKind, setErrorKind] = useState<"verify" | "join" | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pageEnded, setPageEnded] = useState(false);

  const finishInvitePage = () => {
    setPageEnded(true);
    closeInvitePage();
  };

  useEffect(() => {
    if (!inviteToken) {
      setStatus("error");
      setErrorKind("verify");
      setErrorMessage("초대 링크가 올바르지 않아요.");
      return;
    }

    let active = true;
    void verifyCallInvite(inviteToken)
      .then((result) => {
        if (!active) return;
        setInvite(result);
        setErrorKind(null);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStatus("error");
        setErrorKind("verify");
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
          finishInvitePage();
        }}
        parentName={invite.parentName}
        session={session}
      />
    );
  }

  const join = async () => {
    if (!inviteToken || status === "joining") return;
    setStatus("joining");
    setErrorKind(null);
    setErrorMessage(null);

    try {
      const result = await joinCallInvite(inviteToken);
      setSession(result);
    } catch (error: unknown) {
      setStatus("error");
      setErrorKind("join");
      setErrorMessage(
        error instanceof Error && error.message !== "Failed to fetch"
          ? error.message
          : "영상통화를 연결하지 못했어요.",
      );
    }
  };

  const isLoading = status === "loading";
  const isError = status === "error";
  const isJoinError = isError && errorKind === "join" && Boolean(invite);
  const formattedExpiry = formatInviteExpiry(invite?.expiresAt);
  const parentName = invite?.parentName?.trim() || "보호자";
  const parentInitial = parentName.slice(0, 1);

  if (pageEnded) {
    return (
      <main className="child-room-page is-ended" data-status="ended">
        <header className="child-room-header">
          <img
            className="child-room-logo"
            src={CHILD_ROOM_ASSETS.logo}
            alt="콜미베이비"
          />
        </header>
        <section
          aria-labelledby="child-room-ended-title"
          className="child-room-ended-card"
        >
          <img src={CHILD_ROOM_ASSETS.character} alt="" />
          <span aria-hidden="true">✓</span>
          <h1 id="child-room-ended-title">통화가 종료되었어요</h1>
          <p>브라우저가 자동으로 닫히지 않았다면 이 탭을 닫아 주세요.</p>
          <button onClick={closeInvitePage} type="button">
            탭 닫기
          </button>
        </section>
      </main>
    );
  }

  return (
    <main
      className="child-room-page"
      data-error-kind={errorKind ?? undefined}
      data-status={status}
    >
      <header className="child-room-header">
        <img
          className="child-room-logo"
          src={CHILD_ROOM_ASSETS.logo}
          alt="콜미베이비"
        />
        <div className="child-room-safe-badge">
          <img src={CHILD_ROOM_ASSETS.safe} alt="" />
          <span className="child-room-safe-label-full">
            {isError && !isJoinError
              ? "확인되지 않은 초대 링크"
              : isLoading
                ? "초대 링크 확인 중"
                : "보호자가 보낸 안전한 초대 링크"}
          </span>
          <span className="child-room-safe-label-short">
            {isError && !isJoinError
              ? "링크 확인 필요"
              : isLoading
                ? "확인 중"
                : "안전한 초대 링크"}
          </span>
        </div>
      </header>

      <div className="child-room-dim" aria-hidden="true" />

      <section
        className="child-room-dialog"
        aria-busy={isLoading || status === "joining"}
        aria-labelledby="child-room-title"
        aria-describedby="child-room-description"
      >
        <div className="child-room-character">
          <span className="child-room-character-badge">
            <span aria-hidden="true" />
            {isError
              ? isJoinError
                ? "연결 다시 시도"
                : "링크 확인 필요"
              : isLoading
                ? "안전 확인 중"
                : "영상통화 준비 완료"}
          </span>
          <img src={CHILD_ROOM_ASSETS.character} alt="" />
          <div className="child-room-character-copy">
            <p>
              {isError
                ? isJoinError
                  ? "연결이 잠깐 멈췄어"
                  : "새 초대 링크가 필요해"
                : isLoading
                  ? "잠깐만 기다려 줘"
                  : getWelcomeMessage(invite?.childName)}
            </p>
            <span>
              {isError
                ? isJoinError
                  ? "같은 초대로 다시 연결할 수 있어."
                  : "보호자에게 새 링크를 부탁해 줘."
                : isLoading
                  ? "보호자가 보낸 링크인지 살펴보고 있어."
                  : "준비가 되면 노란 버튼을 눌러 줘!"}
            </span>
          </div>
        </div>

        <div className="child-room-content">
          <span className="child-room-pill" role="status">
            <img src={CHILD_ROOM_ASSETS.safe} alt="" />
            {isError
              ? isJoinError
                ? "안전한 초대 · 연결 재시도"
                : "초대 링크를 다시 확인해 주세요"
              : isLoading
                ? "안전한 초대 링크 확인 중"
                : "안전한 영상통화 초대"}
          </span>

          <div className="child-room-inviter">
            <span className="child-room-inviter-avatar" aria-hidden="true">
              {isLoading ? "…" : parentInitial}
            </span>
            <span className="child-room-inviter-copy">
              <small>
                {isError && !isJoinError ? "링크 상태" : "나를 초대한 사람"}
              </small>
              <strong>
                {isError && !isJoinError
                  ? "초대 정보를 확인할 수 없어요"
                  : isLoading
                    ? "초대 보낸 사람을 확인하고 있어요"
                    : `${parentName}님이 기다리고 있어요`}
              </strong>
            </span>
          </div>

          <h1 id="child-room-title">
            {isJoinError ? (
              <>영상통화 연결을 다시 시도할까요?</>
            ) : isError ? (
              <>초대 링크를 확인할 수 없어요</>
            ) : isLoading ? (
              <>안전한 초대 링크를 확인하고 있어요</>
            ) : (
              <>보호자와 영상통화를 시작해 볼까요?</>
            )}
          </h1>

          <p className="child-room-description" id="child-room-description">
            {isJoinError ? (
              errorMessage ?? "연결이 잠시 끊겼어요. 다시 시도해 주세요."
            ) : isError ? (
              errorMessage ?? "초대 링크가 만료되었거나 올바르지 않아요."
            ) : isLoading ? (
              "확인이 끝나면 바로 통화를 연결할 수 있어요. 잠시만 기다려 주세요."
            ) : (
              "카메라와 마이크는 통화 중 언제든 끄거나 켤 수 있어요."
            )}
          </p>

          <div className="child-room-info">
            <img src={CHILD_ROOM_ASSETS.safe} alt="" />
            <p>
              {isError
                ? isJoinError
                  ? "초대 링크는 확인됐어요. 연결만 다시 시도해 주세요."
                  : "개인정보 보호를 위해 확인된 링크로만 연결해요."
                : isLoading
                  ? "보호자가 보낸 링크인지 안전하게 확인하고 있어요."
                  : "로그인 없이 이 초대 링크로만 안전하게 입장해요."}
            </p>
          </div>

          <div className="child-room-actions">
            <button
              className="child-room-secondary-button"
              type="button"
              onClick={finishInvitePage}
            >
              나중에 할래요
            </button>
            <button
              className="child-room-primary-button"
              type="button"
              aria-busy={status === "joining"}
              disabled={isLoading || status === "joining"}
              onClick={
                isError && !isJoinError
                  ? () => window.location.reload()
                  : () => void join()
              }
            >
              {isError
                ? isJoinError
                  ? "다시 연결하기"
                  : "다시 확인하기"
                : status === "joining"
                  ? "연결 중..."
                  : "연결하기"}
            </button>
          </div>

          <div className="child-room-note">
            {formattedExpiry && invite?.expiresAt && (
              <time dateTime={invite.expiresAt}>{formattedExpiry}</time>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
