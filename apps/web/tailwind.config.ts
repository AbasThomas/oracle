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
        muted: "#666666",
        border: "#262626",
        "border-strong": "#383838",
        accent: "#FFFFFF",
        // Legacy semantic aliases mapped strictly to monochrome
        card: "#101010",
        "card-2": "#151515",
        primary: "#FFFFFF",
        success: "#F5F5F5",
        warning: "#A1A1A1",
        danger: "#D4D4D4",
        info: "#E5E5E5",
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "system-ui", "sans-serif"],
        serif: ["var(--font-instrument-serif)", "Georgia", "serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"],
      },
      transitionTimingFunction: {
        oracle: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
