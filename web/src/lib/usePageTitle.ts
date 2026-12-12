import { useEffect } from 'react'

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} — Motive`
    return () => {
      document.title = 'Motive'
    }
  }, [title])
}
