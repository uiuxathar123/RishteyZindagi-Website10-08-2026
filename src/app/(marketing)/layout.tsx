import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { JsonLd, ORGANIZATION_LD, WEBSITE_LD } from "@/components/seo/JsonLd";

/**
 * Chrome for every public, logged-out route (home, search, membership,
 * legal pages, blog, auth, …). Moved out of the root layout so the
 * logged-in dashboard and staff admin shells — which mount their own
 * navigation — never inherit the public header/footer.
 */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-1 flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-toast focus:rounded-md focus:bg-rz-navy focus:px-4 focus:py-2.5 focus:text-white"
      >
        Skip to main content
      </a>
      <JsonLd data={ORGANIZATION_LD} />
      <JsonLd data={WEBSITE_LD} />
      <Header />
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <Footer />
    </div>
  );
}
