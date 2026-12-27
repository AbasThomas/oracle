"use client";

import Link from "next/link";
import { useEffect } from "react";
import { DeadEnd } from "@/components/oracle/dead-end";

export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <DeadEnd title="Something broke on this page." text="Your work is saved. Loading the page again usually fixes it.">
      <button type="button" onClick={reset} className="btn btn-primary">
        Try again
      </button>
      <Link href="/app/history" className="btn btn-secondary">
        See your history
      </Link>
    </DeadEnd>
  );
}
