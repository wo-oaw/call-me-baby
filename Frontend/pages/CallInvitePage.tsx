import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useParams } from "react-router-dom";
import { DisconnectReason, MediaDeviceFailure } from "livekit-client";
import {
  clearGuestCallSessionStorage,
  guestCallInviteInfo,
  joinCallInvite,
  readGuestCallSessionForAccess,
  restoreGuestCallSession,
  saveGuestCallSession,
  type CallInviteInfo,
  type GuestCallSession,
  type GuestCallSessionSnapshot,
  verifyCallInvite,
} from "../api/callRooms";
import {
  connectionStateFromGuestRecoveryFailure,
  isMediaPermissionError,
  isRecoverableLiveKitConnectionError,
  mediaPermissionConnectionState,
  shouldFinalizeCall,
  shouldStartCallRecovery,
  type CallConnectionState,
} from "../components/video-call/callConnectionState";
import {
  classifyGuestCallRecoveryFailure,
  GUEST_RECONNECT_DELAYS_MS,
  GUEST_RECONNECT_MAX_ATTEMPTS,
  guestCallRecoveryMessage,
} from "../components/video-call/guestCallRecovery";
import { resolveChildProfileImage } from "../utils/profileImage";
import { ChildCallPage } from "./ChildCallPage";

const CHILD_ROOM_ASSETS = {
  logo: "/images/child-room-logo.png",
  character: "/images/child-room-dog.png",
  safe: "/images/child-room-safe.svg",
} as const;

const ENTRY_DIALOG_WIDTH = 1420;
const ENTRY_DIALOG_HEIGHT = 720;
const ENTRY_DIALOG_HORIZONTAL_GUTTER = 64;
const ENTRY_DIALOG_VERTICAL_GUTTER = 32;
const ENTRY_DIALOG_MOBILE_BREAKPOINT = 820;

function getEntryDialogScale() {
  if (
    typeof window === "undefined" ||
    window.innerWidth <= ENTRY_DIALOG_MOBILE_BREAKPOINT
  ) {
    return 1;
  }

  const widthScale =
    (window.innerWidth - ENTRY_DIALOG_HORIZONTAL_GUTTER) / ENTRY_DIALOG_WIDTH;
  const heightScale =
    (window.innerHeight - ENTRY_DIALOG_VERTICAL_GUTTER) / ENTRY_DIALOG_HEIGHT;

  return Math.min(1, widthScale, heightScale);
}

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

function waitForRecoveryDelay(delay: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, delay));
}

