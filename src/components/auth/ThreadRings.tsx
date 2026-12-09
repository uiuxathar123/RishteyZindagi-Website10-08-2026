/**
 * The auth pages' one decorative element: two rings drawn as a single gold thread — the "rishta" that ties two
 * lives together. Pure SVG, drawn once on load (skipped under prefers-reduced-motion via globals.css).
 */
export function ThreadRings({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 100" fill="none" aria-hidden className={className}>
      {/* thread in → first ring → second ring (interlocked) → thread out */}
      <path
        className="rz-thread"
        pathLength={1}
        d="M2 50 H58 A36 36 0 1 1 130 50 A36 36 0 1 1 58 50 M110 50 A36 36 0 1 1 182 50 A36 36 0 1 1 110 50 M182 50 H238"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
