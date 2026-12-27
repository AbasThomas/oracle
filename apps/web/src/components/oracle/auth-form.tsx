"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FocusEvent, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { LoginSchema, RegisterSchema, type RegisterInput } from "@oracle/contracts";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { pageAfterSignIn, PENDING_DECISION_KEY } from "@/lib/pending-decision";
import { useAuthShell } from "./auth-shell";
import styles from "./auth.module.css";

const COPY = {
  login: {
    title: "Sign in",
    submit: "Sign in",
    busy: "Signing you in",
    other: { text: "New here?", link: "Create an account", href: "/register" },
  },
  register: {
    title: "Create your account",
    submit: "Create account",
    busy: "Creating your account",
    other: { text: "Already have an account?", link: "Sign in", href: "/login" },
  },
} as const;

const MIN_PASSWORD = 8;
type FieldName = "name" | "email" | "password";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const copy = COPY[mode];
  const joining = mode === "register";
  const router = useRouter();
  const { user, login, register: createAccount } = useAuth();
  const { email, setEmail, report } = useAuthShell();
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  // Swapping between sign in and sign up keeps the page to return to.
  const [search, setSearch] = useState("");

  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({
    resolver: zodResolver(joining ? RegisterSchema : LoginSchema) as unknown as Resolver<RegisterInput>,
    defaultValues: { name: "", email, password: "" },
  });

  // ── What the agents get to know ──
  const [field, setField] = useState<FieldName | null>(null);
  const values = watch();
  const nameSoFar = values.name?.trim() ?? "";
  const length = values.password?.length ?? 0;
  const done = [nameSoFar !== "", /^\S+@\S+\.\S+$/.test(values.email ?? ""), length >= MIN_PASSWORD].filter(Boolean).length;
  const typed = field ? (values[field]?.length ?? 0) : 0;
  useEffect(() => {
    // Only the length of a password is ever passed on.
    report({ field, typed, done, showing: showPassword, name: joining ? nameSoFar.split(/\s+/)[0].slice(0, 18) : "" });
  }, [report, field, typed, done, showPassword, joining, nameSoFar]);
  useEffect(() => () => report({ field: null, status: "idle", showing: false }), [report]);
  const track = (e: FocusEvent, leaving = false) => {
    const target = leaving ? e.relatedTarget : e.target;
    const box = target instanceof Element ? target.closest<HTMLElement>("[data-field]") : null;
    setField((box?.dataset.field as FieldName | undefined) ?? null);
  };

  useEffect(() => {
    setPending(sessionStorage.getItem(PENDING_DECISION_KEY));
    setSearch(window.location.search);
  }, []);

  // Covers both a successful submit and arriving here already signed in.
  useEffect(() => {
    if (!user) return;
    report({ status: "in" });
    router.replace(pageAfterSignIn(window.location.search));
  }, [user, router, report]);

  const onSubmit = async (data: RegisterInput) => {
    report({ status: "busy" });
    try {
      if (joining) await createAccount(data.name, data.email, data.password);
      else await login(data.email, data.password);
    } catch (e) {
      report({ status: "wrong" });
      const status = e instanceof ApiError ? e.status : 0;
      if (joining && status === 409) {
        setError("email", { type: "taken" });
        setFocus("email");
      } else if (!joining && status === 401) {
        setError("root", { message: "That email and password don't match. Check both and try again." });
        setFocus("password");
      } else if (status === 429) {
        setError("root", { message: "Too many attempts. Wait a few minutes, then try again." });
      } else {
        setError("root", { message: "ORACLE can't be reached right now. Check your connection and try again." });
      }
    }
  };

  const working = isSubmitting || !!user;
  const missing = MIN_PASSWORD - length;
  const passwordHint = length === 0 ? `At least ${MIN_PASSWORD} characters.` : missing > 0 ? `${missing} more ${missing === 1 ? "character" : "characters"}.` : "Long enough.";

  return (
    <div className={styles.form}>
      <h1>{copy.title}</h1>
      {pending && (
        <p className={styles.saved}>
          Your decision is saved. {joining ? "Create an account" : "Sign in"} to start on it:
          <span>{pending}</span>
        </p>
      )}

      <form onSubmit={handleSubmit(onSubmit, () => report({ status: "idle" }))} noValidate onInput={() => report({ status: "idle" })} onFocus={track} onBlur={(e) => track(e, true)}>
        <div className={styles.fields}>
        {joining && (
          <Field
            id="name"
            label="Name"
            autoComplete="name"
            maxLength={120}
            error={errors.name && "Enter your name."}
            {...register("name")}
          />
        )}
        <Field
          id="email"
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          error={
            errors.email &&
            (errors.email.type === "taken" ? (
              <>
                This email already has an account.{" "}
                <Link href={`/login${search}`} className={styles.link}>
                  Sign in instead
                </Link>
              </>
            ) : (
              "Enter a full email address, like ada@example.com."
            ))
          }
          {...register("email", { onChange: (e) => setEmail(e.target.value) })}
        />
        <Field
          id="password"
          label="Password"
          type={showPassword ? "text" : "password"}
          autoComplete={joining ? "new-password" : "current-password"}
          autoCapitalize="none"
          spellCheck={false}
          maxLength={joining ? 128 : undefined}
          hint={joining ? passwordHint : undefined}
          error={errors.password && !(joining && length >= MIN_PASSWORD) && (joining ? passwordHint : "Enter your password.")}
          action={
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className={styles.show}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          }
          {...register("password")}
        />

        </div>

        <p role="alert" className={errors.root ? styles.problem : undefined}>
          {errors.root?.message}
        </p>
        <button type="submit" disabled={working} className={styles.submit}>
          {working ? copy.busy : copy.submit}
        </button>
      </form>

      <p className={styles.other}>
        {copy.other.text}{" "}
        <Link href={`${copy.other.href}${search}`} className={styles.link}>
          {copy.other.link}
        </Link>
      </p>
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  action,
  ref,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  label: string;
  hint?: string;
  error?: ReactNode;
  action?: ReactNode;
  ref?: Ref<HTMLInputElement>;
}) {
  const note = error || hint;
  return (
    <div className={styles.field} data-field={id} data-error={error ? "" : undefined}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.box}>
        <input
          ref={ref}
          id={id}
          aria-invalid={!!error}
          aria-describedby={note ? `${id}-note` : undefined}
          style={action ? { paddingRight: 64 } : undefined}
          {...input}
        />
        {action}
      </div>
      {note && (
        <p id={`${id}-note`} className={styles.note}>
          {note}
        </p>
      )}
    </div>
  );
}
