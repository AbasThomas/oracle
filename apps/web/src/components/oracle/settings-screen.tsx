"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { TopBar } from "@/components/oracle/top-bar";
import { api, ApiError } from "@/lib/api";
import { useAuth, type AuthUser } from "@/lib/auth";
import { signInFrom } from "@/lib/pending-decision";
import { setSound, soundWanted } from "@/lib/sound";
import { prefersListening, setPrefersListening } from "@/lib/voice-session";

type Editing = "name" | "password" | "delete" | null;

const UNREACHABLE = "ORACLE can't be reached right now. Try again in a moment.";

export function SettingsScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const { user, loading, logout, setUser } = useAuth();
  const [sound, chooseSound] = useState(false);
  const [listening, setListening] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const [said, setSaid] = useState("");
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    setListening(prefersListening());
    chooseSound(soundWanted());
  }, []);

  const edit = (what: Editing) => {
    setSaid("");
    setEditing(what);
  };
  const done = (message: string) => {
    setEditing(null);
    setSaid(message);
  };
  const signOut = async () => {
    setLeaving(true);
    await logout();
    // The next person on this computer must not see these.
    client.clear();
    router.push("/");
  };

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <TopBar />
      <main className="w-full max-w-[860px] flex-1 px-5 pb-20 pt-8 lg:px-11 lg:pt-12">
        <h1 className="page-title">Settings</h1>

        <Group title="Voice">
          <Switch
            label="Voice on the front page"
            hint="ORACLE's greeting and the Judge's ruling."
            on={sound}
            onChange={(on) => {
              setSound(on);
              chooseSound(on);
            }}
          />
          <Switch
            label="Play investigations out loud"
            hint="Starts by itself when specialists have something to say. The voices are a large download the first time."
            on={listening}
            onChange={(on) => {
              setPrefersListening(on);
              setListening(on);
            }}
          />
        </Group>

        <Group title="Account">
          {loading ? (
            <div role="status" aria-label="Loading your account">
              {[1, 2, 3].map((n) => (
                <div key={n} aria-hidden className="flex min-h-[64px] items-center justify-between border-t border-border">
                  <span className="ghost h-5 w-24" />
                  <span className="ghost h-5 w-40" />
                </div>
              ))}
            </div>
          ) : !user ? (
            <Row label="You're not signed in.">
              <Link href={signInFrom("/app/settings")} className="link">
                Sign in
              </Link>
            </Row>
          ) : (
            <>
              {editing === "name" ? (
                <NameForm user={user} onCancel={() => edit(null)} onSaved={(next) => (setUser(next), done("Your name is saved."))} />
              ) : (
                <Row label="Name" action={{ label: "Change", about: "your name", onClick: () => edit("name") }}>
                  {user.name}
                </Row>
              )}
              <Row label="Email">{user.email}</Row>
              {editing === "password" ? (
                <PasswordForm onCancel={() => edit(null)} onSaved={() => done("Your password is changed. Every other device has been signed out.")} />
              ) : (
                <Row label="Password" action={{ label: "Change", about: "your password", onClick: () => edit("password") }}>
                  <span aria-label="Hidden">••••••••</span>
                </Row>
              )}
              <Row label="Member since">
                {new Date(user.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
              </Row>
              <p role="status" className={said ? "border-t border-border pt-4 text-base" : ""}>
                {said}
              </p>
              <button type="button" onClick={() => void signOut()} disabled={leaving} className="btn btn-secondary mt-8">
                {leaving ? "Signing out" : "Sign out"}
              </button>
            </>
          )}
        </Group>

        {user && (
          <Group title="Delete account">
            {editing === "delete" ? (
              <DeleteForm
                onCancel={() => edit(null)}
                onDeleted={() => {
                  client.clear();
                  setUser(null);
                  router.push("/");
                }}
              />
            ) : (
              <div className="border-t border-border pt-4">
                <p className="max-w-[60ch] text-base leading-relaxed text-secondary">
                  Removes your account and every decision, verdict and future in it. This can&apos;t be undone.
                </p>
                <button type="button" onClick={() => edit("delete")} className="btn btn-secondary mt-6">
                  Delete my account
                </button>
              </div>
            )}
          </Group>
        )}
      </main>
    </div>
  );
}

/* ── Forms ─────────────────────────────────────────────────────────────── */

/** Runs a save, and turns what went wrong into something a person can act on. */
function useSave(explain: (e: ApiError) => string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      const known = e instanceof ApiError && !e.unreachable;
      setError(!known ? UNREACHABLE : e.status === 429 ? "Too many attempts. Wait a few minutes, then try again." : explain(e));
      setBusy(false);
    }
  };
  return { busy, error, setError, save };
}

