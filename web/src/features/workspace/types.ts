export type MediaAssetType = 'image' | 'video' | 'audio' | 'document' | 'other'

export interface MediaAsset {
  id: string
  name: string
  type: MediaAssetType
  category: string
  sizeBytes: number
  durationSec?: number
  dimensions?: string
  mimeType: string
  tags: string[]
  createdAt: number
  updatedAt: number
  accentHue?: string
  description: string
}

export interface ScriptDocument {
  id: string
  title: string
  content: string
  updatedAt: number
  isDirty?: boolean
}

export type WorkflowStageId =
  | 'ideation'
  | 'planning'
  | 'scripting'
  | 'asset-prep'
  | 'production'
  | 'review'
  | 'completed'

export type WorkflowPriority = 'low' | 'medium' | 'high' | 'urgent'

export interface WorkflowChecklistItem {
  id: string
  text: string
  completed: boolean
}

export interface WorkflowItem {
  id: string
  title: string
  description: string
  notes?: string
  stage: WorkflowStageId
  assignee: string
  priority: WorkflowPriority
  dueLabel: string
  dueDate?: string
  startDate?: string
  checklist: WorkflowChecklistItem[]
  linkedType?: 'script' | 'media' | 'timeline'
  scriptId?: string
  mediaAssetId?: string
  createdAt: number
  updatedAt: number
  completedAt?: number
}

export type TimelineTrackType = 'video' | 'audio' | 'image' | 'text'

export interface TimelineClip {
  id: string
  trackId: string
  mediaAssetId?: string
  title: string
  startSec: number
  durationSec: number
  colorTone: 'accent' | 'wood' | 'success' | 'neutral'
  notes?: string
}

export interface TimelineTrack {
  id: string
  name: string
  type: TimelineTrackType
  muted: boolean
  locked: boolean
}

export interface WorkspaceActivity {
  id: string
  actor: string
  action: string
  target: string
  entityType?: 'script' | 'media' | 'workflow' | 'timeline'
  entityId?: string
  timestamp: number
}

export interface ProjectWorkspaceData {
  projectId: string
  assets: MediaAsset[]
  scripts: ScriptDocument[]
  workflowItems: WorkflowItem[]
  tracks: TimelineTrack[]
  clips: TimelineClip[]
  activities: WorkspaceActivity[]
}
