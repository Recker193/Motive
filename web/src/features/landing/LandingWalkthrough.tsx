import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  Clapperboard,
  FileText,
  FolderOpen,
  Kanban,
  SlidersHorizontal,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { Badge, buttonClasses } from '@/components/ui'
import { ProductionPipelineStage } from '@/components/spatial'
import { LayeredParallaxScene, ParallaxDepthLayer } from '@/components/visual'

interface WalkthroughStep {
  id: string
  number: string
  title: string
  summary: string
  detail: string
  appPath: string
  appLabel: string
  icon: typeof Clapperboard
}

const WALKTHROUGH_STEPS: WalkthroughStep[] = [
  {
    id: 'project',
    number: '01',
    title: 'Create or select a project',
    summary: 'Start from a structured template for video, podcast, article, or social.',
    detail:
      'Every project initializes a dedicated workspace with pre-wired media categories, script drafts, production stages, and timeline tracks.',
    appPath: '/app/projects/new',
    appLabel: 'Create a project',
    icon: Clapperboard,
  },
  {
    id: 'media',
    number: '02',
    title: 'Organize its creative assets',
    summary: 'Catalog keyframes, A-roll footage, audio stems, and production docs.',
    detail:
      'Filter by asset type, inspect technical metadata like resolution and duration, and send footage straight to your sequence timeline.',
    appPath: '/app/media',
    appLabel: 'Browse Media Library',
    icon: FolderOpen,
  },
  {
    id: 'script',
    number: '03',
    title: 'Write and manage a script',
    summary: 'Draft scenes, dialogue, and voiceover cues in markdown.',
    detail:
      'Keep multiple scripts per project with live word counts and direct links to the production tasks that depend on each section.',
    appPath: '/app/scripts',
    appLabel: 'Open Scripts',
    icon: FileText,
  },
  {
    id: 'workflow',
    number: '04',
    title: 'Move through production stages',
    summary: 'Track deliverables from ideation to review and release.',
    detail:
      'Each task carries checklists, priority, assignee, due dates, and readiness checks linked to your actual scripts and media.',
    appPath: '/app/production',
    appLabel: 'View Production',
    icon: Kanban,
  },
  {
    id: 'timeline',
    number: '05',
    title: 'Track work through the timeline',
    summary: 'Align video, overlay, audio, and caption tracks with project deadlines.',
    detail:
      'See multi-track sequence pacing alongside upcoming milestones across every active project in your studio.',
    appPath: '/app/timeline',
    appLabel: 'Open Timeline',
    icon: SlidersHorizontal,
  },
]

