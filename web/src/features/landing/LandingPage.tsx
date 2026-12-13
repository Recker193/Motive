import { Link } from 'react-router-dom'
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  FileText,
  FolderOpen,
  Kanban,
  SlidersHorizontal,
} from 'lucide-react'
import { usePageTitle } from '@/lib/usePageTitle'
import { cn } from '@/lib/cn'
import { BrandMark } from '@/app-shell/BrandMark'
import { Badge, buttonClasses } from '@/components/ui'
import { HeroBackdrop, RevealHeadline, TiltGlare, ScrollProgressBar, ScrollReveal, StudioPrismStage, StudioTimelineStage } from '@/components/spatial'
import { LayeredParallaxScene, ParallaxDepthLayer } from '@/components/visual'
import { ACCENT_PALETTE, usePreferences } from '@/providers/PreferencesProvider'
import { LandingWalkthrough } from './LandingWalkthrough'

const FRAGMENTED_PROBLEMS = [
  {
    index: '01',
    tool: 'Writing scripts in one application',
    cost: 'Narration drafts drift out of sync with actual shot lists and edit cuts.',
  },
  {
    index: '02',
    tool: 'Organizing media in another',
    cost: 'A-roll takes, keyframes, and audio stems lose their connection to the scenes they serve.',
  },
  {
    index: '03',
    tool: 'Managing production tasks elsewhere',
    cost: 'Checklists live in generic boards with no link to the script or media being reviewed.',
  },
  {
    index: '04',
    tool: 'Tracking timelines and deadlines separately',
    cost: 'Sequence pacing and release milestones sit in disconnected spreadsheets and editors.',
  },
  {
    index: '05',
    tool: 'Losing context while switching between tools',
    cost: 'Every handoff between writing, asset prep, and assembly burns creative momentum.',
  },
]

const CONNECTED_PILLARS = [
  {
    label: 'Projects',
    detail: 'Structured workspaces initialized for video, podcast, article, or social.',
    to: '/app/projects',
  },
  {
    label: 'Scripts',
    detail: 'Markdown beat sheets and voiceover drafts linked directly to production tasks.',
    to: '/app/scripts',
  },
  {
    label: 'Media Assets',
    detail: '4K keyframes, A-roll, stems, and LUTs indexed by type, duration, and tags.',
    to: '/app/media',
  },
  {
    label: 'Production Workflows',
    detail: 'Seven-stage pipelines with checklists, priorities, and readiness checks.',
    to: '/app/production',
  },
  {
    label: 'Timelines',
    detail: 'Multi-track V1, V2, A1, and T1 sequences aligned with project due dates.',
    to: '/app/timeline',
  },
  {
    label: 'Tasks & Deadlines',
    detail: 'Cross-project queues surfacing overdue items and upcoming milestones.',
    to: '/app/production',
  },
]

