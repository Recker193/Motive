/** Typed calls for the file organiser, tasks, reminders, quick chat and assignment maker. */
import { apiJson, uploadAsset, type Asset, type AssetKind } from './api'

export interface OrganisedAsset extends Asset { tags: string[]; folder_id: number | null; task_id: number | null }
export interface Folder { id: number; project_id: number; parent_id: number | null; name: string }
export type TaskStatus = 'todo' | 'doing' | 'done'
export interface Task {
  id: number; project_id: number; title: string; notes: string; assignee: string | null
  status: TaskStatus; due_at: string | null; remind_at: string | null; file_count: number
}
export interface FileQuery { q?: string; tag?: string; kind?: AssetKind | ''; folderId?: number | 'unfiled' | null; limit?: number }

const qs = (o: Record<string, string | number | undefined>) =>
  Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')

export const searchFiles = (pid: number, f: FileQuery = {}) =>
  apiJson<{ items: OrganisedAsset[]; total: number }>(
    `/projects/${pid}/files?${qs({
      q: f.q, tag: f.tag, kind: f.kind || undefined, limit: f.limit ?? 40,
      unfiled: f.folderId === 'unfiled' ? 'true' : undefined,
      folder_id: typeof f.folderId === 'number' ? f.folderId : undefined,
    })}`,
  )
export const organiseFile = (id: number, body: { tags?: string[]; folder_id?: number; clear_folder?: boolean; task_id?: number; clear_task?: boolean }) =>
  apiJson<OrganisedAsset>(`/assets/${id}/organise`, { method: 'PATCH', json: body })
export const autoOrganise = (pid: number) => apiJson<{ moved: number }>(`/projects/${pid}/organise`, { method: 'POST' })

export const listFolders = (pid: number) => apiJson<Folder[]>(`/projects/${pid}/folders`)
export const createFolder = (pid: number, name: string) => apiJson<Folder>(`/projects/${pid}/folders`, { method: 'POST', json: { name } })
export const deleteFolder = (id: number) => apiJson<void>(`/folders/${id}`, { method: 'DELETE' })

export const listTasks = (pid: number) => apiJson<Task[]>(`/projects/${pid}/tasks`)
export const createTask = (pid: number, t: { title: string; assignee?: string; due_at?: string; remind_at?: string }) =>
  apiJson<Task>(`/projects/${pid}/tasks`, { method: 'POST', json: t })
export const updateTask = (id: number, t: Partial<Pick<Task, 'status' | 'title' | 'assignee'>>) =>
  apiJson<Task>(`/tasks/${id}`, { method: 'PATCH', json: t })
export const deleteTask = (id: number) => apiJson<void>(`/tasks/${id}`, { method: 'DELETE' })
export const dueReminders = () => apiJson<Task[]>('/tasks/reminders')
export const dismissReminder = (id: number) => apiJson<Task>(`/tasks/${id}/dismiss`, { method: 'POST' })
export const makeAssignments = (pid: number, brief: string, people: string[]) =>
  apiJson<Task[]>(`/projects/${pid}/assignments`, { method: 'POST', json: { brief, people } })

export interface ChatTurn { role: 'user' | 'assistant'; content: string }
export const chat = (pid: number, messages: ChatTurn[], view: string) =>
  apiJson<{ reply: string; assets: { id: number; filename: string }[] }>('/chat', {
    method: 'POST', json: { project_id: pid, messages, view },
  })

/** Quick file: upload, then auto-tag and match to an open task. */
export async function quickUpload(pid: number, file: File): Promise<OrganisedAsset> {
  const asset = await uploadAsset(pid, file)
  return apiJson<OrganisedAsset>(`/assets/${asset.id}/classify`, { method: 'POST' })
}
