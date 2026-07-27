import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080";

export function OAuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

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
        const response = await fetch(
          `${API_BASE_URL}/api/auth/oauth/exchange`,
          {
            method: "POST",
            credentials: "include",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              loginCode,
              termsAgreed: true,
            }),
          }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(
            result.error?.message ??
              "로그인에 실패했습니다."
          );
        }

        const accessToken = result.data?.accessToken;

        if (!accessToken) {
          throw new Error(
            "Access Token을 전달받지 못했습니다."
          );
        }

        // 로그인 테스트용 임시 저장
        sessionStorage.setItem(
          "accessToken",
          accessToken
        );

        navigate("/home", {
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
  }, [navigate, searchParams]);

  return (
    <main>
      <p>{message}</p>
    </main>
  );
}