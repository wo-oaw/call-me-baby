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
import { deactivateCurrentParent } from "../api/parents";
import {
  ACCESS_TOKEN_UPDATED_EVENT,
  AUTH_SESSION_EXPIRED_EVENT,
  getAccessTokenExpiresAt,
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
  withdraw: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

type AuthProviderProps = {
  children: ReactNode;
};

const ACCESS_TOKEN_REFRESH_MARGIN_MS = 60_000;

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
  const accessTokenRefreshTimerRef = useRef<number | null>(null);

  const clearAccessTokenRefreshTimer = useCallback(() => {
    if (accessTokenRefreshTimerRef.current === null) return;
    window.clearTimeout(accessTokenRefreshTimerRef.current);
    accessTokenRefreshTimerRef.current = null;
  }, []);

  const clearAuthState = useCallback((preserveProvider = false) => {
    requestSequenceRef.current += 1;
    hydratedTokenRef.current = null;
    clearAccessTokenRefreshTimer();
    removeAccessToken();
    if (!preserveProvider) {
      removeAuthProvider();
    }
    setHasAccessToken(false);
    setUser(null);
    setErrorMessage(null);
    setStatus("unauthenticated");
  }, [clearAccessTokenRefreshTimer]);

  const scheduleAccessTokenRefresh = useCallback((accessToken: string) => {
    clearAccessTokenRefreshTimer();

    const expiresAt = getAccessTokenExpiresAt(accessToken);
    if (!expiresAt) return;

    const refreshDelay = Math.max(
      0,
      expiresAt - Date.now() - ACCESS_TOKEN_REFRESH_MARGIN_MS,
    );

    accessTokenRefreshTimerRef.current = window.setTimeout(() => {
      accessTokenRefreshTimerRef.current = null;

      void refreshAccessToken()
        .then((nextAccessToken) => {
          setAccessToken(nextAccessToken);
          setHasAccessToken(true);
          hydratedTokenRef.current = nextAccessToken;
          scheduleAccessTokenRefresh(nextAccessToken);
        })
        .catch((error: unknown) => {
          // A rejected refresh token cannot be recovered in the current tab.
          // Network errors are left to the request-time 401 retry path so a
          // temporary outage does not log the user out unnecessarily.
          if (
            error instanceof AuthApiError &&
            error.status >= 400 &&
            error.status < 500
          ) {
            clearAuthState(true);
          }
        });
    }, refreshDelay);
  }, [clearAccessTokenRefreshTimer, clearAuthState]);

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

      scheduleAccessTokenRefresh(activeToken);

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
  }, [clearAuthState, scheduleAccessTokenRefresh]);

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
    const handleAccessTokenUpdated = () => {
      const accessToken = getAccessToken();
      if (accessToken) {
        scheduleAccessTokenRefresh(accessToken);
      } else {
        clearAuthState(true);
      }
    };

    window.addEventListener(
      AUTH_SESSION_EXPIRED_EVENT,
      handleSessionExpired,
    );
    window.addEventListener(
      ACCESS_TOKEN_UPDATED_EVENT,
      handleAccessTokenUpdated,
    );

    return () => {
      window.removeEventListener(
        AUTH_SESSION_EXPIRED_EVENT,
        handleSessionExpired,
      );
      window.removeEventListener(
        ACCESS_TOKEN_UPDATED_EVENT,
        handleAccessTokenUpdated,
      );
    };
  }, [clearAuthState, scheduleAccessTokenRefresh]);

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

  const withdraw = useCallback(async () => {
    await deactivateCurrentParent();
    clearAuthState();
  }, [clearAuthState]);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    status,
    errorMessage,
    hasAccessToken,
    completeLogin,
    reloadUser,
    logout,
    withdraw,
  }), [
    completeLogin,
    errorMessage,
    hasAccessToken,
    logout,
    reloadUser,
    status,
    user,
    withdraw,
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
