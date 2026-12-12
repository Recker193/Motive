import type { MediaAsset, ScriptDocument, WorkflowItem, WorkflowPriority } from '../types'

export function getTodayIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number)
  const date = new Date(y, (m || 1) - 1, (d || 1) + days)
  const yy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

export function isTaskOverdue(item: WorkflowItem, todayIso = getTodayIso()): boolean {
  if (item.stage === 'completed' || !item.dueDate) return false
  return item.dueDate < todayIso
}

export function isTaskDueSoon(
  item: WorkflowItem,
  todayIso = getTodayIso(),
  days = 3,
): boolean {
  if (item.stage === 'completed' || !item.dueDate) return false
  const limit = addDaysIso(todayIso, days)
  return item.dueDate >= todayIso && item.dueDate <= limit
}

export function formatDueDateLabel(dueDate?: string, fallbackLabel?: string): string {
  if (!dueDate) return fallbackLabel || 'No due date'
  const today = getTodayIso()
  if (dueDate === today) return 'Today'
  if (dueDate === addDaysIso(today, 1)) return 'Tomorrow'
  if (dueDate === addDaysIso(today, -1)) return 'Yesterday'
  const [y, m, d] = dueDate.split('-').map(Number)
  const date = new Date(y, (m || 1) - 1, d || 1)
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function getChecklistProgress(item: WorkflowItem): {
  completed: number
  total: number
  pct: number
} {
  const total = item.checklist.length
  if (total === 0) return { completed: 0, total: 0, pct: 100 }
  const completed = item.checklist.filter((c) => c.completed).length
  return {
    completed,
    total,
    pct: Math.round((completed / total) * 100),
  }
}

export function getTaskReadiness(
  item: WorkflowItem,
  scripts: ScriptDocument[],
  assets: MediaAsset[],
): { ready: boolean; warnings: string[] } {
  const warnings: string[] = []

  if (item.scriptId && !scripts.some((s) => s.id === item.scriptId)) {
    warnings.push('Linked script is missing')
  }
  if (item.mediaAssetId && !assets.some((a) => a.id === item.mediaAssetId)) {
    warnings.push('Linked media asset was removed')
  }
  const checklist = getChecklistProgress(item)
  if (checklist.total > 0 && checklist.completed < checklist.total && item.stage !== 'completed') {
    warnings.push(`${checklist.total - checklist.completed} checklist item(s) remaining`)
  }

  return {
    ready: warnings.length === 0,
    warnings,
  }
}

export const PRIORITY_ORDER: Record<WorkflowPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
}

export const PRIORITY_META: Record<
  WorkflowPriority,
  { label: string; tone: 'danger' | 'accent' | 'warning' | 'neutral' }
> = {
  urgent: { label: 'Urgent', tone: 'danger' },
  high: { label: 'High', tone: 'accent' },
  medium: { label: 'Medium', tone: 'warning' },
  low: { label: 'Low', tone: 'neutral' },
}
