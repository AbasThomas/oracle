"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { HistoryDrawer } from "./history-drawer";

export function TopBar({
  statusLabel,
  receded = false,
}: {
  statusLabel?: string;
  receded?: boolean;
}) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [historyOpen, setHistoryOpen] = useState(false);

  return (
    <>
      <header
        className={`sticky top-0 z-40 flex h-14 items-center justify-between border-b border-white/[0.06] bg-black px-6 transition-opacity duration-500 sm:px-10 ${
          receded ? "opacity-20 hover:opacity-100" : "opacity-100"
        }`}
      >
        {/* Left: wordmark + optional status */}
        <div className="flex items-center gap-5">
          <Link
            href="/"
            className="flex items-center gap-2.5 transition-opacity hover:opacity-60"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/landing.png"
              alt="ORACLE"
              className="h-8 w-auto max-w-[140px] object-contain object-left"
            />
          </Link>
          {statusLabel && (
            <span className="hidden font-mono text-[9px] uppercase tracking-[0.18em] text-white/30 sm:inline">
              {statusLabel}
            </span>
          )}
        </div>

        {/* Right: nav */}
        <nav className="flex items-center gap-5">
          <button
            onClick={() => setHistoryOpen(true)}
            className="font-mono text-[11px] tracking-[0.1em] text-white/40 transition-colors hover:text-white/80"
          >
            History
          </button>
          <Link
            href="/app/settings"
            className="font-mono text-[11px] tracking-[0.1em] text-white/40 transition-colors hover:text-white/80"
          >
            Settings
          </Link>

          {user ? (
            <div className="flex items-center gap-4">
              <span
                title={user.name ?? user.email}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 font-mono text-[10px] font-medium text-white/70"
              >
                {user.name?.slice(0, 1).toUpperCase() ?? "U"}
              </span>
              <button
                onClick={async () => {
                  await logout();
                  router.push("/");
                }}
                className="font-mono text-[11px] tracking-[0.1em] text-white/40 transition-colors hover:text-white/80"
              >
                Sign out
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="font-mono text-[11px] tracking-[0.1em] text-white/40 transition-colors hover:text-white/80"
            >
              Sign in
            </Link>
          )}
        </nav>
      </header>

      <HistoryDrawer open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </>
  );
}
