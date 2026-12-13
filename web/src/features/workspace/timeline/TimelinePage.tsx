import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Film,
  Image as ImageIcon,
  Lock,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Type,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { Badge, Button, Card, Select, buttonClasses } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useToast } from '@/providers/ToastProvider'
import { useWorkspace } from '../WorkspaceProvider'
import { formatBytes, formatDuration } from '../media/mediaUtils'
import type { TimelineClip, TimelineTrackType } from '../types'
import { TimelineRuler, formatTimecode } from './TimelineRuler'

const TOTAL_SECONDS = 32

const TRACK_ICON: Record<TimelineTrackType, typeof Film> = {
  video: Film,
  image: ImageIcon,
  audio: Music,
  text: Type,
}

const CLIP_TONE_CLASS: Record<TimelineClip['colorTone'], string> = {
  accent: 'border-accent/60 bg-accent/18 text-ink-strong',
  wood: 'border-wood/60 bg-wood/18 text-ink-strong',
  success: 'border-success/60 bg-success/18 text-ink-strong',
  neutral: 'border-line-strong bg-sunken text-ink-strong',
}

export function TimelinePage() {
  const { project, data, toggleTrackMuted, toggleTrackLocked, updateClip, addClipFromAsset } =
    useWorkspace()
  const { toast } = useToast()
  const [searchParams] = useSearchParams()
  const clipParamId = searchParams.get('clip')

  const [pxPerSecond, setPxPerSecond] = useState(28)
  const [playheadSec, setPlayheadSec] = useState(2.5)
  const [isPlaying, setIsPlaying] = useState(false)
  const [selectedTrackId, setSelectedTrackId] = useState<string>(data.tracks[0]?.id ?? '')
  const [selectedClipId, setSelectedClipId] = useState<string>(
    () => (clipParamId && data.clips.some((c) => c.id === clipParamId) ? clipParamId : data.clips[0]?.id ?? ''),
  )
  const [assetToAddId, setAssetToAddId] = useState<string>(() => data.assets[0]?.id ?? '')
  const [draggingClipId, setDraggingClipId] = useState<string | null>(null)

  const dragStateRef = useRef<{
    clipId: string
    startX: number
    initialStartSec: number
  } | null>(null)

  const selectedClip = data.clips.find((c) => c.id === selectedClipId) ?? null
  const selectedClipTrack = selectedClip
    ? data.tracks.find((t) => t.id === selectedClip.trackId) ?? null
    : null
  const selectedSourceAsset = selectedClip?.mediaAssetId
    ? data.assets.find((a) => a.id === selectedClip.mediaAssetId) ?? null
    : null
  const selectedSourceMissing = Boolean(selectedClip?.mediaAssetId && !selectedSourceAsset)

  useEffect(() => {
    if (!isPlaying) return
    const timer = window.setInterval(() => {
      setPlayheadSec((prev) => {
        if (prev + 0.1 >= TOTAL_SECONDS) {
          setIsPlaying(false)
          return 0
        }
        return Number((prev + 0.1).toFixed(1))
      })
    }, 100)
    return () => window.clearInterval(timer)
  }, [isPlaying])

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current
      if (!drag) return
      const deltaSec = (e.clientX - drag.startX) / pxPerSecond
      const nextStart = Math.max(
        0,
        Math.min(TOTAL_SECONDS - 1, Number((drag.initialStartSec + deltaSec).toFixed(1))),
      )
      updateClip(drag.clipId, { startSec: nextStart })
    }

    const handlePointerUp = () => {
      dragStateRef.current = null
      setDraggingClipId(null)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }
  }, [pxPerSecond, updateClip])

  const handleZoomOut = () => setPxPerSecond((prev) => Math.max(16, prev - 6))
  const handleZoomIn = () => setPxPerSecond((prev) => Math.min(58, prev + 6))

  const nudgeSelectedClip = (deltaSec: number) => {
    if (!selectedClip || selectedClipTrack?.locked) return
    const nextStart = Math.max(
      0,
      Math.min(TOTAL_SECONDS - selectedClip.durationSec, Number((selectedClip.startSec + deltaSec).toFixed(1))),
    )
    updateClip(selectedClip.id, { startSec: nextStart })
  }

  const handleAddMediaClip = () => {
    if (!assetToAddId) return
    const created = addClipFromAsset(assetToAddId)
    if (created) {
      setSelectedClipId(created.id)
      setSelectedTrackId(created.trackId)
      toast('Clip placed on timeline', {
        description: `${created.title} at ${created.startSec}s`,
        tone: 'success',
      })
    }
  }

  return (
    <div className="space-y-5">
      {/* Transport & Zoom Toolbar */}
      <Card className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsPlaying((prev) => !prev)}
            aria-label={isPlaying ? 'Pause timeline preview' : 'Play timeline preview'}
          >
            {isPlaying ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
            {isPlaying ? 'Pause' : 'Play'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setIsPlaying(false)
              setPlayheadSec(0)
            }}
            aria-label="Reset playhead to start"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Reset
          </Button>
          <span className="rounded-lg border border-line bg-sunken px-2.5 py-1 font-mono text-xs text-ink-strong">
            {formatTimecode(playheadSec)} / {formatTimecode(TOTAL_SECONDS)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {data.assets.length > 0 && (
            <div className="flex items-center gap-1.5">
              <div className="w-44">
                <Select
                  aria-label="Choose media asset to add"
                  value={assetToAddId}
                  onChange={(e) => setAssetToAddId(e.target.value)}
                  className="h-9 text-xs"
                >
                  {data.assets.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.name}
                    </option>
                  ))}
                </Select>
              </div>
              <Button variant="secondary" size="sm" onClick={handleAddMediaClip}>
                <Plus className="size-3.5" aria-hidden="true" />
                Add clip
              </Button>
            </div>
          )}

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleZoomOut}
              aria-label="Zoom out timeline"
            >
              <ZoomOut className="size-4" aria-hidden="true" />
            </Button>
            <span className="font-mono text-xs text-ink-muted w-12 text-center">
              {Math.round((pxPerSecond / 28) * 100)}%
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleZoomIn}
              aria-label="Zoom in timeline"
            >
              <ZoomIn className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </Card>

      {/* Timeline Grid */}
      <Card className="overflow-hidden">
        <div className="flex">
          {/* Track Headers Column */}
          <div className="w-44 sm:w-52 shrink-0 border-r border-line bg-panel/70">
            <div className="h-8 flex items-center px-3 border-b border-line">
              <span className="eyebrow">Tracks</span>
            </div>
            {data.tracks.map((track) => {
              const Icon = TRACK_ICON[track.type]
              const isSelected = track.id === selectedTrackId
              return (
                <div
                  key={track.id}
                  className={cn(
                    'h-16 flex items-center justify-between gap-2 pr-3 border-b border-line/70 transition-colors',
                    isSelected ? 'bg-accent/10' : 'hover:bg-sunken/60',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedTrackId(track.id)}
                    aria-pressed={isSelected}
                    aria-label={`Select ${track.name} track`}
                    className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-md px-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70"
                  >
                    <Icon className="size-4 shrink-0 text-accent-ink" aria-hidden="true" />
                    <span className="truncate text-xs font-medium text-ink-strong">
                      {track.name}
                    </span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        toggleTrackMuted(track.id)
                      }}
                      aria-label={track.muted ? `Unmute ${track.name}` : `Mute ${track.name}`}
                      className={cn(
                        'rounded p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
                        track.muted ? 'text-danger bg-danger/10' : 'text-ink-muted hover:text-ink-strong',
                      )}
                    >
                      {track.muted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        toggleTrackLocked(track.id)
                      }}
                      aria-label={track.locked ? `Unlock ${track.name}` : `Lock ${track.name}`}
                      className={cn(
                        'rounded p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
                        track.locked ? 'text-warning bg-warning/10' : 'text-ink-muted hover:text-ink-strong',
                      )}
                    >
                      {track.locked ? <Lock className="size-3.5" /> : <Unlock className="size-3.5" />}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Scrollable Ruler + Tracks Surface */}
          <div className="relative flex-1 overflow-x-auto bg-paper/50">
            <div style={{ width: `${TOTAL_SECONDS * pxPerSecond}px` }} className="relative min-w-full">
              <TimelineRuler
                totalSeconds={TOTAL_SECONDS}
                pxPerSecond={pxPerSecond}
                playheadSec={playheadSec}
                onSeek={setPlayheadSec}
              />

              {/* Vertical playhead line across all tracks */}
              <div
                aria-hidden="true"
                style={{ left: `${playheadSec * pxPerSecond}px` }}
                className="pointer-events-none absolute top-8 bottom-0 z-20 w-px bg-accent transition-[left] duration-100 ease-linear"
              />

              {data.tracks.map((track) => {
                const trackClips = data.clips.filter((c) => c.trackId === track.id)
                const isSelectedTrack = track.id === selectedTrackId
                return (
                  <div
                    key={track.id}
                    onClick={() => setSelectedTrackId(track.id)}
                    className={cn(
                      'relative h-16 border-b border-line/70 transition-colors',
                      isSelectedTrack && 'bg-accent/[0.03]',
                      track.muted && 'opacity-50',
                    )}
                  >
                    {trackClips.map((clip) => {
                      const isClipSelected = clip.id === selectedClipId
                      const linkedAsset = clip.mediaAssetId
                        ? data.assets.find((a) => a.id === clip.mediaAssetId)
                        : undefined
                      const isMissingSource = Boolean(clip.mediaAssetId && !linkedAsset)
                      return (
                        <button
                          key={clip.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedClipId(clip.id)
                            setSelectedTrackId(track.id)
                          }}
                          onKeyDown={(e) => {
                            if (track.locked) return
                            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                            e.preventDefault()
                            const step = (e.shiftKey ? 1 : 0.25) * (e.key === 'ArrowLeft' ? -1 : 1)
                            const nextStart = Math.max(
                              0,
                              Math.min(
                                TOTAL_SECONDS - clip.durationSec,
                                Number((clip.startSec + step).toFixed(2)),
                              ),
                            )
                            updateClip(clip.id, { startSec: nextStart })
                          }}
                          onPointerDown={(e) => {
                            if (track.locked) return
                            setSelectedClipId(clip.id)
                            setDraggingClipId(clip.id)
                            dragStateRef.current = {
                              clipId: clip.id,
                              startX: e.clientX,
                              initialStartSec: clip.startSec,
                            }
                          }}
                          aria-label={`${clip.title}, starts at ${clip.startSec} seconds, ${clip.durationSec} seconds long${track.locked ? ', track locked' : '. Arrow keys move it'}`}
                          style={{
                            left: `${clip.startSec * pxPerSecond}px`,
                            width: `${Math.max(clip.durationSec * pxPerSecond, 44)}px`,
                          }}
                          className={cn(
                            'absolute top-2 bottom-2 rounded-lg border px-2.5 text-left transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
                            track.locked ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing',
                            CLIP_TONE_CLASS[clip.colorTone],
                            isClipSelected && 'ring-2 ring-accent shadow-soft z-10',
                            draggingClipId === clip.id && 'z-20 shadow-lift',
                          )}
                        >
                          <span className="block truncate text-xs font-medium">
                            {clip.title}
                          </span>
                          <span className="block truncate font-mono text-[0.625rem] text-ink-muted">
                            {clip.startSec}s · {clip.durationSec}s
                            {isMissingSource
                              ? ' · missing'
                              : linkedAsset
                                ? ` · ${linkedAsset.name}`
                                : ''}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </Card>

      {/* Clip Metadata & Source Asset Inspector */}
      <Card className="p-4 sm:p-5">
        {selectedClip ? (
          <div className="space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="eyebrow">Selected Clip</span>
                  {selectedClipTrack && (
                    <Badge tone="neutral">{selectedClipTrack.name}</Badge>
                  )}
                  {selectedClipTrack?.locked && <Badge tone="warning">Track locked</Badge>}
                </div>
                <h2 className="text-base font-semibold text-ink-strong">{selectedClip.title}</h2>
                {selectedClip.notes && (
                  <p className="text-sm text-ink-muted">{selectedClip.notes}</p>
                )}
                <p className="font-mono text-xs text-ink-muted">
                  Start: {selectedClip.startSec}s · Duration: {selectedClip.durationSec}s
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={Boolean(selectedClipTrack?.locked)}
                  onClick={() => nudgeSelectedClip(-1)}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  -1s
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={Boolean(selectedClipTrack?.locked)}
                  onClick={() => nudgeSelectedClip(1)}
                >
                  +1s
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1 min-w-0">
                <span className="eyebrow block">Source Media Asset</span>
                {selectedSourceAsset ? (
                  <p className="text-sm text-ink-strong truncate">
                    <span className="font-medium">{selectedSourceAsset.name}</span>{' '}
                    <span className="font-mono text-xs text-ink-muted">
                      ({selectedSourceAsset.type} · {formatBytes(selectedSourceAsset.sizeBytes)}
                      {selectedSourceAsset.durationSec !== undefined
                        ? ` · ${formatDuration(selectedSourceAsset.durationSec)}`
                        : ''}
                      {selectedSourceAsset.dimensions ? ` · ${selectedSourceAsset.dimensions}` : ''})
                    </span>
                  </p>
                ) : selectedSourceMissing ? (
                  <p className="inline-flex items-center gap-1.5 text-sm text-warning">
                    <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                    Source asset was removed from Media Library. Re-link below or keep as placeholder.
                  </p>
                ) : (
                  <p className="text-sm text-ink-muted">
                    No source media linked yet (caption or standalone clip).
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="w-48">
                  <Select
                    aria-label="Link source media asset"
                    value={selectedClip.mediaAssetId ?? ''}
                    onChange={(e) =>
                      updateClip(selectedClip.id, {
                        mediaAssetId: e.target.value || undefined,
                      })
                    }
                    className="h-9 text-xs"
                  >
                    <option value="">Unlinked</option>
                    {data.assets.map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.name}
                      </option>
                    ))}
                  </Select>
                </div>
                {selectedSourceAsset && (
                  <Link
                    to={`/app/projects/${project.id}/media?asset=${selectedSourceAsset.id}`}
                    className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                  >
                    Open in Media
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </Link>
                )}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">
            Select a clip on the timeline to inspect its metadata or adjust its position.
          </p>
        )}
      </Card>
    </div>
  )
}
