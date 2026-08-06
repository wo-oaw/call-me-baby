import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { exchangeOAuthLoginCode } from "../api/auth";
import { useAuth } from "../auth/AuthContext";
import { ErrorState } from "../components/common/ErrorState";
import { ROUTES } from "../constants/routes";

export function OAuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { completeLogin } = useAuth();

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // React 개발 모드에서 요청이 두 번 실행되는 현상 방지
  const exchangeStartedRef = useRef(false);

  useEffect(() => {
    if (exchangeStartedRef.current) {
      return;
    }

    exchangeStartedRef.current = true;

    const loginCode = searchParams.get("loginCode");

    if (!loginCode) {
      setErrorMessage("로그인 코드가 없습니다.");
      return;
    }

    const exchangeLoginCode = async () => {
      try {
        const loginResult = await exchangeOAuthLoginCode(loginCode);
        const isAuthenticated = await completeLogin(loginResult.accessToken);

        if (!isAuthenticated) {
          setErrorMessage("로그인 정보를 확인하지 못했습니다.");
          return;
        }

        navigate(ROUTES.home, {
          replace: true,
        });
      } catch (error) {
        if (error instanceof Error) {
          setErrorMessage(error.message);
          return;
        }

        setErrorMessage(
          "로그인 처리 중 오류가 발생했습니다."
        );
      }
    };

    exchangeLoginCode();
  }, [completeLogin, navigate, searchParams]);

  if (!errorMessage) {
    return null;
  }

  return (
    <main className="main-content narrow-page">
      <ErrorState
        title="로그인하지 못했어요."
        description={errorMessage}
        onRetry={() => navigate(ROUTES.login, { replace: true })}
      />
    </main>
  );
}