export function LandingPage() {
  usePageTitle('Creative Production Studio')
  const { preferences, setAccent } = usePreferences()

  return (
    <div className="min-h-screen bg-paper text-ink overflow-x-clip">
      <ScrollProgressBar />

      {/* Public Editorial Header */}
      <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="inline-flex items-center rounded-lg">
            <BrandMark className="text-xl" />
          </Link>

          <nav aria-label="Landing page sections" className="hidden md:flex items-center gap-6 text-sm font-medium text-ink-muted">
            <a href="#problem" className="hover:text-ink-strong transition-colors">
              Problem
            </a>
            <a href="#approach" className="hover:text-ink-strong transition-colors">
              Approach
            </a>
            <a href="#walkthrough" className="hover:text-ink-strong transition-colors">
              Walkthrough
            </a>
            <a href="#capabilities" className="hover:text-ink-strong transition-colors">
              Capabilities
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <a
              href="#walkthrough"
              className="hidden sm:inline-flex text-sm font-medium text-ink-muted hover:text-ink-strong transition-colors"
            >
              See how it works
            </a>
            <Link
              to="/login"
              className="hidden sm:inline-flex text-sm font-medium text-ink-muted hover:text-ink-strong transition-colors"
            >
              Log in
            </Link>
            <Link to="/signup" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
              Sign up
            </Link>
            <Link to="/app" className={buttonClasses({ variant: 'primary', size: 'sm' })}>
              Open Motive
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* A. Asymmetric Editorial Hero (7 / 5 split) */}
        <section className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <HeroBackdrop />
          <LayeredParallaxScene pointerReactive perspective>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <ParallaxDepthLayer depth="background" className="lg:col-span-7 space-y-6">
              <p className="eyebrow text-accent-ink">Creative Production Platform</p>
              <h1
                className="font-display text-ink-strong leading-[1.03] tracking-[-0.03em]"
                style={{ fontSize: 'var(--text-display)' }}
              >
                <RevealHeadline text="One studio desk from first script to final cut." />
              </h1>
              <p className="text-base sm:text-lg leading-relaxed text-ink-muted max-w-xl text-pretty">
                Creative teams lose hours stitching together separate docs, asset folders, task boards, and timelines. Motive brings scripts, media, production stages, and sequence pacing into one organized workspace.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link to="/app" className={buttonClasses({ variant: 'primary', size: 'lg' })}>
                  Explore Motive
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <Link to="/signup" className={buttonClasses({ variant: 'secondary', size: 'lg' })}>
                  Sign up free
                </Link>
                <a
                  href="#walkthrough"
                  className={buttonClasses({ variant: 'secondary', size: 'lg' })}
                >
                  See how it works
                  <ArrowDown className="size-4" aria-hidden="true" />
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3">
                <span className="eyebrow">The creative suite</span>
                {['2D', '3D', 'Video', 'Promo', 'Publish'].map((app, i) => (
                  <Link
                    key={app}
                    to="/app/suite"
                    style={{ animationDelay: `${i * 0.35}s` }}
                    className="hero-chip rounded-full border border-line bg-card/80 px-3 py-1 font-mono text-[0.6875rem] uppercase tracking-wider text-ink-muted transition-colors hover:border-accent-ink hover:text-ink-strong"
                  >
                    {app}
                  </Link>
                ))}
              </div>
              </ParallaxDepthLayer>

            {/* Grounded Application Desk Preview (5 / 12) */}
            <ParallaxDepthLayer depth="midground" className="lg:col-span-5 space-y-4">
              <TiltGlare className="border border-line bg-card rounded-card p-5 shadow-soft space-y-4">
                <div className="flex items-center justify-between border-b border-line pb-3">
                  <div>
                    <p className="font-mono text-[0.625rem] uppercase tracking-wider text-accent-ink">
                      Active Workspace
                    </p>
                    <p className="font-display text-lg text-ink-strong">
                      Product Launch Video
                    </p>
                  </div>
                  <Badge tone="accent">In Production</Badge>
                </div>

                {/* Real workspace module links */}
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-lg border border-line bg-panel/60 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-ink-muted font-mono text-[0.625rem] uppercase">
                      <FileText className="size-3.5 text-accent-ink" aria-hidden="true" />
                      Scripts
                    </div>
                    <p className="font-medium text-ink-strong">2 active drafts</p>
                    <p className="text-[0.6875rem] text-ink-muted">Opening Hook · VO</p>
                  </div>

                  <div className="rounded-lg border border-line bg-panel/60 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-ink-muted font-mono text-[0.625rem] uppercase">
                      <FolderOpen className="size-3.5 text-accent-ink" aria-hidden="true" />
                      Media
                    </div>
                    <p className="font-medium text-ink-strong">6 cataloged assets</p>
                    <p className="text-[0.6875rem] text-ink-muted">4K A-roll · Stems · LUT</p>
                  </div>

                  <div className="rounded-lg border border-line bg-panel/60 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-ink-muted font-mono text-[0.625rem] uppercase">
                      <Kanban className="size-3.5 text-accent-ink" aria-hidden="true" />
                      Workflow
                    </div>
                    <p className="font-medium text-ink-strong">7 stages tracked</p>
                    <p className="text-[0.6875rem] text-ink-muted">Checklists & due dates</p>
                  </div>

                  <div className="rounded-lg border border-line bg-panel/60 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-ink-muted font-mono text-[0.625rem] uppercase">
                      <SlidersHorizontal className="size-3.5 text-accent-ink" aria-hidden="true" />
                      Timeline
                    </div>
                    <p className="font-medium text-ink-strong">4-track sequence</p>
                    <p className="text-[0.6875rem] text-ink-muted">V1 · V2 · A1 · T1</p>
                  </div>
                </div>

                <div className="pt-2 border-t border-line flex items-center justify-between text-xs">
                  <span className="font-mono text-ink-muted">Local workspace · No sign-in required</span>
                  <Link
                    to="/app"
                    className="inline-flex items-center gap-1 font-semibold text-accent-ink hover:text-ink-strong transition-colors"
                  >
                    Launch
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </TiltGlare>
            </ParallaxDepthLayer>
            </div>
          </LayeredParallaxScene>
        </section>

        {/* B. The Problem (5 / 7 Asymmetric Editorial Ledger) */}
        <section
          id="problem"
          className="border-t border-line bg-panel/45 py-16 lg:py-24"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <ScrollReveal>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
                <div className="lg:col-span-5 space-y-4">
                  <p className="eyebrow text-accent-ink">The Problem</p>
                  <h2
                    className="font-display text-ink-strong leading-[1.08]"
                    style={{ fontSize: 'var(--text-h1)' }}
                  >
                    Five disconnected tools for a single production.
                  </h2>
                  <p className="text-sm sm:text-base leading-relaxed text-ink-muted text-pretty">
                    Most creative projects fail to stay organized not because of a lack of talent, but because every stage lives in a separate silo.
                  </p>
                </div>

                <div className="lg:col-span-7 border-t border-line">
                  <ol className="divide-y divide-line border-b border-line">
                    {FRAGMENTED_PROBLEMS.map((item) => (
                      <li
                        key={item.index}
                        className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-baseline"
                      >
                        <span className="sm:col-span-1 font-mono text-xs text-accent-ink">
                          {item.index}
                        </span>
                        <p className="sm:col-span-5 font-medium text-ink-strong">
                          {item.tool}
                        </p>
                        <p className="sm:col-span-6 text-sm text-ink-muted leading-relaxed">
                          {item.cost}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* C. The Motive Approach (60 / 40 Connected Architecture + StudioPrism) */}
        <section id="approach" className="border-t border-line py-16 lg:py-24">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <ScrollReveal>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                <div className="lg:col-span-7 space-y-6">
                  <div className="space-y-3">
                    <p className="eyebrow text-accent-ink">The Motive Approach</p>
                    <h2
                      className="font-display text-ink-strong leading-[1.08]"
                      style={{ fontSize: 'var(--text-h1)' }}
                    >
                      Every asset, script beat, and deadline shares one project graph.
                    </h2>
                    <p className="text-sm sm:text-base leading-relaxed text-ink-muted max-w-2xl">
                      Instead of duplicating status across separate apps, Motive links your creative artifacts directly inside each project workspace—and aggregates them into cross-project views.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 border-t border-line pt-6">
                    {CONNECTED_PILLARS.map((pillar) => (
                      <div key={pillar.label} className="space-y-1">
                        <Link
                          to={pillar.to}
                          className="inline-flex items-center gap-1 font-display text-lg text-ink-strong hover:text-accent-ink transition-colors"
                        >
                          {pillar.label}
                          <ArrowUpRight className="size-3.5 text-ink-muted" aria-hidden="true" />
                        </Link>
                        <p className="text-xs leading-relaxed text-ink-muted">
                          {pillar.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <StudioPrismStage heightClassName="h-64 sm:h-72" />
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* D. Product Walkthrough */}
        <section
          id="walkthrough"
          className="border-t border-line bg-panel/35 py-16 lg:py-24"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl space-y-3">
              <p className="eyebrow text-accent-ink">Product Walkthrough</p>
              <h2
                className="font-display text-ink-strong leading-[1.08]"
                style={{ fontSize: 'var(--text-h1)' }}
              >
                Follow a project from initial template to timeline cut.
              </h2>
              <p className="text-sm sm:text-base text-ink-muted">
                Select any stage below to inspect how Motive connects your work—and jump straight into that view inside the app.
              </p>
            </div>

            <LandingWalkthrough />
          </div>
        </section>

        {/* E. Product Capabilities (Varied Editorial Layouts) */}
        <section id="capabilities" className="border-t border-line py-16 lg:py-24">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
            {/* Capability 1: 70 / 30 Cross-Project Operations */}
            <ScrollReveal>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <div className="lg:col-span-8 space-y-4">
                  <p className="eyebrow text-accent-ink">Cross-Project Visibility</p>
                  <h2
                    className="font-display text-ink-strong leading-[1.08]"
                    style={{ fontSize: 'var(--text-h2)' }}
                  >
                    Switch from a single project room to studio-wide oversight in one click.
                  </h2>
                  <p className="text-sm sm:text-base leading-relaxed text-ink-muted max-w-2xl">
                    Global sidebar views aggregate live data from every project workspace without duplicating storage. Completing a task in Production or editing a script in its workspace updates all views immediately.
                  </p>
                </div>

                <div className="lg:col-span-4 border-l border-line pl-6 space-y-3">
                  <p className="eyebrow">Global Destinations</p>
                  <ul className="space-y-2 text-sm">
                    {[
                      { label: 'Production Queue', to: '/app/production' },
                      { label: 'Media Catalog', to: '/app/media' },
                      { label: 'Scripts Index', to: '/app/scripts' },
                      { label: 'Master Timeline', to: '/app/timeline' },
                    ].map((dest) => (
                      <li key={dest.to}>
                        <Link
                          to={dest.to}
                          className="inline-flex items-center gap-1.5 font-medium text-ink-strong hover:text-accent-ink transition-colors"
                        >
                          {dest.label}
                          <ArrowUpRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </ScrollReveal>

            {/* Capability 2: 55 / 45 Curated Studio Appearance */}
            <ScrollReveal>
              <div className="border-t border-line pt-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-6 space-y-4">
                  <p className="eyebrow text-accent-ink">Studio Appearance</p>
                  <h2
                    className="font-display text-ink-strong leading-[1.08]"
                    style={{ fontSize: 'var(--text-h2)' }}
                  >
                    Nine curated studio accents, calibrated for light and dark rooms.
                  </h2>
                  <p className="text-sm sm:text-base leading-relaxed text-ink-muted">
                    Select an accent palette that fits your production environment. Every option preserves accessible text contrast and semantic status indicators, and persists locally across sessions.
                  </p>
                  <Link
                    to="/app/settings"
                    className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                  >
                    Customize in Settings
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="lg:col-span-6 border border-line bg-card rounded-card p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="eyebrow">Try an accent live</span>
                    <span className="font-mono text-xs text-accent-ink capitalize">
                      {preferences.accent}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {ACCENT_PALETTE.map((opt) => {
                      const active = preferences.accent === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAccent(opt.id)}
                          aria-pressed={active}
                          className={cn(
                            'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
                            active
                              ? 'border-accent bg-accent-surface text-ink-strong'
                              : 'border-line bg-panel/40 hover:border-line-strong text-ink',
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className="size-4 shrink-0 rounded-sm flex items-center justify-center"
                            style={{ backgroundColor: opt.hex }}
                          >
                            {active && <Check className="size-3 text-white" />}
                          </span>
                          <span className="truncate">{opt.name}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            </ScrollReveal>

            {/* Capability 3: 45 / 55 Multi-Track Sequence Space */}
            <ScrollReveal>
              <div className="border-t border-line pt-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-6 order-2 lg:order-1">
                  <StudioTimelineStage heightClassName="h-56 sm:h-64" />
                </div>

                <div className="lg:col-span-6 order-1 lg:order-2 space-y-4">
                  <p className="eyebrow text-accent-ink">Sequence Alignment</p>
                  <h2
                    className="font-display text-ink-strong leading-[1.08]"
                    style={{ fontSize: 'var(--text-h2)' }}
                  >
                    Keep video, overlays, stems, and captions aligned to real deadlines.
                  </h2>
                  <p className="text-sm sm:text-base leading-relaxed text-ink-muted">
                    Every clip in your project timeline connects back to cataloged media and production stages—so pacing, audio stems, and release dates stay synchronized.
                  </p>
                  <Link
                    to="/app/timeline"
                    className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                  >
                    Open Master Timeline
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* F. Final CTA */}
        <section className="border-t border-line bg-panel/55 py-16 lg:py-24">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <p className="eyebrow text-accent-ink">Ready for your next cut</p>
            <h2
              className="font-display text-ink-strong leading-[1.06]"
              style={{ fontSize: 'var(--text-h1)' }}
            >
              Bring your scripts, assets, production tasks, and timeline into one room.
            </h2>
            <p className="text-base text-ink-muted max-w-xl">
              Motive runs locally in your browser with sample projects preloaded—no account setup required.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link to="/app" className={buttonClasses({ variant: 'primary', size: 'lg' })}>
                Open Motive
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <a
                href="#walkthrough"
                className={buttonClasses({ variant: 'secondary', size: 'lg' })}
              >
                Revisit walkthrough
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4 text-xs text-ink-muted">
          <div className="flex items-center gap-3">
            <BrandMark className="text-base" />
            <span>Creative Production Studio</span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/app" className="hover:text-ink-strong transition-colors">
              Dashboard
            </Link>
            <Link to="/app/projects" className="hover:text-ink-strong transition-colors">
              Projects
            </Link>
            <Link to="/app/production" className="hover:text-ink-strong transition-colors">
              Production
            </Link>
            <Link to="/app/settings" className="hover:text-ink-strong transition-colors">
              Settings
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
