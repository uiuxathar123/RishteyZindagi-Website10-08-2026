"use client";

/**
 * Real signup against the backend (B1/B2):
 *   1. POST /auth/register            { name, email, mobileNumber, countryCode } -> OTP challenge
 *   2. POST /auth/verify-signup-otp   { identifier, code }                      -> one-time ticket
 *   3. POST /auth/set-password        { identifier, ticket, password }          -> account created + signed in
 *      (the /bff proxy turns the returned session token into an httpOnly cookie)
 *   4. POST /profiles/me              { gender, dateOfBirth }                   -> profile started,
 *      then PATCH /profiles/me with religion/community when chosen.
 * No account exists until step 3. Gender, date of birth, religion and
 * community are profile data, so they are only sent once the session exists.
 */
import { Button } from "@/components/ui/Button";
import { FieldLabel, Input } from "@/components/ui/Input";
import { LookupSelect } from "@/components/forms/LookupSelect";
import { api } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { groupCommunities, useReference } from "@/lib/api/lookups";
import type { OtpChallenge, RegisterResponse } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { ArrowLeft, Check } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useMemo, useState } from "react";
import { FieldError, FormAlert } from "./FormAlert";
import { OtpChallengePanel, messageOf } from "./OtpChallengePanel";
import { OtpChannelPicker, useOtpChannel } from "./OtpChannelPicker";
import { PasswordInput } from "./PasswordInput";
import { safeNext } from "./safeNext";
import { ThreadRings } from "./ThreadRings";

const STEPS = ["Your details", "Verify", "Password", "Done"] as const;

// Markets the product serves first; the backend accepts any +1..+4 digit code.
const COUNTRY_CODES = [
  { code: "+91", label: "India (+91)" },
  { code: "+971", label: "UAE (+971)" },
  { code: "+966", label: "Saudi Arabia (+966)" },
  { code: "+974", label: "Qatar (+974)" },
  { code: "+965", label: "Kuwait (+965)" },
  { code: "+1", label: "USA / Canada (+1)" },
  { code: "+44", label: "United Kingdom (+44)" },
] as const;

type FieldKey = "name" | "gender" | "dateOfBirth" | "mobileNumber" | "email" | "password" | "confirm";
type Errors = Partial<Record<FieldKey, string>>;

interface Details {
  name: string;
  gender: "" | "MALE" | "FEMALE";
  dateOfBirth: string;
  countryCode: string;
  mobileNumber: string;
  email: string;
  religionId: string;
  communityId: string;
}

const EMPTY: Details = {
  name: "",
  gender: "",
  dateOfBirth: "",
  countryCode: "+91",
  mobileNumber: "",
  email: "",
  religionId: "",
  communityId: "",
};

type ProfileStatus = "idle" | "working" | "done" | "error";

function maxDob(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 18);
  return d.toISOString().slice(0, 10);
}

