import { Check, Eye, MoreHorizontal, Trash2, Copy, SlidersHorizontal } from 'lucide-react'
import { Badge, Dropdown, type DropdownItem } from '@/components/ui'
import { SpatialCard } from '@/components/spatial'
import { cn } from '@/lib/cn'
import type { MediaAsset } from '../types'
import { formatBytes, formatDuration, getAssetTypeMeta } from './mediaUtils'

interface MediaAssetCardProps {
  asset: MediaAsset
  /** Number of timeline clips that reference this asset. */
  usageCount: number
  view: 'grid' | 'list'
  selected: boolean
  onToggleSelect: () => void
  onPreview: () => void
  onAddToTimeline: () => void
  onCopyName: () => void
  onRemove: () => void
}

export function MediaAssetCard({
  asset,
  usageCount,
  view,
  selected,
  onToggleSelect,
  onPreview,
  onAddToTimeline,
  onCopyName,
  onRemove,
}: MediaAssetCardProps) {
  const meta = getAssetTypeMeta(asset.type)
  const Icon = meta.icon
  const isList = view === 'list'

  const menuItems: DropdownItem[] = [
    {
      key: 'preview',
      label: 'Preview asset',
      icon: <Eye className="size-4" />,
      onSelect: onPreview,
    },
    {
      key: 'timeline',
      label: 'Add to timeline',
      icon: <SlidersHorizontal className="size-4" />,
      onSelect: onAddToTimeline,
    },
    {
      key: 'copy',
      label: 'Copy filename',
      icon: <Copy className="size-4" />,
      onSelect: onCopyName,
    },
    {
      key: 'remove',
      label: 'Remove from list',
      icon: <Trash2 className="size-4" />,
      tone: 'danger',
      onSelect: onRemove,
    },
  ]

  if (isList) {
    return (
      <div
        className={cn(
          'flex items-center gap-3 rounded-card border bg-card px-4 py-3 transition-colors',
          selected ? 'border-accent bg-accent/5' : 'border-line hover:border-line-strong',
        )}
      >
        <button
          type="button"
          role="checkbox"
          aria-checked={selected}
          aria-label={`Select ${asset.name}`}
          onClick={onToggleSelect}
          className={cn(
            'flex size-5 shrink-0 items-center justify-center rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
            selected
              ? 'border-accent bg-accent text-accent-contrast'
              : 'border-line-strong bg-sunken hover:border-accent-ink',
          )}
        >
          {selected && <Check className="size-3.5" aria-hidden="true" />}
        </button>

        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-sunken border border-line text-accent-ink">
          <Icon className="size-4" aria-hidden="true" />
        </span>

        <button
          type="button"
          onClick={onPreview}
          className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:underline"
        >
          <p className="truncate text-sm font-medium text-ink-strong hover:text-accent-ink transition-colors">
            {asset.name}
          </p>
          <p className="truncate text-xs text-ink-muted">
            {asset.category} · {formatBytes(asset.sizeBytes)}
            {asset.durationSec ? ` · ${formatDuration(asset.durationSec)}` : ''}
            {asset.dimensions ? ` · ${asset.dimensions}` : ''}
            {usageCount > 0
              ? ` · on timeline ×${usageCount}`
              : ''}
          </p>
        </button>

        <div className="hidden sm:flex items-center gap-2 shrink-0">
          <Badge tone={meta.tone}>{meta.label}</Badge>
        </div>

        <Dropdown
          items={menuItems}
          label={`Actions for ${asset.name}`}
          align="end"
          trigger={
            <button
              type="button"
              aria-label={`More actions for ${asset.name}`}
              className="inline-flex size-8 items-center justify-center rounded-lg text-ink-muted hover:bg-sunken hover:text-ink-strong transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70"
            >
              <MoreHorizontal className="size-4" aria-hidden="true" />
            </button>
          }
        />
      </div>
    )
  }

  return (
    <SpatialCard
      tone="card"
      interactive
      maxTilt={2.5}
      className={cn(
        'group relative overflow-hidden p-4 transition-colors',
        selected && 'ring-2 ring-accent border-accent',
      )}
    >
      {/* Visual thumbnail surface */}
      <div className="relative mb-3 flex h-32 items-center justify-center overflow-hidden rounded-xl border border-line bg-sunken">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(circle_at_30%_25%,color-mix(in_oklab,var(--accent)_14%,transparent),transparent_62%),radial-gradient(circle_at_80%_80%,color-mix(in_oklab,var(--wood)_12%,transparent),transparent_55%)]"
        />
        <button
          type="button"
          onClick={onPreview}
          aria-label={`Preview ${asset.name}`}
          className="relative z-10 flex size-full flex-col items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70"
        >
          <Icon className="size-8 text-accent-ink transition-transform duration-200 group-hover:scale-105" aria-hidden="true" />
          {asset.durationSec !== undefined && (
            <span className="rounded-full bg-card/85 px-2 py-0.5 font-mono text-[0.6875rem] text-ink-strong border border-line">
              {formatDuration(asset.durationSec)}
            </span>
          )}
        </button>

        {/* Selection checkbox */}
        <button
          type="button"
          role="checkbox"
          aria-checked={selected}
          aria-label={`Select ${asset.name}`}
          onClick={onToggleSelect}
          className={cn(
            'absolute top-2.5 left-2.5 z-20 flex size-5 items-center justify-center rounded border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
            selected
              ? 'border-accent bg-accent text-accent-contrast opacity-100'
              : 'border-line-strong bg-card/90 opacity-85 group-hover:opacity-100',
          )}
        >
          {selected && <Check className="size-3.5" aria-hidden="true" />}
        </button>

        <div className="absolute top-2 right-2 z-20">
          <Dropdown
            items={menuItems}
            label={`Actions for ${asset.name}`}
            align="end"
            trigger={
              <button
                type="button"
                aria-label={`More actions for ${asset.name}`}
                className="inline-flex size-7 items-center justify-center rounded-lg bg-card/90 border border-line text-ink-muted hover:text-ink-strong transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70"
              >
                <MoreHorizontal className="size-4" aria-hidden="true" />
              </button>
            }
          />
        </div>
      </div>

      <button
        type="button"
        onClick={onPreview}
        className="block w-full text-left focus-visible:outline-none"
      >
        <div className="flex items-center justify-between gap-2 mb-1">
          <Badge tone={meta.tone}>{meta.label}</Badge>
          <span className="font-mono text-[0.6875rem] text-ink-muted">
            {formatBytes(asset.sizeBytes)}
          </span>
        </div>
        <h3 className="truncate text-sm font-medium text-ink-strong group-hover:text-accent-ink transition-colors">
          {asset.name}
        </h3>
        <p className="truncate text-xs text-ink-muted mt-0.5">{asset.category}</p>
        {usageCount > 0 && (
          <p className="mt-1 font-mono text-[0.6875rem] text-accent-ink">
            Used in {usageCount} timeline clip{usageCount === 1 ? '' : 's'}
          </p>
        )}
      </button>
    </SpatialCard>
  )
}
