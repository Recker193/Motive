import { useEffect, useState } from 'react'

export type ViewportTier = 'mobile' | 'tablet' | 'desktop'

interface ViewportCapabilities {
  tier: ViewportTier
  pointerFine: boolean
}

function readCapabilities(): ViewportCapabilities {
  if (typeof window === 'undefined') {
    return { tier: 'desktop', pointerFine: true }
  }
  const width = window.innerWidth
  const tier: ViewportTier = width < 768 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop'
  const pointerFine = window.matchMedia('(pointer: fine)').matches
  return { tier, pointerFine }
}

/**
 * Tracks responsive viewport tier and pointer precision so 3D and parallax
 * layers scale down on tablet and degrade to static compositions on mobile.
 */
export function useViewportTier(): ViewportCapabilities {
  const [caps, setCaps] = useState<ViewportCapabilities>(readCapabilities)

  useEffect(() => {
    const update = () => setCaps(readCapabilities())
    window.addEventListener('resize', update, { passive: true })
    return () => window.removeEventListener('resize', update)
  }, [])

  return caps
}
