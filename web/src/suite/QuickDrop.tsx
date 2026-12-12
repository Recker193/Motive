import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../lib/toolsI18n'
import { quickUpload } from '../lib/suite'
import { useSession } from './session'

/** Drop files anywhere: they upload to the current project, get tagged and matched to a task. */
export function QuickDrop() {
  const { t } = useI18n()
  const { projectId, refresh } = useSession()
  const [over, setOver] = useState(false)
  const [note, setNote] = useState('')
  const depth = useRef(0)
  useEffect(() => {
    if (projectId === null) return
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => { if (hasFiles(e)) { depth.current++; setOver(true) } }
    const leave = (e: DragEvent) => { if (hasFiles(e) && --depth.current <= 0) { depth.current = 0; setOver(false) } }
    const prevent = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault() }
    const drop = async (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth.current = 0
      setOver(false)
      const names: string[] = []
      for (const f of Array.from(e.dataTransfer?.files ?? [])) {
        try { names.push((await quickUpload(projectId, f)).filename) } catch (x) { setNote(`${f.name}: ${(x as Error).message}`) }
      }
      if (names.length) setNote(`${names.join(', ')} ${t('uploaded')}`)
      refresh()
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', prevent)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter); window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', prevent); window.removeEventListener('drop', drop)
    }
  }, [projectId, refresh, t])
  return (
    <>
      {over && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/60 text-2xl text-white" role="status">
          {t('dropHint')}
        </div>
      )}
      {note && <p className="fixed bottom-4 left-4 z-40 bg-black/80 px-3 py-2 text-white" role="status" onClick={() => setNote('')}>{note}</p>}
    </>
  )
}
