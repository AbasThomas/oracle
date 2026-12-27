import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "#080808",
        "background-2": "#101010",
        surface: "#151515",
        "surface-hover": "#1C1C1C",
        foreground: "#F5F5F5",
        secondary: "#A1A1A1",
        muted: "#707070",
        border: "#262626",
        "border-strong": "#383838",
        accent: "#FFFFFF",
      },
      fontFamily: {
        sans: ["var(--font-landing)", "system-ui", "sans-serif"],
        mono: ["ui-monospace", "monospace"],
      },
      // One step finer than usual, to go with the thin headlines.
      fontWeight: {
        medium: "450",
        semibold: "500",
        bold: "600",
      },
      transitionTimingFunction: {
        oracle: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
