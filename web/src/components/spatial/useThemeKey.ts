import { useSyncExternalStore } from 'react'

const read = () => `${document.documentElement.dataset.theme ?? ''}|${document.documentElement.dataset.accent ?? ''}`

function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb)
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] })
  return () => mo.disconnect()
}

/** Changes whenever the theme or accent changes, so a canvas can rebuild with the new colours. */
export function useThemeKey(): string {
  return useSyncExternalStore(subscribe, read, () => '')
}
