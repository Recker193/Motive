import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { cn } from '@/lib/cn'
import { disposeThreeScene, readStudioThreePalette } from './spatialThree'

interface WorkspaceLayersCanvasProps {
  motionEnabled: boolean
  onUnsupported: () => void
  className?: string
}

/**
 * 3D exploded stack of a project workspace's 4 core layers
 * (Script, Media, Workflow, Timeline) joined by registration pins.
 */
export default function WorkspaceLayersCanvas({
  motionEnabled,
  onUnsupported,
  className,
}: WorkspaceLayersCanvasProps) {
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
    camera.position.set(2.4, 2.1, 4.2)
    camera.lookAt(0, 0, 0)

    const ambient = new THREE.AmbientLight(palette.surface, palette.isDark ? 1.45 : 1.85)
    const key = new THREE.DirectionalLight(palette.accent, 2.0)
    key.position.set(3, 5, 3)
    const fill = new THREE.DirectionalLight(palette.wood, 1.3)
    fill.position.set(-3, 1, -2)
    scene.add(ambient, key, fill)

    const root = new THREE.Group()
    scene.add(root)

    // 4 stacked studio layer plates
    const plateDefs = [
      { baseY: -0.66, accent: false, width: 2.2, depth: 1.5 },
      { baseY: -0.22, accent: false, width: 2.0, depth: 1.38 },
      { baseY: 0.22, accent: false, width: 1.82, depth: 1.26 },
      { baseY: 0.66, accent: true, width: 1.64, depth: 1.14 },
    ]

    const plates: THREE.Mesh[] = []
    const plateMats: THREE.MeshStandardMaterial[] = []

    for (const def of plateDefs) {
      const mat = new THREE.MeshStandardMaterial({
        color: def.accent ? palette.accent : palette.surface,
        roughness: 0.35,
        metalness: 0.12,
        transparent: true,
        opacity: def.accent ? 0.92 : 0.86,
      })
      const plate = new THREE.Mesh(new THREE.BoxGeometry(def.width, 0.08, def.depth), mat)
      plate.position.y = def.baseY
      root.add(plate)

      const edge = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(def.width, 0.08, def.depth)),
        new THREE.LineBasicMaterial({ color: def.accent ? palette.accent : palette.wood }),
      )
      plate.add(edge)
      plates.push(plate)
      plateMats.push(mat)
    }

    // Two vertical registration pins linking all 4 layers
    const pinMat = new THREE.MeshStandardMaterial({
      color: palette.wood,
      roughness: 0.3,
      metalness: 0.45,
    })
    for (const [px, pz] of [[-0.68, -0.44], [0.68, 0.44]]) {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.8, 12), pinMat)
      pin.position.set(px, 0, pz)
      root.add(pin)
    }

    const syncColors = () => {
      const next = readStudioThreePalette()
      ambient.color.copy(next.surface)
      key.color.copy(next.accent)
      fill.color.copy(next.wood)
      pinMat.color.copy(next.wood)
      plateDefs.forEach((def, i) => {
        plateMats[i]?.color.copy(def.accent ? next.accent : next.surface)
      })
      renderer.render(scene, camera)
    }

    const themeObserver = new MutationObserver(syncColors)
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-accent'],
    })

    const handleResize = () => {
      const w = container.clientWidth || 280
      const h = container.clientHeight || 200
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h, false)
      renderer.render(scene, camera)
    }
    const resizeObserver = new ResizeObserver(handleResize)
    resizeObserver.observe(container)
    handleResize()

    let isDragging = false
    let prevX = 0
    let targetRotY = 0
    const onPointerDown = (e: PointerEvent) => {
      isDragging = true
      prevX = e.clientX
      container.setPointerCapture(e.pointerId)
    }
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return
      targetRotY = THREE.MathUtils.clamp(targetRotY + (e.clientX - prevX) * 0.01, -1.2, 1.2)
      prevX = e.clientX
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
        plates.forEach((plate, i) => {
          const def = plateDefs[i]
          plate.position.y = def.baseY + Math.sin(elapsed * 1.1 + i * 0.55) * 0.035
        })
        if (!isDragging) {
          root.rotation.y += (Math.sin(elapsed * 0.45) * 0.22 - root.rotation.y) * 0.06
        } else {
          root.rotation.y += (targetRotY - root.rotation.y) * 0.18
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
      aria-label="Interactive 3D workspace layers stack"
      className={cn('h-full w-full cursor-grab active:cursor-grabbing select-none', className)}
    />
  )
}
