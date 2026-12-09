"use client";

/**
 * Verify the member's CURRENT mobile number with a WhatsApp code:
 *   POST /users/me/mobile-verification/request  → code on WhatsApp to the registered number
 *   POST /users/me/mobile-verification/confirm  { code } → number marked verified
 * A verified number can then receive login / password-reset codes on WhatsApp and be used to log in.
 */
import { FormAlert } from "@/components/auth/FormAlert";
import { useSession } from "@/components/session/SessionProvider";
import { Button } from "@/components/ui/Button";
import { FieldLabel, Input } from "@/components/ui/Input";
import { api } from "@/lib/api/client";
import { useAction } from "@/lib/api/hooks";
import { MessageCircle, X } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

type Sent = { sentTo: string; expiresInSeconds: number; resendAvailableAt: string };

function useSecondsUntil(iso: string | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [iso]);
  if (!iso) return 0;
  return Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000));
}

/** True when this member could verify their mobile here (unverified, Indian number). */
export function canVerifyMobile(user: { mobileVerified: boolean; countryCode: string } | null | undefined): boolean {
  return Boolean(user && !user.mobileVerified && user.countryCode === "+91");
}

export function VerifyMobileFlow({ compact = false }: { compact?: boolean }) {
  const { user, refresh } = useSession();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const [code, setCode] = useState("");
  const [done, setDone] = useState(false);
  const request = useAction(() => api.post<Sent>("/users/me/mobile-verification/request", {}));
  const confirm = useAction((c: string) => api.post<{ mobileVerified: boolean }>("/users/me/mobile-verification/confirm", { code: c }));
  const resendIn = useSecondsUntil(sent?.resendAvailableAt ?? null);

  if (done) {
    return (
      <p role="status" className="mt-2 text-sm font-medium text-rz-success">
        Your mobile number is verified. You can now get codes on WhatsApp and log in with your mobile number.
      </p>
    );
  }
  if (!canVerifyMobile(user)) return null;

  async function send() {
    const res = await request.run();
    if (res) {
      setSent(res);
      setCode("");
      setOpen(true);
    }
  }
  async function onConfirm(e: FormEvent) {
    e.preventDefault();
    if (!/^[0-9]{4,10}$/.test(code)) return;
    const res = await confirm.run(code);
    if (res?.mobileVerified) {
      setDone(true);
      await refresh();
    }
  }

  if (!open) {
    return (
      <div className={compact ? "" : "mt-2"}>
        <Button type="button" size="sm" onClick={send} disabled={request.pending} data-testid="verify-mobile">
          <MessageCircle className="mr-1.5 h-4 w-4" aria-hidden />
          {request.pending ? "Sending code…" : "Verify on WhatsApp"}
        </Button>
        {request.error && <FormAlert tone="error" className="mt-2">{request.error.message || request.error.friendlyMessage}</FormAlert>}
      </div>
    );
  }

  return (
    <form onSubmit={onConfirm} className="mt-3 max-w-sm space-y-3 rounded-md border border-rz-border bg-rz-ivory p-4" noValidate data-testid="verify-mobile-flow">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-rz-text">
          We sent a code on WhatsApp to <strong className="text-rz-navy">{sent?.sentTo}</strong>.
        </p>
        <button type="button" aria-label="Close" className="rz-focus text-rz-muted hover:text-rz-maroon" onClick={() => setOpen(false)}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <div>
        <FieldLabel htmlFor="vm-code">Verification code</FieldLabel>
        <Input
          id="vm-code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 10))}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="6-digit code"
          className="text-center font-mono text-lg tracking-[0.3em]"
        />
      </div>
      {confirm.error && <FormAlert tone="error">{confirm.error.message || "Invalid or expired code."}</FormAlert>}
      {request.error && <FormAlert tone="error">{request.error.message || request.error.friendlyMessage}</FormAlert>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={confirm.pending || !/^[0-9]{4,10}$/.test(code)}>
          {confirm.pending ? "Checking…" : "Verify"}
        </Button>
        <button type="button" onClick={send} disabled={request.pending || resendIn > 0} className="rz-focus text-xs font-semibold text-rz-maroon disabled:text-rz-muted">
          {request.pending ? "Sending…" : resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
        </button>
      </div>
    </form>
  );
}

/** Dashboard banner for members whose mobile number is not verified yet. Hidden for this browser once closed. */
export function VerifyMobileBanner() {
  const { user } = useSession();
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    try {
      setHidden(window.sessionStorage.getItem("rz_hide_verify_mobile") === "1");
    } catch {
      setHidden(false);
    }
  }, []);
  if (hidden || !canVerifyMobile(user)) return null;
  return (
    <div className="mb-6 flex flex-col gap-3 rounded-lg border border-[#25D366]/40 bg-[#25D366]/5 p-4 sm:flex-row sm:items-start sm:justify-between" role="region" aria-label="Verify your mobile number">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-rz-navy">Verify your mobile number</p>
        <p className="mt-0.5 text-sm text-rz-muted">
          Verify {user?.countryCode} {user?.mobileNumber} with a WhatsApp code to log in with your mobile number and get your codes on WhatsApp.
        </p>
        <VerifyMobileFlow compact />
      </div>
      <button
        type="button"
        className="rz-focus self-start text-xs font-semibold text-rz-muted hover:text-rz-maroon"
        onClick={() => {
          setHidden(true);
          try {
            window.sessionStorage.setItem("rz_hide_verify_mobile", "1");
          } catch {
            /* ignore */
          }
        }}
      >
        Later
      </button>
    </div>
  );
}
