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
      <rect width="64" height="64" rx="14" fill="#2A1B12" />
      <path d="M13 47V20l11 14 8-14 8 14 11-14v27" fill="none" stroke="#FFAD00" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="13" y="51" width="38" height="4" rx="2" fill="#FF7A45" />
    </svg>
  );
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-3">
      <Mark size={compact ? 26 : 34} />
      <span className="flex flex-col leading-none">
        <span
          className={`font-black tracking-[0.22em] text-[#FFAD00] ${compact ? "text-lg" : "text-2xl"}`}
        >
          MOTIVE
        </span>
        {compact ? null : (
          <span className="mt-1 text-[11px] uppercase tracking-[0.18em] text-[#E8D5B7]/70">
            one brief → one poster
          </span>
        )}
      </span>
    </span>
  );
}

export function PageFooter() {
  return (
    <footer className="mt-12 border-t border-[#8B5A2B]/60 pt-5 text-xs text-[#E8D5B7]/60">
      <p>
        Motive · HACKSTAGE 2026 · AI-assisted frontend. Concepts come from a deterministic
        local mock, not a model; poster renders come from the Rust engine.
      </p>
    </footer>
  );
}
