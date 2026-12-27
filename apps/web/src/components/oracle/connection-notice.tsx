"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useServerAway } from "@/lib/connection";

/** Says what is happening while the server wakes. Everything carries on by itself afterwards. */
export function ConnectionNotice() {
  const away = useServerAway();
  const path = usePathname();
  const [stage, setStage] = useState(0);
  useEffect(() => {
    setStage(0);
    if (!away) return;
    // A blip that fixes itself isn't worth mentioning.
    const timers = [setTimeout(() => setStage(1), 1500), setTimeout(() => setStage(2), 90_000)];
    return () => timers.forEach(clearTimeout);
  }, [away]);
  const shown = away && stage > 0 && path !== "/";
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex justify-center px-5">
      {shown && (
        <p className="notice rounded-full border border-border-strong bg-surface px-6 py-3 text-center text-base text-foreground">
          {typeof navigator !== "undefined" && !navigator.onLine
            ? "You're offline. ORACLE carries on when you're back."
            : stage === 1
              ? "Waking ORACLE up. This can take a minute."
              : "ORACLE still isn't answering. Trying again by itself."}
        </p>
      )}
    </div>
  );
}
