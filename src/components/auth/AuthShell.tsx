import { BadgeCheck, EyeOff, HandHeart, Lock, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { ThreadRings } from "./ThreadRings";

/**
 * Split layout for Log in / Create profile / Forgot password.
 * Left (desktop): the maroon story panel — gold thread, the page's own line, our ten years of honest work, and
 * plain facts about how member data is protected. On mobile that panel is a slim band and the same trust facts
 * follow the form, so nobody misses them. Every privacy line here describes something the platform really does
 * (see the privacy policy and the auth code): hashed passwords, contacts never shown on profiles, no data selling,
 * privacy settings, verified contacts.
 */
const PRIVACY_POINTS: { icon: typeof Lock; title: string; text: string }[] = [
  { icon: Lock, title: "Your password is encrypted", text: "It is stored scrambled — not even our team can read it." },
  { icon: EyeOff, title: "Your number and e-mail stay private", text: "They are never shown on your profile." },
  { icon: ShieldCheck, title: "We never sell your data", text: "Your details are used only to run your account and find matches." },
  { icon: BadgeCheck, title: "Verified members", text: "Everyone confirms a mobile number or e-mail with a one-time code." },
];

export function AuthShell({
  title,
  subtitle,
  panelTitle,
  panelText,
  children,
  footer,
  wide = false,
}: {
  title: string;
  subtitle?: ReactNode;
  panelTitle: string;
  panelText: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Sign-up needs a wider form column (two-column fields). */
  wide?: boolean;
}) {
  return (
    <div className="bg-rz-ivory">
      <div className="grid min-h-[calc(100vh-4rem)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Story panel */}
        <aside className="relative overflow-hidden bg-rz-maroon bg-gradient-to-br from-rz-maroon to-rz-maroon-dark px-5 py-4 text-white sm:px-8 lg:px-12 lg:py-12">
          <div className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(circle_at_1px_1px,#E1BE83_1px,transparent_0)] [background-size:22px_22px]" aria-hidden />
          <div className="relative flex h-full flex-col lg:ml-auto lg:max-w-[520px]">
            <div className="flex items-center gap-4">
              <ThreadRings className="w-32 shrink-0 text-rz-gold-soft sm:w-40 lg:w-48" />
              <p className="text-[13px] font-semibold leading-snug text-rz-gold-soft lg:hidden">10 years of honest, trusted matchmaking</p>
            </div>

            <h2 className="mt-8 hidden max-w-md font-serif text-[2.4rem] font-semibold leading-[1.12] lg:block">{panelTitle}</h2>
            <p className="mt-4 hidden max-w-md text-base leading-relaxed text-white/75 lg:block">{panelText}</p>

            {/* Ten years — told as a promise, not a stat tile */}
            <figure className="mt-9 hidden max-w-md border-l-2 border-rz-gold-soft/70 pl-5 lg:block">
              <p className="flex items-center gap-2 font-serif text-xl font-semibold text-rz-gold-soft">
                <HandHeart className="h-5 w-5" aria-hidden />
                Ten years of honest matchmaking
              </p>
              <blockquote className="mt-2 text-[15px] leading-relaxed text-white/80">
                Since 2016 we have worked one way — with complete honesty. Families trust us with their most important
                decision, and we treat every profile and every conversation with that care.
              </blockquote>
            </figure>

            <div className="mt-9 hidden max-w-md lg:block">
              <p className="font-semibold text-white">How we keep your data safe</p>
              <ul className="mt-4 space-y-4">
                {PRIVACY_POINTS.map(({ icon: Icon, title, text }) => (
                  <li key={title} className="flex gap-3.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-rz-gold-soft/40 text-rz-gold-soft">
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span>
                      <span className="block text-[14.5px] font-semibold text-white">{title}</span>
                      <span className="block text-[13.5px] leading-relaxed text-white/65">{text}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <p className="mt-auto hidden pt-10 text-sm text-white/60 lg:block">
              Read our{" "}
              <a href="/privacy-policy" className="rz-focus font-semibold text-rz-gold-soft hover:underline">
                Privacy Policy
              </a>{" "}
              · Need help?{" "}
              <a href="/contact" className="rz-focus font-semibold text-rz-gold-soft hover:underline">
                Contact our team
              </a>
            </p>
          </div>
        </aside>

        {/* Form sheet */}
        <section className="flex justify-center px-5 py-8 sm:px-8 lg:items-center lg:justify-start lg:px-16 lg:py-14 xl:px-24">
          <div className={wide ? "w-full max-w-[600px]" : "w-full max-w-[440px]"}>
            <h1 className="font-serif text-[2rem] font-semibold leading-tight text-rz-maroon sm:text-[2.35rem]">{title}</h1>
            {subtitle && <p className="mt-2 text-[15px] leading-relaxed text-rz-muted">{subtitle}</p>}
            <div className="mt-8">{children}</div>
            {footer && <div className="mt-8 border-t border-rz-border pt-6 text-sm text-rz-muted">{footer}</div>}

            {/* Mobile / tablet: the same trust facts, after the form */}
            <section aria-label="Your data is safe with us" className="mt-10 rounded-xl border border-rz-border bg-white p-5 lg:hidden">
              <p className="flex items-center gap-2 font-serif text-lg font-semibold text-rz-maroon">
                <HandHeart className="h-5 w-5" aria-hidden />
                Ten years of honest matchmaking
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-rz-muted">
                Since 2016 families have trusted us with their most important decision. We work with complete honesty.
              </p>
              <ul className="mt-4 space-y-3 border-t border-rz-border pt-4">
                {PRIVACY_POINTS.map(({ icon: Icon, title, text }) => (
                  <li key={title} className="flex gap-3">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-rz-maroon" aria-hidden />
                    <span className="text-sm leading-relaxed text-rz-muted">
                      <span className="font-semibold text-rz-text">{title}.</span> {text}
                    </span>
                  </li>
                ))}
              </ul>
              <a href="/privacy-policy" className="rz-focus mt-4 inline-block text-sm font-semibold text-rz-maroon hover:underline">
                Read our Privacy Policy
              </a>
            </section>
          </div>
        </section>
      </div>
    </div>
  );
}
