"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { TopBar } from "@/components/oracle/top-bar";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/oracle";
import { ArrowRight, LogOut } from "lucide-react";

export default function SettingsPage() {
  const router = useRouter();
  const { user, loading, logout } = useAuth();

  const { data: analyses } = useQuery({
    queryKey: ["analyses", "count"],
    queryFn: () => api.get<{ total: number }>("/analyses?pageSize=1"),
    enabled: !!user,
  });

  const signOut = async () => {
    await logout();
    router.push("/");
  };

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <TopBar statusLabel="SETTINGS" />
      <main className="mx-auto w-full max-w-2xl px-6 py-14">
        <div className="oracle-meta mb-2 text-white/35">ORACLE / ACCOUNT</div>
        <h1 className="font-serif text-4xl font-normal text-white">Settings</h1>

        {/* Profile */}
        <section className="mt-10 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6">
          <p className="mb-4 font-mono text-[10px] uppercase tracking-[0.18em] text-white/30">
            Profile
          </p>
          {loading ? (
            <p className="text-[13px] text-white/40">Loading…</p>
          ) : user ? (
            <dl className="space-y-3 text-[13.5px]">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-white/40">Name</dt>
                <dd className="text-white/85">{user.name}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-white/40">Email</dt>
                <dd className="text-white/85">{user.email}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-white/40">Member since</dt>
                <dd className="text-white/85">{timeAgo(user.createdAt).replace(" ago", "")}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-white/40">Investigations</dt>
                <dd className="font-mono text-white/85">{analyses?.total ?? "—"}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-[13px] text-white/40">
              You&apos;re not signed in.{" "}
              <Link href="/login" className="text-white/70 underline underline-offset-4">
                Sign in
              </Link>
            </p>
          )}
        </section>

        {/* Session */}
        <section className="mt-4 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6">
          <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-white/30">
            Session
          </p>
          <p className="text-[13px] leading-relaxed text-white/45">
            ORACLE keeps you signed in with a rolling session — you stay logged in across
            visits for up to 30 days without re-authenticating.
          </p>
          {user && (
            <button
              onClick={() => void signOut()}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-white/10 px-4 py-2 font-mono text-[11px] uppercase tracking-[0.1em] text-white/60 transition-colors hover:border-white/25 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          )}
        </section>

        {/* Shortcuts */}
        <section className="mt-4 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6">
          <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-white/30">
            Quick links
          </p>
          <div className="space-y-1">
            {[
              ["Start a new decision", "/"],
              ["Past investigations", "/"],
            ].map(([label, href]) => (
              <Link
                key={label}
                href={href}
                className="group flex items-center justify-between rounded-lg px-3 py-2.5 text-[13.5px] text-white/60 transition-colors hover:bg-white/[0.04] hover:text-white"
              >
                {label}
                <ArrowRight className="h-3.5 w-3.5 text-white/20 transition-all group-hover:translate-x-0.5 group-hover:text-white/60" />
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
