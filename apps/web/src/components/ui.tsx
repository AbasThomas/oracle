import {
  forwardRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
  type SelectHTMLAttributes,
} from "react";

const baseInput =
  "w-full rounded-md border border-border bg-background-2 px-3 py-2 text-sm text-foreground placeholder:text-muted transition-colors duration-200 focus:border-white focus:outline-none disabled:opacity-40";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
}) {
  const styles = {
    primary:
      "bg-white text-[#080808] font-medium hover:bg-[#E5E5E5] active:bg-[#D4D4D4]",
    secondary:
      "bg-surface border border-border text-foreground hover:border-border-strong hover:bg-surface-hover",
    ghost:
      "text-secondary hover:text-foreground hover:bg-surface",
    danger:
      "bg-surface border border-border-strong text-foreground hover:border-white hover:bg-surface-hover",
  }[variant];
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${styles} ${className}`}
      {...props}
    />
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className = "", ...props }, ref) {
    return <input ref={ref} className={`${baseInput} ${className}`} {...props} />;
  }
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className = "", ...props }, ref) {
    return <textarea ref={ref} className={`${baseInput} min-h-[100px] ${className}`} {...props} />;
  }
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className = "", children, ...props }, ref) {
    return (
      <select ref={ref} className={`${baseInput} ${className}`} {...props}>
        {children}
      </select>
    );
  }
);

export function Label({ className = "", ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={`mb-1.5 block font-mono text-[10px] uppercase tracking-[0.16em] text-secondary ${className}`}
      {...props}
    />
  );
}

export function Card({ className = "", ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`rounded-md border border-border bg-background-2 p-5 ${className}`}
      {...props}
    />
  );
}

export function Badge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
  className?: string;
}) {
  // Strictly monochromatic badges differentiated by border weight, fill contrast & text tone
  const tones = {
    neutral: "border-border bg-transparent text-secondary",
    success: "border-white/40 bg-white/10 text-white",
    warning: "border-dashed border-border-strong bg-surface text-secondary",
    danger: "border-white/60 bg-transparent text-foreground",
    info: "border-border-strong bg-surface text-foreground",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
