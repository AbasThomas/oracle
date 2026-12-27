"use client";

/** Replaces the whole document, so it can't rely on the app's styles having loaded. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", alignContent: "center", padding: "0 max(20px, 3vw)", background: "#080808", color: "#f5f5f5", fontFamily: "system-ui, sans-serif" }}>
        <h1 style={{ margin: 0, fontWeight: 300, fontSize: "clamp(40px, 5vw, 64px)", letterSpacing: "-0.04em", lineHeight: 1.05 }}>ORACLE couldn&apos;t open.</h1>
        <p style={{ margin: "24px 0 32px", color: "#a1a1a1", fontSize: 18 }}>Your work is saved. Loading the page again usually fixes it.</p>
        <button type="button" onClick={reset} style={{ justifySelf: "start", minHeight: 48, padding: "0 24px", border: 0, borderRadius: 99, background: "#fff", color: "#000", font: "inherit", fontSize: 16, cursor: "pointer" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
