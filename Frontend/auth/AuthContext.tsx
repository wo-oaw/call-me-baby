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
  getAccessToken,
  removeAuthProvider,
  removeAccessToken,
  setAuthProvider,
  setAccessToken,
} from "./authStorage";
import { DEV_BYPASS_USER, isDevBypassToken } from "./devBypass";
import {
  DEV_AUTH_BYPASS_ENABLED,
  DEV_AUTH_USER,
} from "./devAuth";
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
  const [user, setUser] = useState<CurrentUser | null>(
    DEV_AUTH_BYPASS_ENABLED ? DEV_AUTH_USER : null,
  );
  const [status, setStatus] = useState<AuthStatus>(
    DEV_AUTH_BYPASS_ENABLED
      ? "authenticated"
      : initialAccessToken
        ? "loading"
        : "unauthenticated",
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
      return;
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
          return;
        }

        setAccessToken(activeToken);
        setHasAccessToken(true);
        currentUser = await requestCurrentUser(activeToken);
      }

      if (requestSequence !== requestSequenceRef.current) {
        return;
      }

      if (currentUser.provider) {
        setAuthProvider(currentUser.provider);
      } else {
        removeAuthProvider();
      }

      setUser(currentUser);
      setStatus("authenticated");
    } catch {
      if (requestSequence !== requestSequenceRef.current) {
        return;
      }

      // A token that cannot be verified must never grant access to protected
      // routes. Clear it for network errors and malformed API responses too.
      clearAuthState();
    }
  }, [clearAuthState]);

  useEffect(() => {
    if (DEV_AUTH_BYPASS_ENABLED) {
      setUser(DEV_AUTH_USER);
      setHasAccessToken(false);
      setStatus("authenticated");
      return;
    }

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
    if (DEV_AUTH_BYPASS_ENABLED) {
      return;
    }

    setAccessToken(accessToken);
    setHasAccessToken(true);
    hydratedTokenRef.current = accessToken;
    void loadUser(accessToken);
  }, [loadUser]);

  const reloadUser = useCallback(async () => {
    if (DEV_AUTH_BYPASS_ENABLED) {
      setUser(DEV_AUTH_USER);
      setHasAccessToken(false);
      setStatus("authenticated");
      return;
    }

    const accessToken = getAccessToken();

    if (!accessToken) {
      clearAuthState();
      return;
    }

    await loadUser(accessToken);
  }, [clearAuthState, loadUser]);

  const logout = useCallback(async () => {
    if (DEV_AUTH_BYPASS_ENABLED) {
      return;
    }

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
