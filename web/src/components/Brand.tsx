/**
 * Motive's visual identity: amber on wooden brown, a hard-shadowed "M" mark and
 * an all-caps wordmark. Kept in one place so the header, the login card and the
 * favicon all agree.
 */

export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="Motive mark"
      className="shrink-0"
    >
      <rect width="64" height="64" rx="14" style={{ fill: "var(--surface-card)" }} />
      <path d="M13 47V20l11 14 8-14 8 14 11-14v27" fill="none" style={{ stroke: "var(--accent)" }} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="13" y="51" width="38" height="4" rx="2" style={{ fill: "var(--accent)", opacity: 0.45 }} />
    </svg>
  );
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-3">
      <Mark size={compact ? 26 : 34} />
      <span className="flex flex-col leading-none">
        <span
          className={`font-display font-semibold tracking-tight text-motive-cream ${compact ? "text-xl" : "text-3xl"}`}
        >
          Motive
        </span>
        {compact ? null : (
          <span className="mt-1 font-mono text-[11px] uppercase tracking-[0.14em] text-motive-muted">
            one brief → one poster
          </span>
        )}
      </span>
    </span>
  );
}

export function PageFooter() {
  return (
    <footer className="mt-12 border-t border-motive-wood/60 pt-5 text-xs text-motive-cream/60">
      <p>
        Motive · HACKSTAGE 2026 · AI-assisted frontend. Concepts come from Claude when an AI key is set,
        otherwise from a labelled local mock; poster renders come from the Rust engine.
      </p>
    </footer>
  );
}
