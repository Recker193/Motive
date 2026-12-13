import { SlidersHorizontal } from 'lucide-react'
import { Dialog, Badge, Button } from '@/components/ui'
import { formatDate } from '@/lib/format'
import type { MediaAsset, TimelineClip } from '../types'
import { formatBytes, formatDuration, getAssetTypeMeta } from './mediaUtils'

interface MediaPreviewDialogProps {
  asset: MediaAsset | null
  /** Clips on this project's timeline that reference the asset. */
  linkedClips?: TimelineClip[]
  onClose: () => void
  onAddToTimeline?: (asset: MediaAsset) => void
}

export function MediaPreviewDialog({
  asset,
  linkedClips = [],
  onClose,
  onAddToTimeline,
}: MediaPreviewDialogProps) {
  if (!asset) return null

  const meta = getAssetTypeMeta(asset.type)
  const Icon = meta.icon

  return (
    <Dialog
      open={Boolean(asset)}
      onClose={onClose}
      title={asset.name}
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-ink-muted">
            Frontend preview · remote media streaming pending backend integration
          </span>
          <div className="flex items-center gap-2">
            {onAddToTimeline && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  onAddToTimeline(asset)
                  onClose()
                }}
              >
                <SlidersHorizontal className="size-4" aria-hidden="true" />
                Add to Timeline
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Visual preview surface */}
        <div className="relative flex h-56 flex-col items-center justify-center overflow-hidden rounded-xl border border-line bg-sunken p-6 text-center">
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_35%_25%,color-mix(in_oklab,var(--accent)_16%,transparent),transparent_60%),radial-gradient(circle_at_75%_80%,color-mix(in_oklab,var(--wood)_14%,transparent),transparent_55%)]"
          />
          <div className="relative z-10 flex flex-col items-center gap-3">
            <span className="inline-flex size-14 items-center justify-center rounded-2xl border border-line bg-card/90 text-accent-ink shadow-soft">
              <Icon className="size-7" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <p className="text-sm font-medium text-ink-strong">{asset.name}</p>
              <p className="font-mono text-xs text-ink-muted">
                {asset.mimeType}
                {asset.dimensions ? ` · ${asset.dimensions}` : ''}
                {asset.durationSec !== undefined ? ` · ${formatDuration(asset.durationSec)}` : ''}
              </p>
            </div>
          </div>
        </div>

        <p className="text-sm text-ink">{asset.description}</p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 rounded-xl border border-line bg-panel/60 p-4 text-sm">
          <div>
            <p className="eyebrow mb-1">Type</p>
            <Badge tone={meta.tone}>{meta.label}</Badge>
          </div>
          <div>
            <p className="eyebrow mb-1">Category</p>
            <p className="text-ink-strong font-medium">{asset.category}</p>
          </div>
          <div>
            <p className="eyebrow mb-1">Size</p>
            <p className="font-mono text-ink-muted">{formatBytes(asset.sizeBytes)}</p>
          </div>
          <div>
            <p className="eyebrow mb-1">Added</p>
            <p className="text-ink-muted">{formatDate(new Date(asset.createdAt).toISOString())}</p>
          </div>
        </div>

        {linkedClips.length > 0 && (
          <div className="space-y-2 rounded-xl border border-line bg-panel/60 p-4">
            <p className="eyebrow">Used in {linkedClips.length} timeline clip{linkedClips.length === 1 ? '' : 's'}</p>
            <ul className="space-y-1.5">
              {linkedClips.map((clip) => (
                <li
                  key={clip.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-line bg-card px-3 py-2 text-sm"
                >
                  <span className="min-w-0 truncate text-ink-strong">{clip.title}</span>
                  <span className="shrink-0 font-mono text-xs text-ink-muted">
                    {clip.startSec}s · {clip.durationSec}s
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {asset.tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="eyebrow mr-1">Tags</span>
            {asset.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-line bg-sunken px-2.5 py-0.5 font-mono text-xs text-ink-muted"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  )
}
