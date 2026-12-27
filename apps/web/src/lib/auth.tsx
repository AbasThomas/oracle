"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { AuthUser } from "@oracle/contracts";
import { api, ApiError } from "./api";
import { whenBack } from "./connection";

export type { AuthUser };

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  /** For pages that change the account themselves. */
  setUser: (user: AuthUser | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  // Nothing one account loaded may be shown to the next.
  const client = useQueryClient();
  const lastUser = useRef<string | null>(null);
  useEffect(() => {
    if (!user) return;
    if (lastUser.current && lastUser.current !== user.id) client.clear();
    lastUser.current = user.id;
  }, [user, client]);

  const loadMe = useCallback(async () => {
    try {
      const me = await api.get<AuthUser>("/auth/me");
      setUser(me);
    } catch (e) {
      // No answer is not the same as "signed out": wait, then ask again.
      if (e instanceof ApiError && e.unreachable) {
        whenBack(() => void loadMe());
        return;
      }
      setUser(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  // Keep the session alive: silently rotate tokens every 10 minutes while
  // logged in (access TTL is 15m) so SSE and long sessions never 401.
  useEffect(() => {
    if (!user) return;
    const interval = setInterval(() => {
      void api
        .post<AuthUser>("/auth/refresh", {})
        .then(setUser)
        .catch(() => undefined);
    }, 10 * 60 * 1000);
    return () => clearInterval(interval);
  }, [user]);

  // If a refresh attempt definitively fails (refresh token expired/revoked),
  // drop to logged-out state.
  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener("oracle:auth-expired", onExpired);
    return () => window.removeEventListener("oracle:auth-expired", onExpired);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const me = await api.post<AuthUser>("/auth/login", { email, password });
    setUser(me);
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const me = await api.post<AuthUser>("/auth/register", { name, email, password });
    setUser(me);
  }, []);

  const logout = useCallback(async () => {
    await api.post("/auth/logout").catch(() => undefined);
    setUser(null);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const me = await api.post<AuthUser>("/auth/refresh", {});
      setUser(me);
    } catch (e) {
      if (!(e instanceof ApiError && e.unreachable)) setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, refresh, setUser }),
    [user, loading, login, register, logout, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
