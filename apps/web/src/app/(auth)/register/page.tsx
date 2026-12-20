"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { RegisterSchema, type RegisterInput } from "@oracle/contracts";
import { useAuth } from "@/lib/auth";
import { Button, Input, Label } from "@/components/ui";
import { AmbientBackground } from "@/components/oracle/ambient-background";

export default function RegisterPage() {
  const { register: registerUser } = useAuth();
  const router = useRouter();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<RegisterInput>({ resolver: zodResolver(RegisterSchema) });

  const onSubmit = async (data: RegisterInput) => {
    try {
      await registerUser(data.name, data.email, data.password);
      router.push("/");
    } catch (e) {
      setError("root", { message: e instanceof Error ? e.message : "Registration failed" });
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-6">
      <AmbientBackground dim />
      <div className="relative z-10 w-full max-w-sm border border-border bg-[#0C0C0C] p-7">
        <Link
          href="/"
          className="mb-8 inline-flex items-center gap-2 font-mono text-[11px] font-medium tracking-[0.26em] text-white"
        >
          <span className="inline-block h-2 w-2 rotate-45 border border-white/80" />
          ORACLE
        </Link>
        <h1 className="font-serif text-3xl text-white">Create account</h1>
        <p className="mt-1 text-xs text-secondary">
          Start exploring decision futures with ORACLE.
        </p>
        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <div>
            <Label htmlFor="name">Name</Label>
            <Input id="name" autoComplete="name" {...register("name")} />
            {errors.name && (
              <p className="mt-1 font-mono text-[10px] text-foreground">{errors.name.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" {...register("email")} />
            {errors.email && (
              <p className="mt-1 font-mono text-[10px] text-foreground">{errors.email.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              {...register("password")}
            />
            {errors.password && (
              <p className="mt-1 font-mono text-[10px] text-foreground">{errors.password.message}</p>
            )}
          </div>
          {errors.root && (
            <p className="font-mono text-[11px] text-foreground">{errors.root.message}</p>
          )}
          <Button
            type="submit"
            className="w-full font-mono text-[11px] uppercase tracking-[0.16em]"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Creating account…" : "Create account"}
          </Button>
        </form>
        <p className="mt-5 text-center text-xs text-muted">
          Already have an account?{" "}
          <Link href="/login" className="text-white underline underline-offset-4">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
