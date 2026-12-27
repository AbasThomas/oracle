import type { Metadata } from "next";
import { notFound } from "next/navigation";
import OrbLab from "@/components/orb-lab/lab";

export const metadata: Metadata = { title: "Orb lab", robots: { index: false } };

/** A workbench for the orbs. Not part of the product, so it only exists in development. */
export default function OrbLabPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <OrbLab />;
}