export function CallInvitePage() {
  const { inviteToken } = useParams<{ inviteToken: string }>();
  const [invite, setInvite] = useState<CallInviteInfo | null>(null);
  const [session, setSession] = useState<GuestCallSession | null>(null);
  const [connectEnabled, setConnectEnabled] = useState(false);
  const [status, setStatus] = useState<
    "loading" | "restoring" | "ready" | "joining" | "error"
  >("loading");
  const [errorKind, setErrorKind] = useState<
    "verify" | "join" | "guest-session" | "recovery" | null
  >(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pageEnded, setPageEnded] = useState(false);
  const [connectionState, setConnectionState] =
    useState<CallConnectionState | null>(null);
  const [entryDialogScale, setEntryDialogScale] = useState(
    getEntryDialogScale,
  );
  const guestSnapshotRef = useRef<GuestCallSessionSnapshot | null>(null);
  const currentSessionRef = useRef<GuestCallSession | null>(null);
  const recoveryPromiseRef = useRef<Promise<void> | null>(null);
  const recoveryAttemptRef = useRef(0);
  const explicitEndRef = useRef(false);
  const roomEndedRef = useRef(false);
  const connectedRef = useRef(false);
  const automaticRecoveryBlockedRef = useRef(false);
  const deniedMediaKindsRef = useRef<Set<string>>(new Set());
  const initializationRef = useRef<{
    inviteToken: string;
    promise: Promise<void>;
  } | null>(null);

  useEffect(() => {
    const updateEntryDialogScale = () => {
      setEntryDialogScale(getEntryDialogScale());
    };

    window.addEventListener("resize", updateEntryDialogScale);
    return () => window.removeEventListener("resize", updateEntryDialogScale);
  }, []);

  const childProfileImage = resolveChildProfileImage(
    invite?.childProfileImage,
  );

  const finishInvitePage = () => {
    explicitEndRef.current = true;
    clearGuestCallSessionStorage();
    setPageEnded(true);
    closeInvitePage();
  };

  const recoverGuestConnection = useCallback(
    (snapshot: GuestCallSessionSnapshot) => {
      if (recoveryPromiseRef.current) return recoveryPromiseRef.current;
      if (
        automaticRecoveryBlockedRef.current ||
        !shouldStartCallRecovery({
          connected: connectedRef.current,
          explicitLeave: explicitEndRef.current,
          inFlight: false,
          roomEnded: roomEndedRef.current,
        })
      ) {
        return Promise.resolve();
      }

      const recovery = (async () => {
        connectedRef.current = false;
        setConnectEnabled(false);
        if (!currentSessionRef.current) setStatus("restoring");
        setErrorKind(null);
        setErrorMessage(null);
        setConnectionState(null);

        while (recoveryAttemptRef.current < GUEST_RECONNECT_MAX_ATTEMPTS) {
          const attempt = recoveryAttemptRef.current;
          recoveryAttemptRef.current += 1;
          const delay = GUEST_RECONNECT_DELAYS_MS[attempt] ?? 0;
          if (delay > 0) await waitForRecoveryDelay(delay);

          try {
            const restoredSession = await restoreGuestCallSession(snapshot);
            if (explicitEndRef.current || roomEndedRef.current) return;

            guestSnapshotRef.current = snapshot;
            currentSessionRef.current = restoredSession;
            automaticRecoveryBlockedRef.current = false;
            setInvite(guestCallInviteInfo(snapshot));
            setSession(restoredSession);
            setConnectEnabled(true);
            setStatus("ready");
            setErrorKind(null);
            setErrorMessage(null);
            return;
          } catch (restoreError) {
            const failure = classifyGuestCallRecoveryFailure(restoreError);
            const nextConnectionState =
              connectionStateFromGuestRecoveryFailure(restoreError);
            if (nextConnectionState === "room-ended") {
              roomEndedRef.current = true;
              explicitEndRef.current = true;
              automaticRecoveryBlockedRef.current = true;
              clearGuestCallSessionStorage();
              guestSnapshotRef.current = null;
              currentSessionRef.current = null;
              setConnectEnabled(false);
              setSession(null);
              setConnectionState("room-ended");
              setPageEnded(true);
              return;
            }

            if (
              nextConnectionState === "guest-session-expired" ||
              nextConnectionState === "forbidden"
            ) {
              const hadActiveSession = currentSessionRef.current !== null;
              automaticRecoveryBlockedRef.current = true;
              clearGuestCallSessionStorage();
              guestSnapshotRef.current = null;
              currentSessionRef.current = null;
              setConnectEnabled(false);
              setConnectionState(nextConnectionState);
              if (hadActiveSession) {
                setStatus("ready");
                setErrorKind(null);
                setErrorMessage(null);
              } else {
                setSession(null);
                setStatus("error");
                setErrorKind("guest-session");
                setErrorMessage(guestCallRecoveryMessage(failure));
              }
              return;
            }

            if (
              recoveryAttemptRef.current >= GUEST_RECONNECT_MAX_ATTEMPTS
            ) {
              setConnectEnabled(false);
              automaticRecoveryBlockedRef.current = true;
              setConnectionState(nextConnectionState);
              setStatus(currentSessionRef.current ? "ready" : "error");
              setErrorKind("recovery");
              setErrorMessage(guestCallRecoveryMessage(failure));
              return;
            }
          }
        }
      })();

      recoveryPromiseRef.current = recovery;
      const clearRecovery = () => {
        if (recoveryPromiseRef.current === recovery) {
          recoveryPromiseRef.current = null;
        }
      };
      void recovery.then(clearRecovery, clearRecovery);
      return recovery;
    },
    [],
  );

  useEffect(() => {
    if (!inviteToken) {
      setStatus("error");
      setErrorKind("verify");
      setErrorMessage("초대 링크가 올바르지 않아요.");
      return;
    }

    if (initializationRef.current?.inviteToken === inviteToken) return;
    explicitEndRef.current = false;
    roomEndedRef.current = false;
    recoveryAttemptRef.current = 0;

    const initialize = (async () => {
      const storedSession = readGuestCallSessionForAccess({ inviteToken });
      if (storedSession) {
        guestSnapshotRef.current = storedSession;
        setInvite(guestCallInviteInfo(storedSession));
        await recoverGuestConnection(storedSession);
        return;
      }

      setStatus("loading");
      try {
        const result = await verifyCallInvite(inviteToken);
        setInvite(result);
        setErrorKind(null);
        setErrorMessage(null);
        setStatus("ready");
      } catch (error: unknown) {
        if (classifyGuestCallRecoveryFailure(error) === "ROOM_ENDED") {
          roomEndedRef.current = true;
          explicitEndRef.current = true;
          clearGuestCallSessionStorage();
          setPageEnded(true);
          return;
        }
        setStatus("error");
        setErrorKind("verify");
        setErrorMessage(getFriendlyInviteError(error));
      }
    })();

    initializationRef.current = { inviteToken, promise: initialize };
  }, [inviteToken, recoverGuestConnection]);

  // LiveKit이 알려준 거부 장치(kind)에 따라 마이크/카메라 안내를 나눈다.
  const blockForMediaPermission = (kind?: MediaDeviceKind) => {
    if (kind === "audioinput" || kind === "videoinput") {
      deniedMediaKindsRef.current.add(kind);
    }
    connectedRef.current = false;
    automaticRecoveryBlockedRef.current = true;
    setConnectEnabled(false);
    setConnectionState(
      mediaPermissionConnectionState(deniedMediaKindsRef.current),
    );
  };

  if (session && invite) {
    return (
      <ChildCallPage
        childId={invite.childId}
        childName={invite.childName ?? "아이"}
        childProfileImage={childProfileImage}
        connect={connectEnabled}
        connectionState={connectionState}
        onBeforeEnd={async () => {
          explicitEndRef.current = true;
        }}
        onConnected={() => {
          connectedRef.current = true;
          automaticRecoveryBlockedRef.current = false;
          recoveryAttemptRef.current = 0;
          deniedMediaKindsRef.current.clear();
          setErrorKind(null);
          setErrorMessage(null);
          setConnectionState(null);
        }}
        onConnecting={() => {
          if (
            explicitEndRef.current ||
            roomEndedRef.current ||
            automaticRecoveryBlockedRef.current
          ) {
            return;
          }
          connectedRef.current = false;
        }}
        onConnectionError={(connectionError) => {
          connectedRef.current = false;
          if (isMediaPermissionError(connectionError)) {
            // 권한 거부는 재연결 실패가 아니므로, 같은 팝업에 권한 안내
            // 문구를 보여준다. 장치 정보는 onMediaDeviceFailure가 채운다.
            blockForMediaPermission();
            return;
          }
          const snapshot = guestSnapshotRef.current;
          if (!snapshot || automaticRecoveryBlockedRef.current) return;
          if (!isRecoverableLiveKitConnectionError(connectionError)) {
            automaticRecoveryBlockedRef.current = true;
            setConnectEnabled(false);
            setConnectionState("unrecoverable-error");
            return;
          }
          setConnectEnabled(false);
          void recoverGuestConnection(snapshot);
        }}
        onDisconnected={(reason) => {
          if (
            shouldFinalizeCall({
              backendRoomEnded: roomEndedRef.current,
              explicitLeave: explicitEndRef.current,
            }) ||
            automaticRecoveryBlockedRef.current ||
            reason === DisconnectReason.CLIENT_INITIATED
          ) {
            return;
          }
          const snapshot = guestSnapshotRef.current;
          if (!snapshot) return;
          connectedRef.current = false;
          setConnectEnabled(false);
          void recoverGuestConnection(snapshot);
        }}
        onEnd={() => {
          explicitEndRef.current = true;
          clearGuestCallSessionStorage();
          guestSnapshotRef.current = null;
          currentSessionRef.current = null;
          setSession(null);
          setConnectionState("room-ended");
          finishInvitePage();
        }}
        onHome={finishInvitePage}
        onMediaDeviceFailure={(failure, kind) => {
          // 장치가 없는 기기(NotFound)도 권한 거부와 같은 안내 팝업으로 유도한다.
          if (
            failure !== MediaDeviceFailure.PermissionDenied &&
            failure !== MediaDeviceFailure.NotFound
          ) {
            return;
          }
          if (explicitEndRef.current || roomEndedRef.current) return;
          blockForMediaPermission(kind);
        }}
        onRecheckInvite={() => window.location.reload()}
        onReconnected={() => {
          if (
            explicitEndRef.current ||
            roomEndedRef.current ||
            automaticRecoveryBlockedRef.current
          ) {
            return;
          }
          connectedRef.current = true;
          automaticRecoveryBlockedRef.current = false;
          recoveryAttemptRef.current = 0;
          setErrorKind(null);
          setErrorMessage(null);
          setConnectionState(null);
        }}
        onReconnecting={() => {
          if (
            explicitEndRef.current ||
            roomEndedRef.current ||
            automaticRecoveryBlockedRef.current
          ) {
            return;
          }
          connectedRef.current = false;
        }}
        onRetry={() => {
          const snapshot = guestSnapshotRef.current;
          if (!snapshot) return;
          if (connectedRef.current || recoveryPromiseRef.current) return;
          automaticRecoveryBlockedRef.current = false;
          recoveryAttemptRef.current = 0;
          deniedMediaKindsRef.current.clear();
          void recoverGuestConnection(snapshot);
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
      if (!invite) {
        throw new Error("초대 정보를 확인하지 못했어요.");
      }
      const snapshot = saveGuestCallSession(inviteToken, invite, result);
      guestSnapshotRef.current = snapshot;
      currentSessionRef.current = result;
      recoveryAttemptRef.current = 0;
      connectedRef.current = false;
      automaticRecoveryBlockedRef.current = false;
      setConnectionState(null);
      setSession(result);
      setConnectEnabled(true);
    } catch (error: unknown) {
      if (classifyGuestCallRecoveryFailure(error) === "ROOM_ENDED") {
        roomEndedRef.current = true;
        explicitEndRef.current = true;
        clearGuestCallSessionStorage();
        setPageEnded(true);
        return;
      }
      setStatus("error");
      setErrorKind("join");
      setErrorMessage(
        error instanceof Error && error.message !== "Failed to fetch"
          ? error.message
          : "영상통화를 연결하지 못했어요.",
      );
    }
  };

  const isLoading = status === "loading" || status === "restoring";
  const isError = status === "error";
  const isJoinError = isError && errorKind === "join" && Boolean(invite);
  const isGuestSessionError = isError && errorKind === "guest-session";
  const isRecoveryError = isError && errorKind === "recovery";
  const formattedExpiry = formatInviteExpiry(invite?.expiresAt);
  const retryGuestRecovery = () => {
    const snapshot = guestSnapshotRef.current;
    if (!snapshot) return;
    if (recoveryPromiseRef.current) return;
    automaticRecoveryBlockedRef.current = false;
    recoveryAttemptRef.current = 0;
    void recoverGuestConnection(snapshot);
  };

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
          <img
            src={childProfileImage ?? CHILD_ROOM_ASSETS.character}
            alt=""
          />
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
    <main className="child-room-page is-entry">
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
        style={
          {
            "--child-room-entry-scale": entryDialogScale,
          } as CSSProperties
        }
      >
        <div className="child-room-character">
          <img
            src={childProfileImage ?? CHILD_ROOM_ASSETS.character}
            alt=""
          />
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
                {isJoinError
                  ? "잠시 후 다시 연결해 주세요."
                  : "보호자에게 새 링크를 부탁해 주세요."}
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
                isGuestSessionError
                  ? closeInvitePage
                  : isRecoveryError
                    ? retryGuestRecovery
                    : isError && !isJoinError
                      ? () => window.location.reload()
                      : () => void join()
              }
            >
              {isError
                ? isGuestSessionError
                  ? "탭 닫기"
                  : isJoinError || isRecoveryError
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
