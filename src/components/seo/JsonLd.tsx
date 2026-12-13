import { SITE_URL } from "@/lib/site";

/** Renders one schema.org JSON-LD block. `<` is escaped so content can never close the script tag. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

/** Site-wide identity for search engines: who we are and the site itself. */
export const ORGANIZATION_LD = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": `${SITE_URL}/#organization`,
  name: "RishteyZindagi",
  alternateName: "RishteyZindagi.com",
  url: SITE_URL,
  logo: `${SITE_URL}/icon.svg`,
  foundingDate: "2016",
  slogan: "Find a meaningful connection. Build a beautiful future.",
  description:
    "A verified Indian and NRI matrimonial platform serving India, UAE, Saudi Arabia, Qatar and Kuwait — bringing families together since 2016.",
  areaServed: ["IN", "AE", "SA", "QA", "KW"],
};

export const WEBSITE_LD = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${SITE_URL}/#website`,
  url: SITE_URL,
  name: "RishteyZindagi",
  inLanguage: "en-IN",
  publisher: { "@id": `${SITE_URL}/#organization` },
};

export function breadcrumbLd(items: Array<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${SITE_URL}${it.path}` })),
  };
}
