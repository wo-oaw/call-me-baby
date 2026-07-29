import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { createCallRoom, saveParentCallSession } from "../api/callRooms";
import { getChildren, type Child } from "../api/children";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { ROUTES } from "../constants/routes";
import "../styles/call-selection.css";
import "../styles/call-selection-modern.css";

export function VideoCallPage() {
  const navigate = useNavigate();
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<number | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "creating" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    void getChildren()
      .then((result) => {
        if (!active) return;
        setChildren(result);
        setSelectedChildId(result[0]?.id ?? null);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStatus("error");
        setErrorMessage(error instanceof Error ? error.message : "아이 목록을 불러오지 못했습니다.");
      });

    return () => {
      active = false;
    };
  }, []);

  const selectedChild = children.find((child) => child.id === selectedChildId) ?? null;

  const startCall = async () => {
    if (!selectedChild) return;

    setStatus("creating");
    setErrorMessage(null);

    try {
      const session = await createCallRoom(selectedChild.id);
      saveParentCallSession({
        childName: selectedChild.name,
        childProfileImage: selectedChild.profileImage,
        session,
      });
      navigate(ROUTES.callWaiting, { state: { childName: selectedChild.name, childProfileImage: selectedChild.profileImage, session } });
    } catch (error: unknown) {
      setStatus("error");
      setErrorMessage(error instanceof Error ? error.message : "통화방을 만들지 못했습니다.");
    }
  };

  if (status === "loading") {
    return <div className="call-selection-state">아이 목록을 준비하고 있어요…</div>;
  }

  if (children.length === 0) {
    return (
      <section className="call-selection-page call-selection-empty" aria-labelledby="call-empty-title">
        <span className="role-call-kicker">VIDEO CALL</span>
        <h1 id="call-empty-title">먼저 아이를 등록해 주세요.</h1>
        <p>아이를 등록하면 초대 링크를 만들어 영상통화를 시작할 수 있어요.</p>
        <button onClick={() => navigate(ROUTES.children)} type="button">아이 등록하러 가기</button>
      </section>
    );
  }

  return (
    <section className="call-selection-page" aria-labelledby="call-selection-title">
      <header className="call-selection-heading">
        <span className="role-call-kicker">VIDEO CALL</span>
        <h1 id="call-selection-title">오늘은 누구와 이야기해 볼까요?</h1>
        <p>아이를 고르면 안전한 초대 링크를 만들어 드려요.</p>
      </header>

      <div className="call-selection-layout">
        <div className="call-selection-children" role="list" aria-label="통화할 아이 선택">
          {children.map((child) => {
            const isSelected = child.id === selectedChildId;
            return (
              <button
                aria-pressed={isSelected}
                className={`call-selection-child${isSelected ? " is-selected" : ""}`}
                key={child.id}
                onClick={() => setSelectedChildId(child.id)}
                type="button"
              >
                <span className="call-selection-avatar">
                  {child.profileImage ? <img src={child.profileImage} alt="" /> : child.name.slice(0, 1)}
                </span>
                <span>
                  <strong>{child.name}</strong>
                  <small>초대 링크 만들기</small>
                </span>
                <i aria-hidden="true">{isSelected ? "✓" : "＋"}</i>
              </button>
            );
          })}
        </div>

        <aside className="call-selection-detail">
          <div className="call-selection-detail-art" aria-hidden="true">
            {selectedChild?.profileImage ? (
              <img src={selectedChild.profileImage} alt="" />
            ) : (
              <span>{selectedChild?.name.slice(0, 1) ?? "?"}</span>
            )}
          </div>
          <span className="role-call-kicker">CALL WITH</span>
          <h2>{selectedChild?.name}에게 초대 보내기</h2>
          <p>통화방을 만든 뒤 링크를 복사해 아이에게 전달해 주세요.</p>
          <button disabled={status === "creating"} onClick={() => void startCall()} type="button">
            {status === "creating" ? "통화방을 만드는 중…" : "통화방 만들기"}
            <span aria-hidden="true">→</span>
          </button>
          {status === "error" && <p className="call-selection-error" role="alert">{errorMessage}</p>}
        </aside>
      </div>

      <p className="call-selection-note">
        <span aria-hidden="true">♢</span> 초대 링크는 일정 시간이 지나면 자동으로 만료돼요.
      </p>
      <img className="call-selection-decor" src={FIGMA_ASSETS.videoCall} alt="" />
    </section>
  );
}
