import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { exchangeOAuthLoginCode } from "../api/auth";
import { useAuth } from "../auth/AuthContext";
import { ROUTES } from "../constants/routes";

export function OAuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { completeLogin } = useAuth();

  const [message, setMessage] =
    useState("로그인 처리 중입니다.");

  // React 개발 모드에서 요청이 두 번 실행되는 현상 방지
  const exchangeStartedRef = useRef(false);

  useEffect(() => {
    if (exchangeStartedRef.current) {
      return;
    }

    exchangeStartedRef.current = true;

    const loginCode = searchParams.get("loginCode");

    if (!loginCode) {
      setMessage("로그인 코드가 없습니다.");
      return;
    }

    const exchangeLoginCode = async () => {
      try {
        const accessToken = await exchangeOAuthLoginCode(loginCode);
        completeLogin(accessToken);
        navigate(ROUTES.home, {
          replace: true,
        });
      } catch (error) {
        if (error instanceof Error) {
          setMessage(error.message);
          return;
        }

        setMessage(
          "로그인 처리 중 오류가 발생했습니다."
        );
      }
    };

    exchangeLoginCode();
  }, [completeLogin, navigate, searchParams]);

  return (
    <main>
      <p>{message}</p>
    </main>
  );
}
