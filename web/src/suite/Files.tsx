import { useCallback, useEffect, useState } from 'react'
import type { AssetKind } from '../lib/api'
import { useI18n } from '../lib/toolsI18n'
import {
  autoOrganise, createFolder, deleteFolder, listFolders, organiseFile, searchFiles,
  type Folder, type OrganisedAsset,
} from '../lib/suite'
import { useSession } from './session'
import { Thumb } from './Thumb'

export function Files() {
  const { t } = useI18n()
  const { projectId, version, refresh } = useSession()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<AssetKind | ''>('')
  const [tag, setTag] = useState('')
  const [folder, setFolder] = useState<number | 'unfiled' | null>(null)
  const [items, setItems] = useState<OrganisedAsset[]>([])
  const [recent, setRecent] = useState<OrganisedAsset[]>([])
  const [folders, setFolders] = useState<Folder[]>([])
  const [error, setError] = useState('')
  const fail = (e: unknown) => setError((e as Error).message)

  useEffect(() => {
    if (projectId === null) return
    searchFiles(projectId, { limit: 8 }).then((r) => setRecent(r.items)).catch(fail)
    listFolders(projectId).then(setFolders).catch(fail)
  }, [projectId, version])
  useEffect(() => {
    if (projectId === null) return
    const id = setTimeout(() => searchFiles(projectId, { q, kind, tag, folderId: folder }).then((r) => setItems(r.items)).catch(fail), 200)
    return () => clearTimeout(id)
  }, [projectId, q, kind, tag, folder, version])

  const act = useCallback((p: Promise<unknown>) => p.then(refresh).catch(fail), [refresh])
  if (projectId === null) return null
  const tags = [...new Set([...items, ...recent].flatMap((a) => a.tags))].sort()
  return (
    <section className="mt-4 text-ink">
      {error && <p role="alert">{error}</p>}
      <h2 className="font-display text-lg font-semibold text-ink-strong">{t('recent')}</h2>
      <div className="flex gap-2 overflow-x-auto" aria-label={t('recent')}>
        {recent.map((a) => <Thumb key={a.id} id={a.id} alt={a.filename} />)}
        {recent.length === 0 && <p>{t('noFiles')}</p>}
      </div>
      <div className="mt-4 flex gap-4">
        <nav aria-label={t('folders')} className="min-w-40">
          <h2 className="font-display text-lg font-semibold text-ink-strong">{t('folders')}</h2>
          <ul>
            <li><button className={folder === null ? 'font-bold' : ''} onClick={() => setFolder(null)}>{t('allFiles')}</button></li>
            <li><button className={folder === 'unfiled' ? 'font-bold' : ''} onClick={() => setFolder('unfiled')}>{t('unfiled')}</button></li>
            {folders.map((f) => (
              <li key={f.id}>
                <button className={folder === f.id ? 'font-bold' : ''} onClick={() => setFolder(f.id)}>{f.name}</button>{' '}
                <button aria-label={`${t('remove')} ${f.name}`} onClick={() => { if (folder === f.id) setFolder(null); act(deleteFolder(f.id)) }}>×</button>
              </li>
            ))}
          </ul>
          <form onSubmit={(e) => {
            e.preventDefault()
            const input = e.currentTarget.elements.namedItem('name') as HTMLInputElement
            if (input.value.trim()) act(createFolder(projectId, input.value.trim())).then(() => { input.value = '' })
          }}>
            <input name="name" placeholder={t('newFolder')} maxLength={80} className="w-32 px-1 text-ink" />
          </form>
          <button className="mt-2 underline" onClick={() => act(autoOrganise(projectId))}>{t('autoOrganise')}</button>
        </nav>
        <div className="grow">
          <div className="flex flex-wrap gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} className="px-1 text-ink" />
            <select value={kind} onChange={(e) => setKind(e.target.value as AssetKind | '')} className="text-ink">
              <option value="">{t('allKinds')}</option>
              <option value="image">image</option><option value="audio">audio</option><option value="video">video</option>
            </select>
            {tags.map((x) => (
              <button key={x} onClick={() => setTag(tag === x ? '' : x)} className={`border px-1 ${tag === x ? 'bg-card text-ink' : ''}`}>{x}</button>
            ))}
          </div>
          <ul className="mt-3 grid gap-3">
            {items.map((a) => (
              <li key={a.id} className="flex items-start gap-3">
                {a.kind === 'image' ? <Thumb id={a.id} alt={a.filename} size={72} /> : <span className="grid size-[72px] place-items-center bg-sunken">{a.kind}</span>}
                <div>
                  <strong>{a.filename}</strong>
                  <div>{a.tags.map((x) => <span key={x} className="mr-1 border px-1 text-sm">{x}</span>)}</div>
                  <input
                    aria-label={t('addTags')} placeholder={t('addTags')} className="px-1 text-sm text-ink"
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return
                      const el = e.currentTarget
                      const add = el.value.split(',').map((s) => s.trim()).filter(Boolean)
                      if (add.length) act(organiseFile(a.id, { tags: [...a.tags, ...add] })).then(() => { el.value = '' })
                    }}
                  />{' '}
                  <select
                    aria-label={t('moveTo')} value={a.folder_id ?? ''} className="text-sm text-ink"
                    onChange={(e) => act(e.target.value ? organiseFile(a.id, { folder_id: Number(e.target.value) }) : organiseFile(a.id, { clear_folder: true }))}
                  >
                    <option value="">{t('unfiled')}</option>
                    {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                </div>
              </li>
            ))}
            {items.length === 0 && <li>{t('noFiles')}</li>}
          </ul>
        </div>
      </div>
    </section>
  )
}
