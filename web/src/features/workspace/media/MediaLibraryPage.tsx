import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  FolderOpen,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import {
  Button,
  EmptyState,
  Input,
  SegmentedControl,
  Select,
  Skeleton,
} from '@/components/ui'
import { useToast } from '@/providers/ToastProvider'
import { useWorkspace } from '../WorkspaceProvider'
import type { MediaAsset, MediaAssetType } from '../types'
import { MediaAssetCard } from './MediaAssetCard'
import { MediaPreviewDialog } from './MediaPreviewDialog'

const TYPE_OPTIONS: { value: 'all' | MediaAssetType; label: string }[] = [
  { value: 'all', label: 'All types' },
  { value: 'image', label: 'Images' },
  { value: 'video', label: 'Videos' },
  { value: 'audio', label: 'Audio' },
  { value: 'document', label: 'Documents' },
  { value: 'other', label: 'Other' },
]

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: 'size', label: 'Largest first' },
  { value: 'type', label: 'Asset type' },
]

const VIEW_OPTIONS = [
  { value: 'grid', label: 'Grid', icon: <LayoutGrid className="size-4" /> },
  { value: 'list', label: 'List', icon: <List className="size-4" /> },
]

export function MediaLibraryPage() {
  const { project, data, addMockAsset, removeAsset, addClipFromAsset } = useWorkspace()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const [searchQuery, setSearchQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | MediaAssetType>('all')
  const [sortBy, setSortBy] = useState<'newest' | 'name' | 'size' | 'type'>('newest')
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [isRefreshing, setIsRefreshing] = useState(false)

  const assetParamId = searchParams.get('asset')
  const previewAsset = data.assets.find((a) => a.id === assetParamId) ?? null

  const openPreview = (asset: MediaAsset) => {
    setSearchParams({ asset: asset.id }, { replace: true })
  }

  const closePreview = () => {
    setSearchParams({}, { replace: true })
  }

  const handleAddToTimeline = (asset: MediaAsset) => {
    const createdClip = addClipFromAsset(asset.id)
    if (createdClip) {
      toast('Added to timeline', {
        description: `${asset.name} placed at ${createdClip.startSec}s.`,
        tone: 'success',
      })
      navigate(`/app/projects/${project.id}/timeline?clip=${createdClip.id}`)
    }
  }

  const filteredAssets = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    const list = data.assets.filter((asset) => {
      const matchesType = typeFilter === 'all' || asset.type === typeFilter
      const matchesQuery =
        query === '' ||
        asset.name.toLowerCase().includes(query) ||
        asset.category.toLowerCase().includes(query) ||
        asset.tags.some((t) => t.toLowerCase().includes(query))
      return matchesType && matchesQuery
    })

    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name)
      if (sortBy === 'size') return b.sizeBytes - a.sizeBytes
      if (sortBy === 'type') return a.type.localeCompare(b.type)
      return b.updatedAt - a.updatedAt
    })
  }, [data.assets, searchQuery, sortBy, typeFilter])

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const handleClearSelection = () => setSelectedIds([])

  const handleBulkRemove = () => {
    selectedIds.forEach((id) => removeAsset(id))
    toast('Assets removed', {
      description: `Removed ${selectedIds.length} item(s) from local workspace list.`,
    })
    setSelectedIds([])
  }

  const handlePrototypeAdd = () => {
    const samples: Array<Omit<MediaAsset, 'id' | 'createdAt' | 'updatedAt'>> = [
      {
        name: `Studio_Cut_v${data.assets.length + 1}.mp4`,
        type: 'video',
        category: 'Primary Footage',
        sizeBytes: 94_200_000,
        durationSec: 32,
        dimensions: '1920 × 1080',
        mimeType: 'video/mp4',
        tags: ['prototype', 'cut'],
        description: 'Frontend prototype asset added to demonstrate local media library state.',
      },
      {
        name: `Moodboard_Frame_${data.assets.length + 1}.png`,
        type: 'image',
        category: 'Keyframes',
        sizeBytes: 3_150_000,
        dimensions: '2560 × 1440',
        mimeType: 'image/png',
        tags: ['prototype', 'frame'],
        description: 'Frontend prototype still image added to local workspace state.',
      },
    ]
    const next = samples[data.assets.length % samples.length]
    addMockAsset(next)
    toast('Prototype asset added', {
      description: `${next.name} added to local mock library (no remote upload).`,
      tone: 'success',
    })
  }

  const handleSimulatedRefresh = () => {
    setIsRefreshing(true)
    window.setTimeout(() => {
      setIsRefreshing(false)
    }, 450)
  }

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search assets, tags, categories..."
              aria-label="Search media assets"
              className="pl-9"
            />
          </div>

          <div className="w-full sm:w-40">
            <Select
              aria-label="Filter by asset type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | MediaAssetType)}
            >
              {TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="w-full sm:w-40">
            <Select
              aria-label="Sort assets"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'newest' | 'name' | 'size' | 'type')
              }
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedControl
            label="View"
            value={view}
            options={VIEW_OPTIONS}
            onChange={(v) => setView(v as 'grid' | 'list')}
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={handleSimulatedRefresh}
            aria-label="Simulate media refresh"
          >
            <RefreshCw className={`size-4 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </Button>
          <Button variant="primary" size="sm" onClick={handlePrototypeAdd}>
            <Plus className="size-4" aria-hidden="true" />
            Add mock asset
          </Button>
        </div>
      </div>

      {/* Multi-select action bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/40 bg-accent/10 px-4 py-2.5 text-sm">
          <span className="font-medium text-ink-strong">
            {selectedIds.length} asset{selectedIds.length === 1 ? '' : 's'} selected
          </span>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={handleClearSelection}>
              <X className="size-4" aria-hidden="true" />
              Clear
            </Button>
            <Button variant="danger" size="sm" onClick={handleBulkRemove}>
              <Trash2 className="size-4" aria-hidden="true" />
              Remove selected
            </Button>
          </div>
        </div>
      )}

      {/* Content Area */}
      {isRefreshing ? (
        <div
          aria-label="Loading media assets"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="rounded-card border border-line bg-card p-4 space-y-3">
              <Skeleton className="h-32 w-full rounded-xl" />
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-3/4" />
            </div>
          ))}
        </div>
      ) : filteredAssets.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="size-6" />}
          title="No matching media assets"
          description={
            searchQuery || typeFilter !== 'all'
              ? 'Try clearing your search query or switching the asset type filter.'
              : 'Add a prototype asset to explore the media library.'
          }
          action={
            searchQuery || typeFilter !== 'all' ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchQuery('')
                  setTypeFilter('all')
                }}
              >
                Reset filters
              </Button>
            ) : (
              <Button variant="primary" onClick={handlePrototypeAdd}>
                <Plus className="size-4" aria-hidden="true" />
                Add mock asset
              </Button>
            )
          }
        />
      ) : view === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredAssets.map((asset) => (
            <MediaAssetCard
              key={asset.id}
              asset={asset}
              view="grid"
              selected={selectedIds.includes(asset.id)}
              onToggleSelect={() => toggleSelect(asset.id)}
              onPreview={() => openPreview(asset)}
              onAddToTimeline={() => handleAddToTimeline(asset)}
              onCopyName={() => {
                navigator.clipboard?.writeText(asset.name)
                toast('Filename copied', { description: asset.name })
              }}
              onRemove={() => {
                removeAsset(asset.id)
                setSelectedIds((prev) => prev.filter((id) => id !== asset.id))
                toast('Asset removed', { description: asset.name })
              }}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredAssets.map((asset) => (
            <MediaAssetCard
              key={asset.id}
              asset={asset}
              view="list"
              selected={selectedIds.includes(asset.id)}
              onToggleSelect={() => toggleSelect(asset.id)}
              onPreview={() => openPreview(asset)}
              onAddToTimeline={() => handleAddToTimeline(asset)}
              onCopyName={() => {
                navigator.clipboard?.writeText(asset.name)
                toast('Filename copied', { description: asset.name })
              }}
              onRemove={() => {
                removeAsset(asset.id)
                setSelectedIds((prev) => prev.filter((id) => id !== asset.id))
                toast('Asset removed', { description: asset.name })
              }}
            />
          ))}
        </div>
      )}

      <MediaPreviewDialog
        asset={previewAsset}
        onClose={closePreview}
        onAddToTimeline={handleAddToTimeline}
      />
    </div>
  )
}
