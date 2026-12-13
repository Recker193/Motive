import { useRef, useState } from 'react'
import { useI18n } from '../lib/toolsI18n'
import { chat, type ChatTurn } from '../lib/suite'
import { useSession } from './session'
import { Thumb } from './Thumb'

type Entry = ChatTurn & { assets?: { id: number; filename: string }[] }

/** The assistant, available from every window. It knows which window you are in. */
export function ChatDock() {
  const { t } = useI18n()
  const { projectId, view, refresh } = useSession()
  const [open, setOpen] = useState(false)
  const [log, setLog] = useState<Entry[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  if (projectId === null) return null
  const send = async () => {
    const content = text.trim()
    if (!content || busy) return
    const next: Entry[] = [...log, { role: 'user', content }]
    setLog(next)
    setText('')
    setBusy(true)
    try {
      const r = await chat(projectId, next.map(({ role, content: c }) => ({ role, content: c })), view)
      setLog([...next, { role: 'assistant', content: r.reply, assets: r.assets }])
      if (r.assets.length) refresh()
    } catch {
      setLog([...next, { role: 'assistant', content: t('chatError') }])
    } finally {
      setBusy(false)
      setTimeout(() => end.current?.scrollIntoView?.({ block: 'end' }), 0)
    }
  }
  return (
    <div className="fixed right-4 bottom-4 z-50 text-ink">
      {open && (
        <div className="mb-2 flex h-96 w-80 flex-col bg-card p-2 shadow-lg" role="dialog" aria-label={t('chat')}>
          <div className="grow overflow-y-auto">
            {log.map((m, i) => (
              <p key={i} className={m.role === 'user' ? 'text-right' : ''}>
                {m.content}
                {m.assets?.map((a) => <Thumb key={a.id} id={a.id} alt={a.filename} size={96} />)}
              </p>
            ))}
            {busy && <p>{t('working')}</p>}
            <div ref={end} />
          </div>
          <form onSubmit={(e) => { e.preventDefault(); void send() }} className="flex gap-1">
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('chatPlaceholder')} maxLength={8000} className="grow border px-1" />
            <button disabled={busy}>{t('send')}</button>
          </form>
        </div>
      )}
      <button className="bg-accent text-accent-contrast px-3 py-2" onClick={() => setOpen(!open)} aria-expanded={open}>{t('chat')}</button>
    </div>
  )
}
