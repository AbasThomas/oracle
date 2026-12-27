"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";

const PLACES = [
  { href: "/app", label: "New decision" },
  { href: "/app/history", label: "History" },
  { href: "/app/settings", label: "Settings" },
];

export function TopBar({ tone = "light" }: { tone?: "light" | "dark" }) {
  const { user, loading } = useAuth();
  const path = usePathname();
  const item = "inline-flex min-h-[44px] items-center text-base underline-offset-[6px]";

  return (
    <header className={`sticky top-0 z-40 w-full bg-inherit transition-colors duration-500 ${tone === "dark" ? "text-background" : "text-foreground"}`}>
      <div className="flex h-[72px] items-center justify-between gap-4 px-5 lg:px-11">
        <Link href="/" className="wordmark">
          ORACLE
        </Link>
        <nav aria-label="Main" className="flex items-center gap-5 lg:gap-8">
          {user
            ? PLACES.map(({ href, label }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={path === href ? "page" : undefined}
                  // On a phone the front of the app needs no link to itself.
                  className={`${item} ${path === href ? "underline" : "hover:underline"} ${href === "/app" && path === href ? "hidden sm:inline-flex" : ""}`}
                >
                  {href === "/app" ? (
                    <>
                      New<span className="hidden sm:inline">&nbsp;decision</span>
                    </>
                  ) : (
                    label
                  )}
                </Link>
              ))
            : !loading && (
                <Link href="/login" className={`${item} hover:underline`}>
                  Sign in
                </Link>
              )}
        </nav>
      </div>
    </header>
  );
}
