import * as THREE from 'three'

export interface StudioThreePalette {
  accent: THREE.Color
  wood: THREE.Color
  ink: THREE.Color
  inkMuted: THREE.Color
  surface: THREE.Color
  line: THREE.Color
  isDark: boolean
}

export function readStudioThreePalette(): StudioThreePalette {
  const styles = getComputedStyle(document.documentElement)
  const isDark = document.documentElement.dataset.theme === 'dark'

  const accentHex = styles.getPropertyValue('--accent').trim() || '#ffad00'
  const woodHex = styles.getPropertyValue('--wood').trim() || '#8b5a2b'
  const inkHex = styles.getPropertyValue('--ink-strong').trim() || '#241a12'
  const inkMutedHex = styles.getPropertyValue('--ink-muted').trim() || '#6e5c4d'
  const surfaceHex = styles.getPropertyValue('--surface-card').trim() || '#fffdf8'
  const lineHex = styles.getPropertyValue('--line').trim() || '#e4d8c8'

  return {
    accent: new THREE.Color(accentHex),
    wood: new THREE.Color(woodHex),
    ink: new THREE.Color(inkHex),
    inkMuted: new THREE.Color(inkMutedHex),
    surface: new THREE.Color(surfaceHex),
    line: new THREE.Color(lineHex),
    isDark,
  }
}

export function disposeThreeScene(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
): void {
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
      obj.geometry.dispose()
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const mat of materials) {
        mat?.dispose()
      }
    }
  })
  renderer.dispose()
  renderer.domElement.remove()
}
