"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { LoginSchema, RegisterSchema, type RegisterInput } from "@oracle/contracts";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { pageAfterSignIn, PENDING_DECISION_KEY } from "@/lib/pending-decision";
import { useAuthShell } from "./auth-shell";
import styles from "./entry-screen.module.css";

const COPY = {
  login: {
    title: "Welcome back.",
    intro: "Sign in to pick up your investigations.",
    submit: "Sign in",
    busy: "Signing in",
    other: { text: "New to ORACLE?", link: "Create an account", href: "/register" },
  },
  register: {
    title: "Create your account.",
    intro: "Six specialists are ready for your first decision.",
    submit: "Create account",
    busy: "Creating your account",
    other: { text: "Already have an account?", link: "Sign in", href: "/login" },
  },
} as const;

const textLink = "link text-foreground";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const copy = COPY[mode];
  const joining = mode === "register";
  const router = useRouter();
  const { user, login, register: createAccount } = useAuth();
  const { email, setEmail, setBusy } = useAuthShell();
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  // Swapping between sign in and sign up keeps the page to return to.
  const [search, setSearch] = useState("");

  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({
    resolver: zodResolver(joining ? RegisterSchema : LoginSchema) as unknown as Resolver<RegisterInput>,
    defaultValues: { name: "", email, password: "" },
  });

  useEffect(() => {
    setPending(sessionStorage.getItem(PENDING_DECISION_KEY));
    setSearch(window.location.search);
  }, []);

  // Covers both a successful submit and arriving here already signed in.
  useEffect(() => {
    if (user) router.replace(pageAfterSignIn(window.location.search));
  }, [user, router]);

  const onSubmit = async (data: RegisterInput) => {
    setBusy(true);
    try {
      if (joining) await createAccount(data.name, data.email, data.password);
      else await login(data.email, data.password);
    } catch (e) {
      setBusy(false);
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

  return (
    <div className="mx-auto w-full max-w-[480px] lg:mx-0">
      <h1 className={`${styles.question} text-[clamp(1.9rem,min(8vw,6.4svh),2.9rem)]`}>
        {copy.title}
      </h1>
      {pending ? (
        <p className="mt-4 text-base leading-relaxed text-secondary">
          Your decision is saved. {joining ? "Create an account" : "Sign in"} to start on it:
          <span className="mt-1 line-clamp-2 text-white">{pending}</span>
        </p>
      ) : (
        <p className="mt-4 text-base leading-relaxed text-secondary lg:text-lg">{copy.intro}</p>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 space-y-6 lg:mt-10">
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
                <Link href={`/login${search}`} className={textLink}>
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
          hint={joining ? "At least 8 characters." : undefined}
          error={errors.password && (joining ? "Use at least 8 characters." : "Enter your password.")}
          action={
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute bottom-0 right-0 h-12 pl-4 text-[15px] text-secondary transition-colors hover:text-foreground"
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          }
          {...register("password")}
        />

        <div className="pt-2">
          <p role="alert" className={errors.root ? "mb-5 text-base leading-snug text-white" : ""}>
            {errors.root?.message}
          </p>
          <button
            type="submit"
            disabled={working}
            className="btn btn-primary w-full disabled:cursor-progress"
          >
            {working && <Loader2 className="h-4 w-4 animate-spin" />}
            {working ? copy.busy : copy.submit}
          </button>
        </div>
      </form>

      <p className="mt-7 text-base text-secondary">
        {copy.other.text}{" "}
        <Link href={`${copy.other.href}${search}`} className={textLink}>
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
    <div>
      <label htmlFor={id} className="block text-[15px] text-secondary">
        {label}
      </label>
      <div className="relative">
        <input
          ref={ref}
          id={id}
          aria-invalid={!!error}
          aria-describedby={note ? `${id}-note` : undefined}
          className={`${styles.input} h-12 w-full text-lg ${action ? "pr-16" : ""}`}
          {...input}
        />
        {action}
      </div>
      {note && (
        <p id={`${id}-note`} className={`mt-2 text-[15px] leading-snug ${error ? "text-white" : "text-secondary"}`}>
          {note}
        </p>
      )}
    </div>
  );
}
