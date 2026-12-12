import type { MouseEvent } from 'react'

interface TimelineRulerProps {
  totalSeconds: number
  pxPerSecond: number
  playheadSec: number
  onSeek: (sec: number) => void
}

export function formatTimecode(sec: number): string {
  const clamped = Math.max(0, sec)
  const mins = Math.floor(clamped / 60)
  const secs = Math.floor(clamped % 60)
  const tenths = Math.floor((clamped % 1) * 10)
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${tenths}`
}

export function TimelineRuler({
  totalSeconds,
  pxPerSecond,
  playheadSec,
  onSeek,
}: TimelineRulerProps) {
  const step = pxPerSecond >= 34 ? 2 : 5
  const ticks: number[] = []
  for (let s = 0; s <= totalSeconds; s += step) {
    ticks.push(s)
  }

  const handleClick = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const offsetX = Math.max(0, e.clientX - rect.left)
    const sec = Math.min(totalSeconds, Number((offsetX / pxPerSecond).toFixed(1)))
    onSeek(sec)
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Timeline playhead"
      aria-valuemin={0}
      aria-valuemax={totalSeconds}
      aria-valuenow={Number(playheadSec.toFixed(1))}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          onSeek(Math.min(totalSeconds, Number((playheadSec + 0.5).toFixed(1))))
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault()
          onSeek(Math.max(0, Number((playheadSec - 0.5).toFixed(1))))
        }
      }}
      style={{ width: `${totalSeconds * pxPerSecond}px` }}
      className="relative h-8 cursor-pointer select-none border-b border-line bg-panel/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70"
    >
      {ticks.map((sec) => (
        <div
          key={sec}
          style={{ left: `${sec * pxPerSecond}px` }}
          className="absolute top-0 bottom-0 flex flex-col justify-end border-l border-line-strong/60 pl-1 pb-1"
        >
          <span className="font-mono text-[0.625rem] text-ink-muted">
            {Math.floor(sec / 60)}:{(sec % 60).toString().padStart(2, '0')}
          </span>
        </div>
      ))}

      {/* Playhead marker */}
      <div
        aria-hidden="true"
        style={{ left: `${playheadSec * pxPerSecond}px` }}
        className="pointer-events-none absolute top-0 bottom-0 z-20 -translate-x-1/2 flex flex-col items-center"
      >
        <span className="size-2.5 rotate-45 bg-accent shadow-soft" />
      </div>
    </div>
  )
}
