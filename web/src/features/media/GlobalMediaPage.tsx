import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, FolderOpen, LayoutGrid, List, Search } from 'lucide-react'
import { usePageTitle } from '@/lib/usePageTitle'
import { cn } from '@/lib/cn'
import { PageHeader } from '@/app-shell'
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Select,
  buttonClasses,
} from '@/components/ui'
import { useAllWorkspaces, type AggregatedMediaAsset } from '@/features/workspace/useAllWorkspaces'
import { MediaPreviewDialog } from '@/features/workspace/media/MediaPreviewDialog'
import {
  formatBytes,
  formatDuration,
  getAssetTypeMeta,
} from '@/features/workspace/media/mediaUtils'
import type { MediaAssetType } from '@/features/workspace/types'

const ASSET_TYPES: { id: 'all' | MediaAssetType; label: string }[] = [
  { id: 'all', label: 'All media' },
  { id: 'video', label: 'Video' },
  { id: 'image', label: 'Images' },
  { id: 'audio', label: 'Audio' },
  { id: 'document', label: 'Documents' },
  { id: 'other', label: 'Other' },
]

export function GlobalMediaPage() {
  usePageTitle('Media Library')
  const { projects, mediaAssets } = useAllWorkspaces()

  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | MediaAssetType>('all')
  const [projectFilter, setProjectFilter] = useState<string>('all')
  const [view, setView] = useState<'grid' | 'list'>('list')
  const [previewAsset, setPreviewAsset] = useState<AggregatedMediaAsset | null>(null)

  const totalBytes = useMemo(
    () => mediaAssets.reduce((sum, asset) => sum + asset.sizeBytes, 0),
    [mediaAssets],
  )

  const typeCounts = useMemo(() => {
    const counts: Record<MediaAssetType, number> = {
      video: 0,
      image: 0,
      audio: 0,
      document: 0,
      other: 0,
    }
    mediaAssets.forEach((asset) => {
      counts[asset.type] += 1
    })
    return counts
  }, [mediaAssets])

  const hasFilters =
    search.trim() !== '' || typeFilter !== 'all' || projectFilter !== 'all'

  const filteredAssets = useMemo(() => {
    const query = search.trim().toLowerCase()
    return mediaAssets
      .filter((asset) => {
        if (typeFilter !== 'all' && asset.type !== typeFilter) return false
        if (projectFilter !== 'all' && asset.project.id !== projectFilter) return false
        if (query) {
          const hay = `${asset.name} ${asset.category} ${asset.description} ${asset.tags.join(' ')} ${asset.project.name}`.toLowerCase()
          if (!hay.includes(query)) return false
        }
        return true
      })
      .sort((a, b) => b.updatedAt - a.updatedAt)
  }, [mediaAssets, typeFilter, projectFilter, search])

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <PageHeader
        eyebrow="Cross-Project Catalog"
        title="Media Library"
        description="Browse footage, keyframes, audio stems, and production documents across every workspace."
        actions={
          <div className="flex items-center gap-4 border border-line bg-panel/60 px-4 py-2 rounded-lg">
            <div>
              <p className="font-mono text-[0.625rem] uppercase tracking-wider text-ink-muted">
                Assets
              </p>
              <p className="font-display text-lg text-ink-strong">{mediaAssets.length}</p>
            </div>
            <div className="h-7 w-px bg-line" aria-hidden="true" />
            <div>
              <p className="font-mono text-[0.625rem] uppercase tracking-wider text-ink-muted">
                Catalog size
              </p>
              <p className="font-display text-lg text-ink-strong">{formatBytes(totalBytes)}</p>
            </div>
          </div>
        }
      />

      {/* Type filter tabs + search + project filter */}
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Filter media by type"
          className="flex items-center gap-1 overflow-x-auto border-b border-line pb-2"
        >
          {ASSET_TYPES.map((t) => {
            const count = t.id === 'all' ? mediaAssets.length : typeCounts[t.id]
            const active = typeFilter === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTypeFilter(t.id)}
                className={cn(
                  'inline-flex items-center gap-2 whitespace-nowrap px-3 py-1.5 text-sm font-medium rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
                  active
                    ? 'bg-accent text-accent-contrast'
                    : 'text-ink-muted hover:text-ink-strong hover:bg-panel/80',
                )}
              >
                <span>{t.label}</span>
                <span
                  className={cn(
                    'font-mono text-[0.6875rem]',
                    active ? 'text-accent-contrast/80' : 'text-ink-muted',
                  )}
                >
                  {count}
                </span>
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search filenames, tags, categories, or projects..."
              aria-label="Search global media library"
              className="pl-9"
            />
          </div>

          <Select
            aria-label="Filter by project"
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

          <div className="flex items-center border border-line rounded-lg bg-card p-0.5">
            <Button
              type="button"
              variant={view === 'list' ? 'primary' : 'ghost'}
              size="sm"
              iconOnly
              aria-label="List view"
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              <List className="size-4" />
            </Button>
            <Button
              type="button"
              variant={view === 'grid' ? 'primary' : 'ghost'}
              size="sm"
              iconOnly
              aria-label="Grid view"
              aria-pressed={view === 'grid'}
              onClick={() => setView('grid')}
            >
              <LayoutGrid className="size-4" />
            </Button>
          </div>
        </div>
      </div>

      {filteredAssets.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="size-7" />}
          title={hasFilters ? 'No media assets match' : 'No media assets yet'}
          description={
            hasFilters
              ? 'Try clearing your search or filters, or open a project workspace to register new assets.'
              : 'Open a project workspace and add an asset to start the catalogue.'
          }
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              {hasFilters && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('')
                    setTypeFilter('all')
                    setProjectFilter('all')
                  }}
                >
                  Clear filters
                </Button>
              )}
              <Link to="/app/projects" className={buttonClasses({ variant: 'primary' })}>
                Open a project
              </Link>
            </div>
          }
        />
      ) : view === 'list' ? (
        <div className="overflow-x-auto border-y border-line">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-line text-[0.6875rem] font-mono uppercase tracking-wider text-ink-muted">
                <th className="py-2.5 pr-4 font-medium">Asset</th>
                <th className="py-2.5 px-3 font-medium">Project</th>
                <th className="py-2.5 px-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium">Specs</th>
                <th className="py-2.5 pl-3 text-right font-medium">Workspace</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredAssets.map((asset) => {
                const meta = getAssetTypeMeta(asset.type)
                const Icon = meta.icon
                return (
                  <tr key={asset.id} className="hover:bg-panel/40 transition-colors">
                    <td className="py-3 pr-4">
                      <button
                        type="button"
                        onClick={() => setPreviewAsset(asset)}
                        className="flex items-center gap-3 text-left group focus-visible:outline-none"
                      >
                        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-sunken border border-line text-accent-ink">
                          <Icon className="size-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-ink-strong group-hover:text-accent-ink transition-colors truncate">
                            {asset.name}
                          </span>
                          <span className="block text-xs text-ink-muted truncate max-w-md">
                            {asset.description}
                          </span>
                        </span>
                      </button>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <Link
                        to={`/app/projects/${asset.project.id}`}
                        className="text-sm text-ink hover:text-accent-ink transition-colors"
                      >
                        {asset.project.name}
                      </Link>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <Badge tone={meta.tone}>{asset.category}</Badge>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap font-mono text-xs text-ink-muted">
                      {formatBytes(asset.sizeBytes)}
                      {asset.durationSec ? ` · ${formatDuration(asset.durationSec)}` : ''}
                      {asset.dimensions ? ` · ${asset.dimensions}` : ''}
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      <Link
                        to={`/app/projects/${asset.project.id}/media?asset=${asset.id}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-accent-ink hover:text-ink-strong transition-colors"
                      >
                        Open
                        <ArrowUpRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredAssets.map((asset) => {
            const meta = getAssetTypeMeta(asset.type)
            const Icon = meta.icon
            return (
              <article
                key={asset.id}
                className="flex flex-col justify-between border border-line bg-card rounded-card p-5 space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex size-10 items-center justify-center rounded-lg bg-sunken border border-line text-accent-ink">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => setPreviewAsset(asset)}
                      className="text-left font-medium text-ink-strong hover:text-accent-ink transition-colors line-clamp-1"
                    >
                      {asset.name}
                    </button>
                    <p className="mt-1 text-xs text-ink-muted line-clamp-2">
                      {asset.description}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-line flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-muted truncate">{asset.project.name}</span>
                  <Link
                    to={`/app/projects/${asset.project.id}/media?asset=${asset.id}`}
                    className="inline-flex items-center gap-1 font-medium text-accent-ink hover:text-ink-strong shrink-0"
                  >
                    Workspace
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <MediaPreviewDialog
        asset={previewAsset}
        onClose={() => setPreviewAsset(null)}
      />
    </div>
  )
}
