import { useEffect, useState } from 'react'
import { Lock, ExternalLink } from 'lucide-react'
import { PageHeader } from '@/app-shell'
import { Badge, Card, Input } from '@/components/ui'
import { apiJson } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { usePageTitle } from '@/lib/usePageTitle'

type Tool = {
  id: string; name: string; category: string; pricing: string; tier: 'free' | 'pro'
  locked: boolean; url: string | null; summary: string | null; use: string | null
  licence: string | null; verified: boolean; setup?: string | null; bridge?: boolean
}
type Archive = { plan: string; checked_on: string; note: string; categories: string[]; tools: Tool[] }

const PRICING = ['open-source', 'freemium', 'paid']

export default function ArchivePage() {
  const { t } = useI18n()
  usePageTitle(t('archiveTitle'))
  const [q, setQ] = useState('')
  const [pricing, setPricing] = useState('')
  const [category, setCategory] = useState('')
  const [data, setData] = useState<Archive | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    // Debounced so typing does not fire a request per key.
    const id = setTimeout(() => {
      const params = new URLSearchParams({ q, pricing, category })
      apiJson<Archive>(`/archive?${params}`).then((d) => { setData(d); setFailed(false) }).catch(() => setFailed(true))
    }, 200)
    return () => clearTimeout(id)
  }, [q, pricing, category])

  return (
    <>
      <PageHeader title={t('archiveTitle')} description={t('archiveIntro')} />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('archiveSearch')} aria-label={t('archiveSearch')} className="max-w-xs" />
        {['', ...PRICING].map((p) => (
          <button key={p} type="button" onClick={() => setPricing(p)} aria-pressed={pricing === p}
            className={`rounded-full border px-3 py-1 text-sm ${pricing === p ? 'border-transparent bg-accent text-accent-contrast' : 'border-black/20'}`}>
            {p || t('archiveAll')}
          </button>
        ))}
        {data && (
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="category" className="rounded-full border border-black/20 bg-transparent px-3 py-1 text-sm">
            <option value="">{t('archiveAll')}</option>
            {data.categories.map((c) => <option key={c}>{c}</option>)}
          </select>
        )}
      </div>
      {failed && <p role="alert">Backend not reachable.</p>}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data?.tools.map((tool) => (
          <li key={tool.id}>
            <Card className="h-full space-y-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold">{tool.name}</h3>
                {tool.locked
                  ? <Badge tone="warning"><Lock className="mr-1 inline size-3" />{t('archiveLocked')}</Badge>
                  : <Badge>{tool.pricing}</Badge>}
              </div>
              <p className="text-sm opacity-70">{tool.category}{tool.locked && ` · ${tool.pricing}`}</p>
              {tool.bridge && <Badge tone="accent">{t('archiveBridge')}</Badge>}
              {tool.locked ? (
                <>
                  <p className="text-sm">{t('archiveUnlock')}</p>
                  {tool.url && (
                    <a href={tool.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm underline">
                      {t('archiveVisit')} <ExternalLink className="size-3" />
                    </a>
                  )}
                </>
              ) : (
                <>
                  <p className="text-sm">{tool.summary}</p>
                  <p className="text-xs opacity-70">{tool.licence}{!tool.verified && ` · ${t('archiveUnverified')}`}</p>
                  {tool.setup && <p className="text-xs"><strong>{t('archiveSetup')}:</strong> {tool.setup}</p>}
                  {tool.url && (
                    <a href={tool.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm underline">
                      {t('archiveVisit')} <ExternalLink className="size-3" />
                    </a>
                  )}
                </>
              )}
            </Card>
          </li>
        ))}
      </ul>
      {data && <p className="mt-6 text-xs opacity-70">{t('archiveChecked')} {data.checked_on}. {data.note}</p>}
    </>
  )
}
