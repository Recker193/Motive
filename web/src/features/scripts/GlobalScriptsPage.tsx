import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, FileText, Search } from 'lucide-react'
import { usePageTitle } from '@/lib/usePageTitle'
import { cn } from '@/lib/cn'
import { formatRelativeTime } from '@/lib/format'
import { PageHeader } from '@/app-shell'
import {
  Badge,
  EmptyState,
  Input,
  Select,
  buttonClasses,
} from '@/components/ui'
import { useAllWorkspaces } from '@/features/workspace/useAllWorkspaces'

function countWords(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}

export function GlobalScriptsPage() {
  usePageTitle('Scripts')
  const { projects, scripts } = useAllWorkspaces()

  const [search, setSearch] = useState('')
  const [projectFilter, setProjectFilter] = useState<string>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const filteredScripts = useMemo(() => {
    const query = search.trim().toLowerCase()
    return scripts
      .filter((doc) => {
        if (projectFilter !== 'all' && doc.project.id !== projectFilter) return false
        if (query) {
          const hay = `${doc.title} ${doc.content} ${doc.project.name}`.toLowerCase()
          if (!hay.includes(query)) return false
        }
        return true
      })
      .sort((a, b) => b.updatedAt - a.updatedAt)
  }, [scripts, projectFilter, search])

  const activeScript =
    filteredScripts.find((s) => s.id === selectedId) ?? filteredScripts[0] ?? null

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <PageHeader
        eyebrow="Cross-Project Manuscripts"
        title="Scripts"
        description="Browse narrative drafts, beat sheets, and voiceover scripts across all projects."
      />

      {/* Search & project filter */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-ink-muted"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search script titles, dialogue, or projects..."
            aria-label="Search scripts"
            className="pl-9"
          />
        </div>

        <Select
          aria-label="Filter scripts by project"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="w-auto min-w-[180px]"
        >
          <option value="all">All projects ({projects.length})</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </Select>
      </div>

      {filteredScripts.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-7" />}
          title="No scripts found"
          description="Try adjusting your search or open a project workspace to create a new script."
          action={
            <Link to="/app/projects" className={buttonClasses({ variant: 'secondary' })}>
              Browse projects
            </Link>
          }
        />
      ) : (
        /* 5 / 7 Asymmetric Index & Manuscript Reader */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 border-t border-line">
            <ul className="divide-y divide-line" aria-label="Scripts list">
              {filteredScripts.map((doc) => {
                const isSelected = activeScript?.id === doc.id
                const words = countWords(doc.content)
                return (
                  <li key={doc.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(doc.id)}
                      aria-pressed={isSelected}
                      className={cn(
                        'w-full text-left py-4 px-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
                        isSelected
                          ? 'bg-panel border-l-2 border-l-accent'
                          : 'hover:bg-panel/50',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium text-sm text-ink-strong line-clamp-1">
                          {doc.title}
                        </p>
                        <span className="font-mono text-[0.6875rem] text-ink-muted shrink-0">
                          {words}w
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ink-muted truncate">
                        {doc.project.name} · Updated{' '}
                        {formatRelativeTime(new Date(doc.updatedAt).toISOString())}
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        {doc.linkedTaskCount > 0 && (
                          <Badge tone="neutral">
                            {doc.linkedTaskCount} linked {doc.linkedTaskCount === 1 ? 'task' : 'tasks'}
                          </Badge>
                        )}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>

          {activeScript && (
            <article className="lg:col-span-7 border border-line bg-card rounded-card p-6 sm:p-8 space-y-6">
              <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
                <div className="space-y-1.5 min-w-0">
                  <p className="eyebrow text-accent-ink">{activeScript.project.name}</p>
                  <h2 className="font-display text-2xl text-ink-strong">
                    {activeScript.title}
                  </h2>
                  <p className="font-mono text-xs text-ink-muted">
                    {countWords(activeScript.content)} words · Updated{' '}
                    {formatRelativeTime(new Date(activeScript.updatedAt).toISOString())}
                  </p>
                </div>

                <Link
                  to={`/app/projects/${activeScript.project.id}/scripts?script=${activeScript.id}`}
                  className={buttonClasses({ variant: 'primary', size: 'sm' })}
                >
                  Open in Script Editor
                  <ArrowUpRight className="size-4" aria-hidden="true" />
                </Link>
              </header>

              <div className="prose-sm max-w-none font-sans text-sm leading-relaxed text-ink whitespace-pre-wrap">
                {activeScript.content || 'Empty script draft.'}
              </div>
            </article>
          )}
        </div>
      )}
    </div>
  )
}
