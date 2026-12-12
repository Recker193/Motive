import type { Project } from '@/features/projects/types'
import { addDaysIso, formatDueDateLabel, getTodayIso } from './workflow/workflowUtils'
import type {
  MediaAsset,
  ProjectWorkspaceData,
  ScriptDocument,
  TimelineClip,
  TimelineTrack,
  WorkflowItem,
  WorkflowStageId,
  WorkspaceActivity,
} from './types'

const STORAGE_KEY = 'motive:workspace:v1'

export interface WorkflowStageMeta {
  id: WorkflowStageId
  label: string
  shortLabel: string
  description: string
}

export const WORKFLOW_STAGES: WorkflowStageMeta[] = [
  { id: 'ideation', label: 'Ideation', shortLabel: 'Idea', description: 'Raw concepts and angles' },
  { id: 'planning', label: 'Planning', shortLabel: 'Plan', description: 'Scope, shots & schedule' },
  { id: 'scripting', label: 'Scripting', shortLabel: 'Script', description: 'Narrative & dialogue' },
  { id: 'asset-prep', label: 'Asset Prep', shortLabel: 'Assets', description: 'Visuals, audio & B-roll' },
  { id: 'production', label: 'Production', shortLabel: 'Prod', description: 'Capture & assembly' },
  { id: 'review', label: 'Review', shortLabel: 'Review', description: 'Feedback & polish' },
  { id: 'completed', label: 'Completed', shortLabel: 'Done', description: 'Ready for release' },
]

function seedAssets(project: Project, now: number): MediaAsset[] {
  const hour = 60 * 60 * 1000
  const prefix = project.name.split(' ')[0] || 'Studio'
  return [
    {
      id: `${project.id}-asset-1`,
      name: `${prefix}_KeyFrame_01.png`,
      type: 'image',
      category: 'Keyframes',
      sizeBytes: 4_820_000,
      dimensions: '3840 × 2160',
      mimeType: 'image/png',
      tags: ['hero', '4k', 'storyboard'],
      createdAt: now - 48 * hour,
      updatedAt: now - 10 * hour,
      description: 'Primary establishing frame with warm studio key lighting and clean focal depth.',
    },
    {
      id: `${project.id}-asset-2`,
      name: `${prefix}_ARoll_Take04.mp4`,
      type: 'video',
      category: 'Primary Footage',
      sizeBytes: 184_500_000,
      durationSec: 46,
      dimensions: '3840 × 2160',
      mimeType: 'video/mp4',
      tags: ['a-roll', '24fps', 'graded'],
      createdAt: now - 36 * hour,
      updatedAt: now - 6 * hour,
      description: 'Main presenter sequence captured at 24fps with neutral studio LUT applied.',
    },
    {
      id: `${project.id}-asset-3`,
      name: 'Ambient_Pulse_Stem.wav',
      type: 'audio',
      category: 'Score & SFX',
      sizeBytes: 24_100_000,
      durationSec: 92,
      mimeType: 'audio/wav',
      tags: ['music', 'stem', '48khz'],
      createdAt: now - 30 * hour,
      updatedAt: now - 5 * hour,
      description: 'Warm analog synth bed mixed at -18 LUFS for voiceover headroom.',
    },
    {
      id: `${project.id}-asset-4`,
      name: 'ShotList_and_Cues.md',
      type: 'document',
      category: 'Production Docs',
      sizeBytes: 48_200,
      mimeType: 'text/markdown',
      tags: ['brief', 'cues', 'timing'],
      createdAt: now - 24 * hour,
      updatedAt: now - 4 * hour,
      description: 'Beat-by-beat camera framing notes and lower-third cue sheet.',
    },
    {
      id: `${project.id}-asset-5`,
      name: 'UI_Motion_Overlay.mp4',
      type: 'video',
      category: 'Motion Graphics',
      sizeBytes: 62_400_000,
      durationSec: 18,
      dimensions: '1920 × 1080',
      mimeType: 'video/mp4',
      tags: ['overlay', 'motion', 'alpha'],
      createdAt: now - 18 * hour,
      updatedAt: now - 3 * hour,
      description: 'Clean interface callout animation with transparent alpha channel.',
    },
    {
      id: `${project.id}-asset-6`,
      name: 'Color_Palette_LUT.cube',
      type: 'other',
      category: 'Color & Look',
      sizeBytes: 1_240_000,
      mimeType: 'application/octet-stream',
      tags: ['lut', 'color', 'studio'],
      createdAt: now - 12 * hour,
      updatedAt: now - 2 * hour,
      description: 'Custom 33-point studio look table for consistent contrast across scenes.',
    },
  ]
}

