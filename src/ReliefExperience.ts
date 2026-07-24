import * as THREE from 'three'

type ReliefOptions = {
  baseline: boolean
  name: string
  onZone: (zone: number) => void
  onHiddenGesture: () => void
}

const vertexShader = `
varying vec2 vUv;
uniform vec3 uDisplacement;
uniform float uPulse;
uniform float uPulseRadius;

float easeInOutCubic(float x) {
  return x < 0.5 ? 4. * x * x * x : 1. - pow(-2. * x + 2., 3.) / 2.;
}

float mapValue(float value, float min1, float max1, float min2, float max2) {
  return min2 + (value - min1) * (max2 - min2) / (max1 - min1);
}

void main() {
  vUv = uv;
  vec3 newPosition = position;
  vec4 worldPosition = modelMatrix * vec4(position, 1.);
  float dist = length(uDisplacement - worldPosition.rgb);
  float minDistance = 3.;

  if (dist < minDistance) {
    float distanceMapped = mapValue(dist, 0., minDistance, 1., 0.);
    newPosition.z += easeInOutCubic(distanceMapped);
  }

  float radial = abs(length(worldPosition.xy) - uPulseRadius);
  float wave = smoothstep(1.65, 0., radial) * uPulse;
  newPosition.z += wave * 1.35;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(newPosition, 1.);
}
`

const fragmentShader = `
varying vec2 vUv;
uniform sampler2D uTexture;
void main() {
  gl_FragColor = texture2D(uTexture, vUv);
}
`

const shadowVertexShader = `
varying vec2 vUv;
varying float vDist;
varying float vRadial;
uniform vec3 uDisplacement;
uniform float uPulseRadius;
void main() {
  vUv = uv;
  vec4 worldPosition = modelMatrix * vec4(position, 1.);
  vDist = length(uDisplacement - worldPosition.rgb);
  vRadial = abs(length(worldPosition.xy) - uPulseRadius);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`

const shadowFragmentShader = `
varying vec2 vUv;
varying float vDist;
varying float vRadial;
uniform sampler2D uTexture;
uniform float uPulse;

float mapValue(float value, float min1, float max1, float min2, float max2) {
  return min2 + (value - min1) * (max2 - min2) / (max1 - min1);
}

void main() {
  vec4 color = texture2D(uTexture, vUv);
  float minDistance = 3.;
  if (vDist < minDistance) {
    color.a = mapValue(vDist, minDistance, 0., color.a, 0.);
  }
  color.a *= 1. - smoothstep(1.45, 0., vRadial) * uPulse;
  gl_FragColor = color;
}
`

function splitName(value: string): string[] {
  const chars = Array.from(value.trim()).slice(0, 18)
  if (chars.length <= 6) return [chars.join('')]
  if (chars.length <= 12) {
    const cut = Math.ceil(chars.length / 2)
    return [chars.slice(0, cut).join(''), chars.slice(cut).join('')]
  }
  const size = Math.ceil(chars.length / 3)
  return [chars.slice(0, size).join(''), chars.slice(size, size * 2).join(''), chars.slice(size * 2).join('')]
}

