
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ConfirmModal } from "../components/common/ConfirmModal";
import { SocialProviderIcon } from "../components/common/SocialProviderIcon";
import { ROUTES } from "../constants/routes";

type MyPageTab = "account" | "guide" | "terms";

const MY_PAGE_TABS: Array<{ id: MyPageTab; label: string }> = [
  { id: "account", label: "계정" },
  { id: "guide", label: "보호자 가이드" },
  { id: "terms", label: "이용약관" },
];

const GUIDE_ITEMS = [
  {
    number: "01",
    title: "시작 전 확인",
    description: "아이 정보와 관심사를 등록하고 카메라·마이크 권한을 확인해 주세요.",
  },
  {
    number: "02",
    title: "안전한 영상통화",
    description: "보호자가 보낸 초대 링크만 사용하고 통화 중 아이 주변을 함께 살펴봐 주세요.",
  },
  {
    number: "03",
    title: "관심사와 AI 활용",
    description: "등록한 관심사는 대화 유도 판단에만 활용되며 언제든 수정할 수 있어요.",
  },
  {
    number: "04",
    title: "통화 후 기록 관리",
    description: "메모와 새 관심사를 확인한 뒤 필요한 내용만 저장해 주세요.",
  },
];

export function MyPage() {
  const navigate = useNavigate();
  const {
    user,
    status,
    errorMessage,
    reloadUser,
    logout,
    withdraw,
  } = useAuth();
  const [activeTab, setActiveTab] = useState<MyPageTab>("account");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isWithdrawing, setIsWithdrawing] = useState(false);
  const [isWithdrawConfirmOpen, setIsWithdrawConfirmOpen] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const accountIdentifier =
    user?.email?.trim() ||
    user?.name?.trim() ||
    user?.nickname?.trim() ||
    "";

  const handleLogout = async () => {
    if (isLoggingOut || isWithdrawing) {
      return;
    }

    setIsLoggingOut(true);
    setActionMessage(null);

    try {
      await logout();
      navigate(ROUTES.login, { replace: true });
    } catch (error) {
      setActionMessage(
        error instanceof Error
          ? error.message
          : "로그아웃하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      );
      setIsLoggingOut(false);
    }
  };

  const handleWithdraw = async () => {
    if (isWithdrawing || isLoggingOut) {
      return;
    }

    setIsWithdrawConfirmOpen(false);
    setIsWithdrawing(true);
    setActionMessage(null);

    try {
      await withdraw();
      navigate(ROUTES.login, { replace: true });
    } catch (error) {
      setActionMessage(
        error instanceof Error
          ? error.message
          : "회원탈퇴를 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      );
      setIsWithdrawing(false);
    }
  };

  return (
    <div className="mypage">
      <div className="mypage-pencil-decorations" aria-hidden="true">
        <span className="login-pencil login-pencil-yellow mypage-pencil mypage-pencil-1" />
        <span className="login-pencil login-pencil-lavender mypage-pencil mypage-pencil-2" />
        <span className="login-pencil login-pencil-mint mypage-pencil mypage-pencil-3" />
        <span className="login-pencil login-pencil-pink mypage-pencil mypage-pencil-4" />
        <span className="login-pencil login-pencil-sky mypage-pencil mypage-pencil-5" />
        <span className="login-pencil login-pencil-yellow-secondary mypage-pencil mypage-pencil-6" />
      </div>

      <h1>마이페이지</h1>

      <div className="mypage-layout">
        <nav className="mypage-tabs" aria-label="마이페이지 메뉴">
          {MY_PAGE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={activeTab === tab.id ? "is-active" : ""}
              aria-current={activeTab === tab.id ? "page" : undefined}
              onClick={() => {
                setActiveTab(tab.id);
                setActionMessage(null);
              }}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <section className="mypage-panel">
          {activeTab === "account" && (
            <div className="mypage-account">
              <div>
                <h2>계정</h2>

                {status === "loading" && (
                  <div
                    className="mypage-account-row is-loading"
                    aria-label="계정 정보를 불러오는 중"
                    aria-busy="true"
                  >
                    <span className="mypage-account-symbol" />
                    <span className="mypage-account-skeleton" />
                  </div>
                )}

                {status === "error" && (
                  <div className="mypage-account-error" role="alert">
                    <p>
                      {errorMessage ??
                        "계정 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."}
                    </p>
                    <button type="button" onClick={() => void reloadUser()}>
                      다시 시도
                    </button>
                  </div>
                )}

                {status === "authenticated" && user && (
                  <div className="mypage-account-row">
                    <SocialProviderIcon provider={user.provider} />
                    <strong>{accountIdentifier}</strong>
                  </div>
                )}
              </div>

              <div className="mypage-account-actions">
                <button
                  type="button"
                  className="mypage-account-action mypage-account-action-logout"
                  disabled={isLoggingOut || isWithdrawing}
                  onClick={() => void handleLogout()}
                >
                  {isLoggingOut ? "로그아웃 중..." : "로그아웃"}
                </button>
                <button
                  type="button"
                  className="mypage-account-action mypage-account-action-withdraw"
                  disabled={isLoggingOut || isWithdrawing}
                  onClick={() => setIsWithdrawConfirmOpen(true)}
                >
                  {isWithdrawing ? "탈퇴 처리 중..." : "회원탈퇴"}
                </button>
                {actionMessage && (
                  <p className="mypage-action-message" role="status">
                    {actionMessage}
                  </p>
                )}
              </div>
            </div>
          )}

          {activeTab === "guide" && (
            <div className="mypage-guide">
              <div className="mypage-guide-banner">
                <span aria-hidden="true">✓</span>
                <div>
                  <h2>아이와 더 안전하고 즐겁게 이야기해요</h2>
                  <p>영상통화부터 관심사·기록 관리까지, 꼭 필요한 내용을 모았어요.</p>
                </div>
              </div>

              <div className="mypage-guide-grid">
                {GUIDE_ITEMS.map((item) => (
                  <article key={item.number}>
                    <span>{item.number}</span>
                    <div>
                      <h3>{item.title}</h3>
                      <p>{item.description}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}

          {activeTab === "terms" && (
            <div className="mypage-terms" tabIndex={0}>
              <p>
                개인정보 보호법 제30조에 따라 정보주체의 개인정보를 보호하고 이와
                관련한 고충을 신속하고 원활하게 처리할 수 있도록 하기 위하여 다음과
                같이 개인정보 처리지침을 수립·공개합니다.
              </p>
              <p>
                이 약관은 우리가 운영하는 앱(이하 “서비스”)에 회원으로 가입하고 이를
                이용함에 있어 이용자의 권리 및 의무 그리고 책임 사항을 규정함을
                목적으로 합니다.
              </p>
              <h2>제1조 개인정보의 처리목적</h2>
              <p>
                회사는 다음의 목적을 위하여 개인정보를 처리합니다. 처리하고 있는
                개인정보는 다음의 목적 이외의 용도로는 이용되지 않으며, 이용 목적이
                변경되는 경우에는 개인정보 보호법에 따라 별도의 동의를 받는 등 필요한
                조치를 이행할 예정입니다.
              </p>
              <h3>① 회원 가입 및 관리</h3>
              <p>
                회원 가입 의사 확인, 회원제 서비스 제공에 따른 본인 식별·인증,
                회원자격 유지·관리, 제한적 본인확인제 시행에 따른 본인확인, 서비스
                부정이용 방지, 만 14세 미만 아동의 개인정보 처리 시 법정대리인의
                동의 여부 확인, 각종 고지·통지, 고충처리 등을 목적으로 개인정보를
                처리합니다.
              </p>
              <h3>② 고충처리</h3>
              <p>
                민원인의 신원 확인, 민원사항 확인, 사실조사를 위한 연락·통지,
                처리결과 통보 등의 목적으로 개인정보를 처리합니다.
              </p>
              <h2>제2조 개인정보의 처리 및 보유기간</h2>
              <p>
                회사는 법령에 따른 개인정보 보유·이용기간 또는 정보주체로부터
                개인정보를 수집할 때 동의받은 기간 내에서 개인정보를 처리·보유합니다.
              </p>
            </div>
          )}
        </section>
      </div>

      <ConfirmModal
        open={isWithdrawConfirmOpen}
        title="정말 회원탈퇴를 진행하시겠어요?"
        description={
          <>
            탈퇴 후에는 저장된 정보와 기록을 복구하기
            <br />
            어려울 수 있어요.
          </>
        }
        cancelLabel="취소"
        confirmLabel="회원탈퇴 확인"
        pending={isWithdrawing}
        onCancel={() => setIsWithdrawConfirmOpen(false)}
        onConfirm={() => void handleWithdraw()}
      />
    </div>
  );
}
