import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { GoogleSignin } from "@react-native-google-signin/google-signin";
import { api, setUnauthorizedHandler } from "../api/client";
import {
  clearAll,
  getToken,
  getUser,
  saveToken,
  saveUser,
} from "./storage";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface AuthUser {
  id:        string;
  email:     string;
  name:      string | null;
  avatarUrl: string | null;
}

interface AuthState {
  user:      AuthUser | null;
  isLoading: boolean; // initial restore in progress
}

interface AuthContextValue extends AuthState {
  /** Exchange a Google ID token for a Forge JWT and persist the session. */
  signIn: (idToken: string) => Promise<void>;
  /** Clear session and sign out of Google. */
  signOut: () => Promise<void>;
}

// ─── Context ──────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextValue | null>(null);

// ─── Provider ─────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ user: null, isLoading: true });

  // ── Restore persisted session on mount ──────────────────────────────────────
  useEffect(() => {
    void (async () => {
      try {
        const [token, user] = await Promise.all([
          getToken(),
          getUser<AuthUser>(),
        ]);
        if (token && user) {
          setState({ user, isLoading: false });
        } else {
          setState({ user: null, isLoading: false });
        }
      } catch {
        setState({ user: null, isLoading: false });
      }
    })();
  }, []);

  // ── signOut ─────────────────────────────────────────────────────────────────
  const signOut = useCallback(async () => {
    try {
      await GoogleSignin.signOut();
    } catch {
      // ignore Google errors — still clear local session
    }
    await clearAll();
    setState({ user: null, isLoading: false });
  }, []);

  // ── Wire 401 auto-logout ────────────────────────────────────────────────────
  useEffect(() => {
    setUnauthorizedHandler(signOut);
  }, [signOut]);

  // ── signIn ──────────────────────────────────────────────────────────────────
  const signIn = useCallback(async (idToken: string) => {
    const result = await api.post<{ token: string; user: AuthUser }>(
      "/api/v1/auth/google",
      { idToken },
    );
    await saveToken(result.token);
    await saveUser(result.user);
    setState({ user: result.user, isLoading: false });
  }, []);

  return (
    <AuthContext.Provider value={{ ...state, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}

