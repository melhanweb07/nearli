import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import gsap from 'gsap'
import { ArrowUpRight, MapPin, ShoppingBag, Utensils, Sparkles, BriefcaseBusiness, Heart } from 'lucide-react'

const vertexShader = `
  attribute float aTheta;
  attribute float aPhi;
  attribute float aSeed;
  attribute float aSize;
  attribute float aTone;
  uniform float uTime;
  uniform vec2 uPointer;
  uniform float uPointerActive;
  uniform float uPixelRatio;
  uniform float uMotion;
  varying float vAlpha;
  varying float vDepth;
  varying float vTone;

  void main() {
    float theta = aTheta + uTime * 0.045 * uMotion;
    float phi = aPhi + theta * 1.48 + 0.18 * sin(theta * 2.0 + aSeed * 6.283);
    float major = 1.12 + 0.13 * sin(theta * 3.0 + aSeed * 1.7);
    float minor = 0.43 + 0.10 * sin(theta * 2.0 - aSeed * 2.0);
    float radial = major + minor * cos(phi);
    vec3 p = vec3(
      radial * cos(theta),
      radial * sin(theta),
      minor * sin(phi) + 0.09 * sin(theta * 4.0 + aSeed * 6.283)
    );

    float c = cos(uTime * 0.07 * uMotion);
    float s = sin(uTime * 0.07 * uMotion);
    p.xy = mat2(c, -s, s, c) * p.xy;
    p.yz = mat2(cos(0.13 * sin(uTime * 0.15 * uMotion)), -sin(0.13 * sin(uTime * 0.15 * uMotion)),
                sin(0.13 * sin(uTime * 0.15 * uMotion)), cos(0.13 * sin(uTime * 0.15 * uMotion))) * p.yz;

    vec2 delta = p.xy - uPointer;
    float d = length(delta);
    float influence = exp(-d * d * 2.2) * uPointerActive;
    vec2 direction = d > 0.001 ? delta / d : vec2(0.0, 1.0);
    vec2 swirl = vec2(-direction.y, direction.x);
    p.xy += (direction * 0.48 + swirl * 0.22) * influence;
    p.z += influence * (0.25 + 0.2 * sin(aSeed * 25.0 + uTime));
    p += vec3(sin(uTime * 0.22 + aSeed * 9.0), cos(uTime * 0.19 + aSeed * 11.0), 0.0)
      * (0.012 * uMotion);

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = aSize * uPixelRatio * (5.0 / max(2.0, -mvPosition.z));
    vAlpha = 0.55 + 0.45 * sin(aSeed * 31.0 + uTime * 0.45 * uMotion);
    vDepth = clamp((p.z + 0.9) / 1.8, 0.0, 1.0);
    vTone = aTone;
  }
`

const fragmentShader = `
  varying float vAlpha;
  varying float vDepth;
  varying float vTone;
  void main() {
    vec2 point = gl_PointCoord - 0.5;
    float radius = length(point);
    if (radius > 0.5) discard;
    float glow = smoothstep(0.5, 0.04, radius);
    vec3 lavender = vec3(0.59, 0.46, 1.0);
    vec3 pearl = vec3(1.0, 0.99, 1.0);
    vec3 grey = vec3(0.72, 0.70, 0.82);
    vec3 color = mix(grey, lavender, vTone);
    color = mix(color, pearl, vDepth * 0.72);
    gl_FragColor = vec4(color, glow * vAlpha * 0.98);
  }
`

const sparkleVertexShader = `
  attribute float aSize;
  attribute float aPhase;
  attribute float aBrightness;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uMotion;
  varying float vBrightness;
  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.12 + aPhase) * 0.012 * uMotion;
    p.y += cos(uTime * 0.1 + aPhase * 1.3) * 0.015 * uMotion;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = aSize * uPixelRatio * (5.0 / max(2.0, -mvPosition.z));
    float twinkle = 0.45 + 0.95 * (0.5 + 0.5 * sin(uTime * 0.8 + aPhase * 3.0)) * uMotion;
    vBrightness = aBrightness * mix(0.7, twinkle, uMotion);
  }
`

const sparkleFragmentShader = `
  varying float vBrightness;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float radius = length(p);
    float halo = 1.0 - smoothstep(0.08, 0.5, radius);
    float core = 1.0 - smoothstep(0.0, 0.16, radius);
    float horizontalRay = (1.0 - smoothstep(0.0, 0.055, abs(p.y))) * (1.0 - smoothstep(0.08, 0.48, abs(p.x)));
    float verticalRay = (1.0 - smoothstep(0.0, 0.055, abs(p.x))) * (1.0 - smoothstep(0.08, 0.48, abs(p.y)));
    float alpha = max(halo * 0.38, max(core, max(horizontalRay, verticalRay) * 0.82));
    vec3 violet = vec3(0.64, 0.52, 1.0);
    vec3 pearl = vec3(1.0, 0.98, 1.0);
    gl_FragColor = vec4(mix(violet, pearl, clamp(vBrightness, 0.0, 1.0)), alpha * min(vBrightness * 1.08, 1.4));
  }
`

