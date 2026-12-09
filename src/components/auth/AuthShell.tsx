import { ShieldCheck, MessageCircle, EyeOff } from "lucide-react";
import type { ReactNode } from "react";
import { ThreadRings } from "./ThreadRings";

/**
 * Split layout for Log in / Create profile / Forgot password.
 * Left (desktop) / top (mobile): a quiet navy panel with the gold thread and three plain assurances.
 * Right: the form on an ivory sheet. Content is left-aligned; the form column is capped at a readable width.
 */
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
        <aside className="relative overflow-hidden bg-rz-maroon bg-gradient-to-br from-rz-maroon to-rz-maroon-dark px-5 py-4 text-white sm:px-8 lg:px-12 lg:py-14">
          <div className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(circle_at_1px_1px,#E1BE83_1px,transparent_0)] [background-size:22px_22px]" aria-hidden />
          <div className="relative flex h-full flex-col lg:ml-auto lg:max-w-[520px]">
            <ThreadRings className="w-32 text-rz-gold-soft sm:w-40 lg:w-64" />
            <h2 className="mt-10 hidden max-w-md font-serif text-[2.6rem] font-semibold leading-[1.12] lg:block">
              {panelTitle}
            </h2>
            <p className="mt-5 hidden max-w-md text-base leading-relaxed text-white/75 lg:block">{panelText}</p>

            <ul className="mt-10 hidden max-w-md space-y-5 lg:block">
              <Assurance icon={<ShieldCheck className="h-5 w-5" />} title="Real, verified contacts">
                Every member confirms their mobile number or e-mail with a one-time code.
              </Assurance>
              <Assurance icon={<MessageCircle className="h-5 w-5" />} title="Codes on WhatsApp or e-mail">
                Sign in with a one-time code — no password to remember if you prefer.
              </Assurance>
              <Assurance icon={<EyeOff className="h-5 w-5" />} title="You decide who sees you">
                Hide your profile or photos whenever you like from Settings.
              </Assurance>
            </ul>

            <p className="mt-auto hidden pt-12 text-sm text-white/55 lg:block">
              Need help signing in?{" "}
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
          </div>
        </section>
      </div>
    </div>
  );
}

function Assurance({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-rz-gold-soft/40 text-rz-gold-soft">{icon}</span>
      <span>
        <span className="block font-semibold text-white">{title}</span>
        <span className="mt-0.5 block text-sm leading-relaxed text-white/65">{children}</span>
      </span>
    </li>
  );
}
