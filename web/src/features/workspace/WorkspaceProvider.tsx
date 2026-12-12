import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import type { Project } from '@/features/projects/types'
import { workspaceRepository } from './workspaceRepository'
import { notifyWorkspaceUpdated } from './useAllWorkspaces'
import { formatDueDateLabel } from './workflow/workflowUtils'
import type {
  MediaAsset,
  ProjectWorkspaceData,
  ScriptDocument,
  TimelineClip,
  TimelineTrack,
  WorkflowItem,
  WorkflowPriority,
  WorkflowStageId,
} from './types'

export interface CreateWorkflowItemInput {
  title: string
  description: string
  notes?: string
  stage: WorkflowStageId
  priority: WorkflowPriority
  assignee: string
  dueDate?: string
  startDate?: string
  scriptId?: string
  mediaAssetId?: string
}

interface WorkspaceContextValue {
  project: Project
  data: ProjectWorkspaceData
  updateScript: (scriptId: string, patch: Partial<Pick<ScriptDocument, 'title' | 'content'>>) => void
  createScript: (title: string) => ScriptDocument
  createWorkflowItem: (input: CreateWorkflowItemInput) => WorkflowItem
  updateWorkflowStage: (itemId: string, stage: WorkflowStageId) => void
  updateWorkflowItem: (
    itemId: string,
    patch: Partial<
      Pick<
        WorkflowItem,
        | 'title'
        | 'description'
        | 'notes'
        | 'stage'
        | 'priority'
        | 'assignee'
        | 'dueDate'
        | 'startDate'
        | 'scriptId'
        | 'mediaAssetId'
        | 'checklist'
      >
    >,
    activityAction?: string,
  ) => void
  deleteWorkflowItem: (itemId: string) => void
  toggleTrackMuted: (trackId: string) => void
  toggleTrackLocked: (trackId: string) => void
  updateClip: (
    clipId: string,
    patch: Partial<Pick<TimelineClip, 'startSec' | 'durationSec' | 'trackId' | 'title' | 'mediaAssetId'>>,
  ) => void
  addClipFromAsset: (assetId: string, trackId?: string) => TimelineClip | null
  addMockAsset: (asset: Omit<MediaAsset, 'id' | 'createdAt' | 'updatedAt'>) => MediaAsset
  removeAsset: (assetId: string) => void
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

export function WorkspaceProvider({
  project,
  children,
}: {
  project: Project
  children: ReactNode
}) {
  const [data, setData] = useState<ProjectWorkspaceData>(() =>
    workspaceRepository.getWorkspace(project),
  )

  const commit = useCallback(
    (updater: (prev: ProjectWorkspaceData) => ProjectWorkspaceData) => {
      setData((prev) => {
        const next = updater(prev)
        workspaceRepository.saveWorkspace(next)
        notifyWorkspaceUpdated()
        return next
      })
    },
    [],
  )

  const updateScript = useCallback(
    (scriptId: string, patch: Partial<Pick<ScriptDocument, 'title' | 'content'>>) => {
      const now = Date.now()
      commit((prev) => {
        const targetDoc = prev.scripts.find((doc) => doc.id === scriptId)
        const nextTitle = patch.title ?? targetDoc?.title ?? 'Script'
        return {
          ...prev,
          scripts: prev.scripts.map((doc) =>
            doc.id === scriptId ? { ...doc, ...patch, updatedAt: now } : doc,
          ),
          activities: [
            {
              id: `act-${now}`,
              actor: 'You',
              action: 'saved script',
              target: nextTitle,
              entityType: 'script',
              entityId: scriptId,
              timestamp: now,
            },
            ...prev.activities.slice(0, 15),
          ],
        }
      })
    },
    [commit],
  )

  const createScript = useCallback(
    (title: string) => {
      const now = Date.now()
      const newDoc: ScriptDocument = {
        id: `${project.id}-script-${now}`,
        title: title.trim() || 'Untitled Script',
        content: `# ${title.trim() || 'Untitled Script'}\n\n## 01. Opening\nStart writing here...`,
        updatedAt: now,
      }
      commit((prev) => ({
        ...prev,
        scripts: [newDoc, ...prev.scripts],
        activities: [
          {
            id: `act-${now}`,
            actor: 'You',
            action: 'created script',
            target: newDoc.title,
            entityType: 'script',
            entityId: newDoc.id,
            timestamp: now,
          },
          ...prev.activities.slice(0, 15),
        ],
      }))
      return newDoc
    },
    [commit, project.id],
  )

  const createWorkflowItem = useCallback(
    (input: CreateWorkflowItemInput): WorkflowItem => {
      const now = Date.now()
      const created: WorkflowItem = {
        id: `${project.id}-wf-${now}`,
        title: input.title.trim() || 'Untitled Task',
        description: input.description.trim(),
        notes: input.notes?.trim() || undefined,
        stage: input.stage,
        priority: input.priority,
        assignee: input.assignee.trim() || 'Unassigned',
        dueDate: input.dueDate || undefined,
        startDate: input.startDate || undefined,
        dueLabel: formatDueDateLabel(input.dueDate),
        checklist: [],
        scriptId: input.scriptId || undefined,
        mediaAssetId: input.mediaAssetId || undefined,
        createdAt: now,
        updatedAt: now,
        completedAt: input.stage === 'completed' ? now : undefined,
      }
      commit((prev) => ({
        ...prev,
        workflowItems: [created, ...prev.workflowItems],
        activities: [
          {
            id: `act-${now}`,
            actor: 'You',
            action: 'created task',
            target: created.title,
            entityType: 'workflow',
            entityId: created.id,
            timestamp: now,
          },
          ...prev.activities.slice(0, 15),
        ],
      }))
      return created
    },
    [commit, project.id],
  )

  const updateWorkflowStage = useCallback(
    (itemId: string, stage: WorkflowStageId) => {
      const now = Date.now()
      commit((prev) => {
        const targetItem = prev.workflowItems.find((item) => item.id === itemId)
        return {
          ...prev,
          workflowItems: prev.workflowItems.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  stage,
                  updatedAt: now,
                  completedAt: stage === 'completed' ? item.completedAt ?? now : undefined,
                }
              : item,
          ),
          activities: targetItem
            ? [
                {
                  id: `act-${now}`,
                  actor: 'You',
                  action: `moved to ${stage}:`,
                  target: targetItem.title,
                  entityType: 'workflow',
                  entityId: itemId,
                  timestamp: now,
                },
                ...prev.activities.slice(0, 15),
              ]
            : prev.activities,
        }
      })
    },
    [commit],
  )

  const updateWorkflowItem = useCallback(
    (
      itemId: string,
      patch: Partial<
        Pick<
          WorkflowItem,
          | 'title'
          | 'description'
          | 'notes'
          | 'stage'
          | 'priority'
          | 'assignee'
          | 'dueDate'
          | 'startDate'
          | 'scriptId'
          | 'mediaAssetId'
          | 'checklist'
        >
      >,
      activityAction?: string,
    ) => {
      const now = Date.now()
      commit((prev) => {
        const targetItem = prev.workflowItems.find((item) => item.id === itemId)
        const nextStage = patch.stage ?? targetItem?.stage
        return {
          ...prev,
          workflowItems: prev.workflowItems.map((item) => {
            if (item.id !== itemId) return item
            const nextDueDate = 'dueDate' in patch ? patch.dueDate : item.dueDate
            const nextDueLabel =
              'dueDate' in patch
                ? formatDueDateLabel(nextDueDate)
                : formatDueDateLabel(nextDueDate, item.dueLabel)
            return {
              ...item,
              ...patch,
              dueLabel: nextDueLabel,
              updatedAt: now,
              completedAt:
                nextStage === 'completed' ? item.completedAt ?? now : undefined,
            }
          }),
          activities:
            activityAction && targetItem
              ? [
                  {
                    id: `act-${now}`,
                    actor: 'You',
                    action: activityAction,
                    target: patch.title ?? targetItem.title,
                    entityType: 'workflow',
                    entityId: itemId,
                    timestamp: now,
                  },
                  ...prev.activities.slice(0, 15),
                ]
              : prev.activities,
        }
      })
    },
    [commit],
  )

  const deleteWorkflowItem = useCallback(
    (itemId: string) => {
      const now = Date.now()
      commit((prev) => {
        const targetItem = prev.workflowItems.find((item) => item.id === itemId)
        return {
          ...prev,
          workflowItems: prev.workflowItems.filter((item) => item.id !== itemId),
          activities: targetItem
            ? [
                {
                  id: `act-${now}`,
                  actor: 'You',
                  action: 'deleted task',
                  target: targetItem.title,
                  entityType: 'workflow',
                  timestamp: now,
                },
                ...prev.activities.slice(0, 15),
              ]
            : prev.activities,
        }
      })
    },
    [commit],
  )

  const toggleTrackMuted = useCallback(
    (trackId: string) => {
      commit((prev) => ({
        ...prev,
        tracks: prev.tracks.map((track: TimelineTrack) =>
          track.id === trackId ? { ...track, muted: !track.muted } : track,
        ),
      }))
    },
    [commit],
  )

  const toggleTrackLocked = useCallback(
    (trackId: string) => {
      commit((prev) => ({
        ...prev,
        tracks: prev.tracks.map((track: TimelineTrack) =>
          track.id === trackId ? { ...track, locked: !track.locked } : track,
        ),
      }))
    },
    [commit],
  )

  const updateClip = useCallback(
    (
      clipId: string,
      patch: Partial<
        Pick<TimelineClip, 'startSec' | 'durationSec' | 'trackId' | 'title' | 'mediaAssetId'>
      >,
    ) => {
      commit((prev) => ({
        ...prev,
        clips: prev.clips.map((clip) => (clip.id === clipId ? { ...clip, ...patch } : clip)),
      }))
    },
    [commit],
  )

  const addClipFromAsset = useCallback(
    (assetId: string, preferredTrackId?: string): TimelineClip | null => {
      const asset = data.assets.find((a) => a.id === assetId)
      if (!asset) return null

      const desiredType =
        asset.type === 'video'
          ? 'video'
          : asset.type === 'audio'
            ? 'audio'
            : asset.type === 'image'
              ? 'image'
              : 'text'

      const targetTrack =
        (preferredTrackId && data.tracks.find((t) => t.id === preferredTrackId)) ||
        data.tracks.find((t) => t.type === desiredType) ||
        data.tracks[0]

      if (!targetTrack) return null

      const trackClips = data.clips.filter((c) => c.trackId === targetTrack.id)
      const maxEnd = trackClips.reduce(
        (acc, clip) => Math.max(acc, clip.startSec + clip.durationSec),
        0,
      )
      const durationSec = Math.min(Math.max(asset.durationSec ?? 5, 2), 14)
      const startSec = Math.min(maxEnd, 28)

      const colorTone: TimelineClip['colorTone'] =
        targetTrack.type === 'video'
          ? 'accent'
          : targetTrack.type === 'image'
            ? 'wood'
            : targetTrack.type === 'audio'
              ? 'success'
              : 'neutral'

      const now = Date.now()
      const newClip: TimelineClip = {
        id: `${project.id}-clip-${now}`,
        trackId: targetTrack.id,
        mediaAssetId: asset.id,
        title: asset.name,
        startSec,
        durationSec,
        colorTone,
        notes: asset.description,
      }

      commit((prev) => ({
        ...prev,
        clips: [...prev.clips, newClip],
        activities: [
          {
            id: `act-${now}`,
            actor: 'You',
            action: 'placed on timeline:',
            target: asset.name,
            entityType: 'timeline',
            entityId: newClip.id,
            timestamp: now,
          },
          ...prev.activities.slice(0, 15),
        ],
      }))

      return newClip
    },
    [commit, data.assets, data.clips, data.tracks, project.id],
  )

  const addMockAsset = useCallback(
    (asset: Omit<MediaAsset, 'id' | 'createdAt' | 'updatedAt'>) => {
      const now = Date.now()
      const created: MediaAsset = {
        ...asset,
        id: `${project.id}-asset-${now}`,
        createdAt: now,
        updatedAt: now,
      }
      commit((prev) => ({
        ...prev,
        assets: [created, ...prev.assets],
        activities: [
          {
            id: `act-${now}`,
            actor: 'You',
            action: 'added prototype asset',
            target: created.name,
            entityType: 'media',
            entityId: created.id,
            timestamp: now,
          },
          ...prev.activities.slice(0, 15),
        ],
      }))
      return created
    },
    [commit, project.id],
  )

  const removeAsset = useCallback(
    (assetId: string) => {
      const now = Date.now()
      commit((prev) => {
        const removed = prev.assets.find((a) => a.id === assetId)
        return {
          ...prev,
          assets: prev.assets.filter((asset) => asset.id !== assetId),
          activities: removed
            ? [
                {
                  id: `act-${now}`,
                  actor: 'You',
                  action: 'removed asset',
                  target: removed.name,
                  entityType: 'media',
                  timestamp: now,
                },
                ...prev.activities.slice(0, 15),
              ]
            : prev.activities,
        }
      })
    },
    [commit],
  )

  return (
    <WorkspaceContext.Provider
      value={{
        project,
        data,
        updateScript,
        createScript,
        createWorkflowItem,
        updateWorkflowStage,
        updateWorkflowItem,
        deleteWorkflowItem,
        toggleTrackMuted,
        toggleTrackLocked,
        updateClip,
        addClipFromAsset,
        addMockAsset,
        removeAsset,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  )
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) {
    throw new Error('useWorkspace must be used within WorkspaceProvider')
  }
  return ctx
}

export type { WorkflowItem }
