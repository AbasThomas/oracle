"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, CornerDownLeft, Loader2 } from "lucide-react";

interface ChatComposerProps {
  placeholder?: string;
  suggestions?: string[];
  loading?: boolean;
  onSubmit: (text: string) => void | Promise<void>;
  onFocusChange?: (focused: boolean) => void;
  autoFocus?: boolean;
  /** "hero" = large entry writing surface, "dock" = compact contextual bar. */
  variant?: "hero" | "dock";
  /** External text injection (e.g. example prompts) — applied when nonce changes. */
  prefill?: { text: string; nonce: number } | null;
  contextHint?: string;
  className?: string;
}

export function ChatComposer({
  placeholder = "Describe a decision you're trying to make...",
  suggestions = [],
  loading = false,
  onSubmit,
  onFocusChange,
  autoFocus = false,
  variant = "hero",
  prefill = null,
  contextHint,
  className = "",
}: ChatComposerProps) {
  const [value, setValue] = useState("");
  const [focused, setFocused] = useState(false);
  const lastPrefill = useRef<number>(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const dock = variant === "dock";

  const resize = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    const max = dock ? 132 : 260;
    const min = dock ? 42 : 96;
    el.style.height = `${Math.min(Math.max(el.scrollHeight, min), max)}px`;
  };

  useEffect(() => {
    if (prefill && prefill.nonce !== lastPrefill.current) {
      lastPrefill.current = prefill.nonce;
      setValue(prefill.text);
      requestAnimationFrame(() => {
        const el = ref.current;
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
        resize();
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  const handleFocus = (next: boolean) => {
    setFocused(next);
    onFocusChange?.(next);
  };

  const submit = async (text?: string) => {
    const t = (text ?? value).trim();
    if (!t || loading) return;
    setValue("");
    requestAnimationFrame(resize);
    await onSubmit(t);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submit();
    }
  };

  const ready = value.trim().length > 0 && !loading;

  return (
    <div className={className}>
      {suggestions.length > 0 && (
        <div
          className={`flex flex-wrap gap-1.5 ${
            dock ? "mb-2 justify-start" : "mb-4 justify-center"
          }`}
        >
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void submit(s)}
              disabled={loading}
              className={`rounded-sm border border-border bg-background-2 px-2.5 py-1 text-left text-secondary transition-colors hover:border-border-strong hover:bg-surface hover:text-foreground disabled:opacity-40 ${
                dock ? "text-[11px]" : "text-xs"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <div
        className={`relative rounded-md border bg-background-2 transition-[border-color,background-color] duration-300 ${
          focused
            ? "border-white bg-[#121212]"
            : value.trim().length > 0
              ? "border-border-strong"
              : "border-border hover:border-border-strong"
        }`}
      >
        {/* Architectural corner ticks when focused in hero mode */}
        {!dock && focused && (
          <>
            <span className="pointer-events-none absolute -left-px -top-px h-2.5 w-2.5 border-l border-t border-white" />
            <span className="pointer-events-none absolute -right-px -top-px h-2.5 w-2.5 border-r border-t border-white" />
            <span className="pointer-events-none absolute -bottom-px -left-px h-2.5 w-2.5 border-b border-l border-white" />
            <span className="pointer-events-none absolute -bottom-px -right-px h-2.5 w-2.5 border-b border-r border-white" />
          </>
        )}

        <textarea
          ref={ref}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            resize();
          }}
          onKeyDown={onKeyDown}
          onFocus={() => handleFocus(true)}
          onBlur={() => handleFocus(false)}
          placeholder={placeholder}
          autoFocus={autoFocus}
          rows={dock ? 1 : 3}
          style={!dock ? { minHeight: 96 } : undefined}
          className={`w-full resize-none bg-transparent text-foreground placeholder:text-muted focus:outline-none ${
            dock
              ? "px-4 py-2.5 text-[13px] leading-relaxed"
              : "px-6 pt-5 pb-3 text-[16px] leading-relaxed tracking-[-0.01em]"
          }`}
        />

        <div
          className={`flex items-center justify-between border-t transition-colors duration-200 ${
            dock
              ? "border-transparent px-2.5 pb-2 pt-0"
              : focused
                ? "border-border/80 px-4 py-2.5"
                : "border-border/40 px-4 py-2.5"
          }`}
        >
          {!dock ? (
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                <kbd className="inline-flex items-center gap-0.5 rounded-[2px] border border-border px-1 py-0.5 text-[9px] text-secondary">
                  <CornerDownLeft className="h-2.5 w-2.5" />
                  Enter
                </kbd>
                <span>to submit</span>
              </span>
              {contextHint && (
                <span className="hidden font-mono text-[10px] uppercase tracking-[0.14em] text-secondary/80 sm:inline">
                  · {contextHint}
                </span>
              )}
              {value.length > 180 && (
                <span className="font-mono text-[10px] text-muted">
                  {value.length} chars
                </span>
              )}
            </div>
          ) : (
            <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted">
              {contextHint ?? "Context active"}
            </span>
          )}

          <button
            type="button"
            onClick={() => void submit()}
            disabled={!ready}
            aria-label="Submit"
            className={`inline-flex items-center justify-center gap-1.5 rounded-[4px] transition-all duration-150 ${
              ready
                ? "bg-white text-[#080808] hover:bg-[#E5E5E5]"
                : "border border-border bg-surface text-muted opacity-50"
            } ${dock ? "h-7 w-7" : "h-8 px-3 font-mono text-[10px] uppercase tracking-[0.16em]"}`}
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : dock ? (
              <ArrowUp className="h-3.5 w-3.5" />
            ) : (
              <>
                <span>Investigate</span>
                <ArrowUp className="h-3 w-3 rotate-90" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
