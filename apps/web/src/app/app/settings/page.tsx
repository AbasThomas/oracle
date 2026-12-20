"use client";

import { TopBar } from "@/components/oracle/top-bar";

export default function SettingsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <TopBar statusLabel="SETTINGS" />
      <main className="mx-auto w-full max-w-2xl px-6 py-12">
        <div className="oracle-meta mb-2">ORACLE / CONFIGURATION</div>
        <h1 className="font-serif text-4xl text-white">Settings</h1>
        <div className="mt-8 border border-border bg-background-2 p-6 text-sm leading-relaxed text-secondary">
          Account and analysis preferences will be configurable here in a later phase.
        </div>
      </main>
    </div>
  );
}
