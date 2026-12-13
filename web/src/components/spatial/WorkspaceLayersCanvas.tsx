import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { cn } from '@/lib/cn'
import { readSpatialQuality } from './quality'
import { disposeThreeScene, readStudioThreePalette } from './spatialThree'

export interface SpatialStageWeight {
  label: string
  weight: number
}

interface WorkspaceLayersCanvasProps {
  motionEnabled: boolean
  stages: SpatialStageWeight[]
  onUnsupported: () => void
  className?: string
}

/**
 * 3D exploded stack of the project's production stages, joined by registration
 * pins. Each plate's colour and lift follow how much work currently sits in
 * that stage, so the scene reports real workspace state instead of a decoration.
 */
export default function WorkspaceLayersCanvas({
  motionEnabled,
  stages,
  onUnsupported,
  className,
}: WorkspaceLayersCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const motionRef = useRef(motionEnabled)
  const syncLoopRef = useRef<(() => void) | null>(null)
  // The scene rebuild is keyed by content; the ref keeps the effect from
  // depending on a new array identity on every render.
  const stagesRef = useRef(stages)
  const stagesKey = stages.map((stage) => `${stage.label}:${stage.weight}`).join('|')

  // Declared before the scene effect so a rebuild always reads the newest stages.
  useEffect(() => {
    stagesRef.current = stages
  })

  useEffect(() => {
    motionRef.current = motionEnabled
    syncLoopRef.current?.()
  }, [motionEnabled])

  useEffect(() => {
    const container = hostRef.current
    if (!container) return

    const quality = readSpatialQuality()
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: quality.antialias,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch {
      onUnsupported()
      return
    }

    const palette = readStudioThreePalette()
    renderer.setPixelRatio(quality.pixelRatio)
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

    // One plate per production stage, bottom (Ideation) to top (Completed).
    const plateDefs = stagesRef.current.map((stage, index) => {
      const total = stagesRef.current.length
      const step = total > 1 ? index / (total - 1) : 0.5
      const baseY = THREE.MathUtils.lerp(-0.78, 0.78, step)
      return {
        label: stage.label,
        weight: THREE.MathUtils.clamp(stage.weight, 0, 1),
        baseY,
        width: THREE.MathUtils.lerp(2.2, 1.5, step),
        depth: THREE.MathUtils.lerp(1.5, 1.02, step),
      }
    })

    const plates: THREE.Mesh[] = []
    const plateMats: THREE.MeshStandardMaterial[] = []
    const plateEdges: THREE.LineBasicMaterial[] = []

    for (const def of plateDefs) {
      const mat = new THREE.MeshStandardMaterial({
        color: palette.surface.clone().lerp(palette.accent, def.weight * 0.9),
        roughness: 0.35,
        metalness: 0.12,
        transparent: true,
        opacity: 0.55 + def.weight * 0.4,
        emissive: palette.accent,
        emissiveIntensity: def.weight * 0.22,
      })
      const geometry = new THREE.BoxGeometry(def.width, 0.07, def.depth)
      const plate = new THREE.Mesh(geometry, mat)
      plate.position.y = def.baseY
      root.add(plate)

      const edgeMat = new THREE.LineBasicMaterial({
        color: def.weight > 0.6 ? palette.accent : palette.wood,
        transparent: true,
        opacity: 0.4 + def.weight * 0.5,
      })
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgeMat)
      plate.add(edge)
      plates.push(plate)
      plateMats.push(mat)
      plateEdges.push(edgeMat)
    }

    // Two vertical registration pins linking every layer
    const pinMat = new THREE.MeshStandardMaterial({
      color: palette.wood,
      roughness: 0.3,
      metalness: 0.45,
    })
    const pinHeight = plateDefs.length > 1 ? 1.9 : 0.6
    const pinGeometry = new THREE.CylinderGeometry(0.022, 0.022, pinHeight, 12)
    for (const [px, pz] of [
      [-0.68, -0.44],
      [0.68, 0.44],
    ]) {
      const pin = new THREE.Mesh(pinGeometry, pinMat)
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
        const mat = plateMats[i]
        const edgeMat = plateEdges[i]
        if (mat) {
          mat.color.copy(next.surface.clone().lerp(next.accent, def.weight * 0.9))
          mat.emissive.copy(next.accent)
        }
        if (edgeMat) edgeMat.color.copy(def.weight > 0.6 ? next.accent : next.wood)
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
          // Busier stages breathe harder, so activity reads at a glance.
          const amplitude = 0.02 + def.weight * 0.03
          plate.position.y = def.baseY + Math.sin(elapsed * 1.1 + i * 0.55) * amplitude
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
  }, [onUnsupported, stagesKey]) // stagesKey rebuilds the stack when stage weights change

  return (
    <div
      ref={hostRef}
      aria-label="Interactive 3D stack of the project's production stages"
      className={cn('h-full w-full cursor-grab active:cursor-grabbing select-none', className)}
    />
  )
}
