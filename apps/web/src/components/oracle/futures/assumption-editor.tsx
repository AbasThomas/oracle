"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Redo2, Undo2 } from "lucide-react";
import { SIMULATION_VARIABLES, simulationInputErrors, type SimulationVariable } from "@oracle/shared";
import { api, ApiError } from "@/lib/api";
import {
  isCalculated,
  levelsFor,
  LINEAGE,
  nameFor,
  numbersOf,
  readable,
  requestId,
  showValue,
  sliderRange,
  variableSpec,
  wordsOf,
  type Future,
} from "@/lib/futures";
import type { ChatResponse, Scenario } from "@/lib/oracle";
import { PanelHead, primaryButton, quietButton } from "./future-inspector";
import styles from "./futures.module.css";

/** A change to start from: one of ORACLE's suggestions, or an assumption from the verdict. */
export interface FutureDraft {
  name?: string;
  note: string;
  variables?: Record<string, number>;
}

interface Edit {
  numbers: Record<string, number>;
  words: Record<string, string | boolean | number>;
}

const RUN_TIMEOUT_MS = 30_000;

/**
 * Change what a future assumes, then run it. Nothing on the map is touched until
 * the simulation has run, and then only by adding a branch.
 */
export function AssumptionEditor({
  future,
  analysisId,
  start,
  branchesBelow,
  onDraft,
  onCreated,
  onClose,
}: {
  future: Future;
  analysisId: string;
  start: FutureDraft | null;
  /** How many futures already grow from this one. They keep their own numbers. */
  branchesBelow: number;
  onDraft: (draft: { name: string; running: boolean; calculated: boolean } | null) => void;
  onCreated: (scenario: Scenario) => void;
  onClose: () => void;
}) {
  const s = future.scenario;
  const original = useMemo(() => Object.fromEntries(numbersOf(s)), [s]);
  const words = useMemo(() => wordsOf(s), [s]);
  const calculated = isCalculated(s);

  // Every step is kept, so any change can be taken back.
  const [steps, setSteps] = useState<Edit[]>([{ numbers: start?.variables ?? {}, words: {} }]);
  const [step, setStep] = useState(0);
  const edit = steps[step];
  const [note, setNote] = useState(start?.note ?? "");
  const [name, setName] = useState(start?.name ?? "");
  const [suggesting, setSuggesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState<Record<string, string>>({});
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const change = (next: Partial<Edit>, merge = false) => {
    const to = { ...edit, ...next };
    // Dragging one slider is one step, not two hundred.
    setSteps([...steps.slice(0, merge && step > 0 ? step : step + 1), to]);
    if (!(merge && step > 0)) setStep(step + 1);
    setRefused({});
    setError(null);
  };
  const dragging = useRef<string | null>(null);
  const setNumber = (key: string, value: number, drag = false) => {
    const numbers = { ...edit.numbers };
    if (value === original[key]) delete numbers[key];
    else numbers[key] = value;
    change({ numbers }, drag && dragging.current === key);
    dragging.current = drag ? key : null;
  };
  const setWord = (key: string, value: string | boolean, from: unknown) => {
    const next = { ...edit.words };
    if (value === from) delete next[key];
    else next[key] = value;
    change({ words: next });
  };

  const merged = { ...original, ...edit.numbers };
  const errors = {
    ...Object.fromEntries(Object.entries(simulationInputErrors(merged)).filter(([k]) => k in edit.numbers)),
    ...refused,
  };
  const numbersChanged = Object.keys(edit.numbers).length;
  const wordsChanged = Object.keys(edit.words).length;
  const changed = numbersChanged + wordsChanged > 0 || (!calculated && note.trim().length > 0);
  // Without a new number the engine would return exactly the same result.
  const sameResult = calculated && numbersChanged === 0;
  const ready = changed && !sameResult && Object.keys(errors).length === 0;
  const title = name.trim() || (changed || note.trim() ? nameFor(edit.numbers, edit.words, note) : "Your alternative");

  useEffect(() => {
    onDraft({ name: title, running, calculated });
  }, [title, running, calculated, onDraft]);
  useEffect(() => () => onDraft(null), [onDraft]);

  // The same change keeps the same id, so trying again can't make a second branch.
  const contents = JSON.stringify([edit, note, name]);
  const request = useRef({ contents: "", id: "" });

  const run = async () => {
    if (!ready || running) return;
    if (request.current.contents !== contents) request.current = { contents, id: requestId() };
    const controller = new AbortController();
    abort.current = controller;
    const timer = setTimeout(() => controller.abort("timeout"), RUN_TIMEOUT_MS);
    setRunning(true);
    setError(null);
    try {
      const made = await api.post<Scenario>(
        `/scenarios/${s.id}/branches`,
        {
          name: title.slice(0, 200),
          changedAssumptions: edit.words,
          variables: edit.numbers,
          note: note.trim() || undefined,
          requestId: request.current.id,
        },
        controller.signal
      );
      onCreated(made);
    } catch (e) {
      if (controller.signal.aborted) {
        setError(controller.signal.reason === "timeout" ? "That took too long. Nothing was lost, so you can run it again." : null);
      } else if (e instanceof ApiError && e.status === 400) {
        const body = e.body as { errors?: Record<string, string> } | null;
        setRefused(body?.errors ?? {});
        setError(e.message);
      } else {
        setError("The simulation couldn't run. Your changes are still here, so you can run it again.");
      }
      setRunning(false);
    } finally {
      clearTimeout(timer);
    }
  };

  const suggest = async () => {
    setSuggesting(true);
    setMessage(null);
    try {
      const { proposal } = await api.post<ChatResponse>(`/analyses/${analysisId}/chat`, {
        message: `Show me an alternative to this future where: ${note.trim()}. Propose which inputs would change, and to what.`,
        context: { view: "futures", scenarioId: s.id, scenarioName: s.name },
      });
      const numbers = (proposal?.variables ?? {}) as Record<string, number>;
      if (Object.keys(numbers).length > 0) {
        change({ numbers: { ...edit.numbers, ...numbers } });
        setMessage("ORACLE filled in the numbers below. Check them before you run it.");
      } else {
        setMessage("ORACLE couldn't turn that into numbers. Change the ones below yourself.");
      }
    } catch {
      setMessage("ORACLE didn't answer. You can still change the numbers yourself.");
    } finally {
      setSuggesting(false);
    }
  };

  const addable = calculated ? SIMULATION_VARIABLES.filter((v) => !(v.key in merged) && v.key !== "months") : [];
  const add = (v: SimulationVariable) => {
    const first = (x: SimulationVariable) => (x.key === "upfrontInvestment" ? (original.operatingCosts ?? 1000) : x.key === "customerAcquisitionCost" ? (original.monthlyPrice ?? 100) : (original.operatingCosts ?? 1000) / 10);
    const pair = v.pairedWith ? variableSpec(v.pairedWith) : undefined;
    change({ numbers: { ...edit.numbers, [v.key]: first(v), ...(pair ? { [pair.key]: first(pair) } : {}) } });
  };

  return (
    <>
      <PanelHead title="Change the assumptions" color={LINEAGE[future.lineage].color} note={`A new future from ${s.name}`} onClose={onClose} closeLabel="Stop editing" />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        <section className={styles.section}>
          <label htmlFor="future-note" className="text-[15px] font-semibold">
            What would you do differently?
          </label>
          <textarea
            id="future-note"
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 500))}
            rows={3}
            placeholder="We launch three months later, with half the budget"
            className={`${styles.field} mt-2 block w-full resize-none py-2.5 leading-snug placeholder:text-white/40`}
          />
          {calculated && note.trim().length > 3 && (
            <button type="button" onClick={suggest} disabled={suggesting} className={`${quietButton} mt-2`}>
              {suggesting ? "Asking ORACLE" : "Suggest the numbers"}
            </button>
          )}
          {message && (
            <p role="status" className="mt-2">
              {message}
            </p>
          )}
        </section>

        {Object.keys(merged).length > 0 && (
          <section className={styles.section}>
            <div className="flex items-center justify-between">
              <h3>{calculated ? "Numbers the simulation uses" : "Numbers"}</h3>
              <span className="-mr-2 flex">
                <button type="button" aria-label="Undo" title="Undo" disabled={step === 0} onClick={() => setStep(step - 1)} className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10 disabled:opacity-30">
                  <Undo2 aria-hidden className="h-[18px] w-[18px]" />
                </button>
                <button type="button" aria-label="Redo" title="Redo" disabled={step >= steps.length - 1} onClick={() => setStep(step + 1)} className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10 disabled:opacity-30">
                  <Redo2 aria-hidden className="h-[18px] w-[18px]" />
                </button>
              </span>
            </div>
            <div className="mt-2 space-y-6">
              {SIMULATION_VARIABLES.filter((v) => v.key in merged).map((spec) => (
                <NumberControl
                  key={spec.key}
                  spec={spec}
                  original={original[spec.key]}
                  value={merged[spec.key]}
                  error={errors[spec.key]}
                  onChange={(v, drag) => setNumber(spec.key, v, drag)}
                  onDrop={() => (dragging.current = null)}
                />
              ))}
            </div>
            {addable.length > 0 && (
              <div className="mt-5">
                <p className={styles.quiet}>Not part of this future yet</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {addable
                    .filter((v) => v.key !== "customerAcquisitionCost")
                    .map((v) => (
                      <button key={v.key} type="button" title={v.explanation} onClick={() => add(v)} className={quietButton}>
                        Add {v.label.toLowerCase()}
                      </button>
                    ))}
                </div>
              </div>
            )}
          </section>
        )}

        {words.length > 0 && (
          <section className={styles.section}>
            <h3>Assumptions in words</h3>
            {calculated && <p className={`${styles.quiet} mt-1`}>These shape the description. They don&apos;t move the numbers.</p>}
            <div className="mt-3 space-y-5">
              {words.map(([key, from]) => (
                <WordControl key={key} name={key} from={from} value={edit.words[key] ?? from} onChange={(v) => setWord(key, v, from)} />
              ))}
            </div>
          </section>
        )}

        <section className={styles.section}>
          <label htmlFor="future-name" className="text-[15px] font-semibold">
            Name
          </label>
          <input id="future-name" value={name} onChange={(e) => setName(e.target.value.slice(0, 120))} placeholder={title} className={`${styles.field} mt-2 w-full placeholder:text-white/40`} />
        </section>
      </div>

      <footer className="shrink-0 border-t border-border px-5 py-4">
        {error ? (
          <p role="alert" className="mb-3">
            {error}
          </p>
        ) : (
          <p className={`${styles.quiet} mb-3 !text-sm`} role="status">
            {running
              ? "Calculating the new future."
              : sameResult
                ? "Change at least one number to get a new result."
                : changed
                  ? `The map still shows the results for ${s.name} as it was. ${
                      branchesBelow > 0 ? `It and the ${branchesBelow === 1 ? "branch" : `${branchesBelow} branches`} below it stay as they are.` : "It stays as it is."
                    }`
                  : "Change something to create a new future."}
          </p>
        )}
        <div className="flex gap-3">
          <button type="button" onClick={run} disabled={!ready || running} className={`${primaryButton} flex-1`}>
            {running ? "Simulating" : error ? "Run it again" : calculated ? "Run simulation" : "Create this future"}
          </button>
          <button type="button" onClick={running ? () => abort.current?.abort() : onClose} className={quietButton}>
            Cancel
          </button>
        </div>
      </footer>
    </>
  );
}

