import { Hanken_Grotesk } from "next/font/google";

/**
 * ORACLE's one typeface. Thin at headline sizes (200 to 300), regular for reading.
 * The weights behind Tailwind's font-medium and font-semibold are set lighter in
 * tailwind.config.ts so the whole product keeps the same fine line.
 */
export const hanken = Hanken_Grotesk({
  subsets: ["latin", "latin-ext"],
  variable: "--font-landing",
  display: "swap",
});