function seedScripts(project: Project, now: number): ScriptDocument[] {
  const hour = 60 * 60 * 1000
  return [
    {
      id: `${project.id}-script-1`,
      title: `${project.name} — Main Script`,
      updatedAt: now - 2 * hour,
      content: `# ${project.name}

## 01. Opening Hook
[VISUAL: Slow push-in on workspace desk, warm key light]

Every creative tool promises speed, yet most teams spend half their day stitching together disconnected apps.

## 02. Core Narrative
**Motive** brings scripting, media, production tracking, and timeline assembly into one focused studio.

- Keep rough ideas and final cuts in the same room
- Move from beat outline to rough assembly without context switching
- Maintain clear pacing from first frame to final export

## 03. Closing Callout
[AUDIO: Ambient Pulse Stem swells gently, fade to studio mark]

Craft with clarity. Ship on your own rhythm.`,
    },
    {
      id: `${project.id}-script-2`,
      title: 'Voiceover & Captions',
      updatedAt: now - 14 * hour,
      content: `# Voiceover & Captions

## Intro Beat (00:00 - 00:12)
One unified creative desk—from first draft to final cut.

## Feature Beat (00:12 - 00:34)
Organize assets, refine your script, and map every production stage in one place.`,
    },
  ]
}

function seedWorkflowItems(project: Project, now: number): WorkflowItem[] {
  const hour = 60 * 60 * 1000
  const today = getTodayIso()
  return [
    {
      id: `${project.id}-wf-1`,
      title: 'Lock creative angle & audience hook',
      description: 'Confirm core thesis and 30-second opening pacing.',
      notes: 'Approved in creative review; keep opening under 12 seconds.',
      stage: 'completed',
      assignee: 'Alex',
      priority: 'high',
      dueDate: addDaysIso(today, -2),
      dueLabel: formatDueDateLabel(addDaysIso(today, -2)),
      startDate: addDaysIso(today, -5),
      checklist: [
        { id: `${project.id}-chk-1a`, text: 'Confirm target audience hook', completed: true },
        { id: `${project.id}-chk-1b`, text: 'Approve 30s opening beat', completed: true },
      ],
      linkedType: 'script',
      scriptId: `${project.id}-script-1`,
      createdAt: now - 5 * 24 * hour,
      updatedAt: now - 36 * hour,
      completedAt: now - 36 * hour,
    },
    {
      id: `${project.id}-wf-2`,
      title: 'Finalize shot list & beat sheet',
      description: 'Map each script section to primary A-roll and motion overlays.',
      notes: 'Double check lower-third timing against voiceover pauses.',
      stage: 'review',
      assignee: 'Maya',
      priority: 'urgent',
      dueDate: addDaysIso(today, -1),
      dueLabel: formatDueDateLabel(addDaysIso(today, -1)),
      startDate: addDaysIso(today, -3),
      checklist: [
        { id: `${project.id}-chk-2a`, text: 'Match A-roll cues to section 01', completed: true },
        { id: `${project.id}-chk-2b`, text: 'Confirm overlay alpha timing', completed: false },
      ],
      linkedType: 'script',
      scriptId: `${project.id}-script-1`,
      mediaAssetId: `${project.id}-asset-4`,
      createdAt: now - 4 * 24 * hour,
      updatedAt: now - 8 * hour,
    },
    {
      id: `${project.id}-wf-3`,
      title: 'Draft main narration & lower-third cues',
      description: 'Tighten transitions between sections 02 and 03.',
      stage: 'scripting',
      assignee: 'Alex',
      priority: 'high',
      dueDate: today,
      dueLabel: formatDueDateLabel(today),
      startDate: addDaysIso(today, -1),
      checklist: [
        { id: `${project.id}-chk-3a`, text: 'Tighten section 02 transition', completed: true },
        { id: `${project.id}-chk-3b`, text: 'Read-through timing check', completed: false },
      ],
      linkedType: 'script',
      scriptId: `${project.id}-script-2`,
      createdAt: now - 3 * 24 * hour,
      updatedAt: now - 4 * hour,
    },
    {
      id: `${project.id}-wf-4`,
      title: 'Curate 4K keyframes & ambient stems',
      description: 'Verify audio stem headroom and color LUT consistency.',
      stage: 'asset-prep',
      assignee: 'Jordan',
      priority: 'medium',
      dueDate: addDaysIso(today, 2),
      dueLabel: formatDueDateLabel(addDaysIso(today, 2)),
      checklist: [
        { id: `${project.id}-chk-4a`, text: 'Normalize stem to -18 LUFS', completed: true },
        { id: `${project.id}-chk-4b`, text: 'Verify 4K keyframe contrast', completed: false },
      ],
      linkedType: 'media',
      mediaAssetId: `${project.id}-asset-3`,
      createdAt: now - 2 * 24 * hour,
      updatedAt: now - 3 * hour,
    },
    {
      id: `${project.id}-wf-5`,
      title: 'Assemble rough cut on timeline',
      description: 'Align A-roll, music stem, and caption beats.',
      stage: 'production',
      assignee: 'Alex',
      priority: 'high',
      dueDate: addDaysIso(today, 4),
      dueLabel: formatDueDateLabel(addDaysIso(today, 4)),
      checklist: [
        { id: `${project.id}-chk-5a`, text: 'Place V1 primary A-roll', completed: true },
        { id: `${project.id}-chk-5b`, text: 'Sync A1 ambient bed', completed: false },
        { id: `${project.id}-chk-5c`, text: 'Add T1 opening captions', completed: false },
      ],
      linkedType: 'timeline',
      mediaAssetId: `${project.id}-asset-2`,
      createdAt: now - 30 * hour,
      updatedAt: now - 2 * hour,
    },
    {
      id: `${project.id}-wf-6`,
      title: 'Explore alternate social teaser cut',
      description: '15-second vertical hook derived from the opening beat.',
      stage: 'ideation',
      assignee: 'Maya',
      priority: 'low',
      dueDate: addDaysIso(today, 7),
      dueLabel: formatDueDateLabel(addDaysIso(today, 7)),
      checklist: [],
      linkedType: 'timeline',
      createdAt: now - 24 * hour,
      updatedAt: now - 24 * hour,
    },
    {
      id: `${project.id}-wf-7`,
      title: 'Confirm release checklist & metadata',
      description: 'Verify thumbnails, chapter markers, and export presets.',
      stage: 'planning',
      assignee: 'Jordan',
      priority: 'medium',
      dueDate: addDaysIso(today, 5),
      dueLabel: formatDueDateLabel(addDaysIso(today, 5)),
      checklist: [
        { id: `${project.id}-chk-7a`, text: 'Prepare thumbnail variants', completed: false },
      ],
      createdAt: now - 16 * hour,
      updatedAt: now - 16 * hour,
    },
  ]
}

