import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useThemeKey } from './useThemeKey'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

/**
 * Decorative hero backdrop: a fan of poster sheets in real 3D that drift, tilt toward the
 * pointer and separate as the page scrolls, over a field of floating motes.
 * Theme and accent aware, paused offscreen, fully disposed on unmount.
 */
export default function HeroDepthCanvas({ onUnsupported }: { onUnsupported: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const themeKey = useThemeKey()

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
    } catch {
      onUnsupported()
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setClearColor(0x000000, 0)
    host.appendChild(renderer.domElement)
    renderer.domElement.style.cssText = 'width:100%;height:100%;display:block'

    const css = getComputedStyle(document.documentElement)
    const accent = new THREE.Color(css.getPropertyValue('--accent').trim() || '#ffad00')
    const ink = css.getPropertyValue('--ink-strong').trim() || '#241a12'
    const dark = document.documentElement.dataset.theme === 'dark'

    const scene = new THREE.Scene()
    // Studio-lit reflections for the glossy clearcoat on every sheet.
    const pmrem = new THREE.PMREMGenerator(renderer)
    const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = envMap
    scene.environmentIntensity = dark ? 0.12 : 0.4
    const uTime = { value: 0 }
    const key = new THREE.PointLight(0xffffff, dark ? 2.5 : 3, 14, 1.6)
    key.position.set(0, 0, 4)
    scene.add(key)
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50)
    camera.position.set(0, 0, 9)

    // Each sheet is a tiny generated poster: gradient + one texture, echoing the 2D studio.
    const textures: THREE.CanvasTexture[] = []
    const poster = (i: number) => {
      const c = document.createElement('canvas')
      c.width = 300
      c.height = 400
      const g = c.getContext('2d')!
      const hue = new THREE.Color().copy(accent).offsetHSL(i * 0.018 - 0.03, 0, i % 2 ? -0.1 : 0.03)
      const grad = g.createLinearGradient(0, 0, 0, 400)
      grad.addColorStop(0, `#${hue.getHexString()}`)
      grad.addColorStop(1, dark ? '#1a1410' : '#fbf1e0')
      g.fillStyle = grad
      g.fillRect(0, 0, 300, 400)
      g.fillStyle = 'rgba(255,255,255,0.22)'
      if (i % 3 === 0) {
        g.save()
        g.rotate(-0.6)
        for (let x = -300; x < 500; x += 26) g.fillRect(x, -200, 9, 800)
        g.restore()
      }
      if (i % 3 === 1) {
        for (let y = 14; y < 400; y += 22) {
          for (let x = 14; x < 300; x += 22) {
            g.beginPath()
            g.arc(x, y, 4, 0, 7)
            g.fill()
          }
        }
      }
      if (i % 3 === 2) { g.beginPath(); g.arc(150, 170, 90, 0, 7); g.fill() }
      g.fillStyle = ink
      g.globalAlpha = 0.85
      g.fillRect(26, 318, 150, 12)
      g.globalAlpha = 0.4
      g.fillRect(26, 342, 96, 8)
      const t = new THREE.CanvasTexture(c)
      t.colorSpace = THREE.SRGBColorSpace
      textures.push(t)
      return t
    }

    const sheets = new THREE.Group()
    const geo = new THREE.PlaneGeometry(2.5, 3.3)
    const edgeGeo = new THREE.EdgesGeometry(geo)
    const mats: THREE.Material[] = []
    const COUNT = 5
    for (let i = 0; i < COUNT; i++) {
      const m = new THREE.MeshPhysicalMaterial({
        map: poster(i),
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        roughness: 0.42,
        metalness: 0.05,
        clearcoat: dark ? 0.3 : 0.8,
        clearcoatRoughness: 0.3,
        sheen: 0.6,
        sheenColor: accent,
      })
      // Moving diagonal sheen band plus fine film grain, injected into the standard shader.
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = uTime
        sh.uniforms.uPhase = { value: i * 1.3 }
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uPhase;\nfloat hash21(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}')
          .replace(
            '#include <opaque_fragment>',
            `float band = smoothstep(0.09, 0.0, abs(fract(vMapUv.x * 0.6 + vMapUv.y * 0.5 - uTime * 0.07 + uPhase) - 0.5) - 0.38);
             outgoingLight += band * 0.12 * vec3(1.0, 0.93, 0.8);
             outgoingLight += (hash21(floor(vMapUv * 260.0) + floor(uTime * 12.0)) - 0.5) * 0.05;
             #include <opaque_fragment>`,
          )
      }
      const e = new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.7 })
      mats.push(m, e)
      const mesh = new THREE.Mesh(geo, m)
      mesh.add(new THREE.LineSegments(edgeGeo, e))
      mesh.userData.i = i
      sheets.add(mesh)
    }
    sheets.position.set(3.4, 0.2, -0.5)
    scene.add(sheets)

    const N = 140
    const pos = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 18
      pos[i * 3 + 1] = (Math.random() - 0.5) * 9
      pos[i * 3 + 2] = (Math.random() - 0.5) * 8 - 1
    }
    const pGeo = new THREE.BufferGeometry()
    pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const pMat = new THREE.PointsMaterial({ color: accent, size: 0.07, transparent: true, opacity: 0.85, sizeAttenuation: true, blending: THREE.AdditiveBlending, depthWrite: false })
    const motes = new THREE.Points(pGeo, pMat)
    scene.add(motes)

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.6, 0.012, 8, 120),
      new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.45 }),
    )
    ring.position.copy(sheets.position)
    ring.rotation.x = 1.1
    scene.add(ring)

    // Bloom only picks up the brightest bits: accent edges, motes and the sheen band.
    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.5, 0.88)
    if (dark) composer.addPass(bloom) // on a light page bloom only washes the sheets out
    composer.addPass(new OutputPass())

    const resize = () => {
      const w = host.clientWidth || 1
      const h = host.clientHeight || 1
      renderer.setSize(w, h, false)
      composer.setPixelRatio(renderer.getPixelRatio())
      composer.setSize(w, h)
      camera.aspect = w / h
      sheets.visible = ring.visible = w > 700 // narrow screens: only motes, text stays clean
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(host)

    const target = { x: 0, y: 0 }
    const cur = { x: 0, y: 0 }
    const onMove = (e: PointerEvent) => {
      target.x = (e.clientX / window.innerWidth - 0.5) * 2
      target.y = (e.clientY / window.innerHeight - 0.5) * 2
    }
    window.addEventListener('pointermove', onMove, { passive: true })

    let visible = true
    let raf = 0
    const clock = new THREE.Clock()
    const frame = () => {
      raf = 0
      if (!visible) return
      const t = clock.getElapsedTime()
      uTime.value = t
      key.position.set(cur.x * 4 + 2, -cur.y * 3, 3.5)
      const scroll = Math.min(1, window.scrollY / Math.max(1, host.clientHeight))
      cur.x += (target.x - cur.x) * 0.06
      cur.y += (target.y - cur.y) * 0.06
      sheets.rotation.y = cur.x * 0.35 - 0.35
      sheets.rotation.x = cur.y * 0.18
      sheets.children.forEach((c, i) => {
        const k = i - (COUNT - 1) / 2
        const spread = 1 + scroll * 1.4
        c.position.set(k * 0.95 * spread, Math.sin(t * 0.7 + i) * 0.14 + k * 0.28, k * 0.5 * spread - 0.6)
        ;(c as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>).material.opacity = 0.97 - Math.abs(k) * 0.07
        c.rotation.z = k * 0.12 + Math.sin(t * 0.5 + i) * 0.015
      })
      ring.rotation.z = t * 0.15
      ring.rotation.y = cur.x * 0.3
      motes.rotation.y = t * 0.02 + cur.x * 0.08
      motes.position.y = scroll * 1.5
      composer.render()
      raf = requestAnimationFrame(frame)
    }
    const kick = () => { if (!raf && visible) raf = requestAnimationFrame(frame) }
    const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; kick() })
    io.observe(host)
    kick()

    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
      ro.disconnect()
      window.removeEventListener('pointermove', onMove)
      geo.dispose(); edgeGeo.dispose(); pGeo.dispose(); pMat.dispose()
      ring.geometry.dispose(); (ring.material as THREE.Material).dispose()
      mats.forEach((m) => m.dispose())
      textures.forEach((t) => t.dispose())
      composer.dispose()
      envMap.dispose()
      pmrem.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [onUnsupported, themeKey]) // themeKey: rebuild the scene so palette, blending and lights follow the theme

  return <div ref={hostRef} className="absolute inset-0" />
}
