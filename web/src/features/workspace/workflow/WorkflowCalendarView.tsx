import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
} from 'lucide-react'
import { Badge, Button, Card, Input } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { WorkflowItem } from '../types'
import { PRIORITY_META, getTodayIso, isTaskOverdue } from './workflowUtils'

interface WorkflowCalendarViewProps {
  items: WorkflowItem[]
  onOpen: (itemId: string) => void
  onDueDateChange: (itemId: string, dueDate: string | undefined) => void
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0')
  const d = String(day).padStart(2, '0')
  return `${year}-${m}-${d}`
}

export function WorkflowCalendarView({
  items,
  onOpen,
  onDueDateChange,
}: WorkflowCalendarViewProps) {
  const todayIso = getTodayIso()
  const [cursor, setCursor] = useState(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() }
  })

  const monthLabel = useMemo(() => {
    const date = new Date(cursor.year, cursor.month, 1)
    return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  }, [cursor.month, cursor.year])

  const calendarCells = useMemo(() => {
    const firstDay = new Date(cursor.year, cursor.month, 1).getDay()
    const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate()
    const cells: Array<{ day: number | null; iso: string | null }> = []

    for (let i = 0; i < firstDay; i += 1) {
      cells.push({ day: null, iso: null })
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push({ day, iso: toIsoDate(cursor.year, cursor.month, day) })
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, iso: null })
    }
    return cells
  }, [cursor.month, cursor.year])

  const itemsByDate = useMemo(() => {
    const map = new Map<string, WorkflowItem[]>()
    for (const item of items) {
      if (!item.dueDate) continue
      const list = map.get(item.dueDate) ?? []
      list.push(item)
      map.set(item.dueDate, list)
    }
    return map
  }, [items])

  const datedItemsChronological = useMemo(
    () =>
      items
        .filter((i) => Boolean(i.dueDate))
        .slice()
        .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '')),
    [items],
  )

  const undatedItems = useMemo(() => items.filter((i) => !i.dueDate), [items])

  const goPrevMonth = () => {
    setCursor((prev) =>
      prev.month === 0
        ? { year: prev.year - 1, month: 11 }
        : { year: prev.year, month: prev.month - 1 },
    )
  }

  const goNextMonth = () => {
    setCursor((prev) =>
      prev.month === 11
        ? { year: prev.year + 1, month: 0 }
        : { year: prev.year, month: prev.month + 1 },
    )
  }

  const goToday = () => {
    const now = new Date()
    setCursor({ year: now.getFullYear(), month: now.getMonth() })
  }

  return (
    <div className="space-y-4">
      {/* Desktop / Tablet Month Grid */}
      <Card className="hidden md:block p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarIcon className="size-4 text-accent-ink" aria-hidden="true" />
            <h2 className="text-base font-semibold text-ink-strong">{monthLabel}</h2>
            <span className="text-xs text-ink-muted">· Local production schedule</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button variant="secondary" size="sm" onClick={goPrevMonth} aria-label="Previous month">
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <Button variant="secondary" size="sm" onClick={goToday}>
              Today
            </Button>
            <Button variant="secondary" size="sm" onClick={goNextMonth} aria-label="Next month">
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-px rounded-xl overflow-hidden border border-line bg-line">
          {WEEKDAYS.map((day) => (
            <div
              key={day}
              className="bg-panel px-2 py-1.5 text-center text-[0.6875rem] font-semibold uppercase tracking-wider text-ink-muted"
            >
              {day}
            </div>
          ))}

          {calendarCells.map((cell, idx) => {
            const dayItems = cell.iso ? itemsByDate.get(cell.iso) ?? [] : []
            const isToday = cell.iso === todayIso
            return (
              <div
                key={cell.iso ?? `empty-${idx}`}
                className={cn(
                  'min-h-[112px] bg-card p-2 space-y-1.5',
                  !cell.day && 'bg-panel/40',
                  isToday && 'ring-1 ring-inset ring-accent/60 bg-accent/[0.04]',
                )}
              >
                {cell.day && (
                  <div className="flex items-center justify-between">
                    <span
                      className={cn(
                        'inline-flex size-6 items-center justify-center rounded-full text-xs font-mono',
                        isToday
                          ? 'bg-accent text-accent-contrast font-semibold'
                          : 'text-ink-muted',
                      )}
                    >
                      {cell.day}
                    </span>
                    {dayItems.length > 0 && (
                      <span className="text-[0.625rem] font-mono text-ink-muted">
                        {dayItems.length}
                      </span>
                    )}
                  </div>
                )}

                <div className="space-y-1">
                  {dayItems.map((task) => {
                    const isCompleted = task.stage === 'completed'
                    const overdue = isTaskOverdue(task, todayIso)
                    return (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => onOpen(task.id)}
                        className={cn(
                          'w-full text-left rounded-md border px-1.5 py-1 text-[0.6875rem] leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
                          isCompleted
                            ? 'border-success/30 bg-success/10 text-ink-muted line-through'
                            : overdue
                              ? 'border-danger/40 bg-danger/10 text-danger font-medium'
                              : 'border-line bg-sunken text-ink-strong hover:border-accent-ink',
                        )}
                      >
                        <span className="flex items-center gap-1 truncate">
                          {isCompleted ? (
                            <CheckCircle2 className="size-3 shrink-0 text-success" aria-hidden="true" />
                          ) : overdue ? (
                            <AlertTriangle className="size-3 shrink-0 text-danger" aria-hidden="true" />
                          ) : (
                            <Clock className="size-3 shrink-0 text-ink-muted" aria-hidden="true" />
                          )}
                          <span className="truncate">{task.title}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      {/* Chronological Deadline List (always visible on mobile, also shown below calendar for quick due-date edits) */}
      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink-strong">
              Chronological Deadlines
            </h2>
            <p className="text-xs text-ink-muted">
              Select a task to inspect details or adjust its local due date directly.
            </p>
          </div>
          <span className="font-mono text-xs text-ink-muted">
            {datedItemsChronological.length} scheduled
          </span>
        </div>

        {datedItemsChronological.length === 0 ? (
          <p className="text-sm text-ink-muted py-4 text-center">
            No tasks match the current filters with a due date.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {datedItemsChronological.map((task) => {
              const isCompleted = task.stage === 'completed'
              const overdue = isTaskOverdue(task, todayIso)
              const priorityMeta = PRIORITY_META[task.priority]
              return (
                <li
                  key={task.id}
                  className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={priorityMeta.tone}>{priorityMeta.label}</Badge>
                      {overdue && (
                        <Badge tone="danger">
                          <AlertTriangle className="size-3" aria-hidden="true" />
                          Overdue
                        </Badge>
                      )}
                      {isCompleted && (
                        <Badge tone="success">
                          <CheckCircle2 className="size-3" aria-hidden="true" />
                          Done
                        </Badge>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpen(task.id)}
                      className={cn(
                        'block text-left text-sm font-medium text-ink-strong hover:text-accent-ink transition-colors',
                        isCompleted && 'line-through text-ink-muted',
                      )}
                    >
                      {task.title}
                    </button>
                    <p className="text-xs text-ink-muted">
                      {task.assignee} · {task.dueLabel}
                    </p>
                  </div>

                  <div className="w-full sm:w-44 shrink-0">
                    <Input
                      type="date"
                      aria-label={`Due date for ${task.title}`}
                      value={task.dueDate ?? ''}
                      onChange={(e) => onDueDateChange(task.id, e.target.value || undefined)}
                      className="h-8 text-xs"
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        {undatedItems.length > 0 && (
          <div className="border-t border-line pt-3 space-y-2">
            <h3 className="eyebrow">Unscheduled ({undatedItems.length})</h3>
            <div className="flex flex-wrap gap-2">
              {undatedItems.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => onOpen(task.id)}
                  className="rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs text-ink-strong hover:border-accent-ink transition-colors"
                >
                  {task.title}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}
