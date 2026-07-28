import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AuthApiError,
  refreshAccessToken,
  requestCurrentUser,
  requestLogout,
} from "../api/auth";
import {
  getAuthProvider,
  getAccessToken,
  removeAuthProvider,
  removeAccessToken,
  setAuthProvider,
  setAccessToken,
} from "./authStorage";
import type { AuthStatus, CurrentUser } from "./types";

type AuthContextValue = {
  user: CurrentUser | null;
  status: AuthStatus;
  errorMessage: string | null;
  hasAccessToken: boolean;
  completeLogin: (accessToken: string) => void;
  reloadUser: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

type AuthProviderProps = {
  children: ReactNode;
};

export function AuthProvider({ children }: AuthProviderProps) {
  const initialAccessToken = getAccessToken();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>(
    initialAccessToken ? "loading" : "unauthenticated",
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hasAccessToken, setHasAccessToken] = useState(Boolean(initialAccessToken));
  const hydratedTokenRef = useRef<string | null>(null);
  const requestSequenceRef = useRef(0);

  const clearAuthState = useCallback((preserveProvider = false) => {
    requestSequenceRef.current += 1;
    removeAccessToken();
    if (!preserveProvider) {
      removeAuthProvider();
    }
    setHasAccessToken(false);
    setUser(null);
    setErrorMessage(null);
    setStatus("unauthenticated");
  }, []);

  const loadUser = useCallback(async (initialToken: string) => {
    const requestSequence = ++requestSequenceRef.current;
    setStatus("loading");
    setErrorMessage(null);

    try {
      let activeToken = initialToken;
      let currentUser: CurrentUser;

      try {
        currentUser = await requestCurrentUser(activeToken);
      } catch (error) {
        if (!(error instanceof AuthApiError) || error.status !== 401) {
          throw error;
        }

        try {
          activeToken = await refreshAccessToken();
        } catch {
          clearAuthState();
          return;
        }

        setAccessToken(activeToken);
        setHasAccessToken(true);
        currentUser = await requestCurrentUser(activeToken);
      }

      if (requestSequence !== requestSequenceRef.current) {
        return;
      }

      const rememberedProvider = currentUser.provider ?? getAuthProvider();

      if (currentUser.provider) {
        setAuthProvider(currentUser.provider);
      } else if (rememberedProvider) {
        currentUser = {
          ...currentUser,
          provider: rememberedProvider,
        };
      }

      setUser(currentUser);
      setStatus("authenticated");
    } catch (error) {
      if (requestSequence !== requestSequenceRef.current) {
        return;
      }

      if (error instanceof AuthApiError && error.status === 401) {
        clearAuthState();
        return;
      }

      setUser(null);
      setStatus("error");
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "사용자 정보를 불러오는 중 오류가 발생했습니다.",
      );
    }
  }, [clearAuthState]);

  useEffect(() => {
    const accessToken = getAccessToken();

    if (!accessToken) {
      clearAuthState(true);
      return;
    }

    if (hydratedTokenRef.current === accessToken) {
      return;
    }

    hydratedTokenRef.current = accessToken;
    void loadUser(accessToken);
  }, [clearAuthState, loadUser]);

  const completeLogin = useCallback((accessToken: string) => {
    setAccessToken(accessToken);
    setHasAccessToken(true);
    hydratedTokenRef.current = accessToken;
    void loadUser(accessToken);
  }, [loadUser]);

  const reloadUser = useCallback(async () => {
    const accessToken = getAccessToken();

    if (!accessToken) {
      clearAuthState();
      return;
    }

    await loadUser(accessToken);
  }, [clearAuthState, loadUser]);

  const logout = useCallback(async () => {
    const accessToken = getAccessToken();

    if (!accessToken) {
      clearAuthState();
      return;
    }

    try {
      await requestLogout(accessToken);
      clearAuthState();
    } catch (error) {
      if (error instanceof AuthApiError && error.status === 401) {
        clearAuthState();
        return;
      }

      throw error;
    }
  }, [clearAuthState]);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    status,
    errorMessage,
    hasAccessToken,
    completeLogin,
    reloadUser,
    logout,
  }), [
    completeLogin,
    errorMessage,
    hasAccessToken,
    logout,
    reloadUser,
    status,
    user,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth는 AuthProvider 안에서 사용해야 합니다.");
  }

  return context;
}
