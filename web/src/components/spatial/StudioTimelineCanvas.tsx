import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { cn } from '@/lib/cn'
import { disposeThreeScene, readStudioThreePalette } from './spatialThree'

interface StudioTimelineCanvasProps {
  motionEnabled: boolean
  onUnsupported: () => void
  className?: string
}

/**
 * 3D 4-track sequence stage (V1, V2, A1, T1) with sweeping playhead.
 * Pauses offscreen via IntersectionObserver and disposes all GPU resources.
 */
export default function StudioTimelineCanvas({
  motionEnabled,
  onUnsupported,
  className,
}: StudioTimelineCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const motionRef = useRef(motionEnabled)
  const syncLoopRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    motionRef.current = motionEnabled
    syncLoopRef.current?.()
  }, [motionEnabled])

  useEffect(() => {
    const container = hostRef.current
    if (!container) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch {
      onUnsupported()
      return
    }

    const palette = readStudioThreePalette()
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.display = 'block'
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100)
    camera.position.set(0.6, 1.9, 5.2)
    camera.lookAt(0, 0, 0)

    const ambient = new THREE.AmbientLight(palette.surface, palette.isDark ? 1.5 : 1.9)
    const key = new THREE.DirectionalLight(palette.accent, 2.0)
    key.position.set(3, 5, 4)
    const fill = new THREE.DirectionalLight(palette.wood, 1.3)
    fill.position.set(-4, 2, -2)
    scene.add(ambient, key, fill)

    const root = new THREE.Group()
    root.rotation.set(0.18, -0.32, 0)
    scene.add(root)

    // Base studio ruler bar
    const rulerMat = new THREE.MeshStandardMaterial({
      color: palette.inkMuted,
      roughness: 0.6,
      metalness: 0.15,
    })
    const rulerMesh = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.04, 1.6), rulerMat)
    rulerMesh.position.set(0, -0.78, 0)
    root.add(rulerMesh)

    // 4 tracks (V1, V2, A1, T1) with staggered clips
    const trackDefs = [
      { y: -0.45, z: -0.42, clips: [[-1.1, 1.1], [0.45, 1.35]], accent: true },
      { y: -0.15, z: -0.14, clips: [[-0.55, 0.9], [0.75, 0.85]], accent: false },
      { y: 0.15, z: 0.14, clips: [[-1.3, 1.6], [0.65, 1.05]], accent: false },
      { y: 0.45, z: 0.42, clips: [[-0.85, 0.7], [0.15, 0.95], [1.25, 0.45]], accent: true },
    ]

    const trackMats: THREE.MeshStandardMaterial[] = []
    const railMat = new THREE.MeshStandardMaterial({
      color: palette.line,
      roughness: 0.7,
      metalness: 0.1,
      transparent: true,
      opacity: 0.45,
    })

    for (const track of trackDefs) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.03, 0.22), railMat)
      rail.position.set(0, track.y - 0.05, track.z)
      root.add(rail)

      const mat = new THREE.MeshStandardMaterial({
        color: track.accent ? palette.accent : palette.wood,
        roughness: 0.35,
        metalness: 0.18,
      })
      trackMats.push(mat)

      for (const [cx, w] of track.clips) {
        const clip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.2), mat)
        clip.position.set(cx, track.y + 0.03, track.z)
        root.add(clip)
      }
    }

    // Sweeping vertical playhead plane
    const playheadMat = new THREE.MeshStandardMaterial({
      color: palette.accent,
      emissive: palette.accent,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    })
    const playhead = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.35, 1.35), playheadMat)
    playhead.position.set(0, -0.05, 0)
    root.add(playhead)

    // Theme/accent live sync
    const syncColors = () => {
      const next = readStudioThreePalette()
      ambient.color.copy(next.surface)
      ambient.intensity = next.isDark ? 1.5 : 1.9
      key.color.copy(next.accent)
      fill.color.copy(next.wood)
      rulerMat.color.copy(next.inkMuted)
      railMat.color.copy(next.line)
      playheadMat.color.copy(next.accent)
      playheadMat.emissive.copy(next.accent)
      trackDefs.forEach((t, i) => {
        trackMats[i]?.color.copy(t.accent ? next.accent : next.wood)
      })
      renderer.render(scene, camera)
    }

    const themeObserver = new MutationObserver(syncColors)
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-accent'],
    })

    // Resize handling
    const handleResize = () => {
      const w = container.clientWidth || 320
      const h = container.clientHeight || 220
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h, false)
      renderer.render(scene, camera)
    }
    const resizeObserver = new ResizeObserver(handleResize)
    resizeObserver.observe(container)
    handleResize()

    // Drag-to-orbit
    let isDragging = false
    let prevX = 0
    let prevY = 0
    let targetRotX = 0.18
    let targetRotY = -0.32

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true
      prevX = e.clientX
      prevY = e.clientY
      container.setPointerCapture(e.pointerId)
    }
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return
      const dx = e.clientX - prevX
      const dy = e.clientY - prevY
      prevX = e.clientX
      prevY = e.clientY
      targetRotY = THREE.MathUtils.clamp(targetRotY + dx * 0.008, -1.1, 0.7)
      targetRotX = THREE.MathUtils.clamp(targetRotX + dy * 0.006, -0.3, 0.7)
    }
    const onPointerUp = (e: PointerEvent) => {
      isDragging = false
      if (container.hasPointerCapture(e.pointerId)) {
        container.releasePointerCapture(e.pointerId)
      }
    }

    container.addEventListener('pointerdown', onPointerDown)
    container.addEventListener('pointermove', onPointerMove)
    container.addEventListener('pointerup', onPointerUp)
    container.addEventListener('pointercancel', onPointerUp)

    let inViewport = true
    let rafId = 0
    let elapsed = 0
    let lastTime = performance.now()

    const renderFrame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05)
      lastTime = now

      if (motionRef.current) {
        elapsed += dt
        playhead.position.x = Math.sin(elapsed * 0.75) * 1.45
        if (!isDragging) {
          root.rotation.y += (targetRotY + Math.sin(elapsed * 0.35) * 0.08 - root.rotation.y) * 0.08
          root.rotation.x += (targetRotX - root.rotation.x) * 0.08
        } else {
          root.rotation.y += (targetRotY - root.rotation.y) * 0.2
          root.rotation.x += (targetRotX - root.rotation.x) * 0.2
        }
      }

      renderer.render(scene, camera)
      if (motionRef.current && inViewport) {
        rafId = requestAnimationFrame(renderFrame)
      } else {
        rafId = 0
      }
    }

    const syncLoop = () => {
      if (motionRef.current && inViewport) {
        if (!rafId) {
          lastTime = performance.now()
          rafId = requestAnimationFrame(renderFrame)
        }
      } else if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
        renderer.render(scene, camera)
      }
    }
    syncLoopRef.current = syncLoop

    const io = new IntersectionObserver(
      (entries) => {
        inViewport = entries[0]?.isIntersecting ?? true
        syncLoop()
      },
      { threshold: 0.05 },
    )
    io.observe(container)
    syncLoop()

    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      io.disconnect()
      resizeObserver.disconnect()
      themeObserver.disconnect()
      container.removeEventListener('pointerdown', onPointerDown)
      container.removeEventListener('pointermove', onPointerMove)
      container.removeEventListener('pointerup', onPointerUp)
      container.removeEventListener('pointercancel', onPointerUp)
      disposeThreeScene(scene, renderer)
    }
  }, [onUnsupported])

  return (
    <div
      ref={hostRef}
      aria-label="Interactive 3D 4-track sequence visualization"
      className={cn('h-full w-full cursor-grab active:cursor-grabbing select-none', className)}
    />
  )
}
