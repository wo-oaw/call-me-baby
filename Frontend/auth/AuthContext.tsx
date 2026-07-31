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
  AUTH_SESSION_EXPIRED_EVENT,
  getAccessToken,
  removeAuthProvider,
  removeAccessToken,
  setAuthProvider,
  setAccessToken,
} from "./authStorage";
import { DEV_BYPASS_USER, isDevBypassToken } from "./devBypass";
import type { AuthStatus, CurrentUser } from "./types";

type AuthContextValue = {
  user: CurrentUser | null;
  status: AuthStatus;
  errorMessage: string | null;
  hasAccessToken: boolean;
  completeLogin: (accessToken: string) => Promise<boolean>;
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
  const [hasAccessToken, setHasAccessToken] = useState(
    Boolean(initialAccessToken),
  );
  const hydratedTokenRef = useRef<string | null>(null);
  const requestSequenceRef = useRef(0);

  const clearAuthState = useCallback((preserveProvider = false) => {
    requestSequenceRef.current += 1;
    hydratedTokenRef.current = null;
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

    if (isDevBypassToken(initialToken)) {
      setUser(DEV_BYPASS_USER);
      setStatus("authenticated");
      return true;
    }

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
          if (requestSequence === requestSequenceRef.current) {
            clearAuthState();
          }
          return false;
        }

        setAccessToken(activeToken);
        setHasAccessToken(true);
        currentUser = await requestCurrentUser(activeToken);
      }

      if (requestSequence !== requestSequenceRef.current) {
        return false;
      }

      if (currentUser.provider) {
        setAuthProvider(currentUser.provider);
      } else {
        removeAuthProvider();
      }

      setUser(currentUser);
      setStatus("authenticated");
      return true;
    } catch {
      if (requestSequence !== requestSequenceRef.current) {
        return false;
      }

      // A token that cannot be verified must never grant access to protected
      // routes. Clear it for network errors and malformed API responses too.
      clearAuthState();
      return false;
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

  useEffect(() => {
    const handleSessionExpired = () => clearAuthState(true);
    window.addEventListener(
      AUTH_SESSION_EXPIRED_EVENT,
      handleSessionExpired,
    );

    return () => {
      window.removeEventListener(
        AUTH_SESSION_EXPIRED_EVENT,
        handleSessionExpired,
      );
    };
  }, [clearAuthState]);

  const completeLogin = useCallback(async (accessToken: string) => {
    setAccessToken(accessToken);
    setHasAccessToken(true);
    hydratedTokenRef.current = accessToken;
    return loadUser(accessToken);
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

    try {
      // The refresh-token cookie is what the API revokes, so attempt logout
      // even when the access token has already expired or was removed.
      await requestLogout(accessToken ?? undefined);
    } catch {
      // Local logout must still succeed when the API is unreachable.
    } finally {
      clearAuthState();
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