export function SignupFlow() {
  // Where to return after signup (e.g. the homepage search with its filters); only safe local paths are kept.
  const next = safeNext(useSearchParams().get("next"), "");
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Details>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  const [registeredKey, setRegisteredKey] = useState<string>("");
  const [ticket, setTicket] = useState<string | null>(null);
  // B18: true when the platform skipped the sign-up code (policy OTP_NOT_REQUIRED).
  const [otpSkipped, setOtpSkipped] = useState(false);

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  const [profileStatus, setProfileStatus] = useState<ProfileStatus>("idle");
  const [profileError, setProfileError] = useState<string | null>(null);

  // WhatsApp codes go to Indian (+91) numbers only; other numbers get the code by e-mail.
  const otpChannel = useOtpChannel();
  const indian = d.countryCode === "+91";
  const pickable = indian ? otpChannel.channels : otpChannel.channels.filter((c) => c === "EMAIL");
  const chosenChannel = !indian && otpChannel.channel === "WHATSAPP" ? (pickable[0] ?? undefined) : otpChannel.channel;

  const ref = useReference({});
  const communityRef = useReference({ religionId: d.religionId || undefined });
  const communityGroups = useMemo(
    () => (d.religionId && communityRef.data?.communities ? groupCommunities(communityRef.data.communities) : []),
    [d.religionId, communityRef.data]
  );

  const set = <K extends keyof Details>(key: K, value: Details[K]) => setD((prev) => ({ ...prev, [key]: value }));

  // ---- step 0: register ----------------------------------------------------
  async function submitDetails(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setFormError(null);

    const mobile = d.mobileNumber.replace(/[\s-]/g, "");
    const email = d.email.trim().toLowerCase();
    const name = d.name.trim();
    const errs: Errors = {};
    if (!name) errs.name = "Please enter your full name.";
    if (!d.gender) errs.gender = "Please choose one.";
    if (!d.dateOfBirth) errs.dateOfBirth = "Please enter your date of birth.";
    else if (d.dateOfBirth > maxDob()) errs.dateOfBirth = "You must be at least 18 years old.";
    if (!/^[0-9]{6,15}$/.test(mobile)) errs.mobileNumber = "Enter 6–15 digits, without the country code.";
    if (!/^\S+@\S+\.\S+$/.test(email)) errs.email = "Enter a valid email address.";
    setErrors(errs);
    if (Object.keys(errs).length) return;

    const key = JSON.stringify([name, email, mobile, d.countryCode, chosenChannel ?? ""]);
    if (challenge && key === registeredKey) {
      // Same details as the code that was already sent — don't burn another OTP.
      setStep(ticket ? 2 : 1);
      return;
    }

    setPending(true);
    try {
      const c = await api.post<RegisterResponse>("/auth/register", {
        name,
        email,
        mobileNumber: mobile,
        countryCode: d.countryCode,
        channel: chosenChannel,
      });
      setChallenge({ identifier: c.identifier, channel: c.channel === "NONE" ? "EMAIL" : c.channel, expiresInSeconds: c.expiresInSeconds, resendAvailableAt: c.resendAvailableAt });
      setRegisteredKey(key);
      setD((prev) => ({ ...prev, name, email, mobileNumber: mobile }));
      if (c.otpRequired === false && c.ticket) {
        // The platform does not require a code for sign-up: go straight to choosing a password.
        setTicket(c.ticket);
        setOtpSkipped(true);
        setStep(2);
      } else {
        setTicket(null);
        setOtpSkipped(false);
        setStep(1);
      }
    } catch (err) {
      if (isApiError(err)) {
        const map: Errors = {};
        for (const issue of err.details) {
          if (issue.path === "name") map.name = issue.message;
          else if (issue.path === "email") map.email = issue.message;
          else if (issue.path === "mobileNumber") map.mobileNumber = issue.message;
          else if (issue.path === "countryCode") map.mobileNumber = issue.message;
        }
        if (err.kind === "conflict") {
          // The backend says which contact is taken in the message.
          if (/email/i.test(err.message)) map.email = err.message;
          else if (/mobile/i.test(err.message)) map.mobileNumber = err.message;
        }
        setErrors(map);
        if (Object.keys(map).length === 0) setFormError(err.friendlyMessage);
        else if (err.kind === "conflict") setFormError("You may already have an account — try logging in instead.");
      } else {
        setFormError(messageOf(err));
      }
    } finally {
      setPending(false);
    }
  }

  // ---- step 1: verify code -------------------------------------------------
  async function verifyCode(code: string) {
    if (!challenge) return;
    const res = await api.post<{ ticket: string }>("/auth/verify-signup-otp", { identifier: challenge.identifier, code });
    setTicket(res.ticket);
    setStep(2);
  }

  // ---- step 2: set password -> account + session ---------------------------
  async function submitPassword(e: FormEvent) {
    e.preventDefault();
    if (pending || !challenge || !ticket) return;
    setFormError(null);
    const errs: Errors = {};
    if (password.length < 8) errs.password = "Password must be at least 8 characters.";
    if (password !== confirm) errs.confirm = "The two passwords don't match.";
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setPending(true);
    try {
      await api.post("/auth/set-password", { identifier: challenge.identifier, ticket, password });
      setPassword("");
      setConfirm("");
      setStep(3);
      void createProfile();
    } catch (err) {
      if (isApiError(err) && err.kind === "validation") {
        const issue = err.details.find((x) => x.path === "password");
        if (issue) setErrors({ password: issue.message });
        else setFormError(err.friendlyMessage);
      } else if (isApiError(err) && err.kind === "unauthorized") {
        setTicket(null);
        setFormError(otpSkipped ? "Your sign-up session has expired. Please submit your details again." : "Your verification has expired. Please verify your code again.");
        setStep(otpSkipped ? 0 : 1);
      } else if (isApiError(err) && err.kind === "conflict") {
        setFormError(`${err.message} Try logging in instead.`);
      } else {
        setFormError(messageOf(err));
      }
    } finally {
      setPending(false);
    }
  }

  // ---- step 3: start the profile with what was collected --------------------
  async function createProfile() {
    setProfileStatus("working");
    setProfileError(null);
    try {
      try {
        await api.post("/profiles/me", { gender: d.gender, dateOfBirth: d.dateOfBirth });
      } catch (err) {
        // A profile that already exists is fine (retry after a partial failure).
        if (!(isApiError(err) && err.kind === "conflict")) throw err;
      }
      if (d.religionId) {
        await api.patch("/profiles/me", {
          religionId: d.religionId,
          ...(d.communityId ? { communityId: d.communityId } : {}),
        });
      }
      setProfileStatus("done");
    } catch (err) {
      setProfileError(messageOf(err));
      setProfileStatus("error");
    }
  }

  const stepLabel = (i: number) => (i === 1 && otpSkipped ? "No code needed" : STEPS[i]);
  const verifyTitle =
    challenge?.channel === "EMAIL" ? "Check your e-mail" : challenge?.channel === "WHATSAPP" ? "Check your WhatsApp" : "Verify your mobile number";

  return (
    <div className="w-full">
      {/* Progress: a real sequence, so it is numbered. */}
      <ol className="mb-8 grid grid-cols-4 gap-2" aria-label="Sign-up progress">
        {STEPS.map((_, i) => (
          <li key={i} aria-current={i === step ? "step" : undefined} className="min-w-0">
            <span className={cn("block h-1 rounded-full transition-colors duration-300", i <= step ? "bg-rz-maroon" : "bg-rz-border")} />
            <span className={cn("mt-2 block truncate text-[11.5px] sm:text-xs", i === step ? "font-semibold text-rz-navy" : i < step ? "text-rz-navy/70" : "text-rz-muted")}>
              <span className="tabular-nums">{i + 1}.</span> {stepLabel(i)}
            </span>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <form onSubmit={submitDetails} className="space-y-8" noValidate>
          <fieldset className="space-y-5">
            <legend className="mb-4 font-serif text-xl font-semibold text-rz-navy">About you</legend>

            <div>
              <FieldLabel htmlFor="su-name">Full name</FieldLabel>
              <Input
                id="su-name"
                autoComplete="name"
                value={d.name}
                onChange={(e) => set("name", e.target.value)}
                placeholder="As it should appear on your profile"
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={errors.name ? "su-name-error" : undefined}
              />
              <FieldError id="su-name-error">{errors.name}</FieldError>
            </div>

            <div role="radiogroup" aria-labelledby="su-gender-label" aria-describedby={errors.gender ? "su-gender-error" : undefined}>
              <span id="su-gender-label" className="mb-1.5 block text-[12.5px] font-semibold text-rz-muted">
                Creating a profile for a
              </span>
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    ["FEMALE", "Bride", "Looking for a groom"],
                    ["MALE", "Groom", "Looking for a bride"],
                  ] as const
                ).map(([value, title, hint]) => {
                  const on = d.gender === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => set("gender", value)}
                      className={cn(
                        "rz-focus flex items-center gap-3 rounded-lg border bg-white px-4 py-3 text-left transition-colors",
                        on ? "border-rz-maroon ring-1 ring-rz-maroon" : errors.gender ? "border-rz-danger" : "border-rz-border hover:border-rz-maroon/50"
                      )}
                    >
                      <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2", on ? "border-rz-maroon" : "border-rz-border")} aria-hidden>
                        {on && <span className="h-2.5 w-2.5 rounded-full bg-rz-maroon" />}
                      </span>
                      <span>
                        <span className="block font-semibold text-rz-navy">{title}</span>
                        <span className="block text-xs text-rz-muted">{hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <FieldError id="su-gender-error">{errors.gender}</FieldError>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="su-dob">Date of birth</FieldLabel>
                <Input
                  id="su-dob"
                  type="date"
                  value={d.dateOfBirth}
                  max={maxDob()}
                  onChange={(e) => set("dateOfBirth", e.target.value)}
                  aria-invalid={errors.dateOfBirth ? true : undefined}
                  aria-describedby={errors.dateOfBirth ? "su-dob-error" : "su-dob-hint"}
                />
                {errors.dateOfBirth ? (
                  <FieldError id="su-dob-error">{errors.dateOfBirth}</FieldError>
                ) : (
                  <p id="su-dob-hint" className="mt-1.5 text-xs text-rz-muted">You must be 18 or older.</p>
                )}
              </div>
              <div>
                <FieldLabel htmlFor="su-religion">Religion (optional)</FieldLabel>
                <LookupSelect
                  id="su-religion"
                  value={d.religionId}
                  onChange={(id) => setD((prev) => ({ ...prev, religionId: id, communityId: "" }))}
                  options={ref.data?.religions}
                  loading={ref.loading}
                  placeholder="Select religion"
                />
              </div>
              {d.religionId && communityGroups.length > 0 && (
                <div className="sm:col-span-2">
                  <FieldLabel htmlFor="su-community">Community / caste (optional)</FieldLabel>
                  <LookupSelect
                    id="su-community"
                    value={d.communityId}
                    onChange={(id) => set("communityId", id)}
                    groups={communityGroups}
                    loading={communityRef.loading}
                    placeholder="Select community"
                  />
                </div>
              )}
            </div>
          </fieldset>

          <fieldset className="space-y-5">
            <legend className="mb-1 font-serif text-xl font-semibold text-rz-navy">How we reach you</legend>
            <p className="-mt-3 text-sm text-rz-muted">Never shown on your profile. We use it to verify you and send your codes.</p>

            <div>
              <FieldLabel htmlFor="su-mobile">Mobile number</FieldLabel>
              <div className="flex">
                <label htmlFor="su-cc" className="sr-only">
                  Country code
                </label>
                <select
                  id="su-cc"
                  value={d.countryCode}
                  onChange={(e) => set("countryCode", e.target.value)}
                  className="rz-focus h-12 w-[6.75rem] shrink-0 cursor-pointer rounded-l-md border border-r-0 border-rz-border bg-rz-cream px-3 text-[15px] font-semibold text-rz-navy"
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} {c.label.replace(/\s*\(.*\)$/, "")}
                    </option>
                  ))}
                </select>
                <input
                  id="su-mobile"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  value={d.mobileNumber}
                  onChange={(e) => set("mobileNumber", e.target.value)}
                  placeholder="98765 43210"
                  aria-invalid={errors.mobileNumber ? true : undefined}
                  aria-describedby={errors.mobileNumber ? "su-mobile-error" : undefined}
                  className={cn(
                    "rz-focus h-12 w-full min-w-0 rounded-r-md border bg-white px-4 text-[15px] tracking-wide text-rz-text placeholder:text-rz-muted/70 hover:border-rz-maroon/40 focus-visible:border-rz-maroon",
                    errors.mobileNumber ? "border-rz-danger" : "border-rz-border"
                  )}
                />
              </div>
              <FieldError id="su-mobile-error">{errors.mobileNumber}</FieldError>
            </div>

            <div>
              <FieldLabel htmlFor="su-email">Email address</FieldLabel>
              <Input
                id="su-email"
                type="email"
                autoComplete="email"
                value={d.email}
                onChange={(e) => set("email", e.target.value)}
                placeholder="you@example.com"
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={errors.email ? "su-email-error" : undefined}
              />
              <FieldError id="su-email-error">{errors.email}</FieldError>
            </div>

            <OtpChannelPicker
              channels={pickable}
              value={chosenChannel}
              onChange={otpChannel.setChannel}
              whatsappHint={d.mobileNumber.trim() ? `${d.countryCode} ${d.mobileNumber.trim()}` : "Your mobile number"}
              emailHint={d.email.trim() || "Your email address"}
            />
          </fieldset>

          <div className="space-y-4">
            {formError && <FormAlert tone="error">{formError}</FormAlert>}
            <Button type="submit" fullWidth size="lg" disabled={pending}>
              {pending ? "Sending your code…" : "Send verification code"}
            </Button>
            <p className="text-xs leading-relaxed text-rz-muted">
              By continuing you agree to our{" "}
              <Link href="/terms" className="rz-focus font-semibold text-rz-maroon hover:underline">
                Terms
              </Link>{" "}
              and{" "}
              <Link href="/privacy-policy" className="rz-focus font-semibold text-rz-maroon hover:underline">
                Privacy Policy
              </Link>
              .
            </p>
          </div>

          <p className="border-t border-rz-border pt-6 text-sm text-rz-muted">
            Already have a profile?{" "}
            <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="rz-focus font-semibold text-rz-maroon hover:underline">
              Log in
            </Link>
          </p>
        </form>
      )}

      {step === 1 && challenge && (
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setStep(0);
            }}
            className="rz-focus inline-flex items-center gap-1.5 text-sm font-semibold text-rz-muted hover:text-rz-maroon"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Change details
          </button>
          <h2 className="font-serif text-2xl font-semibold text-rz-navy">{verifyTitle}</h2>
          {formError && <FormAlert tone="error">{formError}</FormAlert>}
          <OtpChallengePanel
            idPrefix="su-otp"
            challenge={challenge}
            destination={challenge.channel === "EMAIL" ? d.email : `${d.countryCode} ${d.mobileNumber}`}
            destinationFor={(c) => (c === "EMAIL" ? d.email : `${d.countryCode} ${d.mobileNumber}`)}
            purpose="SIGNUP"
            devIdentifier={challenge.identifier}
            submitLabel="Verify and continue"
            onSubmit={verifyCode}
            onResend={async (channel) => {
              const c = await api.post<Omit<OtpChallenge, "identifier">>("/auth/resend-otp", {
                identifier: challenge.identifier,
                purpose: "SIGNUP",
                channel: channel === "WHATSAPP" && !indian ? "EMAIL" : channel,
              });
              setChallenge((prev) => (prev ? { ...prev, channel: c.channel } : prev));
              return c;
            }}
          />
        </div>
      )}

      {step === 2 && (
        <form onSubmit={submitPassword} className="space-y-5" noValidate>
          <div>
            <h2 className="font-serif text-2xl font-semibold text-rz-navy">Choose a password</h2>
            <p className="mt-1.5 text-sm text-rz-muted">
              {otpSkipped ? "Last step — " : "Verified. Last step — "}you&apos;ll use it with {d.email || "your e-mail"} to log in. You can also log in with a one-time code any time.
            </p>
          </div>
          <div>
            <FieldLabel htmlFor="su-password">Password</FieldLabel>
            <PasswordInput
              id="su-password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              showStrength
              invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? "su-password-error" : undefined}
            />
            <FieldError id="su-password-error">{errors.password}</FieldError>
          </div>
          <div>
            <FieldLabel htmlFor="su-password-confirm">Confirm password</FieldLabel>
            <PasswordInput
              id="su-password-confirm"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Type it again"
              invalid={Boolean(errors.confirm)}
              aria-describedby={errors.confirm ? "su-confirm-error" : undefined}
            />
            {confirm && confirm === password && !errors.confirm ? (
              <p className="mt-1.5 flex items-center gap-1 text-xs text-rz-success">
                <Check className="h-3.5 w-3.5" aria-hidden /> Passwords match
              </p>
            ) : (
              <FieldError id="su-confirm-error">{errors.confirm}</FieldError>
            )}
          </div>
          {formError && <FormAlert tone="error">{formError}</FormAlert>}
          <Button type="submit" fullWidth size="lg" disabled={pending}>
            {pending ? "Creating your account…" : "Create my account"}
          </Button>
        </form>
      )}

      {step === 3 && (
        <div className="py-2">
          <ThreadRings className="w-40 text-rz-gold" />
          <h2 className="mt-5 font-serif text-3xl font-semibold text-rz-navy">Welcome, {d.name.split(" ")[0] || "to RishteyZindagi"}</h2>
          <p className="mt-2 max-w-md text-[15px] leading-relaxed text-rz-muted">
            Your account is ready and you&apos;re signed in. Add photos, family details and partner preferences next — complete profiles
            get far more interest.
          </p>
          {profileStatus === "working" && (
            <p className="mt-4 text-sm text-rz-muted" role="status">
              Setting up your profile…
            </p>
          )}
          {profileStatus === "error" && (
            <div className="mt-5 space-y-3">
              <FormAlert tone="error">Your account was created, but we couldn&apos;t save your profile basics: {profileError}</FormAlert>
              <Button variant="outline" size="sm" onClick={() => void createProfile()}>
                Try again
              </Button>
            </div>
          )}
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            {/* Hard navigation: the session cookie was just set, so no cached (signed-out) router state may be reused. */}
            {next && (
              <Button size="lg" disabled={profileStatus === "working"} onClick={() => window.location.assign(next)}>
                {next.startsWith("/search") ? "Continue to your search" : "Continue"}
              </Button>
            )}
            <Button
              size="lg"
              variant={next ? "outline" : "primary"}
              disabled={profileStatus === "working"}
              onClick={() => window.location.assign("/dashboard/profile")}
            >
              Complete my profile
            </Button>
            <Button variant="outline" size="lg" onClick={() => window.location.assign("/dashboard")}>
              Go to dashboard
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
