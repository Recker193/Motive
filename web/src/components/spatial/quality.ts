/**
 * Cheap capability probe for the 3D layer. Scenes stay optional decoration, so
 * weaker devices get fewer pixels and no multisampling instead of a fallback.
 */
export interface SpatialQuality {
  tier: 'low' | 'medium' | 'high'
  pixelRatio: number
  antialias: boolean
}

function readDeviceMemory(): number {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  return typeof memory === 'number' ? memory : 4
}

export function readSpatialQuality(): SpatialQuality {
  const width = window.innerWidth
  const cores = navigator.hardwareConcurrency ?? 4
  const memoryGb = readDeviceMemory()
  const devicePixelRatio = window.devicePixelRatio || 1

  const low = width < 640 || cores <= 4 || memoryGb <= 2
  const high = width >= 1024 && cores >= 8 && memoryGb >= 8

  if (low) {
    return { tier: 'low', pixelRatio: Math.min(devicePixelRatio, 1.25), antialias: false }
  }
  if (high) {
    return { tier: 'high', pixelRatio: Math.min(devicePixelRatio, 2), antialias: true }
  }
  return { tier: 'medium', pixelRatio: Math.min(devicePixelRatio, 1.5), antialias: true }
}