function NameForm({ user, onSaved, onCancel }: { user: AuthUser; onSaved: (u: AuthUser) => void; onCancel: () => void }) {
  const [name, setName] = useState(user.name);
  const { busy, error, setError, save } = useSave(() => "That name couldn't be saved. Try another.");
  return (
    <Form
      busy={busy}
      error={error}
      action="Save name"
      doing="Saving"
      onCancel={onCancel}
      onSubmit={() => {
        if (!name.trim()) return setError("Enter your name.");
        void save(async () => onSaved(await api.patch<AuthUser>("/users/me", { name: name.trim() })));
      }}
    >
      <Input label="Name" value={name} onChange={setName} autoComplete="name" maxLength={120} autoFocus />
    </Form>
  );
}

function PasswordForm({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const { busy, error, setError, save } = useSave((e) => (e.status === 403 ? "That isn't your current password." : "Use between 8 and 128 characters."));
  return (
    <Form
      busy={busy}
      error={error}
      action="Change password"
      doing="Changing"
      onCancel={onCancel}
      onSubmit={() => {
        if (!current) return setError("Enter your current password.");
        if (next.length < 8) return setError("Your new password needs at least 8 characters.");
        void save(async () => {
          await api.post("/users/me/password", { currentPassword: current, newPassword: next });
          onSaved();
        });
      }}
    >
      <Input label="Current password" type="password" value={current} onChange={setCurrent} autoComplete="current-password" maxLength={128} autoFocus />
      <Input label="New password" type="password" value={next} onChange={setNext} autoComplete="new-password" maxLength={128} hint="At least 8 characters." />
    </Form>
  );
}

function DeleteForm({ onDeleted, onCancel }: { onDeleted: () => void; onCancel: () => void }) {
  const [password, setPassword] = useState("");
  const { busy, error, setError, save } = useSave((e) => (e.status === 403 ? "That isn't your password." : "Your account couldn't be deleted. Try again."));
  return (
    <Form
      busy={busy}
      error={error}
      action="Delete everything"
      doing="Deleting"
      cancel="Keep my account"
      onCancel={onCancel}
      onSubmit={() => {
        if (!password) return setError("Enter your password to confirm.");
        void save(async () => {
          await api.delete("/users/me", { password });
          onDeleted();
        });
      }}
    >
      <p className="text-base text-secondary">This deletes everything at once and can&apos;t be undone. Enter your password to confirm it&apos;s you.</p>
      <Input label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" maxLength={128} autoFocus />
    </Form>
  );
}

function Form({
  children,
  busy,
  error,
  action,
  doing,
  cancel = "Cancel",
  onSubmit,
  onCancel,
}: {
  children: ReactNode;
  busy: boolean;
  error: string | null;
  action: string;
  doing: string;
  cancel?: string;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  return (
    <form
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (!busy) onSubmit();
      }}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
      className="border-t border-border py-6"
    >
      <div className="max-w-[440px] space-y-6">{children}</div>
      <p role="alert" className={error ? "mt-4 text-base" : ""}>
        {error}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className="btn btn-primary">
          {busy ? doing : action}
        </button>
        <button type="button" onClick={onCancel} className="btn btn-secondary">
          {cancel}
        </button>
      </div>
    </form>
  );
}

function Input({
  label,
  hint,
  value,
  onChange,
  ...input
}: { label: string; hint?: string; value: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-[15px] text-secondary">
        {label}
      </label>
      <input {...input} id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-describedby={hint ? `${id}-hint` : undefined} className="field-line" />
      {hint && (
        <p id={`${id}-hint`} className="mt-2 text-[15px] text-secondary">
          {hint}
        </p>
      )}
    </div>
  );
}

/* ── Layout ────────────────────────────────────────────────────────────── */

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-16">
      <h2 className="mb-4 text-2xl font-light tracking-[-0.02em]">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, action, children }: { label: string; action?: { label: string; about: string; onClick: () => void }; children?: ReactNode }) {
  return (
    <div className="grid min-h-[64px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 border-t border-border py-3 text-lg sm:grid-cols-[180px_minmax(0,1fr)_auto]">
      <span className="col-span-2 text-[15px] text-secondary sm:col-span-1 sm:text-lg">{label}</span>
      <span className="min-w-0 break-words">{children}</span>
      {action && (
        <button type="button" onClick={action.onClick} aria-label={`${action.label} ${action.about}`} className="link min-h-[44px] text-base">
          {action.label}
        </button>
      )}
    </div>
  );
}

function Switch({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center justify-between gap-8 border-t border-border py-4 text-left">
      <span>
        <span className="block text-lg">{label}</span>
        <span className="mt-1 block text-[15px] text-secondary">{hint}</span>
      </span>
      <span aria-hidden className={`relative h-8 w-14 shrink-0 rounded-full border transition-colors duration-200 ${on ? "border-white bg-white" : "border-white/50"}`}>
        <span className={`absolute left-1 top-1/2 h-[22px] w-[22px] -translate-y-1/2 rounded-full transition-[transform,background-color] duration-200 ${on ? "translate-x-6 bg-black" : "bg-white"}`} />
      </span>
    </button>
  );
}
