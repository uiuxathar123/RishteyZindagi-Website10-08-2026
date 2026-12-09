"use client";

/**
 * Shared "enter the code we sent you" step used by signup, new-device login,
 * OTP login and password reset. Everything shown (channel, expiry, resend
 * cooldown) comes from the OTP challenge the backend returned — nothing is
 * hard-coded. The code length is decided by the backend's OTP config
 * (6 by default); the field only accepts digits and the backend decides
 * whether the code is right.
 */
import { Button } from "@/components/ui/Button";
import { OtpCodeInput, type OtpCodeInputHandle } from "./OtpCodeInput";
import { Mail, MessageCircle } from "lucide-react";
import { isApiError } from "@/lib/api/errors";
import type { MemberOtpChannel, OtpChallenge, OtpPurpose } from "@/lib/api/types";
import { CHANNEL_LABEL, useOtpChannel } from "./OtpChannelPicker";
import { DevOtpHelper } from "./DevOtpHelper";
import { cn } from "@/lib/utils";
import { FormAlert } from "./FormAlert";
import { FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";

export interface ChallengeTimes {
  /** Local epoch ms when the code expires. */
  expiresAt: number;
  /** Local epoch ms when a new code may be requested. */
  resendAt: number;
}

export function timesFor(challenge: Pick<OtpChallenge, "expiresInSeconds" | "resendAvailableAt">): ChallengeTimes {
  const now = Date.now();
  const resend = Date.parse(challenge.resendAvailableAt);
  // Guard against clock skew between the server and this device: the
  // cooldown is never shown as longer than the code's own lifetime.
  const maxResend = now + challenge.expiresInSeconds * 1000;
  return {
    expiresAt: now + challenge.expiresInSeconds * 1000,
    resendAt: Number.isFinite(resend) ? Math.min(Math.max(resend, now), maxResend) : now,
  };
}

export function channelPhrase(channel: OtpChallenge["channel"] | string): string {
  switch (channel) {
    case "EMAIL":
      return "email";
    case "SMS":
      return "mobile number by SMS";
    case "WHATSAPP":
      return "WhatsApp number";
    default:
      return "registered contact";
  }
}

function useCountdown(target: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return Math.max(0, Math.ceil((target - now) / 1000));
}

function mmss(total: number): string {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function messageOf(e: unknown): string {
  if (isApiError(e)) {
    // Auth-entry 401s carry the real reason ("Invalid email or password.",
    // "Invalid or expired code.") — the generic "session ended" text would mislead.
    if (e.kind === "unauthorized" && e.message) return e.message;
    return e.friendlyMessage;
  }
  if (e instanceof Error && e.message) return e.message;
  return "Something went wrong. Please try again.";
}

export function OtpChallengePanel({
  challenge,
  destination: destinationProp,
  destinationFor,
  purpose,
  devIdentifier,
  submitLabel,
  onSubmit,
  onResend,
  onBack,
  backLabel,
  children,
  idPrefix = "otp",
  onlyIfAccountExists = false,
}: {
  challenge: Pick<OtpChallenge, "channel" | "expiresInSeconds" | "resendAvailableAt">;
  /** Where the code went, e.g. the email or phone the person typed. */
  destination: string;
  /** When the member can switch channel: where the code goes for each channel (overrides `destination`). */
  destinationFor?: (channel: OtpChallenge["channel"]) => string;
  purpose: OtpPurpose;
  /** Identifier the backend keyed the OTP on (for the dev-only helper). */
  devIdentifier: string;
  submitLabel: string;
  /** Throw to show an error; resolve to continue. */
  onSubmit: (code: string) => Promise<void>;
  /** True where the backend sends a code only when an account exists for `destination` (OTP login, password
   * reset) and deliberately answers the same either way, so the wording must not promise a code was sent. */
  onlyIfAccountExists?: boolean;
  /** Request a fresh code — on `channel` when the member picked another one; resolves with the new challenge. */
  onResend: (channel?: MemberOtpChannel) => Promise<Pick<OtpChallenge, "channel" | "expiresInSeconds" | "resendAvailableAt">>;
  onBack?: () => void;
  backLabel?: string;
  /** Extra fields rendered between the code and the submit button. */
  children?: ReactNode;
  idPrefix?: string;
}) {
  const [code, setCode] = useState("");
  const [times, setTimes] = useState<ChallengeTimes>(() => timesFor(challenge));
  const [channel, setChannel] = useState(challenge.channel);
  const [pending, setPending] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<OtpCodeInputHandle>(null);
  const { channels, codeLength } = useOtpChannel();
  const otherChannels = channels.filter((c) => c !== channel);
  const destination = destinationFor ? destinationFor(channel) : destinationProp;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const expiresIn = useCountdown(times.expiresAt);
  const resendIn = useCountdown(times.resendAt);
  const expired = expiresIn === 0;

  const digitsOk = useMemo(() => /^[0-9]{4,10}$/.test(code) && code.length === codeLength, [code, codeLength]);

  // When the code is the only thing to enter, finishing the last box submits it.
  const autoSubmitted = useRef("");
  useEffect(() => {
    if (!children && digitsOk && !pending && autoSubmitted.current !== code) {
      autoSubmitted.current = code;
      void submit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, digitsOk]);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (pending) return;
    if (!digitsOk) {
      setError(`Enter all ${codeLength} digits of the code.`);
      return;
    }
    setError(null);
    setNotice(null);
    setPending(true);
    try {
      await onSubmit(code);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setPending(false);
    }
  }

  async function resend(via?: MemberOtpChannel) {
    if (resending || resendIn > 0) return;
    setError(null);
    setNotice(null);
    setResending(true);
    try {
      const next = await onResend(via ?? (channel === "EMAIL" || channel === "WHATSAPP" ? channel : undefined));
      setChannel(next.channel);
      setTimes(timesFor(next));
      setCode("");
      const where = next.channel === "WHATSAPP" ? " on WhatsApp" : next.channel === "EMAIL" ? " by e-mail" : "";
      setNotice(onlyIfAccountExists ? `If an account exists for this email, a new code has been sent${where}.` : `A new code has been sent${where}.`);
      inputRef.current?.focus();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setResending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div className="flex items-start gap-3 rounded-lg border border-rz-border bg-white p-4">
        <span
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
            channel === "WHATSAPP" ? "bg-[#25D366]/15 text-[#128C4A]" : "bg-rz-info/10 text-rz-info"
          )}
          aria-hidden
        >
          {channel === "WHATSAPP" ? <MessageCircle className="h-5 w-5" /> : <Mail className="h-5 w-5" />}
        </span>
        <div className="min-w-0 text-sm leading-relaxed text-rz-muted">
          {onlyIfAccountExists ? (
            <p>
              If an account exists for{" "}
              {destination ? <span className="break-all font-semibold text-rz-navy">{destination}</span> : "this email"}, we have sent a
              code to its registered {channelPhrase(channel)}.
            </p>
          ) : (
            <p>
              We sent a code to your {channelPhrase(channel)}
              {destination ? (
                <>
                  {" "}
                  <span className="break-all font-semibold text-rz-navy">{destination}</span>
                </>
              ) : null}
              .
            </p>
          )}
          {onlyIfAccountExists && (
            <p className="mt-1 text-xs">
              {channel === "EMAIL" ? "Nothing yet? Check Spam. " : ""}New here?{" "}
              <a href="/signup" className="rz-focus font-semibold text-rz-maroon hover:underline">
                Create your profile
              </a>
            </p>
          )}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <label htmlFor={`${idPrefix}-code`} className="text-[12.5px] font-semibold text-rz-muted">
            Enter the {codeLength}-digit code
          </label>
          <span id={`${idPrefix}-hint`} className={cn("text-xs tabular-nums", expired ? "font-semibold text-rz-danger" : "text-rz-muted")} aria-live="polite">
            {expired ? "Code expired" : `Expires in ${mmss(expiresIn)}`}
          </span>
        </div>
        <OtpCodeInput
          ref={inputRef}
          length={codeLength}
          value={code}
          onChange={(v) => {
            setCode(v);
            if (error) setError(null);
          }}
          idPrefix={idPrefix}
          invalid={Boolean(error)}
          describedBy={error ? `${idPrefix}-error` : `${idPrefix}-hint`}
          disabled={pending}
        />
      </div>

      {children}

      {error && <FormAlert tone="error">{error}</FormAlert>}
      {notice && !error && <FormAlert tone="success">{notice}</FormAlert>}

      <Button type="submit" fullWidth size="lg" disabled={pending}>
        {pending ? "Please wait…" : submitLabel}
      </Button>

      <div className="space-y-3 text-sm">
        <p className="text-rz-muted">
          Didn&apos;t get it?{" "}
          <button
            type="button"
            onClick={() => resend()}
            disabled={resending || resendIn > 0}
            className="rz-focus font-semibold text-rz-maroon hover:underline disabled:cursor-not-allowed disabled:font-medium disabled:text-rz-muted disabled:no-underline"
          >
            {resending ? "Sending…" : resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
          </button>
        </p>
        {otherChannels.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {otherChannels.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => resend(c)}
                disabled={resending || resendIn > 0}
                className="rz-focus inline-flex items-center gap-1.5 rounded-full border border-rz-border bg-white px-3.5 py-1.5 text-[13px] font-semibold text-rz-navy hover:border-rz-navy/40 disabled:cursor-not-allowed disabled:opacity-55"
              >
                {c === "WHATSAPP" ? <MessageCircle className="h-3.5 w-3.5 text-[#128C4A]" aria-hidden /> : <Mail className="h-3.5 w-3.5 text-rz-info" aria-hidden />}
                Send it on {CHANNEL_LABEL[c]} instead
              </button>
            ))}
          </div>
        )}
        {onBack && (
          <button type="button" onClick={onBack} className="rz-focus text-[13px] font-semibold text-rz-muted hover:text-rz-maroon">
            {backLabel ?? "Back"}
          </button>
        )}
      </div>

      <DevOtpHelper identifier={devIdentifier} purpose={purpose} onCode={(c) => setCode(c)} />
    </form>
  );
}

