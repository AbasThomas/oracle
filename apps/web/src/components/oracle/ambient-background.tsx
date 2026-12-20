"use client";

/**
 * Restrained architectural backdrop for ORACLE — deep black canvas with
 * hairline coordinate lines and a barely perceptible center vignette.
 * No floating particles, no neon glows, no gradients/blobs.
 */
export function AmbientBackground({ dim = false }: { dim?: boolean }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-700 ${
        dim ? "opacity-25" : "opacity-100"
      }`}
    >
      {/* Subtle hairline grid */}
      <div className="oracle-hairline-grid absolute inset-0" />

      {/* Center vertical & horizontal datum lines */}
      <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/[0.03]" />
      <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/[0.025]" />

      {/* Very soft edge vignette to pull focus to center */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 70% 60% at 50% 48%, transparent 0%, #080808 100%)",
        }}
      />
    </div>
  );
}
