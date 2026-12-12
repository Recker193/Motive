import * as THREE from 'three'

/** Soft round glow, white centre fading to transparent. Tint it with the material colour. */
export function makeGlowTexture(size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const r = size / 2
  const grad = g.createRadialGradient(r, r, 0, r, r, r)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.25, 'rgba(255,255,255,0.45)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Light shaft: bright near the left edge, fading along its length and across its width. */
export function makeBeamTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 32
  const g = c.getContext('2d')!
  const along = g.createLinearGradient(0, 0, 256, 0)
  along.addColorStop(0, 'rgba(255,255,255,0)')
  along.addColorStop(0.12, 'rgba(255,255,255,1)')
  along.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = along
  g.fillRect(0, 0, 256, 32)
  g.globalCompositeOperation = 'destination-in'
  const across = g.createLinearGradient(0, 0, 0, 32)
  across.addColorStop(0, 'rgba(255,255,255,0)')
  across.addColorStop(0.5, 'rgba(255,255,255,1)')
  across.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = across
  g.fillRect(0, 0, 256, 32)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