function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')))
  } catch {
    return false
  }
}

export default function HeroParticleVisual() {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const cardsRef = useRef<HTMLDivElement>(null)
  const [webgl, setWebgl] = useState(true)

  useEffect(() => {
    const host = hostRef.current
    const canvas = canvasRef.current
    if (!host || !canvas) return
    if (!supportsWebGL()) { setWebgl(false); return }

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' })
    } catch {
      setWebgl(false)
      return
    }

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40)
    camera.position.z = 6.4
    const isMobile = window.matchMedia('(max-width: 720px)').matches
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const hardware = navigator as Navigator & { deviceMemory?: number }
    const lowTier = (hardware.deviceMemory ?? 4) <= 4 || navigator.hardwareConcurrency <= 4
    const highTier = (hardware.deviceMemory ?? 8) >= 8 && navigator.hardwareConcurrency >= 8
    const count = isMobile ? lowTier ? 8000 : highTier ? 16000 : 12000 : lowTier ? 65536 : highTier ? 196608 : 131072
    const geometry = new THREE.BufferGeometry()
    const theta = new Float32Array(count)
    const phi = new Float32Array(count)
    const seed = new Float32Array(count)
    const size = new Float32Array(count)
    const tone = new Float32Array(count)
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    let randomState = 91721
    const random = () => {
      randomState = (randomState * 16807) % 2147483647
      return (randomState - 1) / 2147483646
    }
    const pointsPerStrand = isMobile ? 128 : 256
    let strandOffset = 0
    let strandPhase = 0
    let strandTone = 0
    for (let i = 0; i < count; i++) {
      const strandPosition = i % pointsPerStrand
      if (strandPosition === 0) {
        strandOffset = random() * Math.PI * 2
        strandPhase = random() * Math.PI * 2
        strandTone = random()
      }
      const progress = strandPosition / pointsPerStrand
      theta[i] = progress * Math.PI * 2 + strandOffset
      phi[i] = progress * Math.PI * 2 + strandPhase
      seed[i] = random()
      size[i] = 0.7 + random() * 1.35
      tone[i] = strandTone
    }
    geometry.setAttribute('aTheta', new THREE.BufferAttribute(theta, 1))
    geometry.setAttribute('aPhi', new THREE.BufferAttribute(phi, 1))
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    geometry.setAttribute('aTone', new THREE.BufferAttribute(tone, 1))

    const uniforms = {
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(100, 100) },
      uPointerActive: { value: 0 },
      uPixelRatio: { value: 1 },
      uMotion: { value: reducedMotion ? 0 : 1 },
    }
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const points = new THREE.Points(geometry, material)
    points.renderOrder = 1

    const sparkleCount = isMobile ? 520 : 1450
    const sparkleGeometry = new THREE.BufferGeometry()
    const sparklePositions = new Float32Array(sparkleCount * 3)
    const sparkleSizes = new Float32Array(sparkleCount)
    const sparklePhases = new Float32Array(sparkleCount)
    const sparkleBrightness = new Float32Array(sparkleCount)
    for (let i = 0; i < sparkleCount; i++) {
      sparklePositions[i * 3] = random() * 2 - 1
      sparklePositions[i * 3 + 1] = random() * 2 - 1
      sparklePositions[i * 3 + 2] = 0
      const sparkleScale = random()
      sparkleSizes[i] = sparkleScale > 0.975 ? 4.2 + random() * 1.8 : 1.15 + random() * 2.1
      sparklePhases[i] = random() * Math.PI * 2
      sparkleBrightness[i] = 0.62 + random() * 0.38
    }
    sparkleGeometry.setAttribute('position', new THREE.BufferAttribute(sparklePositions, 3))
    sparkleGeometry.setAttribute('aSize', new THREE.BufferAttribute(sparkleSizes, 1))
    sparkleGeometry.setAttribute('aPhase', new THREE.BufferAttribute(sparklePhases, 1))
    sparkleGeometry.setAttribute('aBrightness', new THREE.BufferAttribute(sparkleBrightness, 1))
    const sparkleUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uMotion: { value: reducedMotion ? 0 : 1 },
    }
    const sparkleMaterial = new THREE.ShaderMaterial({
      uniforms: sparkleUniforms,
      vertexShader: sparkleVertexShader,
      fragmentShader: sparkleFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const sparkles = new THREE.Points(sparkleGeometry, sparkleMaterial)
    sparkles.position.z = -0.65
    scene.add(sparkles, points)

    let frame = 0
    let elapsed = 0
    let visible = true
    let pointerX = 0
    let pointerY = 0
    let qualityScale = 1
    let qualitySampleStart = performance.now()
    let qualitySampleFrames = 0
    const clock = new THREE.Clock()
    const resize = () => {
      const { width, height } = host.getBoundingClientRect()
      if (!width || !height) return
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 1.75) * qualityScale)
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      uniforms.uPixelRatio.value = renderer.getPixelRatio()
      sparkleUniforms.uPixelRatio.value = renderer.getPixelRatio()
      const sparkleViewHeight = 2 * (camera.position.z - sparkles.position.z) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
      sparkles.scale.set(sparkleViewHeight * camera.aspect / 2, sparkleViewHeight / 2, 1)
    }
    const movePointer = (event: PointerEvent) => {
      const bounds = host.getBoundingClientRect()
      const x = (event.clientX - bounds.left) / bounds.width
      const y = (event.clientY - bounds.top) / bounds.height
      const viewHeight = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
      uniforms.uPointer.value.set((x - 0.5) * viewHeight * camera.aspect, (0.5 - y) * viewHeight)
      uniforms.uPointerActive.value = 1
      pointerX = (x - 0.5) * 2
      pointerY = (0.5 - y) * 2
      if (reducedMotion) renderer.render(scene, camera)
    }
    const leavePointer = () => { uniforms.uPointerActive.value = 0 }
    const draw = () => {
      frame = 0
      if (!visible || document.hidden) return
      const delta = Math.min(clock.getDelta(), 0.05)
      elapsed += delta
      uniforms.uTime.value = elapsed
      sparkleUniforms.uTime.value = elapsed
      uniforms.uPointerActive.value = THREE.MathUtils.damp(uniforms.uPointerActive.value, 0, 0.25, delta) * (uniforms.uPointerActive.value > 0.02 ? 1 : 0)
      points.position.x = THREE.MathUtils.damp(points.position.x, pointerX * 0.08, 2.2, delta)
      points.position.y = THREE.MathUtils.damp(points.position.y, pointerY * 0.055, 2.2, delta)
      renderer.render(scene, camera)
      qualitySampleFrames++
      const sampleDuration = performance.now() - qualitySampleStart
      if (qualitySampleFrames >= 60) {
        if (sampleDuration / qualitySampleFrames > 1000 / 45 && qualityScale === 1) {
          qualityScale = 0.8
          resize()
        }
        qualitySampleFrames = 0
        qualitySampleStart = performance.now()
      }
      frame = window.requestAnimationFrame(draw)
    }
    const start = () => { if (!reducedMotion && visible && !document.hidden && !frame) frame = window.requestAnimationFrame(draw) }
    const stop = () => { if (frame) window.cancelAnimationFrame(frame); frame = 0 }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) start()
      else stop()
    }, { threshold: 0.05 })
    observer.observe(host)
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(host)
    const onVisibility = () => document.hidden ? stop() : start()
    host.addEventListener('pointermove', movePointer, { passive: true })
    host.addEventListener('pointerleave', leavePointer, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    resize()
    renderer.render(scene, camera)
    start()

    return () => {
      stop()
      observer.disconnect()
      resizeObserver.disconnect()
      host.removeEventListener('pointermove', movePointer)
      host.removeEventListener('pointerleave', leavePointer)
      document.removeEventListener('visibilitychange', onVisibility)
      geometry.dispose()
      material.dispose()
      sparkleGeometry.dispose()
      sparkleMaterial.dispose()
      renderer.dispose()
    }
  }, [])

  useEffect(() => {
    const cards = cardsRef.current
    if (!cards || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const context = gsap.context(() => {
      gsap.fromTo('.hero-float-card, .hero-category', { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.7, stagger: 0.13, delay: 0.3, ease: 'power2.out' })
      gsap.to('.hero-card-location', { y: -7, duration: 3.3, repeat: -1, yoyo: true, ease: 'sine.inOut' })
      gsap.to('.hero-card-discovery', { y: 6, duration: 3.8, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 0.5 })
    }, cards)
    return () => context.revert()
  }, [])

  return <div className={`hero-art ${webgl ? '' : 'hero-art-fallback'}`} ref={hostRef} aria-label="Interactive local discovery particle visualization">
    <canvas className="hero-particle-canvas" ref={canvasRef} aria-hidden="true" />
    <div className="hero-art-rings" aria-hidden="true"><span /><span /><span /></div>
    {!webgl && <div className="hero-static-orb" aria-hidden="true" />}
    <div className="hero-visual-cards" ref={cardsRef}>
      <div className="hero-float-card hero-card-location"><span className="hero-card-icon"><MapPin size={16} /></span><span><b>Browse your district</b><small>Find places close to home.</small></span><ArrowUpRight size={14} /></div>
      <div className="hero-float-card hero-card-discovery"><span className="hero-card-icon discovery-icon"><Sparkles size={16} /></span><span><b>A good local find</b><small>Promotions from independent shops.</small></span></div>
      <div className="hero-category hero-category-shopping"><ShoppingBag size={13} /><span>Shopping</span></div>
      <div className="hero-category hero-category-food"><Utensils size={13} /><span>Food</span></div>
      <div className="hero-category hero-category-services"><BriefcaseBusiness size={13} /><span>Services</span></div>
      <div className="hero-category hero-category-lifestyle"><Heart size={13} /><span>Lifestyle</span></div>
    </div>
    <div className="hero-visual-caption"><span className="hero-live-dot" /> GOOD THINGS, CLOSE BY</div>
  </div>
}
