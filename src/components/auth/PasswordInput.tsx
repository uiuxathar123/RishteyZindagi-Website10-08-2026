"use client";

/**
 * Password field with a show / hide toggle and, for new passwords, a plain-language strength hint.
 * The hint is guidance only; the server's own rule (at least 8 characters) is what is enforced.
 */
import { cn } from "@/lib/utils";
import { Eye, EyeOff, Lock } from "lucide-react";
import { InputHTMLAttributes, forwardRef, useState } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { showStrength?: boolean; invalid?: boolean };

export function passwordStrength(pw: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (!pw) return { score: 0, label: "" };
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  if (pw.length < 8) return { score: 1, label: "Too short — use at least 8 characters" };
  if (s <= 2) return { score: 1, label: "Weak — add numbers or symbols" };
  if (s === 3) return { score: 2, label: "Good" };
  return { score: 3, label: "Strong" };
}

export const PasswordInput = forwardRef<HTMLInputElement, Props>(function PasswordInput({ className, showStrength, invalid, value, ...props }, ref) {
  const [visible, setVisible] = useState(false);
  const strength = showStrength ? passwordStrength(String(value ?? "")) : null;
  return (
    <div>
      <div className="relative">
        <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-rz-muted" aria-hidden />
        <input
          ref={ref}
          type={visible ? "text" : "password"}
          value={value}
          aria-invalid={invalid || undefined}
          className={cn(
            "rz-focus h-12 w-full rounded-md border bg-white pl-10 pr-12 text-[15px] text-rz-text placeholder:text-rz-muted/70 transition-colors hover:border-rz-maroon/40 focus-visible:border-rz-maroon",
            invalid ? "border-rz-danger" : "border-rz-border",
            className
          )}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="rz-focus absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-rz-muted hover:text-rz-navy"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {strength && strength.score > 0 && (
        <div className="mt-2" aria-live="polite">
          <div className="flex gap-1" aria-hidden>
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className={cn(
                  "h-1 flex-1 rounded-full transition-colors",
                  n <= strength.score ? (strength.score === 1 ? "bg-rz-danger" : strength.score === 2 ? "bg-rz-warning" : "bg-rz-success") : "bg-rz-border"
                )}
              />
            ))}
          </div>
          <p className={cn("mt-1 text-xs", strength.score === 1 ? "text-rz-danger" : strength.score === 2 ? "text-rz-warning" : "text-rz-success")}>{strength.label}</p>
        </div>
      )}
    </div>
  );
});
