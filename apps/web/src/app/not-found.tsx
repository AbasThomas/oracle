import type { Metadata } from "next";
import Link from "next/link";
import { DeadEnd } from "@/components/oracle/dead-end";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <DeadEnd title="This page doesn't exist." text="The address may be mistyped, or the page has moved. Your investigations are where you left them.">
      <Link href="/app" className="btn btn-primary">
        Go to your workspace
      </Link>
      <Link href="/" className="btn btn-secondary">
        Front page
      </Link>
    </DeadEnd>
  );
}
