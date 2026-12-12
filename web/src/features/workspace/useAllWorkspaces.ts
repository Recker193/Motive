import { useCallback, useEffect, useMemo, useState } from 'react'
import { useProjects } from '@/features/projects/ProjectProvider'
import type { Project } from '@/features/projects/types'
import { workspaceRepository } from './workspaceRepository'
import type {
  MediaAsset,
  ProjectWorkspaceData,
  ScriptDocument,
  TimelineClip,
  TimelineTrack,
  WorkflowItem,
  WorkflowStageId,
} from './types'

export interface ProjectWorkspaceEntry {
  project: Project
  workspace: ProjectWorkspaceData
}

export interface AggregatedWorkflowItem extends WorkflowItem {
  project: Project
}

export interface AggregatedMediaAsset extends MediaAsset {
  project: Project
}

export interface AggregatedScriptDocument extends ScriptDocument {
  project: Project
  linkedTaskCount: number
}

export interface AggregatedTimelineEntry {
  project: Project
  tracks: TimelineTrack[]
  clips: TimelineClip[]
  milestones: WorkflowItem[]
  totalDurationSec: number
}

const WORKSPACE_UPDATED_EVENT = 'motive:workspace-updated'

export function notifyWorkspaceUpdated() {
  window.dispatchEvent(new CustomEvent(WORKSPACE_UPDATED_EVENT))
}

/**
 * Derives cross-project views directly from the shared workspaceRepository
 * without duplicating storage models.
 */
export function useAllWorkspaces() {
  const { projects } = useProjects()
  const [revision, setRevision] = useState(0)

  const refresh = useCallback(() => {
    setRevision((r) => r + 1)
  }, [])

  useEffect(() => {
    const onUpdate = () => refresh()
    window.addEventListener(WORKSPACE_UPDATED_EVENT, onUpdate)
    window.addEventListener('storage', onUpdate)
    return () => {
      window.removeEventListener(WORKSPACE_UPDATED_EVENT, onUpdate)
      window.removeEventListener('storage', onUpdate)
    }
  }, [refresh])

  const entries = useMemo<ProjectWorkspaceEntry[]>(() => {
    void revision
    return projects.map((project) => ({
      project,
      workspace: workspaceRepository.getWorkspace(project),
    }))
  }, [projects, revision])

  const workflowItems = useMemo<AggregatedWorkflowItem[]>(() => {
    return entries.flatMap(({ project, workspace }) =>
      workspace.workflowItems.map((item) => ({ ...item, project })),
    )
  }, [entries])

  const mediaAssets = useMemo<AggregatedMediaAsset[]>(() => {
    return entries.flatMap(({ project, workspace }) =>
      workspace.assets.map((asset) => ({ ...asset, project })),
    )
  }, [entries])

  const scripts = useMemo<AggregatedScriptDocument[]>(() => {
    return entries.flatMap(({ project, workspace }) =>
      workspace.scripts.map((doc) => ({
        ...doc,
        project,
        linkedTaskCount: workspace.workflowItems.filter((item) => item.scriptId === doc.id).length,
      })),
    )
  }, [entries])

  const timelines = useMemo<AggregatedTimelineEntry[]>(() => {
    return entries.map(({ project, workspace }) => {
      const totalDurationSec = workspace.clips.reduce(
        (max, clip) => Math.max(max, clip.startSec + clip.durationSec),
        0,
      )
      const milestones = workspace.workflowItems
        .filter((item) => Boolean(item.dueDate))
        .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
      return {
        project,
        tracks: workspace.tracks,
        clips: workspace.clips,
        milestones,
        totalDurationSec,
      }
    })
  }, [entries])

  const updateWorkflowStage = useCallback(
    (project: Project, itemId: string, stage: WorkflowStageId) => {
      const workspace = workspaceRepository.getWorkspace(project)
      const now = Date.now()
      const target = workspace.workflowItems.find((i) => i.id === itemId)
      if (!target) return

      const updated: ProjectWorkspaceData = {
        ...workspace,
        workflowItems: workspace.workflowItems.map((item) =>
          item.id === itemId
            ? {
                ...item,
                stage,
                updatedAt: now,
                completedAt: stage === 'completed' ? now : undefined,
              }
            : item,
        ),
        activities: [
          {
            id: `${project.id}-act-${now}`,
            actor: 'You',
            action: `moved item to ${stage}:`,
            target: target.title,
            entityType: 'workflow' as const,
            entityId: itemId,
            timestamp: now,
          },
          ...workspace.activities,
        ].slice(0, 20),
      }
      workspaceRepository.saveWorkspace(updated)
      notifyWorkspaceUpdated()
    },
    [],
  )

  return {
    projects,
    entries,
    workflowItems,
    mediaAssets,
    scripts,
    timelines,
    updateWorkflowStage,
    refresh,
  }
}
