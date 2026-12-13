"use client";

import { HeartHandshake, SlidersHorizontal, Users, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { FilterPanel, type AdvancedAccess } from "./FilterPanel";
import { PAGE_SIZE, SORT_OPTIONS, activeFilterCount, advancedFilterCount, parseFilters, toQuery, toSearchString, withoutAdvanced, type SearchFilters } from "./searchFilters";
import { Pager } from "@/components/profile/Pager";
import { ProfileCard } from "@/components/profile/ProfileCard";
import { fromSearchItem } from "@/components/profile/cardModel";
import { ApiErrorView } from "@/components/ui/AsyncView";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { EmptyState, ErrorState, ProfileCardSkeleton } from "@/components/ui/States";
import { api } from "@/lib/api/client";
import { useAsync } from "@/lib/api/hooks";
import type { Page, SearchItem } from "@/lib/api/types";

export function SearchClient() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const qs = sp.toString();
  const filters = useMemo(() => parseFilters(new URLSearchParams(qs)), [qs]);
  const apiKey = JSON.stringify(toQuery(filters, { forApi: true }));

  const results = useAsync(
    (signal) => api.get<Page<SearchItem>>("/search/profiles", { query: toQuery(filters, { forApi: true }), signal }),
    [apiKey]
  );

  // Which filters this caller may use (a UI hint — the server enforces the rule on every search).
  const accessState = useAsync((signal) => api.get<{ audience: "visitor" | "member"; advancedSearch: boolean }>("/search/access", { signal }), []);
  const here0 = toSearchString(filters);
  const access: AdvancedAccess = {
    allowed: accessState.data ? accessState.data.advancedSearch : true, // unknown yet → don't flash a lock; a 403 is handled below
    audience: accessState.data?.audience ?? "member",
    loginHref: `/login?next=${encodeURIComponent(here0 ? `/search?${here0}` : "/search")}`,
  };
  const entitlementBlocked =
    !!results.error && results.error.status === 403 && results.error.details.some((d) => d.path === "entitlement");

  const go = (next: SearchFilters) => {
    const s = toSearchString(next);
    router.push(s ? `${pathname}?${s}` : pathname);
  };
  const reset = () => router.push(pathname);

  const data = results.data;
  const cards = useMemo(() => (data ? data.items.map(fromSearchItem) : []), [data]);
  const visitor = !!data && data.items.length > 0 && data.items.every((i) => i.audience === "anonymous");
  const sortValue = `${filters.sortBy}:${filters.sortDir}`;
  const here = toSearchString(filters);
  const loginNext = here ? `/search?${here}` : "/search";
  const count = activeFilterCount(filters);
  // Mobile: filters open as a full-height sheet instead of pushing the results down.
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => {
    if (!sheetOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheetOpen(false);
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [sheetOpen]);

  return (
    <Container className="py-8 md:py-12">
      <div className="mb-6 flex flex-col gap-2 border-b border-rz-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold text-rz-navy md:text-3xl">Search Profiles</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-rz-muted" aria-live="polite">
            <Users className="h-4 w-4" />
            {data ? `${data.total} profile${data.total === 1 ? "" : "s"} ${count ? "match your filters" : "found"}` : results.loading ? "Searching…" : "—"}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-rz-muted">
          Sort by
          <select
            className="rz-focus rounded-md border border-rz-border bg-white px-3 py-2 text-sm text-rz-text"
            value={sortValue}
            onChange={(e) => {
              const [sortBy, sortDir] = e.target.value.split(":") as [SearchFilters["sortBy"], SearchFilters["sortDir"]];
              go({ ...filters, sortBy, sortDir, page: 1 });
            }}
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-8 lg:grid-cols-[260px_1fr]">
        {/* Mobile: a sticky "Filters" button that opens a full-height sheet */}
        <div className="sticky top-[76px] z-20 -mx-4 bg-rz-cream/95 px-4 py-2 backdrop-blur lg:hidden">
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-haspopup="dialog"
            className="rz-focus flex w-full items-center justify-between rounded-full border border-rz-border bg-white px-4 py-2.5 text-sm font-semibold text-rz-navy shadow-sm"
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4" /> Filters
            </span>
            {count > 0 && <span className="rounded-full bg-rz-maroon px-2 py-0.5 text-[11px] font-bold text-white">{count} on</span>}
          </button>
        </div>
        {sheetOpen && (
          <div role="dialog" aria-modal="true" aria-label="Search filters" className="fixed inset-0 z-modal flex flex-col bg-white lg:hidden">
            <div className="flex items-center justify-between border-b border-rz-border px-4 py-3">
              <p className="flex items-center gap-2 font-serif text-lg font-semibold text-rz-navy">
                <SlidersHorizontal className="h-4 w-4" /> Filters
              </p>
              <button type="button" aria-label="Close filters" onClick={() => setSheetOpen(false)} className="rz-focus flex h-10 w-10 items-center justify-center rounded-full text-rz-navy hover:bg-rz-cream">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <FilterPanel
                idPrefix="m"
                value={filters}
                onApply={(f) => {
                  setSheetOpen(false);
                  go(f);
                }}
                onReset={() => {
                  setSheetOpen(false);
                  reset();
                }}
                access={access}
              />
            </div>
          </div>
        )}

        <aside className="hidden lg:block">
          <div className="sticky top-24 rounded-lg border border-rz-border bg-white p-5">
            <p className="mb-4 flex items-center gap-2 font-serif text-base font-semibold text-rz-navy">
              <SlidersHorizontal className="h-4 w-4" /> Filters
            </p>
            <FilterPanel idPrefix="d" value={filters} onApply={go} onReset={reset} access={access} />
          </div>
        </aside>

        <div className="min-w-0">
          {visitor && (
            <div className="mb-5 rounded-lg border border-rz-gold/40 bg-rz-champagne/50 px-4 py-3 text-sm text-rz-navy">
              You&apos;re browsing as a visitor, so photos, names and full details are hidden.{" "}
              <Link href={`/login?next=${encodeURIComponent(loginNext)}`} className="rz-focus font-semibold text-rz-maroon underline underline-offset-2">
                Log in
              </Link>{" "}
              or{" "}
              <Link href="/signup" className="rz-focus font-semibold text-rz-maroon underline underline-offset-2">
                create a free profile
              </Link>{" "}
              to see more.
            </div>
          )}

          {entitlementBlocked ? (
            <div role="alert" className="rounded-lg border border-rz-gold/40 bg-rz-champagne/50 p-6 text-center" data-testid="advanced-search-blocked">
              <h2 className="font-serif text-lg font-semibold text-rz-navy">Advanced search needs a plan</h2>
              <p className="mt-1 text-sm text-rz-text">
                {results.error?.friendlyMessage} {advancedFilterCount(filters) > 0 ? `This link uses ${advancedFilterCount(filters)} advanced filter${advancedFilterCount(filters) === 1 ? "" : "s"}.` : ""}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                <Button variant="outline" size="sm" onClick={() => go(withoutAdvanced(filters))}>
                  Search without them
                </Button>
                {access.audience === "visitor" ? (
                  <Link href={access.loginHref} className="rz-focus text-sm font-semibold text-rz-maroon underline underline-offset-2">Log in</Link>
                ) : (
                  <Link href="/membership" className="rz-focus text-sm font-semibold text-rz-maroon underline underline-offset-2">See plans</Link>
                )}
              </div>
            </div>
          ) : data === null && results.loading ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Loading profiles">
              {Array.from({ length: 6 }).map((_, i) => (
                <ProfileCardSkeleton key={i} />
              ))}
            </div>
          ) : data === null && results.error ? (
            results.error.kind === "validation" ? (
              <ErrorState
                title="Those filters can't be used"
                description={results.error.friendlyMessage}
                onRetry={reset}
              />
            ) : (
              <ApiErrorView error={results.error} onRetry={results.reload} />
            )
          ) : data && data.items.length === 0 ? (
            <EmptyState
              title="No profiles found"
              description={count ? "Try widening your age range or clearing a filter." : "No members are visible yet. Check back soon."}
              action={count ? <Button variant="outline" size="sm" onClick={reset}>Clear all filters</Button> : undefined}
            />
          ) : data ? (
            <div className={results.loading ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={results.loading}>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3">
                {cards.map((c) => (
                  <ProfileCard key={c.profileId} profile={c} loginNext={loginNext} />
                ))}
                {visitor && data.page === data.totalPages && (
                  <div className="flex flex-col justify-center rounded-lg border border-dashed border-rz-maroon/40 bg-white p-6 text-center sm:min-h-[260px]">
                    <HeartHandshake className="mx-auto h-8 w-8 text-rz-maroon" strokeWidth={1.6} aria-hidden />
                    <p className="mt-3 font-serif text-lg font-semibold text-rz-navy">Let the right match find you</p>
                    <p className="mt-1 text-sm text-rz-muted">Create a free profile and we&apos;ll recommend members who fit what you&apos;re looking for.</p>
                    <Link href="/signup" className="rz-focus mx-auto mt-4 inline-flex h-10 items-center rounded-full bg-rz-maroon px-5 text-sm font-semibold text-white hover:bg-rz-maroon-dark">
                      Create free profile
                    </Link>
                  </div>
                )}
              </div>
              {results.error && (
                <p role="alert" className="mt-4 text-sm text-rz-danger">
                  Couldn&apos;t refresh: {results.error.friendlyMessage}
                </p>
              )}
              <Pager page={data.page} totalPages={data.totalPages} disabled={results.loading} onPage={(p) => go({ ...filters, page: p })} label="Search results pages" />
              <p className="mt-2 text-center text-xs text-rz-muted">
                Showing {(data.page - 1) * PAGE_SIZE + 1}–{(data.page - 1) * PAGE_SIZE + data.items.length} of {data.total}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </Container>
  );
}
