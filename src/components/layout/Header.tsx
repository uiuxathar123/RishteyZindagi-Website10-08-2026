"use client";

import { Container } from "@/components/ui/Container";
import { HeaderActions, useHeaderSession } from "./HeaderAuth";
import { cn } from "@/lib/utils";
import { ChevronDown, Heart, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

// Owner request (2026-12-09): About, Safety, How It Works and Blog live in a dropdown under Home.
// Matchmaking (Personal Matchmaking) sits after Membership at the owner's request (2026-11-09).
type NavLink = { href: string; label: string; children?: { href: string; label: string }[] };
const NAV_LINKS: NavLink[] = [
  {
    href: "/",
    label: "Home",
    children: [
      { href: "/about", label: "About" },
      { href: "/safety", label: "Safety" },
      { href: "/how-it-works", label: "How It Works" },
      { href: "/blog", label: "Blog" },
    ],
  },
  { href: "/search", label: "Search" },
  { href: "/membership", label: "Membership" },
  { href: "/personal-matchmaking", label: "Matchmaking" },
  { href: "/success-stories", label: "Success Stories" },
];

const isUnder = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
const groupActive = (pathname: string, link: NavLink) => isUnder(pathname, link.href) || Boolean(link.children?.some((c) => isUnder(pathname, c.href)));

/** Desktop dropdown: opens on hover, on click of the arrow, and from the keyboard; closes on Escape / outside click. */
function NavDropdown({ link, pathname }: { link: NavLink; pathname: string }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | null>(null);
  // A mouse that hovers and then clicks the arrow must not close the menu the hover just opened.
  const openedByHover = useRef(false);
  const active = groupActive(pathname, link);
  const menuId = `nav-menu-${link.label.toLowerCase().replace(/\s+/g, "-")}`;

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const enter = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    if (!open) openedByHover.current = true;
    setOpen(true);
  };
  const leave = () => {
    openedByHover.current = false;
    closeTimer.current = window.setTimeout(() => setOpen(false), 150);
  };
  const toggle = () => {
    if (openedByHover.current) {
      openedByHover.current = false;
      setOpen(true);
    } else setOpen((v) => !v);
  };

  return (
    <div ref={wrapRef} className="relative" onMouseEnter={enter} onMouseLeave={leave}>
      <div className="flex items-center gap-0.5">
        <Link
          href={link.href}
          aria-current={pathname === link.href ? "page" : undefined}
          className={cn(
            "rz-focus relative py-1.5 text-[14.5px] font-medium text-rz-text transition-colors hover:text-rz-maroon",
            active && "font-semibold text-rz-maroon"
          )}
        >
          {link.label}
          {active && <span className="absolute -bottom-0.5 left-0 right-0 h-0.5 rounded-full bg-rz-maroon" />}
        </Link>
        <button
          ref={btnRef}
          type="button"
          aria-label={`More pages under ${link.label}`}
          aria-expanded={open}
          aria-controls={menuId}
          onClick={toggle}
          className={cn("rz-focus flex h-7 w-6 items-center justify-center rounded text-rz-muted hover:text-rz-maroon", active && "text-rz-maroon")}
        >
          <ChevronDown className={cn("h-4 w-4 transition-transform duration-150", open && "rotate-180")} aria-hidden />
        </button>
      </div>
      <div
        id={menuId}
        className={cn(
          "absolute left-1/2 top-full z-header w-52 -translate-x-1/2 pt-3 transition-opacity duration-150",
          open ? "visible opacity-100" : "invisible opacity-0"
        )}
      >
        <ul className="rounded-lg border border-rz-border bg-white p-1.5 shadow-card-sm">
          {link.children?.map((c) => {
            const on = isUnder(pathname, c.href);
            return (
              <li key={c.href}>
                <Link
                  href={c.href}
                  aria-current={pathname === c.href ? "page" : undefined}
                  className={cn(
                    "rz-focus block rounded-md px-3 py-2.5 text-[14.5px] text-rz-text transition-colors hover:bg-rz-cream hover:text-rz-maroon",
                    on && "bg-rz-cream font-semibold text-rz-maroon"
                  )}
                >
                  {c.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

export function Logo({ variant = "default" }: { variant?: "default" | "inverted" }) {
  const inverted = variant === "inverted";
  return (
    <Link href="/" className="flex shrink-0 items-center gap-3">
      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-rz-gold bg-[#FFF3DE]">
        <Heart className="h-4 w-4 fill-rz-maroon text-rz-maroon" strokeWidth={0} />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="font-serif text-[20px] font-bold">
          <span className={inverted ? "text-white" : "text-rz-navy"}>Rishtey</span>
          <span className={inverted ? "text-rz-gold-soft" : "text-rz-maroon"}>Zindagi</span>
          <span className={inverted ? "text-white" : "text-rz-navy"}>.com</span>
        </span>
        <span className={cn("hidden text-[11px] sm:block", inverted ? "text-white/60" : "text-rz-muted")}>
          Find a meaningful connection. Build a beautiful future.
        </span>
      </span>
    </Link>
  );
}

/**
 * Public marketing header. The page itself is static; the right-hand actions
 * are a client island (see HeaderAuth) that asks the backend whether someone
 * is signed in — Dashboard / Log out for a member, Login / Create Profile
 * for a visitor.
 */
export function Header() {
  const [scrolled, setScrolled] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname() ?? "/";
  // Mobile: which group's sub-pages are shown — open by default when you are on one of them.
  const [mobileOpen, setMobileOpen] = useState<string | null>(null);
  const { session, logout, loggingOut } = useHeaderSession();
  const drawerRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const firstDrawerLinkRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
    const g = NAV_LINKS.find((l) => l.children?.some((c) => isUnder(pathname, c.href)));
    setMobileOpen(g ? g.href : null);
  }, [pathname]);

  // Body scroll lock + Escape-to-close + focus-first-link while the
  // mobile drawer is open. Click-outside is handled separately below.
  useEffect(() => {
    if (!drawerOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    firstDrawerLinkRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        toggleRef.current?.focus();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        drawerRef.current &&
        !drawerRef.current.contains(target) &&
        toggleRef.current &&
        !toggleRef.current.contains(target)
      ) {
        setDrawerOpen(false);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [drawerOpen]);

  return (
    <header
      className={cn(
        "sticky top-0 z-header bg-white transition-shadow duration-200",
        scrolled ? "shadow-card-sm" : "shadow-none border-b border-rz-navy/5"
      )}
    >
      <Container className="flex h-[76px] items-center justify-between gap-6">
        <Logo />

        <nav aria-label="Primary" className="hidden flex-1 items-center justify-center gap-5 xl:flex 2xl:gap-7">
          {NAV_LINKS.map((link) => {
            if (link.children) return <NavDropdown key={link.href} link={link} pathname={pathname} />;
            const active = isUnder(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={pathname === link.href ? "page" : undefined}
                className={cn(
                  "rz-focus relative py-1.5 text-[14.5px] font-medium text-rz-text transition-colors hover:text-rz-maroon",
                  active && "font-semibold text-rz-maroon"
                )}
              >
                {link.label}
                {active && (
                  <span className="absolute -bottom-0.5 left-0 right-0 h-0.5 rounded-full bg-rz-maroon" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-3 xl:flex">
          <HeaderActions session={session} onLogout={logout} loggingOut={loggingOut} layout="inline" />
        </div>

        <button
          ref={toggleRef}
          type="button"
          className="rz-focus flex h-10 w-10 items-center justify-center rounded-full text-rz-navy xl:hidden"
          aria-label={drawerOpen ? "Close menu" : "Open menu"}
          aria-expanded={drawerOpen}
          aria-controls="rz-mobile-drawer"
          onClick={() => setDrawerOpen((v) => !v)}
        >
          {drawerOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </Container>

      {/* Mobile drawer — inline disclosure panel (not a modal), so it
          collapses via max-height rather than an overlay. Reduced motion
          is handled globally (globals.css zeroes transition-duration
          under prefers-reduced-motion), so no extra handling is needed
          here beyond that shared rule. */}
      <div
        ref={drawerRef}
        id="rz-mobile-drawer"
        role="dialog"
        aria-modal="false"
        aria-label="Mobile navigation"
        className={cn(
          "overflow-hidden bg-white transition-[max-height] duration-300 ease-rz xl:hidden",
          drawerOpen ? "max-h-[640px] border-t border-rz-border" : "max-h-0"
        )}
      >
        <Container className="flex flex-col gap-1 py-4">
          {NAV_LINKS.map((link, i) => (
            <div key={link.href}>
              <div className="flex items-center">
                <Link
                  ref={i === 0 ? firstDrawerLinkRef : undefined}
                  href={link.href}
                  className={cn(
                    "rz-focus flex-1 rounded-md px-3 py-3 text-[15px] font-medium text-rz-text hover:bg-rz-peach/60",
                    pathname === link.href && "text-rz-maroon"
                  )}
                >
                  {link.label}
                </Link>
                {link.children && (
                  <button
                    type="button"
                    aria-label={`${mobileOpen === link.href ? "Hide" : "Show"} pages under ${link.label}`}
                    aria-expanded={mobileOpen === link.href}
                    onClick={() => setMobileOpen((v) => (v === link.href ? null : link.href))}
                    className="rz-focus flex h-11 w-11 items-center justify-center rounded-md text-rz-muted hover:bg-rz-peach/60"
                  >
                    <ChevronDown className={cn("h-5 w-5 transition-transform duration-150", mobileOpen === link.href && "rotate-180")} aria-hidden />
                  </button>
                )}
              </div>
              {link.children && mobileOpen === link.href && (
                <ul className="mb-1 ml-3 border-l-2 border-rz-border pl-2">
                  {link.children.map((c) => (
                    <li key={c.href}>
                      <Link
                        href={c.href}
                        className={cn(
                          "rz-focus block rounded-md px-3 py-2.5 text-[14.5px] text-rz-text hover:bg-rz-peach/60",
                          pathname === c.href && "font-semibold text-rz-maroon"
                        )}
                      >
                        {c.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          <div className="mt-2 flex gap-3 px-3 pb-2">
            <HeaderActions session={session} onLogout={logout} loggingOut={loggingOut} layout="stacked" />
          </div>
        </Container>
      </div>
    </header>
  );
}
