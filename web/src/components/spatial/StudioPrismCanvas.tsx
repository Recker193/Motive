import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useThemeKey } from './useThemeKey'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { cn } from '@/lib/cn'
import { makeBeamTexture, makeGlowTexture } from './glow'
import { readSpatialQuality } from './quality'

interface StudioPrismCanvasProps {
  motionEnabled: boolean
  pulseCount: number
  onUnsupported: () => void
  className?: string
}

interface PaletteColors {
  accent: THREE.Color
  wood: THREE.Color
  ink: THREE.Color
  surface: THREE.Color
  isDark: boolean
}

function readThemePalette(): PaletteColors {
  const styles = getComputedStyle(document.documentElement)
  const isDark = document.documentElement.dataset.theme === 'dark'

  const accentHex = styles.getPropertyValue('--accent').trim() || '#ffad00'
  const woodHex = styles.getPropertyValue('--wood').trim() || '#8b5a2b'
  const inkHex = styles.getPropertyValue('--ink-strong').trim() || '#241a12'
  const surfaceHex = styles.getPropertyValue('--surface-card').trim() || '#fffdf8'

  return {
    accent: new THREE.Color(accentHex),
    wood: new THREE.Color(woodHex),
    ink: new THREE.Color(inkHex),
    surface: new THREE.Color(surfaceHex),
    isDark,
  }
}

/**
 * Isolated Three.js optical prism centerpiece.
 * Pauses offscreen via IntersectionObserver, follows theme/accent tokens live,
 * and disposes every GPU resource on unmount.
 */
