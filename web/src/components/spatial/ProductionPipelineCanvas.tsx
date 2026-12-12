import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { cn } from '@/lib/cn'
import { disposeThreeScene, readStudioThreePalette } from './spatialThree'

interface ProductionPipelineCanvasProps {
  motionEnabled: boolean
  activeStepIndex: number
  onUnsupported: () => void
  className?: string
}

/**
 * 3D connected 5-stage production arc (Project -> Media -> Script -> Workflow -> Timeline).
 * Highlights the active walkthrough stage, pauses offscreen, and disposes cleanly.
 */
export default function ProductionPipelineCanvas({
  motionEnabled,
  activeStepIndex,
  onUnsupported,
  className,
}: ProductionPipelineCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const motionRef = useRef(motionEnabled)
  const activeStepRef = useRef(activeStepIndex)
  const syncLoopRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    motionRef.current = motionEnabled
    syncLoopRef.current?.()
  }, [motionEnabled])

  useEffect(() => {
    activeStepRef.current = activeStepIndex
    syncLoopRef.current?.()
  }, [activeStepIndex])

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
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100)
    camera.position.set(0, 0.9, 5.4)
    camera.lookAt(0, 0, 0)

    const ambient = new THREE.AmbientLight(palette.surface, palette.isDark ? 1.4 : 1.8)
    const key = new THREE.DirectionalLight(palette.accent, 2.2)
    key.position.set(3, 4, 4)
    const fill = new THREE.DirectionalLight(palette.wood, 1.3)
    fill.position.set(-3, -1, 2)
    scene.add(ambient, key, fill)

    const root = new THREE.Group()
    scene.add(root)

    // Ascending spline rail connecting 5 production stages
    const stageCoords = [
      new THREE.Vector3(-1.8, -0.55, 0.35),
      new THREE.Vector3(-0.9, -0.2, -0.25),
      new THREE.Vector3(0, 0.1, 0.35),
      new THREE.Vector3(0.9, 0.35, -0.2),
      new THREE.Vector3(1.8, 0.6, 0.25),
    ]
    const curve = new THREE.CatmullRomCurve3(stageCoords)
    const tubeGeo = new THREE.TubeGeometry(curve, 48, 0.032, 10, false)
    const tubeMat = new THREE.MeshStandardMaterial({
      color: palette.line,
      roughness: 0.5,
      metalness: 0.2,
    })
    root.add(new THREE.Mesh(tubeGeo, tubeMat))

    const nodeMeshes: THREE.Mesh[] = []
    const nodeMats: THREE.MeshStandardMaterial[] = []

    stageCoords.forEach((pos, idx) => {
      const geo = idx % 2 === 0 ? new THREE.OctahedronGeometry(0.24, 0) : new THREE.BoxGeometry(0.36, 0.36, 0.36)
      const mat = new THREE.MeshStandardMaterial({
        color: idx === activeStepRef.current ? palette.accent : palette.wood,
        emissive: palette.accent,
        emissiveIntensity: idx === activeStepRef.current ? 0.35 : 0.04,
        roughness: 0.28,
        metalness: 0.2,
      })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.copy(pos)
      root.add(mesh)
      nodeMeshes.push(mesh)
      nodeMats.push(mat)
    })

    // Orbit ring around active node
    const beaconMat = new THREE.MeshStandardMaterial({
      color: palette.accent,
      roughness: 0.25,
      metalness: 0.3,
    })
    const beaconRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.022, 12, 36), beaconMat)
    beaconRing.position.copy(stageCoords[activeStepRef.current] ?? stageCoords[0])
    root.add(beaconRing)

    const syncColors = () => {
      const next = readStudioThreePalette()
      ambient.color.copy(next.surface)
      key.color.copy(next.accent)
      fill.color.copy(next.wood)
      tubeMat.color.copy(next.line)
      beaconMat.color.copy(next.accent)
      nodeMats.forEach((m, idx) => {
        const isActive = idx === activeStepRef.current
        m.color.copy(isActive ? next.accent : next.wood)
        m.emissive.copy(next.accent)
        m.emissiveIntensity = isActive ? 0.35 : 0.04
      })
      renderer.render(scene, camera)
    }

    const themeObserver = new MutationObserver(syncColors)
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-accent'],
    })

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
      targetRotY = THREE.MathUtils.clamp(targetRotY + (e.clientX - prevX) * 0.008, -0.8, 0.8)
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
      const paletteNow = readStudioThreePalette()
      const activeIdx = activeStepRef.current
      const targetPos = stageCoords[activeIdx] ?? stageCoords[0]

      beaconRing.position.lerp(targetPos, 0.14)

      nodeMeshes.forEach((mesh, idx) => {
        const isActive = idx === activeIdx
        const targetScale = isActive ? 1.28 : 0.92
        mesh.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.12)
        const mat = nodeMats[idx]
        mat.color.lerp(isActive ? paletteNow.accent : paletteNow.wood, 0.15)
        mat.emissiveIntensity += ((isActive ? 0.38 : 0.04) - mat.emissiveIntensity) * 0.15
        if (motionRef.current) {
          mesh.rotation.y += dt * (isActive ? 0.9 : 0.35)
        }
      })

      if (motionRef.current) {
        elapsed += dt
        beaconRing.rotation.x = elapsed * 0.8
        beaconRing.rotation.y = elapsed * 0.55
        if (!isDragging) {
          root.rotation.y += (Math.sin(elapsed * 0.4) * 0.14 - root.rotation.y) * 0.06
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
      aria-label="Interactive 3D production pipeline arc"
      className={cn('h-full w-full cursor-grab active:cursor-grabbing select-none', className)}
    />
  )
}