function seedTimeline(project: Project): { tracks: TimelineTrack[]; clips: TimelineClip[] } {
  const tracks: TimelineTrack[] = [
    { id: `${project.id}-tr-video`, name: 'V1 · Main Video', type: 'video', muted: false, locked: false },
    { id: `${project.id}-tr-image`, name: 'V2 · Overlays', type: 'image', muted: false, locked: false },
    { id: `${project.id}-tr-audio`, name: 'A1 · Score & VO', type: 'audio', muted: false, locked: false },
    { id: `${project.id}-tr-text`, name: 'T1 · Captions', type: 'text', muted: false, locked: false },
  ]

  const clips: TimelineClip[] = [
    {
      id: `${project.id}-clip-1`,
      trackId: tracks[0].id,
      mediaAssetId: `${project.id}-asset-2`,
      title: 'Opening Push-In',
      startSec: 0,
      durationSec: 8,
      colorTone: 'accent',
      notes: '24fps studio A-roll intro with subtle dolly.',
    },
    {
      id: `${project.id}-clip-2`,
      trackId: tracks[0].id,
      mediaAssetId: `${project.id}-asset-2`,
      title: 'Workspace Walkthrough',
      startSec: 9,
      durationSec: 14,
      colorTone: 'accent',
      notes: 'Main narrative sequence covering unified tools.',
    },
    {
      id: `${project.id}-clip-3`,
      trackId: tracks[1].id,
      mediaAssetId: `${project.id}-asset-1`,
      title: 'KeyFrame_01 Card',
      startSec: 3,
      durationSec: 5,
      colorTone: 'wood',
      notes: '4K still overlay with 0.3s cross-dissolve.',
    },
    {
      id: `${project.id}-clip-4`,
      trackId: tracks[1].id,
      mediaAssetId: `${project.id}-asset-5`,
      title: 'UI Motion Callout',
      startSec: 12,
      durationSec: 7,
      colorTone: 'wood',
      notes: 'Transparent UI highlight over walkthrough.',
    },
    {
      id: `${project.id}-clip-5`,
      trackId: tracks[2].id,
      mediaAssetId: `${project.id}-asset-3`,
      title: 'Ambient_Pulse_Stem.wav',
      startSec: 0,
      durationSec: 25,
      colorTone: 'success',
      notes: 'Warm synth bed ducked -6dB under voiceover.',
    },
    {
      id: `${project.id}-clip-6`,
      trackId: tracks[3].id,
      title: 'Hook Title & Subtitles',
      startSec: 1,
      durationSec: 6,
      colorTone: 'neutral',
      notes: 'Fraunces display title + clean lower-third.',
    },
    {
      id: `${project.id}-clip-7`,
      trackId: tracks[3].id,
      title: 'Closing Tagline',
      startSec: 19,
      durationSec: 5,
      colorTone: 'neutral',
      notes: 'Craft with clarity.',
    },
  ]

  return { tracks, clips }
}

