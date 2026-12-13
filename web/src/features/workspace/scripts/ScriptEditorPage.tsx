import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, FileText, Hash, Kanban, Plus } from 'lucide-react'
import { Badge, Button, Card, Dialog, Input } from '@/components/ui'
import { cn } from '@/lib/cn'
import { formatRelativeTime } from '@/lib/format'
import { useToast } from '@/providers/ToastProvider'
import { useWorkspace } from '../WorkspaceProvider'
import type { ScriptDocument } from '../types'
import { ScriptToolbar, type ScriptFormatAction } from './ScriptToolbar'

interface ScriptSectionHeading {
  label: string
  lineIndex: number
}

type PendingAction = { kind: 'switch'; doc: ScriptDocument } | { kind: 'create' }

export function ScriptEditorPage() {
  const { project, data, updateScript, createScript } = useWorkspace()
  const { toast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const scriptParamId = searchParams.get('script')

  const [activeId, setActiveId] = useState<string>(() => {
    if (scriptParamId && data.scripts.some((s) => s.id === scriptParamId)) {
      return scriptParamId
    }
    return data.scripts[0]?.id ?? ''
  })
  const activeDoc = data.scripts.find((s) => s.id === activeId) ?? data.scripts[0] ?? null

  const [draftTitle, setDraftTitle] = useState(activeDoc?.title ?? '')
  const [draftContent, setDraftContent] = useState(activeDoc?.content ?? '')
  const [history, setHistory] = useState<string[]>([activeDoc?.content ?? ''])
  const [historyIndex, setHistoryIndex] = useState(0)
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const [scriptQuery, setScriptQuery] = useState('')

  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const selectDocument = (doc: ScriptDocument) => {
    setActiveId(doc.id)
    setSearchParams({ script: doc.id }, { replace: true })
    setDraftTitle(doc.title)
    setDraftContent(doc.content)
    setHistory([doc.content])
    setHistoryIndex(0)
  }

  const linkedWorkflowItems = useMemo(() => {
    if (!activeDoc) return []
    return data.workflowItems.filter((item) => item.scriptId === activeDoc.id)
  }, [activeDoc, data.workflowItems])

  const visibleScripts = useMemo(() => {
    const query = scriptQuery.trim().toLowerCase()
    if (!query) return data.scripts
    return data.scripts.filter((doc) => doc.title.toLowerCase().includes(query))
  }, [data.scripts, scriptQuery])

  const isDirty = Boolean(
    activeDoc && (draftTitle !== activeDoc.title || draftContent !== activeDoc.content),
  )

  const requestSelectDocument = (doc: ScriptDocument) => {
    if (isDirty) {
      setPendingAction({ kind: 'switch', doc })
      return
    }
    selectDocument(doc)
  }

  useEffect(() => {
    if (!isDirty) return
    const warnOnLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', warnOnLeave)
    return () => window.removeEventListener('beforeunload', warnOnLeave)
  }, [isDirty])

  const wordCount = useMemo(() => {
    const trimmed = draftContent.trim()
    return trimmed ? trimmed.split(/\s+/).length : 0
  }, [draftContent])

  const charCount = draftContent.length

  const sections = useMemo<ScriptSectionHeading[]>(() => {
    return draftContent
      .split('\n')
      .map((line, index) => ({ line: line.trim(), lineIndex: index }))
      .filter((item) => item.line.startsWith('#'))
      .map((item) => ({
        label: item.line.replace(/^#+\s*/, '') || 'Untitled Section',
        lineIndex: item.lineIndex,
      }))
  }, [draftContent])

  const pushHistory = useCallback(
    (nextContent: string) => {
      setDraftContent(nextContent)
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1)
        return [...sliced, nextContent].slice(-50)
      })
      setHistoryIndex((prev) => Math.min(prev + 1, 49))
    },
    [historyIndex],
  )

  const handleUndo = useCallback(() => {
    if (historyIndex <= 0) return
    const nextIdx = historyIndex - 1
    setHistoryIndex(nextIdx)
    setDraftContent(history[nextIdx])
  }, [history, historyIndex])

  const handleRedo = useCallback(() => {
    if (historyIndex >= history.length - 1) return
    const nextIdx = historyIndex + 1
    setHistoryIndex(nextIdx)
    setDraftContent(history[nextIdx])
  }, [history, historyIndex])

  const handleSave = useCallback(() => {
    if (!activeDoc) return
    updateScript(activeDoc.id, {
      title: draftTitle.trim() || 'Untitled Script',
      content: draftContent,
    })
    toast('Script saved locally', {
      description: draftTitle.trim() || 'Untitled Script',
      tone: 'success',
    })
  }, [activeDoc, draftContent, draftTitle, toast, updateScript])

  const handleFormat = (action: ScriptFormatAction) => {
    const el = textareaRef.current
    if (!el) return

    const start = el.selectionStart
    const end = el.selectionEnd
    const selected = draftContent.slice(start, end)
    let insertion = ''

    switch (action) {
      case 'heading':
        insertion = `\n## ${selected || 'New Section'}\n`
        break
      case 'bold':
        insertion = `**${selected || 'bold text'}**`
        break
      case 'italic':
        insertion = `*${selected || 'emphasis'}*`
        break
      case 'list':
        insertion = `\n- ${selected || 'Beat item'}`
        break
      case 'cue':
        insertion = `\n[VISUAL: ${selected || 'Describe framing or motion cue'}]\n`
        break
    }

    const next = draftContent.slice(0, start) + insertion + draftContent.slice(end)
    pushHistory(next)

    requestAnimationFrame(() => {
      el.focus()
      const cursor = start + insertion.length
      el.setSelectionRange(cursor, cursor)
    })
  }

  const createNewScript = () => {
    const created = createScript(`Script Draft ${data.scripts.length + 1}`)
    selectDocument(created)
    toast('New script created', { description: created.title })
  }

  const handleCreateScript = () => {
    if (isDirty) {
      setPendingAction({ kind: 'create' })
      return
    }
    createNewScript()
  }

  const confirmPendingAction = () => {
    if (pendingAction?.kind === 'switch') {
      selectDocument(pendingAction.doc)
    } else if (pendingAction?.kind === 'create') {
      createNewScript()
    }
    setPendingAction(null)
  }

  const jumpToSection = (lineIndex: number) => {
    const el = textareaRef.current
    if (!el) return
    const lines = draftContent.split('\n')
    const offset = lines.slice(0, lineIndex).join('\n').length + (lineIndex > 0 ? 1 : 0)
    el.focus()
    el.setSelectionRange(offset, offset + lines[lineIndex].length)
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Document list & Section outline */}
      <aside className="lg:col-span-3 space-y-4">
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="eyebrow">Scripts</h2>
            <Button variant="ghost" size="sm" onClick={handleCreateScript}>
              <Plus className="size-3.5" aria-hidden="true" />
              New
            </Button>
          </div>
          {data.scripts.length > 1 && (
            <Input
              value={scriptQuery}
              onChange={(event) => setScriptQuery(event.target.value)}
              placeholder="Find a script..."
              aria-label="Search scripts"
              className="h-9 text-xs"
            />
          )}
          {visibleScripts.length === 0 && (
            <p className="text-xs text-ink-muted">No script title matches “{scriptQuery}”.</p>
          )}
          <ul className="space-y-1">
            {visibleScripts.map((doc) => {
              const isActive = doc.id === activeDoc?.id
              return (
                <li key={doc.id}>
                  <button
                    type="button"
                    onClick={() => requestSelectDocument(doc)}
                    className={cn(
                      'w-full flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
                      isActive
                        ? 'bg-accent/12 text-ink-strong font-medium'
                        : 'text-ink-muted hover:bg-sunken hover:text-ink-strong',
                    )}
                  >
                    <FileText className="size-4 shrink-0 mt-0.5 text-accent-ink" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{doc.title}</span>
                      <span className="block text-[0.6875rem] text-ink-muted">
                        {formatRelativeTime(new Date(doc.updatedAt).toISOString())}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </Card>

        <Card className="p-4 space-y-2.5 hidden lg:block">
          <h2 className="eyebrow">Outline</h2>
          {sections.length === 0 ? (
            <p className="text-xs text-ink-muted">
              Add a <code className="font-mono">## Heading</code> to structure sections.
            </p>
          ) : (
            <ul className="space-y-1">
              {sections.map((sec, idx) => (
                <li key={`${sec.lineIndex}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => jumpToSection(sec.lineIndex)}
                    className="w-full flex items-center gap-2 rounded-md px-2 py-1 text-left text-xs text-ink-muted hover:bg-sunken hover:text-ink-strong transition-colors"
                  >
                    <Hash className="size-3 shrink-0 text-accent-ink" aria-hidden="true" />
                    <span className="truncate">{sec.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="eyebrow">Linked Tasks</h2>
            <Badge tone="neutral">{linkedWorkflowItems.length}</Badge>
          </div>
          {linkedWorkflowItems.length === 0 ? (
            <p className="text-xs text-ink-muted">
              No workflow tasks linked to this script yet.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {linkedWorkflowItems.map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/app/projects/${project.id}/workflow?item=${item.id}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel/60 px-2.5 py-2 text-xs hover:border-accent-ink transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <Kanban className="size-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
                      <span className="truncate font-medium text-ink-strong">{item.title}</span>
                    </span>
                    <ArrowUpRight className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </aside>

      {/* Main Editor Surface */}
      <Card className="lg:col-span-9 overflow-hidden">
        <ScriptToolbar
          canUndo={historyIndex > 0}
          canRedo={historyIndex < history.length - 1}
          isDirty={isDirty}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onFormat={handleFormat}
          onSave={handleSave}
        />

        <div className="p-4 sm:p-6 space-y-4">
          <Input
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            aria-label="Script title"
            placeholder="Script title"
            className="border-transparent bg-transparent px-0 font-display text-xl sm:text-2xl font-semibold text-ink-strong focus:border-line focus:px-3"
          />

          <textarea
            ref={textareaRef}
            value={draftContent}
            onChange={(e) => pushHistory(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault()
                handleSave()
              } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
                e.preventDefault()
                handleUndo()
              } else if (
                (e.ctrlKey || e.metaKey) &&
                (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
              ) {
                e.preventDefault()
                handleRedo()
              }
            }}
            aria-label="Script content"
            rows={16}
            placeholder="Start writing your script, dialogue, and visual cues..."
            className="w-full min-h-[380px] resize-y rounded-xl border border-line bg-paper/60 px-3.5 py-3 font-sans text-base leading-relaxed text-ink-strong shadow-soft transition duration-200 placeholder:text-ink-muted/70 hover:border-line-strong focus:border-accent-ink focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_16%,transparent)] focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-xs text-ink-muted">
            <div className="flex items-center gap-4 font-mono">
              <span>{wordCount} words</span>
              <span>{charCount} characters</span>
              <span>{sections.length} sections</span>
            </div>
            <span>Local editor · Ctrl/Cmd+S to save</span>
          </div>
        </div>
      </Card>

      <Dialog
        open={pendingAction !== null}
        onClose={() => setPendingAction(null)}
        title="Discard unsaved changes?"
        description="Your edits to this script are not saved. Save them first if you want to keep them."
        size="md"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-3">
            <Button variant="secondary" onClick={() => setPendingAction(null)}>
              Keep editing
            </Button>
            <Button variant="danger" onClick={confirmPendingAction}>
              Discard changes
            </Button>
          </div>
        }
      />
    </div>
  )
}
