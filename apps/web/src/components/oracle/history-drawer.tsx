"use client";

import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "motion/react";
import { api } from "@/lib/api";
import { ORACLE_EASE } from "./motion-primitives";
import { X, ArrowUpRight } from "lucide-react";
import { timeAgo } from "@/lib/oracle";

interface AnalysisListItem {
  id: string;
  status: string;
  currentStage: string | null;
  createdAt: string;
  decision: { id: string; title: string } | null;
}

interface AnalysisListResponse {
  items: AnalysisListItem[];
  total: number;
}

const STATUS_COLORS: Record<string, string> = {
  COMPLETED: "text-white/70",
  FAILED: "text-white/30",
  RUNNING: "text-white/50",
};

export function HistoryDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { data, isLoading } = useQuery({
    queryKey: ["analyses", "history"],
    queryFn: () => api.get<AnalysisListResponse>("/analyses?pageSize=50"),
    enabled: open,
  });

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-label="Investigation history"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 bg-black/60"
            onClick={onClose}
          />

          {/* Panel */}
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.28, ease: ORACLE_EASE }}
            className="absolute right-0 top-0 flex h-full w-full max-w-[340px] flex-col border-l border-white/[0.07] bg-[#080808]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/40">
                History
              </span>
              <button
                onClick={onClose}
                aria-label="Close"
                className="rounded-md p-1 text-white/30 transition-colors hover:text-white/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto">
              {isLoading && (
                <p className="px-5 py-6 font-mono text-[10px] uppercase tracking-[0.16em] text-white/25">
                  Loading…
                </p>
              )}

              {!isLoading && (data?.items.length ?? 0) === 0 && (
                <p className="px-5 py-6 font-mono text-[10px] uppercase tracking-[0.16em] text-white/25">
                  No investigations yet.
                </p>
              )}

              {data?.items.map((a) => (
                <button
                  key={a.id}
                  onClick={() => {
                    onClose();
                    router.push(`/app/analysis/${a.id}`);
                  }}
                  className="group flex w-full items-start justify-between gap-3 border-b border-white/[0.05] px-5 py-4 text-left transition-colors hover:bg-white/[0.03]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] leading-snug text-white/80 group-hover:text-white">
                      {a.decision?.title ?? "Untitled decision"}
                    </p>
                    <div className="mt-1.5 flex items-center gap-3">
                      <span
                        className={`font-mono text-[10px] uppercase tracking-[0.12em] ${
                          STATUS_COLORS[a.status] ?? "text-white/35"
                        }`}
                      >
                        {a.status.toLowerCase()}
                      </span>
                      <span className="font-mono text-[10px] text-white/20">
                        {timeAgo(a.createdAt)}
                      </span>
                    </div>
                  </div>
                  <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/20 transition-colors group-hover:text-white/60" />
                </button>
              ))}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
