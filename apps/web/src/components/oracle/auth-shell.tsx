"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useMemo, useState } from "react";
import { OracleRoom } from "./oracle-room";
import styles from "./entry-screen.module.css";

interface AuthShellValue {
  /** Kept here so an email typed on one page is still there on the other. */
  email: string;
  setEmail: (email: string) => void;
  setBusy: (busy: boolean) => void;
}

const AuthShellContext = createContext<AuthShellValue | null>(null);

export function useAuthShell(): AuthShellValue {
  const value = useContext(AuthShellContext);
  if (!value) throw new Error("useAuthShell must be used within AuthShell");
  return value;
}

/**
 * Frame shared by sign in and sign up. It stays mounted between the two, so the
 * orbs carry over: ORACLE alone when you return, the specialists when you join.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  const joining = usePathname() === "/register";
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [keystrokes, setKeystrokes] = useState(0);
  const value = useMemo(() => ({ email, setEmail, setBusy }), [email]);

  return (
    <AuthShellContext.Provider value={value}>
      <div className={`${styles.screen} flex min-h-svh flex-col bg-background`}>
        <header className="flex h-[72px] w-full shrink-0 items-center px-5 lg:px-11">
          <Link href="/" className="wordmark">
            ORACLE
          </Link>
        </header>
        <main className="grid w-full flex-1 content-center items-center gap-8 px-5 pb-12 pt-2 lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:px-11 lg:pb-20">
          <div className="flex justify-center lg:order-2 lg:justify-end">
            <OracleRoom
              phase={busy ? "convening" : joining ? "assembled" : "listening"}
              // Only a count: the orb reacts to typing, it never sees what was typed.
              text={String(keystrokes)}
            />
          </div>
          <div className="min-w-0 lg:order-1" onInput={() => setKeystrokes((n) => n + 1)}>
            {children}
          </div>
        </main>
      </div>
    </AuthShellContext.Provider>
  );
}
