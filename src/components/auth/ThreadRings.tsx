/**
 * The auth pages' one decorative element: two rings drawn as a single gold thread — the "rishta" that ties two
 * lives together. Pure SVG, drawn once on load (skipped under prefers-reduced-motion via globals.css).
 */
export function ThreadRings({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 120" fill="none" aria-hidden className={className}>
      <path
        className="rz-thread"
        pathLength={1}
        d="M8 96 C 28 96, 40 60, 72 60 C 104 60, 112 92, 82 100 C 52 108, 40 74, 62 50 C 84 26, 124 30, 138 60 C 152 90, 186 96, 196 70 C 206 44, 178 26, 156 42 C 134 58, 140 92, 172 96 C 188 98, 204 96, 214 96"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