export default function StudioPrismCanvas({
  motionEnabled,
  pulseCount,
  onUnsupported,
  className,
}: StudioPrismCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const themeKey = useThemeKey()
  const motionEnabledRef = useRef(motionEnabled)
  const pulseImpulseRef = useRef(0)
  const syncLoopRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    motionEnabledRef.current = motionEnabled
    syncLoopRef.current?.()
  }, [motionEnabled])

  useEffect(() => {
    if (pulseCount > 0) {
      pulseImpulseRef.current = 1
    }
  }, [pulseCount])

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

    const palette = readThemePalette()

    renderer.setPixelRatio(quality.pixelRatio)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = palette.isDark ? 1.15 : 1.05
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.display = 'block'
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100)
    camera.position.set(0, 0.18, 5.4)

    // Lighting calibrated to warm studio tones
    const ambientLight = new THREE.AmbientLight(palette.surface, palette.isDark ? 1.3 : 1.8)
    const keyLight = new THREE.DirectionalLight(palette.accent, palette.isDark ? 2.6 : 2.2)
    keyLight.position.set(3.2, 4.0, 3.8)
    const fillLight = new THREE.DirectionalLight(palette.wood, 1.4)
    fillLight.position.set(-3.5, -2.0, 2.5)
    const rimLight = new THREE.PointLight(palette.accent, 2.2, 12)
    rimLight.position.set(-2.2, 2.4, -2.5)
    scene.add(ambientLight, keyLight, fillLight, rimLight)

    const rootGroup = new THREE.Group()
    scene.add(rootGroup)

    // Studio reflections so the facets catch light as the prism turns.
    const pmrem = new THREE.PMREMGenerator(renderer)
    const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = envMap
    scene.environmentIntensity = palette.isDark ? 0.45 : 0.6

    // Soft light: a warm light inside the core, a halo behind it, and a white beam that
    // the prism disperses into a fan of soft spectrum shafts.
    const coreLight = new THREE.PointLight(palette.accent, 7, 6, 1.6)
    scene.add(coreLight)
    const glowTex = makeGlowTexture()
    const beamTex = makeBeamTexture()
    const blend = palette.isDark ? THREE.AdditiveBlending : THREE.NormalBlending
    const haloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: palette.accent,
      transparent: true,
      opacity: palette.isDark ? 0.55 : 0.4,
      blending: blend,
      depthWrite: false,
    })
    const halo = new THREE.Sprite(haloMat)
    halo.scale.set(5.2, 5.2, 1)
    halo.position.set(0, 0, -1.2)
    scene.add(halo)

    const beamGeo = new THREE.PlaneGeometry(1.9, 0.16)
    const beamMats: THREE.MeshBasicMaterial[] = []
    const beams = new THREE.Group()
    const BEAMS = 6
    for (let i = 0; i < BEAMS; i++) {
      const m = new THREE.MeshBasicMaterial({
        map: beamTex,
        color: new THREE.Color().copy(palette.accent).offsetHSL((i - 2.5) * 0.045, 0, 0),
        transparent: true,
        opacity: palette.isDark ? 0.5 : 0.32,
        blending: blend,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      beamMats.push(m)
      const beam = new THREE.Mesh(beamGeo, m)
      beam.position.x = 0.95
      const pivot = new THREE.Group()
      pivot.rotation.z = (i - 2.5) * 0.085 - 0.04
      pivot.add(beam)
      beams.add(pivot)
    }
    beams.position.set(0.55, 0.05, 0.4)
    scene.add(beams)
    const inBeam = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.1),
      new THREE.MeshBasicMaterial({
        map: beamTex,
        color: 0xffffff,
        transparent: true,
        opacity: palette.isDark ? 0.55 : 0.5,
        blending: blend,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    )
    inBeam.rotation.z = Math.PI - 0.04
    inBeam.position.set(-0.6, 0.05, 0.4)
    scene.add(inBeam)

    // Central faceted optical prism
    const prismGeometry = new THREE.OctahedronGeometry(1.08, 0)
    const prismMaterial = new THREE.MeshPhysicalMaterial({
      color: palette.surface,
      emissive: palette.accent,
      emissiveIntensity: palette.isDark ? 0.14 : 0.08,
      roughness: 0.16,
      metalness: 0.08,
      transmission: 0.55,
      thickness: 1.2,
      ior: 1.45,
      transparent: true,
      opacity: 0.9,
      flatShading: true,
    })
    const prismMesh = new THREE.Mesh(prismGeometry, prismMaterial)
    prismMesh.scale.set(0.95, 1.24, 0.95)
    rootGroup.add(prismMesh)

    // Precision architectural edge wireframe around the prism
    const edgesGeometry = new THREE.EdgesGeometry(prismGeometry)
    const edgesMaterial = new THREE.LineBasicMaterial({
      color: palette.ink,
      transparent: true,
      opacity: palette.isDark ? 0.35 : 0.28,
    })
    const prismEdges = new THREE.LineSegments(edgesGeometry, edgesMaterial)
    prismEdges.scale.copy(prismMesh.scale)
    rootGroup.add(prismEdges)

    // Inner glowing core representing active studio processing
    const coreGeometry = new THREE.IcosahedronGeometry(0.42, 0)
    const coreMaterial = new THREE.MeshStandardMaterial({
      color: palette.accent,
      emissive: palette.accent,
      emissiveIntensity: 0.45,
      roughness: 0.32,
      metalness: 0.25,
      flatShading: true,
    })
    const coreMesh = new THREE.Mesh(coreGeometry, coreMaterial)
    rootGroup.add(coreMesh)

    // Two precision gimbal rings
    const outerRingGeometry = new THREE.TorusGeometry(1.62, 0.018, 12, 96)
    const outerRingMaterial = new THREE.MeshStandardMaterial({
      color: palette.wood,
      roughness: 0.4,
      metalness: 0.55,
      transparent: true,
      opacity: 0.72,
    })
    const outerRing = new THREE.Mesh(outerRingGeometry, outerRingMaterial)
    outerRing.rotation.set(Math.PI * 0.34, Math.PI * 0.12, 0)
    rootGroup.add(outerRing)

    const innerRingGeometry = new THREE.TorusGeometry(1.36, 0.015, 12, 84)
    const innerRingMaterial = new THREE.MeshStandardMaterial({
      color: palette.accent,
      roughness: 0.35,
      metalness: 0.45,
      transparent: true,
      opacity: 0.65,
    })
    const innerRing = new THREE.Mesh(innerRingGeometry, innerRingMaterial)
    innerRing.rotation.set(-Math.PI * 0.28, -Math.PI * 0.18, 0)
    rootGroup.add(innerRing)

    // Four orbiting creative discipline nodes (Script, Image, Audio, Timeline)
    const nodeGeometry = new THREE.OctahedronGeometry(0.085, 0)
    const nodeMaterialAccent = new THREE.MeshStandardMaterial({
      color: palette.accent,
      emissive: palette.accent,
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.3,
    })
    const nodeMaterialWood = new THREE.MeshStandardMaterial({
      color: palette.wood,
      roughness: 0.38,
      metalness: 0.45,
    })

    const nodes: THREE.Mesh[] = []
    for (let i = 0; i < 4; i++) {
      const node = new THREE.Mesh(
        nodeGeometry,
        i % 2 === 0 ? nodeMaterialAccent : nodeMaterialWood,
      )
      nodes.push(node)
      rootGroup.add(node)
    }

    const applyThemeColors = () => {
      const next = readThemePalette()
      renderer.toneMappingExposure = next.isDark ? 1.15 : 1.05
      ambientLight.color.copy(next.surface)
      ambientLight.intensity = next.isDark ? 1.3 : 1.8
      keyLight.color.copy(next.accent)
      keyLight.intensity = next.isDark ? 2.6 : 2.2
      fillLight.color.copy(next.wood)
      rimLight.color.copy(next.accent)
      coreLight.color.copy(next.accent)
      haloMat.color.copy(next.accent)

      prismMaterial.color.copy(next.surface)
      prismMaterial.emissive.copy(next.accent)
      prismMaterial.emissiveIntensity = next.isDark ? 0.14 : 0.08
      edgesMaterial.color.copy(next.ink)
      edgesMaterial.opacity = next.isDark ? 0.35 : 0.28
      coreMaterial.color.copy(next.accent)
      coreMaterial.emissive.copy(next.accent)
      outerRingMaterial.color.copy(next.wood)
      innerRingMaterial.color.copy(next.accent)
      nodeMaterialAccent.color.copy(next.accent)
      nodeMaterialAccent.emissive.copy(next.accent)
      nodeMaterialWood.color.copy(next.wood)
    }

    const resize = () => {
      const width = container.clientWidth || 1
      const height = container.clientHeight || 1
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
    }
    resize()

    const resizeObserver = new ResizeObserver(() => {
      resize()
      if (!motionEnabledRef.current) {
        renderer.render(scene, camera)
      }
    })
    resizeObserver.observe(container)

    const themeObserver = new MutationObserver(() => {
      applyThemeColors()
      if (!motionEnabledRef.current) {
        renderer.render(scene, camera)
      }
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-accent'],
    })

    // Pointer & scroll state without React re-renders
    let targetTiltX = 0
    let targetTiltY = 0
    let currentTiltX = 0
    let currentTiltY = 0
    let scrollFactor = 0
    let isDragging = false
    let dragStartX = 0
    let dragStartY = 0
    let dragRotationOffsetY = 0
    let spinVelocity = 0

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = container.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1
      const ny = ((clientY - rect.top) / rect.height) * 2 - 1
      targetTiltY = nx * 0.48
      targetTiltX = -ny * 0.32
    }

    const handlePointerMove = (event: PointerEvent) => {
      updatePointer(event.clientX, event.clientY)
      if (isDragging) {
        const dx = event.clientX - dragStartX
        const dy = event.clientY - dragStartY
        dragStartX = event.clientX
        dragStartY = event.clientY
        dragRotationOffsetY += dx * 0.01
        targetTiltX = THREE.MathUtils.clamp(targetTiltX + dy * 0.005, -0.55, 0.55)
      }
    }

    const handlePointerDown = (event: PointerEvent) => {
      isDragging = true
      dragStartX = event.clientX
      dragStartY = event.clientY
    }

    const handlePointerUp = () => {
      if (isDragging) {
        isDragging = false
        spinVelocity = Math.max(spinVelocity, 0.035)
      }
    }

    const handlePointerLeave = () => {
      isDragging = false
      targetTiltX = 0
      targetTiltY = 0
    }

    const handleScroll = () => {
      scrollFactor = Math.min(window.scrollY / 600, 1)
    }

    container.addEventListener('pointermove', handlePointerMove)
    container.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('pointerup', handlePointerUp)
    container.addEventListener('pointerleave', handlePointerLeave)
    window.addEventListener('scroll', handleScroll, { passive: true })

    let inViewport = true
    let tabVisible = !document.hidden
    let rafId = 0
    let elapsed = 0
    let lastTime = performance.now()

    const renderFrame = (time: number) => {
      const dt = Math.min((time - lastTime) / 1000, 0.05)
      lastTime = time

      if (motionEnabledRef.current) {
        elapsed += dt
      }

      if (pulseImpulseRef.current > 0) {
        spinVelocity += 0.14 * pulseImpulseRef.current
        pulseImpulseRef.current = 0
      }

      spinVelocity *= 0.93
      currentTiltX += (targetTiltX - currentTiltX) * 0.08
      currentTiltY += (targetTiltY - currentTiltY) * 0.08

      const baseSpin = motionEnabledRef.current ? elapsed * 0.34 : 0.45
      const floatY = motionEnabledRef.current ? Math.sin(elapsed * 1.2) * 0.06 : 0

      rootGroup.position.y = floatY - scrollFactor * 0.14
      rootGroup.rotation.x = currentTiltX + scrollFactor * 0.24
      rootGroup.rotation.y = baseSpin + currentTiltY + dragRotationOffsetY + spinVelocity

      // Soft breathing light; the pulse on click flares it.
      const breathe = 0.5 + 0.5 * Math.sin(elapsed * 1.6)
      coreLight.intensity = 5 + breathe * 3 + spinVelocity * 40
      coreMaterial.emissiveIntensity = 0.45 + breathe * 0.35 + spinVelocity * 3
      haloMat.opacity = (palette.isDark ? 0.45 : 0.32) + breathe * 0.12 + Math.min(spinVelocity * 3, 0.3)
      beamMats.forEach((m, i) => {
        m.opacity = (palette.isDark ? 0.42 : 0.28) + 0.1 * Math.sin(elapsed * 0.9 + i * 0.9)
      })
      beams.rotation.z = Math.sin(elapsed * 0.35) * 0.06 + currentTiltX * 0.2
      coreMesh.rotation.y = -baseSpin * 1.4
      coreMesh.rotation.x = baseSpin * 0.8
      const pulseScale = 1 + Math.min(spinVelocity * 2.2, 0.22)
      coreMesh.scale.setScalar(pulseScale)

      outerRing.rotation.z = elapsed * 0.18
      innerRing.rotation.z = -elapsed * 0.24

      nodes.forEach((node, index) => {
        const angle = (index / nodes.length) * Math.PI * 2 + elapsed * 0.42
        const radius = index % 2 === 0 ? 1.62 : 1.36
        node.position.set(
          Math.cos(angle) * radius,
          Math.sin(angle * 1.5) * 0.42,
          Math.sin(angle) * radius,
        )
        node.rotation.y = angle
        node.rotation.x = angle * 0.5
      })

      renderer.render(scene, camera)

      if (motionEnabledRef.current && inViewport && tabVisible) {
        rafId = requestAnimationFrame(renderFrame)
      } else {
        rafId = 0
      }
    }

    const startLoop = () => {
      if (rafId !== 0) return
      lastTime = performance.now()
      if (motionEnabledRef.current && inViewport && tabVisible) {
        rafId = requestAnimationFrame(renderFrame)
      } else {
        renderer.render(scene, camera)
      }
    }

    const stopLoop = () => {
      if (rafId !== 0) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
    }

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        inViewport = entries[0]?.isIntersecting ?? true
        if (inViewport && tabVisible && motionEnabledRef.current) {
          startLoop()
        } else {
          stopLoop()
        }
      },
      { threshold: 0.05 },
    )
    intersectionObserver.observe(container)

    const handleVisibility = () => {
      tabVisible = !document.hidden
      if (tabVisible && inViewport && motionEnabledRef.current) {
        startLoop()
      } else {
        stopLoop()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)

    // Render first frame immediately so there is no blank canvas flash
    syncLoopRef.current = () => {
      if (motionEnabledRef.current && inViewport && tabVisible) {
        startLoop()
      } else {
        stopLoop()
        renderer.render(scene, camera)
      }
    }

    renderFrame(performance.now())
    if (motionEnabledRef.current) {
      startLoop()
    }

    return () => {
      syncLoopRef.current = null
      stopLoop()
      resizeObserver.disconnect()
      themeObserver.disconnect()
      intersectionObserver.disconnect()
      document.removeEventListener('visibilitychange', handleVisibility)
      container.removeEventListener('pointermove', handlePointerMove)
      container.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('pointerup', handlePointerUp)
      container.removeEventListener('pointerleave', handlePointerLeave)
      window.removeEventListener('scroll', handleScroll)

      scene.traverse((object) => {
        if (
          object instanceof THREE.Mesh ||
          object instanceof THREE.LineSegments
        ) {
          object.geometry.dispose()
          if (Array.isArray(object.material)) {
            object.material.forEach((mat) => mat.dispose())
          } else {
            object.material.dispose()
          }
        }
      })
      glowTex.dispose()
      beamTex.dispose()
      beamGeo.dispose()
      haloMat.dispose()
      beamMats.forEach((m) => m.dispose())
      inBeam.geometry.dispose()
      ;(inBeam.material as THREE.Material).dispose()
      envMap.dispose()
      pmrem.dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
    }
  }, [onUnsupported, themeKey]) // themeKey: rebuild the scene so palette, blending and lights follow the theme

  return (
    <div
      ref={hostRef}
      className={cn(
        'size-full touch-pan-y cursor-grab active:cursor-grabbing',
        className,
      )}
    />
  )
}
