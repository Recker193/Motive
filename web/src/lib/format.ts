const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** Short, human relative time for metadata rows ("12 min ago", "3 days ago"). */
export function formatRelativeTime(iso: string, now = Date.now()): string {
  const timestamp = new Date(iso).getTime()

  if (Number.isNaN(timestamp)) return 'Unknown'

  const elapsed = Math.max(0, now - timestamp)

  if (elapsed < MINUTE) return 'just now'
  if (elapsed < HOUR) {
    const minutes = Math.floor(elapsed / MINUTE)
    return `${minutes} min ago`
  }
  if (elapsed < DAY) {
    const hours = Math.floor(elapsed / HOUR)
    return `${hours} hr ago`
  }
  if (elapsed < 2 * DAY) return 'yesterday'
  if (elapsed < 7 * DAY) {
    return `${Math.floor(elapsed / DAY)} days ago`
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year:
      new Date(timestamp).getFullYear() === new Date(now).getFullYear()
        ? undefined
        : 'numeric',
  }).format(timestamp)
}

export function formatDate(iso: string): string {
  const timestamp = new Date(iso).getTime()
  if (Number.isNaN(timestamp)) return 'Unknown'

  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(timestamp)
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)

  if (parts.length === 0) return 'M'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()

  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}
