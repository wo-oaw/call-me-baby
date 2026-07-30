import { useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { DEV_BYPASS_TOKEN } from "../../auth/devBypass";
import { ROUTES } from "../../constants/routes";
import { Button } from "./Button";

export function DevBypassLoginButton() {
  const { completeLogin } = useAuth();
  const navigate = useNavigate();

  if (!import.meta.env.DEV) {
    return null;
  }

  const bypassLogin = async () => {
    const isAuthenticated = await completeLogin(DEV_BYPASS_TOKEN);

    if (isAuthenticated) {
      navigate(ROUTES.home, { replace: true });
    }
  };

  return (
    <div className="dev-bypass-login">
      <div className="dev-bypass-login-copy">
        <span className="dev-bypass-login-mark" aria-hidden="true">
          ⌘
        </span>
        <div>
          <strong>개발용 빠른 입장</strong>
          <span>서버 로그인 없이 테스트 계정으로 시작합니다</span>
        </div>
      </div>
      <Button
        type="button"
        size="small"
        variant="soft"
        className="dev-bypass-login-button"
        onClick={bypassLogin}
      >
        테스트 입장
      </Button>
    </div>
  );
}