function seedActivities(project: Project, now: number): WorkspaceActivity[] {
  const hour = 60 * 60 * 1000
  return [
    {
      id: `${project.id}-act-1`,
      actor: 'Alex',
      action: 'refined section 02 in',
      target: `${project.name} — Main Script`,
      entityType: 'script',
      entityId: `${project.id}-script-1`,
      timestamp: now - 2 * hour,
    },
    {
      id: `${project.id}-act-2`,
      actor: 'Jordan',
      action: 'tagged 4K stem',
      target: 'Ambient_Pulse_Stem.wav',
      entityType: 'media',
      entityId: `${project.id}-asset-3`,
      timestamp: now - 5 * hour,
    },
    {
      id: `${project.id}-act-3`,
      actor: 'Maya',
      action: 'moved item to Review:',
      target: 'Finalize shot list & beat sheet',
      entityType: 'workflow',
      entityId: `${project.id}-wf-2`,
      timestamp: now - 8 * hour,
    },
  ]
}

function createSeedWorkspace(project: Project): ProjectWorkspaceData {
  const now = Date.now()
  const timeline = seedTimeline(project)
  return {
    projectId: project.id,
    assets: seedAssets(project, now),
    scripts: seedScripts(project, now),
    workflowItems: seedWorkflowItems(project, now),
    tracks: timeline.tracks,
    clips: timeline.clips,
    activities: seedActivities(project, now),
  }
}

function readStore(): Record<string, ProjectWorkspaceData> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      return JSON.parse(raw) as Record<string, ProjectWorkspaceData>
    }
  } catch {
    // Ignore storage read errors
  }
  return {}
}

