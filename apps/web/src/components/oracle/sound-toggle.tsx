"use client";

import { Volume2, VolumeX } from "lucide-react";
import { setSound, useSound } from "@/lib/sound";

/** Shows what is true now: sound is only "on" once the browser will really play it. */
export function SoundToggle({ className = "" }: { className?: string }) {
  const sound = useSound();
  return (
    <button
      type="button"
      onClick={() => setSound(!sound)}
      aria-pressed={sound}
      aria-label="ORACLE's voice"
      title={sound ? "Turn sound off" : "Turn sound on"}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${className}`}
    >
      {sound ? <Volume2 aria-hidden className="h-5 w-5" strokeWidth={1.5} /> : <VolumeX aria-hidden className="h-5 w-5" strokeWidth={1.5} />}
    </button>
  );
}
