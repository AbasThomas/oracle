"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { AuthStage, type AuthMood } from "./auth-stage";
import styles from "./auth.module.css";

interface AuthShellValue {
  /** Kept here so an email typed on one page is still there on the other. */
  email: string;
  setEmail: (email: string) => void;
  /** Tells the agents what is happening in the form. Never what was typed in the password. */
  report: (change: Partial<AuthMood>) => void;
}

const AuthShellContext = createContext<AuthShellValue | null>(null);

export function useAuthShell(): AuthShellValue {
  const value = useContext(AuthShellContext);
  if (!value) throw new Error("useAuthShell must be used within AuthShell");
  return value;
}

const START: AuthMood = { field: null, name: "", typed: 0, showing: false, done: 0, status: "idle" };

/**
 * Frame shared by sign in and sign up. It stays mounted between the two, so the
 * agents carry over: all of them when you return, arriving one by one when you join.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  const joining = usePathname() === "/register";
  const [email, setEmail] = useState("");
  const [mood, setMood] = useState(START);
  const report = useCallback((change: Partial<AuthMood>) => setMood((m) => ({ ...m, ...change })), []);
  const value = useMemo(() => ({ email, setEmail, report }), [email, report]);

  return (
    <AuthShellContext.Provider value={value}>
      <div className={styles.page} data-status={mood.status}>
        <header className={styles.header}>
          <Link href="/" className="wordmark">
            ORACLE
          </Link>
        </header>
        <AuthStage mood={mood} joining={joining} />
        <main className={styles.panel}>{children}</main>
      </div>
    </AuthShellContext.Provider>
  );
}