function createTextTexture(value: string, shadow = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1536
  canvas.height = 1536
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D unavailable')
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = shadow ? 'rgba(16,16,16,.15)' : '#101010'

  const lines = splitName(value)
  const maxLength = Math.max(...lines.map(line => Array.from(line).length))
  const lineHeight = lines.length === 1 ? 330 : lines.length === 2 ? 300 : 255
  const fontSize = Math.min(lines.length === 1 ? 370 : 310, 1300 / Math.max(2.8, maxLength * .72))
  context.font = `900 ${fontSize}px Arial, "PingFang SC", sans-serif`
  context.translate(shadow ? 14 : 0, shadow ? 18 : 0)
  lines.forEach((line, index) => {
    const y = canvas.height / 2 + (index - (lines.length - 1) / 2) * lineHeight
    context.fillText(line, canvas.width / 2, y, canvas.width * .78)
  })

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

export class ReliefExperience {
  private container: HTMLElement
  private options: ReliefOptions
  private scene = new THREE.Scene()
  private camera = new THREE.OrthographicCamera()
  private renderer: THREE.WebGLRenderer | null = null
  private plane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null
  private shadowPlane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null
  private raycaster = new THREE.Raycaster()
  private pointer = new THREE.Vector2()
  private pointers = new Map<number, PointerEvent>()
  private raf = 0
  private running = false
  private visible = true
  private ghost = false
  private ghostStartedAt = 0
  private pulseStartedAt = -1
  private twoFingerStartedAt = -1
  private ownedTextures: THREE.Texture[] = []

  constructor(container: HTMLElement, options: ReliefOptions) {
    this.container = container
    this.options = options
  }

  async initialize(): Promise<void> {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setClearColor(0x000000, 0)
    this.container.appendChild(renderer.domElement)
    this.renderer = renderer
    this.scene.background = null
    this.camera.position.set(0, -10, 5)
    this.camera.lookAt(0, 0, 0)

    const segments = window.innerWidth <= 340 || window.devicePixelRatio > 2.5 ? 72 : 100
    const geometry = new THREE.PlaneGeometry(15, 15, segments, segments)
    let faceTexture: THREE.Texture
    let shadowTexture: THREE.Texture

    if (this.options.baseline) {
      const loader = new THREE.TextureLoader()
      const faceUrl = new URL('./upstream/happydays.png', document.baseURI).href
      const shadowUrl = new URL('./upstream/happydays_shadow.png', document.baseURI).href
      ;[faceTexture, shadowTexture] = await Promise.all([
        loader.loadAsync(faceUrl),
        loader.loadAsync(shadowUrl),
      ])
      faceTexture.colorSpace = THREE.SRGBColorSpace
      shadowTexture.colorSpace = THREE.SRGBColorSpace
    } else {
      faceTexture = createTextTexture(this.options.name)
      shadowTexture = createTextTexture(this.options.name, true)
    }
    this.ownedTextures.push(faceTexture, shadowTexture)

    const commonUniforms = {
      uDisplacement: { value: new THREE.Vector3(100, 100, 100) },
      uPulse: { value: 0 },
      uPulseRadius: { value: 0 },
    }
    const material = new THREE.ShaderMaterial({
      uniforms: { ...commonUniforms, uTexture: { value: faceTexture } },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const shadowMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uDisplacement: commonUniforms.uDisplacement,
        uPulse: commonUniforms.uPulse,
        uPulseRadius: commonUniforms.uPulseRadius,
        uTexture: { value: shadowTexture },
      },
      vertexShader: shadowVertexShader,
      fragmentShader: shadowFragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })

    this.plane = new THREE.Mesh(geometry, material)
    this.shadowPlane = new THREE.Mesh(geometry, shadowMaterial)
    this.plane.rotation.z = Math.PI / 4
    this.shadowPlane.rotation.z = Math.PI / 4
    this.scene.add(this.shadowPlane, this.plane)
    this.bind()
    this.resize()
    this.running = true
    this.render(performance.now())
  }

  private bind() {
    const canvas = this.renderer!.domElement
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerup', this.onPointerUp)
    canvas.addEventListener('pointercancel', this.onPointerUp)
    window.addEventListener('resize', this.resize)
    document.addEventListener('visibilitychange', this.onVisibility)
  }

  private onPointerDown = (event: PointerEvent) => {
    this.ghost = false
    this.pointers.set(event.pointerId, event)
    this.renderer?.domElement.setPointerCapture?.(event.pointerId)
    this.moveAt(event.clientX, event.clientY, true)
    if (this.pointers.size === 2) this.twoFingerStartedAt = performance.now()
  }

  private onPointerMove = (event: PointerEvent) => {
    if (this.pointers.has(event.pointerId)) this.pointers.set(event.pointerId, event)
    this.ghost = false
    this.moveAt(event.clientX, event.clientY, true)
  }

  private onPointerUp = (event: PointerEvent) => {
    const wasTwoFinger = this.pointers.size >= 2
    this.pointers.delete(event.pointerId)
    if (wasTwoFinger && performance.now() - this.twoFingerStartedAt >= 280) {
      this.triggerPulse()
      this.options.onHiddenGesture()
    }
    if (this.pointers.size === 0) this.twoFingerStartedAt = -1
  }

  private moveAt(clientX: number, clientY: number, reportZone: boolean) {
    if (!this.renderer || !this.plane) return
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const intersects = this.raycaster.intersectObject(this.plane)
    if (!intersects.length) return
    const hit = intersects[0]
    this.plane.material.uniforms.uDisplacement.value.copy(hit.point)
    if (reportZone && hit.uv) {
      const col = Math.min(3, Math.floor(hit.uv.x * 4))
      const row = Math.min(2, Math.floor(hit.uv.y * 3))
      this.options.onZone(row * 4 + col)
    }
  }

  startGhost() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || this.options.baseline) return
    this.ghost = true
    this.ghostStartedAt = performance.now()
  }

  stopGhost() {
    this.ghost = false
  }

  triggerPulse() {
    this.pulseStartedAt = performance.now()
  }

  setVisible(value: boolean) {
    this.visible = value
    if (value && this.running && !this.raf) this.render(performance.now())
    if (!value && this.raf) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
    }
  }

  private onVisibility = () => this.setVisible(!document.hidden)

  private render = (time: number) => {
    if (!this.running || !this.visible || document.hidden || !this.renderer || !this.plane || !this.shadowPlane) {
      this.raf = 0
      return
    }
    if (this.ghost) {
      const elapsed = (time - this.ghostStartedAt) / 2800
      if (elapsed <= 1) {
        const rect = this.renderer.domElement.getBoundingClientRect()
        const x = rect.left + rect.width * (.28 + elapsed * .48)
        const y = rect.top + rect.height * (.59 - Math.sin(elapsed * Math.PI) * .18)
        this.moveAt(x, y, false)
      } else {
        this.ghost = false
      }
    }

    const pulseElapsed = this.pulseStartedAt < 0 ? 99 : (time - this.pulseStartedAt) / 1000
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? .32 : 2.4
    const active = pulseElapsed < duration
    const progress = active ? pulseElapsed / duration : 1
    const strength = active ? Math.sin(Math.min(1, progress) * Math.PI) : 0
    const radius = active ? progress * 10.5 : 0
    this.plane.material.uniforms.uPulse.value = strength
    this.plane.material.uniforms.uPulseRadius.value = radius
    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.render)
  }

  private resize = () => {
    if (!this.renderer) return
    const width = this.container.clientWidth || window.innerWidth
    const height = this.container.clientHeight || window.innerHeight
    const aspect = width / height
    // The source plane is a 15×15 square rotated 45°. On portrait screens the
    // horizontal frustum, not its height, is the fitting constraint.
    const portraitHalfWidth = this.options.baseline ? 8.4 : 6.5
    const distance = aspect < .72 ? portraitHalfWidth / aspect : 8
    this.camera.left = -distance * aspect
    this.camera.right = distance * aspect
    this.camera.top = distance
    this.camera.bottom = -distance
    this.camera.near = .01
    this.camera.far = 1000
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height, false)
  }

  dispose() {
    this.running = false
    cancelAnimationFrame(this.raf)
    const canvas = this.renderer?.domElement
    canvas?.removeEventListener('pointerdown', this.onPointerDown)
    canvas?.removeEventListener('pointermove', this.onPointerMove)
    canvas?.removeEventListener('pointerup', this.onPointerUp)
    canvas?.removeEventListener('pointercancel', this.onPointerUp)
    window.removeEventListener('resize', this.resize)
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.plane?.geometry.dispose()
    this.plane?.material.dispose()
    this.shadowPlane?.material.dispose()
    this.ownedTextures.forEach(texture => texture.dispose())
    this.renderer?.dispose()
    canvas?.remove()
  }
}
