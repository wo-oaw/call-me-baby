import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  clearCallSessionStorage,
  joinCallInvite,
  type CallInviteInfo,
  type GuestCallSession,
  verifyCallInvite,
} from "../api/callRooms";
import { ChildCallPage } from "./ChildCallPage";
import "../styles/call-invite.css";

function formatExpiry(value?: string) {
  if (!value) return "잠시 후 만료될 수 있어요.";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "잠시 후 만료될 수 있어요.";
  return `${date.toLocaleDateString("ko-KR")} ${date.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}까지 유효해요.`;
}

export function CallInvitePage() {
  const { inviteToken } = useParams<{ inviteToken: string }>();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<CallInviteInfo | null>(null);
  const [session, setSession] = useState<GuestCallSession | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "joining" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!inviteToken) {
      setStatus("error");
      setErrorMessage("초대 링크가 올바르지 않습니다.");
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
        setErrorMessage(error instanceof Error ? error.message : "초대 링크를 확인하지 못했습니다.");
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
          navigate("/", { replace: true });
        }}
        parentName={invite.parentName}
        session={session}
      />
    );
  }

  const join = async () => {
    if (!inviteToken) return;
    setStatus("joining");
    setErrorMessage(null);

    try {
      const result = await joinCallInvite(inviteToken);
      setSession(result);
    } catch (error: unknown) {
      setStatus("error");
      setErrorMessage(error instanceof Error ? error.message : "통화에 참여하지 못했습니다.");
    }
  };

  return (
    <main className="call-invite-page">
      <div className="call-invite-card">
        <div className="call-invite-card-mark" aria-hidden="true">♡</div>
        <span className="role-call-kicker">CALL ME BABY</span>
        <h1>{status === "error" ? "초대 링크를 열 수 없어요" : "영상통화 초대가 도착했어요"}</h1>
        {status === "loading" && <p>초대 정보를 확인하고 있어요…</p>}
        {status === "error" && <p className="call-invite-error" role="alert">{errorMessage}</p>}
        {invite && (
          <>
            <div className="call-invite-profile">
              <div className="call-invite-avatar">
                {invite.childProfileImage ? <img src={invite.childProfileImage} alt="" /> : <span>{(invite.childName ?? "아이").slice(0, 1)}</span>}
              </div>
              <div>
                <small>초대받은 사람</small>
                <strong>{invite.childName ?? "아이"}</strong>
              </div>
            </div>
            <p className="call-invite-expiry">{formatExpiry(invite.expiresAt)}</p>
            <button className="call-invite-join" disabled={status === "joining"} onClick={() => void join()} type="button">
              {status === "joining" ? "통화에 들어가는 중…" : "통화 참여"}
              <span aria-hidden="true">→</span>
            </button>
            <p className="call-invite-hint">카메라와 마이크 권한을 허용하면 서로 얼굴을 볼 수 있어요.</p>
          </>
        )}
      </div>
    </main>
  );
}
