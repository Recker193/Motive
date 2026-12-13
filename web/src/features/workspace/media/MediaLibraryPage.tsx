import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  FolderOpen,
  LayoutGrid,
  List,
  Plus,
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
} from '@/components/ui'
import { useToast } from '@/providers/ToastProvider'
import { createStaggerContainer, createStaggerItem, useMotionEnabled } from '@/lib/motion'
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

const LINK_OPTIONS = [
  { value: 'all', label: 'Any timeline link' },
  { value: 'linked', label: 'On timeline' },
  { value: 'unlinked', label: 'Not on timeline' },
]

export function MediaLibraryPage() {
  const { project, data, addMockAsset, removeAsset, addClipFromAsset } = useWorkspace()
  const { toast } = useToast()
  const motionEnabled = useMotionEnabled()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const [searchQuery, setSearchQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | MediaAssetType>('all')
  const [linkFilter, setLinkFilter] = useState<'all' | 'linked' | 'unlinked'>('all')
  const [sortBy, setSortBy] = useState<'newest' | 'name' | 'size' | 'type'>('newest')
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [selectedIds, setSelectedIds] = useState<string[]>([])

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

  // How many timeline clips point at each asset, so the library shows reuse.
  const clipUsage = useMemo(() => {
    const usage = new Map<string, number>()
    for (const clip of data.clips) {
      if (!clip.mediaAssetId) continue
      usage.set(clip.mediaAssetId, (usage.get(clip.mediaAssetId) ?? 0) + 1)
    }
    return usage
  }, [data.clips])

  const filteredAssets = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    const list = data.assets.filter((asset) => {
      const matchesType = typeFilter === 'all' || asset.type === typeFilter
      const used = (clipUsage.get(asset.id) ?? 0) > 0
      const matchesLink =
        linkFilter === 'all' || (linkFilter === 'linked' ? used : !used)
      const matchesQuery =
        query === '' ||
        asset.name.toLowerCase().includes(query) ||
        asset.category.toLowerCase().includes(query) ||
        asset.tags.some((t) => t.toLowerCase().includes(query))
      return matchesType && matchesLink && matchesQuery
    })

    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name)
      if (sortBy === 'size') return b.sizeBytes - a.sizeBytes
      if (sortBy === 'type') return a.type.localeCompare(b.type)
      return b.updatedAt - a.updatedAt
    })
  }, [clipUsage, data.assets, linkFilter, searchQuery, sortBy, typeFilter])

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

  const handleCopyName = async (asset: MediaAsset) => {
    try {
      await navigator.clipboard.writeText(asset.name)
      toast('Filename copied', { description: asset.name })
    } catch {
      toast('Could not copy filename', {
        description: 'This browser blocked clipboard access.',
        tone: 'warning',
      })
    }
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
              type="search"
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

          <div className="w-full sm:w-44">
            <Select
              aria-label="Filter by timeline link"
              value={linkFilter}
              onChange={(e) => setLinkFilter(e.target.value as 'all' | 'linked' | 'unlinked')}
            >
              {LINK_OPTIONS.map((opt) => (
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
            hideLabel
            value={view}
            options={VIEW_OPTIONS}
            onChange={(v) => setView(v as 'grid' | 'list')}
          />
          <Button variant="primary" size="sm" onClick={handlePrototypeAdd}>
            <Plus className="size-4" aria-hidden="true" />
            Add mock asset
          </Button>
        </div>
      </div>

      {/* Multi-select action bar */}
      {selectedIds.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/40 bg-accent/10 px-4 py-2.5 text-sm"
        >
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
      {filteredAssets.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="size-6" />}
          title="No matching media assets"
          description={
            searchQuery || typeFilter !== 'all' || linkFilter !== 'all'
              ? 'Try clearing your search query or switching the asset filters.'
              : 'Add a prototype asset to explore the media library.'
          }
          action={
            searchQuery || typeFilter !== 'all' || linkFilter !== 'all' ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchQuery('')
                  setTypeFilter('all')
                  setLinkFilter('all')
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
        <motion.div
          variants={createStaggerContainer(motionEnabled, 0.04, 0.01)}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {filteredAssets.map((asset) => (
            <motion.div key={asset.id} variants={createStaggerItem(motionEnabled)}>
            <MediaAssetCard
              asset={asset}
              usageCount={clipUsage.get(asset.id) ?? 0}
              view="grid"
              selected={selectedIds.includes(asset.id)}
              onToggleSelect={() => toggleSelect(asset.id)}
              onPreview={() => openPreview(asset)}
              onAddToTimeline={() => handleAddToTimeline(asset)}
              onCopyName={() => handleCopyName(asset)}
              onRemove={() => {
                removeAsset(asset.id)
                setSelectedIds((prev) => prev.filter((id) => id !== asset.id))
                toast('Asset removed', { description: asset.name })
              }}
            />
            </motion.div>
          ))}
        </motion.div>
      ) : (
        <div className="space-y-2.5">
          {filteredAssets.map((asset) => (
            <MediaAssetCard
              key={asset.id}
              asset={asset}
              usageCount={clipUsage.get(asset.id) ?? 0}
              view="list"
              selected={selectedIds.includes(asset.id)}
              onToggleSelect={() => toggleSelect(asset.id)}
              onPreview={() => openPreview(asset)}
              onAddToTimeline={() => handleAddToTimeline(asset)}
              onCopyName={() => handleCopyName(asset)}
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
        linkedClips={
          previewAsset
            ? data.clips.filter((clip) => clip.mediaAssetId === previewAsset.id)
            : []
        }
        onClose={closePreview}
        onAddToTimeline={handleAddToTimeline}
      />
    </div>
  )
}
