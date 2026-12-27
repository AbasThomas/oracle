import Link from "next/link";

/** The frame for pages that have nothing to show: what happened, and the way on. */
export function DeadEnd({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="flex h-[72px] shrink-0 items-center px-5 lg:px-11">
        <Link href="/" className="wordmark">
          ORACLE
        </Link>
      </header>
      <main className="flex flex-1 flex-col justify-center px-5 pb-24 lg:px-11">
        <h1 className="page-title max-w-[14ch] !leading-[1.04]">{title}</h1>
        <p className="mt-6 max-w-[52ch] text-lg leading-relaxed text-secondary">{text}</p>
        <div className="mt-8 flex flex-wrap gap-3">{children}</div>
      </main>
    </div>
  );
}
