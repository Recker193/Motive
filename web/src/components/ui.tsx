import type { ButtonHTMLAttributes, ReactNode } from "react";

export const CHROME = {
  // The same warm glow as the landing banner, behind every screen.
  page: "min-h-screen bg-motive-bg bg-[radial-gradient(ellipse_at_top_left,rgba(122,31,43,0.35),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(224,122,31,0.12),transparent_50%)] bg-fixed text-motive-cream",
  panel:
    "rounded-xl border border-motive-wood bg-gradient-to-br from-motive-wood/30 to-motive-wood/15 p-5 shadow-lg",
  muted: "text-motive-cream/80",
  focus:
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-motive-tangerine",
};

export function Spinner({ label = "Working" }: { label?: string }) {
  return (
    <span role="status" aria-label={label} className="inline-flex items-center">
      <span className="inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
    </span>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost";
  busy?: boolean;
  busyLabel?: string;
};

export function Button({
  variant = "primary",
  busy = false,
  busyLabel,
  children,
  className = "",
  disabled,
  ...rest
}: ButtonProps) {
  const variants = {
    primary: "bg-motive-tangerine text-motive-bg hover:bg-motive-tangerine/85 disabled:hover:bg-motive-tangerine",
    secondary:
      "bg-motive-wood text-motive-cream hover:bg-motive-wood/85 disabled:hover:bg-motive-wood",
    ghost:
      "bg-transparent text-motive-tangerine underline decoration-dotted underline-offset-4 hover:text-motive-tangerine",
  } as const;

  return (
    <button
      type="button"
      aria-busy={busy || undefined}
      disabled={disabled || busy}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${CHROME.focus} ${className}`}
      {...rest}
    >
      {busy ? <Spinner label={busyLabel ?? "Working"} /> : null}
      {busy ? (busyLabel ?? children) : children}
    </button>
  );
}

export function Panel({
  title,
  subtitle,
  children,
  aside,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className={CHROME.panel}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-motive-tangerine">{title}</h2>
          {subtitle ? <p className={`mt-1 text-sm ${CHROME.muted}`}>{subtitle}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "mock" | "accent";
}) {
  const tones = {
    neutral: "border-motive-wood text-motive-cream",
    mock: "border-motive-tangerine text-motive-tangerine",
    accent: "border-motive-velvet bg-motive-velvet text-motive-cream",
  } as const;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function TextField({
  id,
  label,
  hint,
  ...rest
}: {
  id: string;
  label: string;
  hint?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-motive-tangerine">
        {label}
      </label>
      {hint ? <p className={`mb-1 text-xs ${CHROME.muted}`}>{hint}</p> : null}
      <input
        id={id}
        className={`mt-1 w-full rounded-lg border border-motive-wood bg-motive-bg px-3 py-2 text-sm text-motive-cream placeholder:text-motive-cream/40 ${CHROME.focus}`}
        {...rest}
      />
    </div>
  );
}

export function ErrorBanner({
  message,
  onCheckServices,
  checking,
  probe,
}: {
  message: string;
  onCheckServices: () => void;
  checking: boolean;
  probe: string | null;
}) {
  return (
    <div
      role="alert"
      className="mt-4 rounded-xl border border-motive-velvet bg-motive-velvet/40 p-4 text-sm text-motive-cream"
    >
      <p className="font-semibold">Something went wrong</p>
      <p className="mt-1 break-words">{message}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={onCheckServices} busy={checking}>
          Check services
        </Button>
        {probe ? <span className="text-xs">{probe}</span> : null}
      </div>
    </div>
  );
}

export interface StepInfo {
  id: number;
  label: string;
}

export function Stepper({
  steps,
  current,
  furthest,
  onSelect,
}: {
  steps: readonly StepInfo[];
  current: number;
  furthest: number;
  onSelect: (id: number) => void;
}) {
  return (
    <nav aria-label="Demo steps">
      <ol className="flex flex-wrap gap-2">
        {steps.map((step) => {
          const isCurrent = step.id === current;
          const isDone = step.id < furthest;
          const reachable = step.id <= furthest;
          return (
            <li key={step.id}>
              <button
                type="button"
                onClick={() => reachable && onSelect(step.id)}
                disabled={!reachable}
                aria-current={isCurrent ? "step" : undefined}
                className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${CHROME.focus} ${
                  isCurrent
                    ? "border-motive-tangerine bg-motive-tangerine font-bold text-motive-bg"
                    : isDone
                      ? "border-motive-tangerine text-motive-tangerine hover:bg-motive-tangerine/10"
                      : "border-motive-wood text-motive-cream"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`grid size-5 place-items-center rounded-full text-xs ${
                    isCurrent ? "bg-motive-bg text-motive-tangerine" : "bg-motive-wood/40"
                  }`}
                >
                  {isDone ? "✓" : step.id}
                </span>
                <span>{step.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
