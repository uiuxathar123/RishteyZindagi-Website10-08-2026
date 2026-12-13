import type { Metadata } from "next";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Download, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";
import { JsonLd, breadcrumbLd } from "@/components/seo/JsonLd";
import { Container, Section } from "@/components/ui/Container";

export const metadata: Metadata = {
  title: "Android App",
  description: "Download the RishteyZindagi app for Android. Same account, same matches and messages as the website.",
  alternates: { canonical: "/app" },
};

// Always show the build that is on the server right now (the APK is replaced without a site redeploy).
export const dynamic = "force-dynamic";

type Latest = { versionCode: number; versionName: string; url: string; sizeMb?: number; notes?: string[]; publishedAt?: string };

/** android-version.json sits next to the APK in the downloads folder that nginx serves at /downloads/. */
const DOWNLOADS_DIR = process.env.APP_DOWNLOADS_DIR ?? "/home/rishtey/htdocs/rz-downloads";

async function latest(): Promise<Latest | null> {
  try {
    const raw = await readFile(path.join(DOWNLOADS_DIR, "android-version.json"), "utf8");
    return JSON.parse(raw) as Latest;
  } catch {
    try {
      const res = await fetch("https://rishteyzindagi.com/downloads/android-version.json", { cache: "no-store" });
      return res.ok ? ((await res.json()) as Latest) : null;
    } catch {
      return null;
    }
  }
}

const STEPS = [
  "Tap Download on your Android phone.",
  "Open the downloaded file. If Android asks, allow installs from your browser or WhatsApp for this one app.",
  "Tap Install, open RishteyZindagi and log in with your usual email, password or WhatsApp code.",
];

export default async function AppPage() {
  const v = await latest();
  const href = v?.url ?? "/downloads/RishteyZindagi.apk";
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Android App", path: "/app" }])} />
      <Section className="bg-rz-cream">
        <Container className="max-w-2xl text-center">
          <span className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-rz-maroon text-white">
            <Smartphone className="h-8 w-8" strokeWidth={1.8} />
          </span>
          <h1 className="mb-4 font-serif text-4xl font-bold text-rz-navy md:text-5xl">RishteyZindagi for Android</h1>
          <p className="mx-auto mb-8 max-w-xl text-[15.5px] leading-relaxed text-rz-muted">
            Your matches, interests and messages in one app. It uses the same account as the website, so everything stays in step on both.
          </p>
          <a
            href={href}
            download
            className="inline-flex items-center gap-2 rounded-md bg-rz-maroon px-7 py-3.5 text-base font-semibold text-white shadow-sm hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rz-maroon"
          >
            <Download className="h-5 w-5" /> Download for Android
          </a>
          <p className="mt-3 text-sm text-rz-muted">
            {v ? `Version ${v.versionName}${v.sizeMb ? ` · ${v.sizeMb} MB` : ""}` : "Latest version"} · Android 7.0 or newer
          </p>
        </Container>
      </Section>
      <Section className="!pt-0">
        <Container className="grid max-w-3xl gap-6 md:grid-cols-2">
          <div className="rounded-lg border border-rz-border bg-white p-6">
            <h2 className="mb-4 font-serif text-xl font-bold text-rz-navy">How to install</h2>
            <ol className="list-decimal space-y-3 pl-5 text-[15px] leading-relaxed text-rz-text">
              {STEPS.map((s) => <li key={s}>{s}</li>)}
            </ol>
          </div>
          <div className="space-y-4 rounded-lg border border-rz-border bg-white p-6">
            <div className="flex gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-rz-gold-deep" />
              <p className="text-[15px] leading-relaxed text-rz-text">Download the app only from this page. It is signed by RishteyZindagi, and your password and contact details are handled exactly as on the website.</p>
            </div>
            <div className="flex gap-3">
              <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-rz-gold-deep" />
              <p className="text-[15px] leading-relaxed text-rz-text">When a new version is out, the app tells you and links back here. Installing it keeps your login and data.</p>
            </div>
            {v?.notes?.length ? (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-rz-navy">What&apos;s new in {v.versionName}</h3>
                <ul className="list-disc space-y-1 pl-5 text-sm text-rz-muted">{v.notes.map((n) => <li key={n}>{n}</li>)}</ul>
              </div>
            ) : null}
          </div>
        </Container>
      </Section>
    </>
  );
}
