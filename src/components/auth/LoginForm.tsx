"use client";

import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import type { LoginResponse, OtpChallenge } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { ArrowLeft, AtSign, KeyRound, Mail, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";
import { FieldError, FormAlert } from "./FormAlert";
import { OtpChallengePanel, messageOf } from "./OtpChallengePanel";
import { useOtpChannel } from "./OtpChannelPicker";
import { PasswordInput } from "./PasswordInput";
import { safeNext } from "./safeNext";

/** Password, a code on WhatsApp (registered + verified mobile), or a code by e-mail. */
type Mode = "password" | "whatsapp" | "email";
type Verify = { kind: "device" | "login"; challenge: OtpChallenge } | null;

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const MODE_META: Record<Mode, { label: string; icon: typeof KeyRound }> = {
  password: { label: "Password", icon: KeyRound },
  whatsapp: { label: "WhatsApp OTP", icon: MessageCircle },
  email: { label: "Email OTP", icon: Mail },
};

/** 10-digit Indian mobile, optionally typed with +91 / 91 / spaces. Returns the 10 digits. */
function indianMobile(v: string): string | null {
  const m = /^(?:\+?91)?([6-9]\d{9})$/.exec(v.replace(/[\s\-()]/g, ""));
  return m ? m[1] : null;
}

const fieldCls =
  "rz-focus h-12 w-full rounded-md border bg-white text-[15px] text-rz-text placeholder:text-rz-muted/70 transition-colors hover:border-rz-maroon/40 focus-visible:border-rz-maroon";

/**
 * Log in three ways: e-mail + password, a one-time code on WhatsApp (registered, verified mobile), or a one-time
 * code by e-mail. A password login from an unfamiliar browser asks for a code before a session is issued.
 * The session itself is an httpOnly cookie set by the /bff proxy — this component never sees a token.
 */
export function LoginForm() {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  // Only an explicit, valid destination is passed on to signup (not the /dashboard fallback).
  const requestedNext = safeNext(params.get("next"), "");
  const expired = params.get("expired") === "1";

  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [mobileInput, setMobileInput] = useState("");
  const [password, setPassword] = useState("");
  const [verify, setVerify] = useState<Verify>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; mobile?: string; password?: string }>({});
  // WhatsApp tab only when WhatsApp codes can actually be sent.
  const { channels } = useOtpChannel();
  const modes: Mode[] = channels.includes("WHATSAPP") ? ["password", "whatsapp", "email"] : ["password", "email"];

  function enter() {
    // Hard navigation: the session cookie was just set, so every server layout must render fresh.
    window.location.assign(next);
  }

  function setModeSafe(m: Mode) {
    setMode(m);
    setError(null);
    setFieldErrors({});
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError(null);
    const fe: typeof fieldErrors = {};
    const value = email.trim().toLowerCase();
    const mobile = mode === "whatsapp" ? indianMobile(mobileInput) : null;
    if (mode === "whatsapp" && !mobile) fe.mobile = "Enter your registered 10-digit mobile number.";
    if (mode !== "whatsapp" && !EMAIL_RE.test(value)) fe.email = "Enter the email address you registered with.";
    if (mode === "password" && !password) fe.password = "Enter your password.";
    setFieldErrors(fe);
    if (fe.email || fe.mobile || fe.password) return;

    setPending(true);
    try {
      if (mode === "password") {
        const res = await api.post<LoginResponse>("/auth/login", { email: value, password });
        if ("deviceVerificationRequired" in res) {
          setVerify({ kind: "device", challenge: res });
        } else {
          enter();
          return;
        }
      } else {
        const c = await api.post<Omit<OtpChallenge, "identifier">>(
          "/auth/request-login-otp",
          mobile ? { mobileNumber: mobile, channel: "WHATSAPP" } : { email: value, channel: "EMAIL" }
        );
        // A mobile login is keyed on "+91XXXXXXXXXX" (resend and verify use the same string).
        setVerify({ kind: "login", challenge: { ...c, identifier: mobile ? `+91${mobile}` : value } });
      }
      if (!mobile) setEmail(value);
    } catch (err) {
      if (isApiError(err) && err.kind === "validation" && err.details.length) {
        const map: typeof fieldErrors = {};
        for (const d of err.details) {
          if (d.path === "email") map.email = d.message;
          if (d.path === "mobileNumber") map.mobile = d.message;
          if (d.path === "password") map.password = d.message;
        }
        setFieldErrors(map);
        if (!map.email && !map.mobile && !map.password) setError(err.friendlyMessage);
      } else {
        // Wrong password is a 401 with a deliberately generic message — shown inline, no redirect.
        setError(messageOf(err));
      }
    } finally {
      setPending(false);
    }
  }

  if (verify) {
    const device = verify.kind === "device";
    const id = verify.challenge.identifier;
    return (
      <div>
        <button
          type="button"
          onClick={() => {
            setVerify(null);
            setError(null);
          }}
          className="rz-focus mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-rz-muted hover:text-rz-maroon"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back
        </button>
        <h2 className="font-serif text-2xl font-semibold text-rz-navy">{device ? "Confirm it's you" : "Enter your login code"}</h2>
        {device && (
          <p className="mt-1.5 text-sm leading-relaxed text-rz-muted">
            This browser is new to your account. Enter the code we sent to finish logging in.
          </p>
        )}
        <div className="mt-6">
          <OtpChallengePanel
            idPrefix="login-otp"
            challenge={verify.challenge}
            destination={id.startsWith("+91") ? `+91 ${id.slice(3)}` : id}
            purpose={device ? "NEW_DEVICE" : "LOGIN"}
            onlyIfAccountExists={!device}
            devIdentifier={id}
            submitLabel={device ? "Verify and log in" : "Log in"}
            onSubmit={async (code) => {
              if (device) {
                await api.post("/auth/verify-device", { identifier: id, code });
              } else {
                await api.post("/auth/verify-login-otp", id.includes("@") ? { email: id, code } : { mobileNumber: id, code });
              }
              enter();
              // keep the button disabled while the browser navigates
              await new Promise(() => undefined);
            }}
            onResend={(channel) =>
              api.post<Omit<OtpChallenge, "identifier">>("/auth/resend-otp", {
                identifier: id,
                purpose: device ? "NEW_DEVICE" : "LOGIN",
                channel,
              })
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      {expired && (
        <FormAlert tone="info" className="mb-6">
          Your session has expired. Please log in again to continue.
        </FormAlert>
      )}

      <div role="tablist" aria-label="How do you want to log in?" className={cn("grid gap-1 rounded-xl border border-rz-border bg-white p-1", modes.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {modes.map((m) => {
          const { label, icon: Icon } = MODE_META[m];
          const active = mode === m;
          return (
            <button
              key={m}
              type="button"
              role="tab"
              id={`login-tab-${m}`}
              aria-selected={active}
              aria-controls="login-panel"
              onClick={() => setModeSafe(m)}
              className={cn(
                "rz-focus flex flex-col items-center justify-center gap-1 rounded-lg px-1.5 py-2.5 text-[12.5px] font-semibold transition-colors sm:flex-row sm:gap-2 sm:text-sm",
                active ? "bg-rz-maroon text-white shadow-sm" : "text-rz-muted hover:bg-rz-cream hover:text-rz-navy"
              )}
            >
              <Icon className={cn("h-4 w-4 shrink-0", active && m === "whatsapp" && "text-[#5BE38E]")} aria-hidden />
              {label}
            </button>
          );
        })}
      </div>

      <form id="login-panel" role="tabpanel" aria-labelledby={`login-tab-${mode}`} className="mt-7 space-y-5" onSubmit={submit} noValidate>
        {mode === "whatsapp" ? (
          <div>
            <label htmlFor="login-mobile" className="mb-1.5 block text-[12.5px] font-semibold text-rz-muted">
              Registered mobile number
            </label>
            <div className="flex">
              <span className="flex items-center rounded-l-md border border-r-0 border-rz-border bg-rz-cream px-3.5 text-[15px] font-semibold text-rz-navy" aria-hidden>
                +91
              </span>
              <input
                id="login-mobile"
                name="mobile"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                value={mobileInput}
                onChange={(e) => setMobileInput(e.target.value.replace(/[^\d\s+]/g, "").slice(0, 14))}
                placeholder="98765 43210"
                aria-invalid={fieldErrors.mobile ? true : undefined}
                aria-describedby={fieldErrors.mobile ? "login-mobile-error" : "login-mobile-hint"}
                className={cn(fieldCls, "rounded-l-none px-4 tracking-wide", fieldErrors.mobile ? "border-rz-danger" : "border-rz-border")}
              />
            </div>
            <FieldError id="login-mobile-error">{fieldErrors.mobile}</FieldError>
            {!fieldErrors.mobile && (
              <p id="login-mobile-hint" className="mt-1.5 text-xs leading-relaxed text-rz-muted">
                The code arrives on WhatsApp. Your number must be verified — do it once from Settings after logging in.
              </p>
            )}
          </div>
        ) : (
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-[12.5px] font-semibold text-rz-muted">
              Email address
            </label>
            <div className="relative">
              <AtSign className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-rz-muted" aria-hidden />
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                aria-invalid={fieldErrors.email ? true : undefined}
                aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
                className={cn(fieldCls, "pl-10 pr-4", fieldErrors.email ? "border-rz-danger" : "border-rz-border")}
              />
            </div>
            <FieldError id="login-email-error">{fieldErrors.email}</FieldError>
          </div>
        )}

        {mode === "password" && (
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="login-password" className="text-[12.5px] font-semibold text-rz-muted">
                Password
              </label>
              <Link href="/forgot-password" className="rz-focus text-[12.5px] font-semibold text-rz-maroon hover:underline">
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="login-password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
              invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
            />
            <FieldError id="login-password-error">{fieldErrors.password}</FieldError>
          </div>
        )}

        {mode === "email" && (
          <p className="text-xs leading-relaxed text-rz-muted">We&apos;ll e-mail you a one-time code. No password needed.</p>
        )}

        {error && <FormAlert tone="error">{error}</FormAlert>}

        <Button type="submit" fullWidth size="lg" disabled={pending}>
          {pending ? "Please wait…" : mode === "password" ? "Log in" : mode === "whatsapp" ? "Send code on WhatsApp" : "Send code by e-mail"}
        </Button>
      </form>

      <p className="mt-8 text-sm text-rz-muted">
        New to RishteyZindagi?{" "}
        <Link href={requestedNext ? `/signup?next=${encodeURIComponent(requestedNext)}` : "/signup"} className="rz-focus font-semibold text-rz-maroon hover:underline">
          Create a free profile
        </Link>
      </p>
    </div>
  );
}