export function LandingWalkthrough() {
  const [activeId, setActiveId] = useState<string>(WALKTHROUGH_STEPS[0].id)
  const activeIndex = Math.max(
    0,
    WALKTHROUGH_STEPS.findIndex((step) => step.id === activeId),
  )
  const activeStep = WALKTHROUGH_STEPS[activeIndex] ?? WALKTHROUGH_STEPS[0]

  return (
    <LayeredParallaxScene pointerReactive>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
      {/* Left: Connected 5-step vertical narrative (5 cols) */}
      <div className="lg:col-span-5">
        <ol className="relative border-l border-line ml-3 space-y-2" aria-label="Production journey">
          {WALKTHROUGH_STEPS.map((step) => {
            const isSelected = step.id === activeStep.id
            const Icon = step.icon
            return (
              <li key={step.id} className="relative pl-6">
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute -left-[5px] top-5 size-2.5 rounded-full border-2 border-paper transition-colors',
                    isSelected ? 'bg-accent' : 'bg-line-strong',
                  )}
                />
                <button
                  type="button"
                  onClick={() => setActiveId(step.id)}
                  aria-pressed={isSelected}
                  className={cn(
                    'w-full text-left rounded-xl px-4 py-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
                    isSelected
                      ? 'bg-panel border border-line-strong'
                      : 'hover:bg-panel/50 border border-transparent',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[0.6875rem] uppercase tracking-wider text-accent-ink">
                      Step {step.number}
                    </span>
                    <Icon
                      className={cn(
                        'size-4',
                        isSelected ? 'text-accent-ink' : 'text-ink-muted',
                      )}
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-1 font-display text-lg text-ink-strong">{step.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">{step.summary}</p>
                </button>
              </li>
            )
          })}
        </ol>
      </div>

      {/* Right: Grounded interactive workspace preview for the selected step (7 cols) */}
      <ParallaxDepthLayer depth="midground" className="lg:col-span-7 space-y-4">
        <ProductionPipelineStage activeStepIndex={activeIndex} heightClassName="h-44 sm:h-48" />
        <div className="border border-line bg-card rounded-card p-6 sm:p-8 space-y-6 shadow-soft">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
          <div className="space-y-1.5">
            <p className="eyebrow text-accent-ink">
              Stage {activeStep.number} · Connected Workspace
            </p>
            <h3 className="font-display text-2xl text-ink-strong">{activeStep.title}</h3>
          </div>
          <Link
            to={activeStep.appPath}
            className={buttonClasses({ variant: 'primary', size: 'sm' })}
          >
            {activeStep.appLabel}
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </header>

        <p className="text-sm leading-relaxed text-ink">{activeStep.detail}</p>

        {/* Grounded UI representation matching real Motive components */}
        <div className="border border-line bg-panel/45 rounded-xl p-5 space-y-4">
          {activeStep.id === 'project' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-mono text-ink-muted">
                <span>PROJECT TEMPLATE</span>
                <span>4 STUDIO PRESETS</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { name: 'Video Production', tag: '4K A-roll & cuts', active: true },
                  { name: 'Podcast & Audio', tag: 'Stems & voiceover', active: false },
                  { name: 'Editorial Article', tag: 'Drafts & beats', active: false },
                  { name: 'Social Cutdown', tag: 'Short-form pacing', active: false },
                ].map((tpl) => (
                  <div
                    key={tpl.name}
                    className={cn(
                      'rounded-lg border px-3 py-2.5 text-left',
                      tpl.active
                        ? 'border-accent bg-accent-surface'
                        : 'border-line bg-card',
                    )}
                  >
                    <p className="text-xs font-semibold text-ink-strong">{tpl.name}</p>
                    <p className="text-[0.6875rem] text-ink-muted">{tpl.tag}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeStep.id === 'media' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-mono text-ink-muted">
                <span>WORKSPACE ASSETS</span>
                <span>INDEXED BY TYPE</span>
              </div>
              <div className="divide-y divide-line border-y border-line bg-card rounded-lg px-3">
                {[
                  { name: 'Product_KeyFrame_01.png', meta: 'Image · 3840 × 2160 · 4.8 MB' },
                  { name: 'Product_ARoll_Take04.mp4', meta: 'Video · 0:46 · 24fps' },
                  { name: 'Ambient_Pulse_Stem.wav', meta: 'Audio · 1:32 · -18 LUFS' },
                ].map((asset) => (
                  <div key={asset.name} className="py-2.5 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-ink-strong truncate">
                      {asset.name}
                    </span>
                    <span className="font-mono text-[0.6875rem] text-ink-muted shrink-0">
                      {asset.meta}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeStep.id === 'script' && (
            <div className="space-y-3 bg-card border border-line rounded-lg p-4">
              <div className="flex items-center justify-between border-b border-line pb-2">
                <span className="text-xs font-semibold text-ink-strong">
                  Product Launch Video — Main Script
                </span>
                <Badge tone="accent">2 linked tasks</Badge>
              </div>
              <div className="font-mono text-xs leading-relaxed text-ink space-y-1.5">
                <p className="text-accent-ink">## 01. Opening Hook</p>
                <p className="text-ink-muted">[VISUAL: Slow push-in on workspace desk]</p>
                <p>
                  Every creative tool promises speed, yet most teams spend half their day
                  stitching together disconnected apps.
                </p>
              </div>
            </div>
          )}

          {activeStep.id === 'workflow' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-mono text-ink-muted">
                <span>7-STAGE PIPELINE</span>
                <span>CHECKLIST READINESS</span>
              </div>
              <div className="space-y-2">
                {[
                  {
                    title: 'Lock creative angle & audience hook',
                    stage: 'Completed',
                    done: true,
                    tone: 'success' as const,
                  },
                  {
                    title: 'Finalize shot list & beat sheet',
                    stage: 'Review',
                    done: false,
                    tone: 'danger' as const,
                  },
                  {
                    title: 'Assemble rough cut on timeline',
                    stage: 'Production',
                    done: false,
                    tone: 'accent' as const,
                  },
                ].map((task) => (
                  <div
                    key={task.title}
                    className="flex items-center justify-between gap-3 rounded-lg border border-line bg-card px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={cn(
                          'size-4 rounded border flex items-center justify-center shrink-0',
                          task.done
                            ? 'border-accent bg-accent text-accent-contrast'
                            : 'border-line-strong',
                        )}
                      >
                        {task.done && <Check className="size-3" aria-hidden="true" />}
                      </span>
                      <span
                        className={cn(
                          'text-xs font-medium truncate',
                          task.done ? 'line-through text-ink-muted' : 'text-ink-strong',
                        )}
                      >
                        {task.title}
                      </span>
                    </div>
                    <Badge tone={task.tone}>{task.stage}</Badge>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeStep.id === 'timeline' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-mono text-ink-muted">
                <span>MULTI-TRACK SEQUENCE</span>
                <span>0:25 RUNTIME</span>
              </div>
              <div className="space-y-1.5 bg-card border border-line rounded-lg p-3">
                {[
                  { track: 'V1 · Main Video', label: 'Opening Push-In + Walkthrough', left: '0%', width: '88%', tone: 'bg-accent/25 border-accent/50' },
                  { track: 'V2 · Overlays', label: 'KeyFrame_01 + UI Callout', left: '12%', width: '64%', tone: 'bg-wood/20 border-wood/40' },
                  { track: 'A1 · Score & VO', label: 'Ambient_Pulse_Stem.wav', left: '0%', width: '100%', tone: 'bg-success/20 border-success/40' },
                  { track: 'T1 · Captions', label: 'Hook Title & Tagline', left: '4%', width: '76%', tone: 'bg-sunken border-line-strong' },
                ].map((row) => (
                  <div key={row.track} className="grid grid-cols-12 items-center gap-2">
                    <span className="col-span-4 truncate font-mono text-[0.625rem] text-ink-muted">
                      {row.track}
                    </span>
                    <div className="col-span-8 relative h-5 rounded bg-sunken/70 overflow-hidden">
                      <div
                        style={{ left: row.left, width: row.width }}
                        className={cn(
                          'absolute top-0.5 bottom-0.5 rounded-sm border px-1.5 flex items-center text-[0.625rem] text-ink-strong truncate',
                          row.tone,
                        )}
                      >
                        {row.label}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          </div>
        </div>
      </ParallaxDepthLayer>
    </div>
    </LayeredParallaxScene>
  )
}
