import type { Metadata } from "next";
import { EntryScreen } from "@/components/oracle/entry-screen";

export const metadata: Metadata = { title: "New decision" };

export default function AppIndexPage() {
  return <EntryScreen />;
}
