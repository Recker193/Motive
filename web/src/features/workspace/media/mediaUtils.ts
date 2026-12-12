import { FileImage, Film, Music, FileText, FileBox } from 'lucide-react'
import type { MediaAssetType } from '../types'

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb.toFixed(1)} MB`
  return `${(mb / 1024).toFixed(2)} GB`
}

export function formatDuration(seconds?: number): string {
  if (seconds === undefined) return '—'
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function getAssetTypeMeta(type: MediaAssetType) {
  switch (type) {
    case 'image':
      return { label: 'Image', icon: FileImage, tone: 'accent' as const }
    case 'video':
      return { label: 'Video', icon: Film, tone: 'accent' as const }
    case 'audio':
      return { label: 'Audio', icon: Music, tone: 'success' as const }
    case 'document':
      return { label: 'Document', icon: FileText, tone: 'neutral' as const }
    default:
      return { label: 'Asset', icon: FileBox, tone: 'warning' as const }
  }
}