function writeStore(store: Record<string, ProjectWorkspaceData>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    // Ignore storage write errors
  }
}

function isValidPriority(value: unknown): value is WorkflowItem['priority'] {
  return value === 'low' || value === 'medium' || value === 'high' || value === 'urgent'
}

function normalizeWorkspaceData(
  raw: ProjectWorkspaceData,
  project: Project,
): ProjectWorkspaceData {
  const defaultClipMediaMap: Record<string, string> = {
    [`${project.id}-clip-1`]: `${project.id}-asset-2`,
    [`${project.id}-clip-2`]: `${project.id}-asset-2`,
    [`${project.id}-clip-3`]: `${project.id}-asset-1`,
    [`${project.id}-clip-4`]: `${project.id}-asset-5`,
    [`${project.id}-clip-5`]: `${project.id}-asset-3`,
  }

  const defaultWfLinks: Record<string, { scriptId?: string; mediaAssetId?: string }> = {
    [`${project.id}-wf-1`]: { scriptId: `${project.id}-script-1` },
    [`${project.id}-wf-2`]: { scriptId: `${project.id}-script-1`, mediaAssetId: `${project.id}-asset-4` },
    [`${project.id}-wf-3`]: { scriptId: `${project.id}-script-2` },
    [`${project.id}-wf-4`]: { mediaAssetId: `${project.id}-asset-3` },
    [`${project.id}-wf-5`]: { mediaAssetId: `${project.id}-asset-2` },
  }

  return {
    projectId: raw.projectId || project.id,
    assets: Array.isArray(raw.assets) ? raw.assets : [],
    scripts: Array.isArray(raw.scripts) ? raw.scripts : [],
    workflowItems: Array.isArray(raw.workflowItems)
      ? raw.workflowItems.map((item) => ({
          ...item,
          title: item.title || 'Untitled Task',
          description: item.description ?? '',
          assignee: item.assignee || 'Unassigned',
          priority: isValidPriority(item.priority) ? item.priority : 'medium',
          checklist: Array.isArray(item.checklist)
            ? item.checklist.map((entry, idx) => ({
                id: entry.id || `${item.id}-chk-${idx}`,
                text: typeof entry.text === 'string' ? entry.text : '',
                completed: Boolean(entry.completed),
              }))
            : [],
          createdAt: item.createdAt ?? item.updatedAt ?? Date.now(),
          updatedAt: item.updatedAt ?? Date.now(),
          completedAt:
            item.stage === 'completed'
              ? item.completedAt ?? item.updatedAt ?? Date.now()
              : undefined,
          dueLabel: item.dueDate
            ? formatDueDateLabel(item.dueDate, item.dueLabel)
            : item.dueLabel || 'No due date',
          scriptId: item.scriptId ?? defaultWfLinks[item.id]?.scriptId,
          mediaAssetId: item.mediaAssetId ?? defaultWfLinks[item.id]?.mediaAssetId,
        }))
      : [],
    tracks: Array.isArray(raw.tracks) ? raw.tracks : [],
    clips: Array.isArray(raw.clips)
      ? raw.clips.map((clip) => ({
          ...clip,
          mediaAssetId: clip.mediaAssetId ?? defaultClipMediaMap[clip.id],
        }))
      : [],
    activities: Array.isArray(raw.activities) ? raw.activities : [],
  }
}

export const workspaceRepository = {
  getWorkspace(project: Project): ProjectWorkspaceData {
    const store = readStore()
    if (store[project.id]) {
      const normalized = normalizeWorkspaceData(store[project.id], project)
      store[project.id] = normalized
      writeStore(store)
      return normalized
    }
    const seeded = createSeedWorkspace(project)
    store[project.id] = seeded
    writeStore(store)
    return seeded
  },

  saveWorkspace(data: ProjectWorkspaceData): void {
    const store = readStore()
    store[data.projectId] = data
    writeStore(store)
  },
}
