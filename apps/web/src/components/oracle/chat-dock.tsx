"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowUp, X } from "lucide-react";
import { api } from "@/lib/api";
import { agentLabel } from "@/lib/narration";
import type { ChatProposal, ChatResponse } from "@/lib/oracle";
import { LiveOrb } from "./live-orb";
import { Modal } from "./modal";

interface ChatDockProps {
  analysisId: string;
  open: boolean;
  onClose: () => void;
  context?: { view?: string; agentType?: string; scenarioId?: string; scenarioName?: string; compareIds?: string[] };
  placeholder?: string;
  /** Starts the message for the person, who can still change it. */
  draft?: string | null;
  /** Opens a suggested change so it can be checked and run. */
  onProposal?: (proposal: ChatProposal) => void;
}

interface Turn {
  role: "user" | "oracle";
  text: string;
  proposal?: ChatProposal | null;
}

const ABOUT: Record<string, string> = {
  investigate: "Looking at the investigation",
  findings: "Looking at the findings",
  debate: "Looking at the debate",
  verdict: "Looking at the verdict",
  futures: "Looking at the futures",
};

const saveKey = (id: string) => `oracle_chat_${id}`;

/** A conversation about this decision. It stays put until the tab is closed. */
export function ChatDock({ analysisId, open, onClose, context, placeholder, draft, onProposal }: ChatDockProps) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      setTurns(JSON.parse(sessionStorage.getItem(saveKey(analysisId)) ?? "[]") as Turn[]);
    } catch {
      setTurns([]);
    }
  }, [analysisId]);
  const keep = (next: Turn[]) => {
    setTurns(next);
    try {
      sessionStorage.setItem(saveKey(analysisId), JSON.stringify(next.slice(-40)));
    } catch {
      // Private windows can refuse storage. The conversation still works.
    }
  };

  useEffect(() => {
    if (!open) return;
    if (draft) setInput(draft);
    field.current?.focus();
  }, [open, draft]);

  // Grow with the message, up to a point.
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(160, Math.max(48, el.scrollHeight))}px`;
  }, [input, open]);

  const ask = useMutation({
    mutationFn: (message: string) => api.post<ChatResponse>(`/analyses/${analysisId}/chat`, { message, context }),
    onSuccess: (res, message) => {
      keep([...turns, { role: "user", text: message }, { role: "oracle", text: res.answer, proposal: res.proposal }]);
      setSuggestions(res.suggestions ?? []);
    },
    // Nothing typed is ever lost: a question that didn't send goes back in the box.
    onError: (_, message) => setInput((now) => now || message),
  });

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [turns, ask.isPending, open]);

  const send = (text: string) => {
    const message = text.trim();
    if (!message || ask.isPending) return;
    setInput("");
    ask.mutate(message);
  };

  const about = context?.scenarioName
    ? `Looking at “${context.scenarioName}”`
    : context?.agentType
      ? `Looking at the ${agentLabel(context.agentType)}'s work`
      : (ABOUT[context?.view ?? ""] ?? "About this decision");
  const waiting = ask.isPending ? ask.variables : null;

  return (
    <Modal side open={open} onClose={onClose} label="Ask ORACLE">
      <header className="flex h-[72px] shrink-0 items-center gap-4 border-b border-border px-5 lg:px-6">
        {open && <LiveOrb agent="ORACLE" state={ask.isPending ? "thinking" : "idle"} speaking={false} size={40} />}
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-medium leading-tight">Ask ORACLE</h2>
          <p className="truncate text-sm text-secondary">{about}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary transition-colors hover:text-foreground">
          <X className="h-5 w-5" />
        </button>
      </header>

      <div ref={log} role="log" aria-label="Conversation" className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-6 lg:px-6">
        {turns.length === 0 && !waiting && (
          <p className="text-base leading-relaxed text-secondary">
            Ask about any finding, push back on the verdict, or wonder out loud what would happen if something changed.
          </p>
        )}
        {turns.map((t, i) =>
          t.role === "user" ? (
            <Asked key={i}>{t.text}</Asked>
          ) : (
            <div key={i}>
              <p className="whitespace-pre-line text-base leading-relaxed">{t.text}</p>
              {t.proposal && onProposal && (
                <div className="mt-4 border-l border-border-strong pl-4">
                  <p className="font-medium">{t.proposal.name}</p>
                  <p className="mt-1 text-secondary">{t.proposal.change}</p>
                  <button type="button" onClick={() => onProposal({ ...t.proposal! })} className="btn btn-primary btn-sm mt-3">
                    Set this up to run
                  </button>
                </div>
              )}
            </div>
          )
        )}
        {waiting && (
          <>
            <Asked>{waiting}</Asked>
            <p role="status" className="text-base text-secondary">
              ORACLE is thinking about it
            </p>
          </>
        )}
      </div>

      <div className="shrink-0 border-t border-border px-5 pb-5 pt-4 lg:px-6">
        {suggestions.length > 0 && !waiting && (
          <ul className="mb-3">
            {suggestions.map((s) => (
              <li key={s}>
                <button type="button" onClick={() => send(s)} className="min-h-[44px] w-full py-2 text-left text-[15px] text-secondary transition-colors hover:text-foreground">
                  {s}
                </button>
              </li>
            ))}
          </ul>
        )}
        <p role="alert" className={ask.isError ? "mb-3 text-[15px]" : ""}>
          {ask.isError ? "That didn't send. Your question is still below." : ""}
        </p>
        <form
          className="flex items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <textarea
            ref={field}
            value={input}
            rows={1}
            maxLength={1800}
            aria-label="Your question"
            placeholder={placeholder ?? "Ask a follow-up…"}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(input);
              }
            }}
            className="field-line resize-none !text-base leading-6 [padding-block:11px]"
          />
          <button type="submit" aria-label="Send" disabled={!input.trim() || ask.isPending} className="btn-primary flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-colors">
            <ArrowUp className="h-5 w-5" />
          </button>
        </form>
      </div>
    </Modal>
  );
}

function Asked({ children }: { children: React.ReactNode }) {
  return <p className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-md bg-surface-hover px-4 py-3 text-base leading-relaxed">{children}</p>;
}
