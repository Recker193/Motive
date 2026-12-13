import { useEffect, useState } from 'react'
import { useI18n } from '../lib/toolsI18n'
import {
  createTask, deleteTask, dismissReminder, dueReminders, listTasks, makeAssignments, updateTask,
  type Task, type TaskStatus,
} from '../lib/suite'
import { useSession } from './session'

const iso = (local: string) => (local ? new Date(local).toISOString() : undefined)
const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean)

export function Tasks() {
  const { t } = useI18n()
  const { projectId, version, refresh } = useSession()
  const [tasks, setTasks] = useState<Task[]>([])
  const [error, setError] = useState('')
  const [brief, setBrief] = useState('')
  const [people, setPeople] = useState('')
  const [busy, setBusy] = useState(false)
  const fail = (e: unknown) => setError((e as Error).message)
  useEffect(() => { if (projectId !== null) listTasks(projectId).then(setTasks).catch(fail) }, [projectId, version])
  if (projectId === null) return null
  const act = (p: Promise<unknown>) => p.then(refresh).catch(fail)
  return (
    <section className="mt-4 text-ink">
      {error && <p role="alert">{error}</p>}
      <h2 className="font-display text-lg font-semibold text-ink-strong">{t('tabTasks')}</h2>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          const title = String(f.get('title')).trim()
          if (!title) return
          const form = e.currentTarget
          act(createTask(projectId, {
            title, assignee: String(f.get('assignee')).trim() || undefined,
            due_at: iso(String(f.get('due'))), remind_at: iso(String(f.get('remind'))),
          })).then(() => form.reset())
        }}
      >
        <input name="title" placeholder={t('taskTitle')} maxLength={120} className="px-1 text-ink" />
        <input name="assignee" placeholder={t('assignee')} maxLength={80} className="px-1 text-ink" />
        <label>{t('due')} <input name="due" type="datetime-local" className="text-ink" /></label>
        <label>{t('remindAt')} <input name="remind" type="datetime-local" className="text-ink" /></label>
        <button className="underline">{t('addTask')}</button>
      </form>
      <ul className="mt-3">
        {tasks.map((k) => (
          <li key={k.id} className="flex flex-wrap items-center gap-2">
            <select value={k.status} aria-label="status" className="text-ink" onChange={(e) => act(updateTask(k.id, { status: e.target.value as TaskStatus }))}>
              <option value="todo">{t('todo')}</option><option value="doing">{t('doing')}</option><option value="done">{t('done')}</option>
            </select>
            <strong className={k.status === 'done' ? 'line-through' : ''}>{k.title}</strong>
            {k.assignee && <span>@ {k.assignee}</span>}
            {k.due_at && <span>{t('due')}: {new Date(k.due_at).toLocaleString()}</span>}
            <span>{k.file_count} {t('fileCount')}</span>
            <button aria-label={`${t('remove')} ${k.title}`} onClick={() => act(deleteTask(k.id))}>×</button>
          </li>
        ))}
        {tasks.length === 0 && <li>{t('noTasks')}</li>}
      </ul>
      <form
        className="mt-4 flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          setBusy(true)
          act(makeAssignments(projectId, brief, list(people))).then(() => setBrief('')).finally(() => setBusy(false))
        }}
      >
        <textarea value={brief} onChange={(e) => setBrief(e.target.value)} placeholder={t('brief')} maxLength={4000} rows={3} className="px-1 text-ink" />
        <input value={people} onChange={(e) => setPeople(e.target.value)} placeholder={t('people')} className="px-1 text-ink" />
        <button className="self-start underline" disabled={busy || brief.trim().length < 3}>{busy ? t('working') : t('makeAssignments')}</button>
      </form>
    </section>
  )
}

/** Polls for due reminders every 30 s; shows them and, if allowed, as a system notification. */
export function Reminders() {
  const { t } = useI18n()
  const { projectId, version, refresh } = useSession()
  const [due, setDue] = useState<Task[]>([])
  useEffect(() => {
    if (projectId === null) return
    const seen = new Set<number>()
    const poll = () =>
      dueReminders().then((rows) => {
        setDue(rows)
        for (const r of rows) {
          if (!seen.has(r.id) && 'Notification' in window && Notification.permission === 'granted') new Notification(r.title)
          seen.add(r.id)
        }
      }).catch(() => {})
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission()
    void poll()
    const id = setInterval(poll, 30_000)
    return () => clearInterval(id)
  }, [projectId, version])
  if (due.length === 0) return null
  return (
    <aside className="fixed top-4 right-4 z-30 bg-black/80 p-3 text-ink" aria-label={t('reminders')}>
      <strong>{t('reminders')}</strong>
      <ul>
        {due.map((r) => (
          <li key={r.id}>
            {r.title} <button className="underline" onClick={() => dismissReminder(r.id).then(() => { setDue(due.filter((d) => d.id !== r.id)); refresh() }).catch(() => {})}>{t('dismiss')}</button>
          </li>
        ))}
      </ul>
    </aside>
  )
}
