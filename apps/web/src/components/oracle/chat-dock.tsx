"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { motion, AnimatePresence } from "motion/react";
import { api } from "@/lib/api";
import { ORACLE_EASE } from "./motion-primitives";
import type { ChatResponse } from "@/lib/oracle";
import { ArrowUp, Loader2, X } from "lucide-react";

interface ChatDockProps {
  analysisId: string;
  open: boolean;
  onClose: () => void;
  context?: { view?: string; agentType?: string; scenarioId?: string; scenarioName?: string };
  placeholder?: string;
}

interface Turn {
  role: "user" | "oracle";
  text: string;
  suggestions?: string[];
}

/**
 * Clean, on-demand contextual chat drawer.
 * Stays out of the way until opened, keeping the investigation canvas uncluttered.
 */
export function ChatDock({ analysisId, open, onClose, context, placeholder }: ChatDockProps) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const mutation = useMutation({
    mutationFn: (message: string) =>
      api.post<ChatResponse>(`/analyses/${analysisId}/chat`, { message, context }),
    onSuccess: (res) => {
      setTurns((t) => [...t, { role: "oracle", text: res.answer, suggestions: res.suggestions }]);
      setSuggestions(res.suggestions ?? []);
    },
    onError: () => {
      setTurns((t) => [
        ...t,
        { role: "oracle", text: "Unable to respond right now. Please try again." },
      ]);
    },
  });

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, mutation.isPending]);

  const submit = async (text?: string) => {
    const t = (text ?? input).trim();
    if (!t || mutation.isPending) return;
    setInput("");
    setTurns((prev) => [...prev, { role: "user", text: t }]);
    setSuggestions([]);
    await mutation.mutateAsync(t);
  };

  const contextLabel = context?.agentType
    ? `Focused on ${context.agentType.replace(/_/g, " ").toLowerCase()}`
    : context?.view
      ? `Viewing ${context.view}`
      : "Investigation context";

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Ask ORACLE">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.3, ease: ORACLE_EASE }}
            className="relative z-10 flex h-full w-full max-w-md flex-col bg-[#080808] border-l border-white/10"
          >
            <div className="flex items-center justify-between px-6 py-5 border-b border-white/[0.06]">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.png" alt="ORACLE" className="h-9 w-9 rounded-xl object-contain" />
                <div>
                  <div className="text-[13px] font-medium text-white">Ask ORACLE</div>
                  <div className="text-[11px] text-white/45 capitalize">{contextLabel}</div>
                </div>
              </div>
              <button
                onClick={onClose}
                className="rounded-full p-2 text-white/50 transition hover:bg-white/10 hover:text-white"
                aria-label="Close chat"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {turns.length === 0 && (
                <div className="py-10 text-center">
                  <p className="text-sm text-white/60">
                    Ask about any finding, challenge the verdict, or explore assumptions.
                  </p>
                </div>
              )}

              {turns.map((t, i) => (
                <div
                  key={i}
                  className={`flex ${t.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-[13px] leading-relaxed ${
                      t.role === "user"
                        ? "bg-white text-black"
                        : "bg-[#121212] text-white/90"
                    }`}
                  >
                    {t.text}
                  </div>
                </div>
              ))}

              {mutation.isPending && (
                <div className="flex items-center gap-2 text-xs text-white/50">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Thinking…
                </div>
              )}
            </div>

            <div className="border-t border-white/[0.06] p-4">
              {suggestions.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      onClick={() => void submit(s)}
                      className="rounded-full bg-[#141414] px-3 py-1.5 text-[11px] text-white/75 transition hover:bg-[#1E1E1E] hover:text-white"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex items-end gap-2 rounded-2xl bg-[#111111] px-4 py-2.5">
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void submit();
                    }
                  }}
                  placeholder={placeholder ?? "Ask a follow-up…"}
                  rows={1}
                  className="max-h-32 flex-1 resize-none bg-transparent py-1 text-[13px] text-white placeholder:text-white/35 focus:outline-none"
                />
                <button
                  onClick={() => void submit()}
                  disabled={!input.trim() || mutation.isPending}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-black transition hover:opacity-90 disabled:opacity-30"
                  aria-label="Send"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
