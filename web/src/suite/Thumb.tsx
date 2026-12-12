import { useEffect, useState } from 'react'
import { fetchAssetObjectUrl } from '../lib/api'

/** Image preview of an owned asset (needs the token, so it goes through a blob URL). */
export function Thumb({ id, alt, size = 64 }: { id: number; alt: string; size?: number }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let made: string | null = null
    let live = true
    fetchAssetObjectUrl(id).then((u) => { made = u; if (live) setUrl(u); else URL.revokeObjectURL(u) }).catch(() => {})
    return () => { live = false; if (made) URL.revokeObjectURL(made) }
  }, [id])
  return url
    ? <img src={url} alt={alt} style={{ width: size, height: size }} className="object-cover" />
    : <span style={{ width: size, height: size }} className="inline-block bg-black/20" aria-label={alt} />
}