function NumberControl({
  spec,
  original,
  value,
  error,
  onChange,
  onDrop,
}: {
  spec: SimulationVariable;
  original: number | undefined;
  value: number;
  error: string | undefined;
  onChange: (value: number, drag?: boolean) => void;
  onDrop: () => void;
}) {
  const percent = spec.kind === "rate";
  const shown = (v: number) => String(percent ? Number((v * 100).toFixed(3)) : v);
  const [text, setText] = useState(shown(value));
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setText(shown(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const range = useMemo(() => sliderRange(spec, original ?? value), [spec, original]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = (v: number) => `${Math.min(100, Math.max(0, ((v - range.min) / (range.max - range.min)) * 100))}%`;
  const moved = original !== value;
  const [a, b] = [original ?? value, value].sort((x, y) => x - y);
  const id = `future-${spec.key}`;

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className={moved ? "font-semibold" : ""}>
          {spec.label}
        </label>
        <span className="flex items-center gap-1.5">
          <input
            id={id}
            inputMode="decimal"
            value={text}
            aria-invalid={!!error}
            aria-describedby={`${id}-help`}
            onFocus={() => (typing.current = true)}
            onChange={(e) => {
              setText(e.target.value);
              const n = Number(e.target.value.replace(/,/g, ""));
              if (e.target.value.trim() !== "") onChange(percent ? Number((n / 100).toFixed(6)) : n);
            }}
            onBlur={() => {
              typing.current = false;
              setText(shown(value));
            }}
            className={`${styles.field} w-[124px] text-right tabular-nums`}
          />
          <span className={`${styles.quiet} w-[18px] text-[15px]`}>{percent ? "%" : spec.kind === "months" ? "mo" : ""}</span>
        </span>
      </div>
      <input
        type="range"
        aria-label={`${spec.label} slider`}
        aria-valuetext={showValue(spec.key, value)}
        min={range.min}
        max={range.max}
        step={range.step}
        value={Number.isFinite(value) ? value : range.min}
        onChange={(e) => onChange(Number(e.target.value), true)}
        onPointerUp={onDrop}
        onKeyUp={onDrop}
        className={styles.slider}
        style={{ "--from": at(a), "--to": at(b) } as CSSProperties}
      />
      <p id={`${id}-help`} className="!text-sm" role={error ? "alert" : undefined}>
        {error ? (
          <span className="text-[#F06464]">{error}</span>
        ) : moved && original !== undefined ? (
          <>
            Was {showValue(spec.key, original)}.{" "}
            <button type="button" onClick={() => onChange(original)} className="underline underline-offset-4">
              Put it back
            </button>
          </>
        ) : (
          <span className={styles.quiet}>{spec.explanation}</span>
        )}
      </p>
    </div>
  );
}

function WordControl({
  name,
  from,
  value,
  onChange,
}: {
  name: string;
  from: string | boolean | number;
  value: string | boolean | number;
  onChange: (value: string | boolean) => void;
}) {
  const levels = levelsFor(from);
  const label = readable(name);
  const options: [string, string | boolean][] | null =
    typeof from === "boolean" ? [["Yes", true], ["No", false]] : levels ? levels.map((l) => [l[0].toUpperCase() + l.slice(1), l]) : null;
  return (
    <fieldset>
      <legend className={value !== from ? "font-semibold" : ""}>{label}</legend>
      {options ? (
        <div className="mt-2 flex border border-border-strong" style={{ borderRadius: 6 }}>
          {options.map(([text, v]) => {
            const on = typeof value === "string" && typeof v === "string" ? value.toLowerCase() === v : value === v;
            return (
              <button
                key={text}
                type="button"
                aria-pressed={on}
                // Keep the original's own spelling, so going back counts as unchanged.
                onClick={() => onChange(typeof from === "string" && typeof v === "string" && from.toLowerCase() === v ? from : v)}
                className={`min-h-[44px] flex-1 px-3 text-[15px] transition-colors ${on ? "bg-white text-black" : "hover:bg-white/10"}`}
              >
                {text}
              </button>
            );
          })}
        </div>
      ) : (
        <input aria-label={label} value={String(value)} onChange={(e) => onChange(e.target.value.slice(0, 300))} className={`${styles.field} mt-2 w-full`} />
      )}
      {value !== from && <p className={`${styles.quiet} mt-1 !text-sm`}>Was {typeof from === "boolean" ? (from ? "yes" : "no") : String(from)}.</p>}
    </fieldset>
  );
}
