import './theme.css'
import './style.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createHouseModel } from './houseModel'
import { getTheme, initTheme, mountThemeToggle, onThemeChange, sceneBackground, sceneGround } from './theme'
import { initSound, setAmbience } from './sound'
import { selectedStyle } from './genre'
import { startPurchaseQueue } from './purchaseQueue'
import { startStripeRecheck } from './purchaseApi'

// 明るい / 黒いテーマ：保存されている方で始めて、右上に切り替えボタンを置く（全画面共通）
initTheme()
mountThemeToggle()
// 音（環境音と操作音）：右上の「音」ボタンでオン／オフ
initSound()
// 通信が切れている間にたまった購入があれば、つながったときに送る
startPurchaseQueue()
// Stripe で支払ったのに確認できていない決済があれば、確かめて記録する
startStripeRecheck()

const requestedScreen = new URLSearchParams(window.location.search).get('screen')
if (requestedScreen === 'H02' || requestedScreen === 'H03' || requestedScreen === 'H04') {
  // H-02 → H-03 → H-04 は、ページを読み込み直さずに 1 つの画面で映像のようにつなげて見せる（flow.ts）
  await (await import('./flow')).startFlow(requestedScreen)
} else if (requestedScreen === 'H05') {
  setAmbience(selectedStyle()) // 選んだジャンルの環境音
  await import('./h05')
} else if (requestedScreen === 'H06') {
  setAmbience(selectedStyle())
  // 画面を描く前に、DB から商品カタログを読み込む（失敗しても、前回の商品か退避データで動く）
  await (await import('./shopData')).ensureCatalog()
  await import('./h06')
} else if (requestedScreen === 'H07') {
  setAmbience(selectedStyle())
  await (await import('./shopData')).ensureCatalog()
  await import('./h07')
} else if (requestedScreen === 'H08') {
  // 完成・スナップショット（H-07 で「確定」したあと）
  await import('./h08')
} else {

setAmbience('idle') // 待機中は、ごく静かな空気の音だけ
const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <main class="waiting-screen">
    <header class="topbar">
      <div class="brand-frame" aria-label="ロゴ">
        <span class="brand-name">HOLO HOUSE</span>
      </div>
    </header>
    <section class="content-panel" aria-label="待機画面">
      <div class="model-frame"><div id="model-view" aria-label="カメラが周囲を回る家モデル"></div></div>
      <div class="entry-actions">
        <button class="detect-button" id="detect-button" type="button"><span class="step-number">01</span><span class="button-label">手を検出</span><span class="button-note" id="detect-status">タップして検出を開始</span></button>
        <button class="next-button" id="next-button" type="button">はじめる</button>
      </div>
    </section>
  </main>
`

const scene = new THREE.Scene()
// 背景は画面の紙色にそろえ、遠くの地面は霧でなじませる（全画面で同じ空気感にする）
const backgroundColor = sceneBackground()
scene.background = backgroundColor
scene.fog = new THREE.Fog(backgroundColor, 22, 46)
const view = document.querySelector<HTMLDivElement>('#model-view')!
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100)
camera.position.set(9.4, 6.8, 13.2)
camera.lookAt(0, 1.45, 0)
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.15
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
view.appendChild(renderer.domElement)

const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.enablePan = false
controls.enableZoom = false
controls.autoRotate = true
controls.autoRotateSpeed = 0.35
controls.target.set(0, 1.45, 0)

scene.add(new THREE.HemisphereLight(0xc9eaff, 0x786d5d, 2.0))
const sunLight = new THREE.DirectionalLight(0xfff0d5, 3.4)
sunLight.position.set(-9, 16, 10)
sunLight.castShadow = true
sunLight.shadow.mapSize.set(2048, 2048)
sunLight.shadow.camera.left = -15
sunLight.shadow.camera.right = 15
sunLight.shadow.camera.top = 15
sunLight.shadow.camera.bottom = -15
sunLight.shadow.camera.near = 0.5
sunLight.shadow.camera.far = 45
sunLight.shadow.bias = -0.00025
sunLight.shadow.normalBias = 0.025
sunLight.shadow.radius = 4
sunLight.shadow.camera.updateProjectionMatrix()
scene.add(sunLight)
const fillLight = new THREE.DirectionalLight(0x9edfff, 1.0)
fillLight.position.set(-5, 3, -4)
scene.add(fillLight)

const sunDisc = new THREE.Mesh(
  new THREE.SphereGeometry(0.72, 24, 16),
  new THREE.MeshBasicMaterial({ color: 0xfff2c2 })
)
sunDisc.position.set(-12, 20, -14)
scene.add(sunDisc)

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(2000, 2000),
  new THREE.MeshStandardMaterial({ color: sceneGround(), roughness: 1 })
)
ground.rotation.x = -Math.PI / 2
ground.position.y = -0.025
ground.receiveShadow = true
scene.add(ground)

const { house, seasons } = createHouseModel()
scene.add(house)

const grid = new THREE.GridHelper(2000, 4000, 0xd0d4d8, 0xe5e8eb)
grid.position.y = -0.018
for (const material of Array.isArray(grid.material) ? grid.material : [grid.material]) {
  material.transparent = true
  material.opacity = 0.72
  material.depthWrite = false
}
scene.add(grid)

// テーマを切り替えたら、背景・地面・目盛り線の濃さも合わせる
const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material]
function applySceneTheme() {
  backgroundColor.copy(sceneBackground())
  scene.fog?.color.copy(backgroundColor)
  ;(ground.material as THREE.MeshStandardMaterial).color.copy(sceneGround())
  for (const material of gridMaterials) material.opacity = getTheme() === 'dark' ? 0.12 : 0.72
}
applySceneTheme()
onThemeChange(applySceneTheme)

scene.traverse((object) => {
  if (!(object as THREE.Mesh).isMesh) return
  const mesh = object as THREE.Mesh
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
  const isTransparent = materials.some((material) => material.transparent)
  mesh.castShadow = mesh !== ground && mesh !== sunDisc && mesh !== seasons.grassBlades && !isTransparent
  mesh.receiveShadow = mesh !== sunDisc && mesh !== seasons.grassBlades && !isTransparent
})

function resize() {
  const { width, height } = view.getBoundingClientRect()
  if (!width || !height) return
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  renderer.setSize(width, height, false)
}
new ResizeObserver(resize).observe(view)
resize()
window.addEventListener('resize', resize)

function animate() {
  requestAnimationFrame(animate)
  controls.update()
  renderer.render(scene, camera)
}
animate()

const detectButton = document.querySelector<HTMLButtonElement>('#detect-button')!
const nextButton = document.querySelector<HTMLButtonElement>('#next-button')!
const detectStatus = document.querySelector<HTMLSpanElement>('#detect-status')!
const detectLabel = detectButton.querySelector<HTMLSpanElement>('.button-label')!

type HandLandmarkerInstance = {
  detectForVideo: (video: HTMLVideoElement, timestamp: number) => { landmarks: unknown[][] }
  close: () => void
}
type VisionTasksApi = {
  FilesetResolver: { forVisionTasks: (wasmPath: string) => Promise<unknown> }
  HandLandmarker: {
    createFromOptions: (vision: unknown, options: Record<string, unknown>) => Promise<HandLandmarkerInstance>
  }
}

const mediaPipeVersion = '1.2.3'
const mediaPipeCdn = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${mediaPipeVersion}`
const handModelUrl = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
let cameraStream: MediaStream | null = null
let cameraVideo: HTMLVideoElement | null = null
let handLandmarker: HandLandmarkerInstance | null = null
let detectionFrame = 0
let isDetecting = false
let lastVideoTime = -1
let lastInferenceTime = 0
let consecutiveHandFrames = 0

function stopHandDetection() {
  isDetecting = false
  cancelAnimationFrame(detectionFrame)
  cameraStream?.getTracks().forEach((track) => track.stop())
  cameraStream = null
  if (cameraVideo) {
    cameraVideo.pause()
    cameraVideo.srcObject = null
    cameraVideo.remove()
    cameraVideo = null
  }
  handLandmarker?.close()
  handLandmarker = null
  detectLabel.textContent = '手を検出'
}

async function createHandLandmarker(): Promise<HandLandmarkerInstance> {
  const moduleUrl = `${mediaPipeCdn}/vision_bundle.mjs`
  const visionTasks = await import(/* @vite-ignore */ moduleUrl) as unknown as VisionTasksApi
  const vision = await visionTasks.FilesetResolver.forVisionTasks(`${mediaPipeCdn}/wasm`)
  const commonOptions = {
    runningMode: 'VIDEO',
    numHands: 1,
    minHandDetectionConfidence: 0.65,
    minHandPresenceConfidence: 0.65,
    minTrackingConfidence: 0.6,
    baseOptions: { modelAssetPath: handModelUrl, delegate: 'GPU' },
  }

  try {
    return await visionTasks.HandLandmarker.createFromOptions(vision, commonOptions)
  } catch {
    return visionTasks.HandLandmarker.createFromOptions(vision, {
      ...commonOptions,
      baseOptions: { modelAssetPath: handModelUrl, delegate: 'CPU' },
    })
  }
}

function enterH02() {
  stopHandDetection()
  detectStatus.textContent = '手を検出しました。画面を切り替えます…'
  const h02Url = new URL(window.location.href)
  h02Url.searchParams.set('screen', 'H02')
  window.location.assign(h02Url)
}

nextButton.addEventListener('click', enterH02)
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.repeat) return
  event.preventDefault()
  enterH02()
})

function detectHands(timestamp: number) {
  if (!isDetecting || !cameraVideo || !handLandmarker) return

  if (cameraVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
      && cameraVideo.currentTime !== lastVideoTime
      && timestamp - lastInferenceTime >= 90) {
    lastVideoTime = cameraVideo.currentTime
    lastInferenceTime = timestamp
    let result: { landmarks: unknown[][] }
    try {
      result = handLandmarker.detectForVideo(cameraVideo, timestamp)
    } catch {
      stopHandDetection()
      detectButton.disabled = false
      detectStatus.textContent = '手を検出できませんでした。もう一度お試しください。'
      return
    }
    consecutiveHandFrames = result.landmarks.length > 0 ? consecutiveHandFrames + 1 : 0
    if (consecutiveHandFrames >= 3) {
      enterH02()
      return
    }
    detectStatus.textContent = consecutiveHandFrames > 0
      ? '手を確認しています…'
      : '手をカメラにかざしてください'
  }

  detectionFrame = requestAnimationFrame(detectHands)
}

async function startHandDetection() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('このブラウザではカメラを利用できません。')
  }

  cameraStream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: 'user' },
      width: { ideal: 640 },
      height: { ideal: 480 },
    },
  })
  cameraVideo = document.createElement('video')
  cameraVideo.muted = true
  cameraVideo.autoplay = true
  cameraVideo.playsInline = true
  cameraVideo.setAttribute('aria-hidden', 'true')
  Object.assign(cameraVideo.style, {
    position: 'fixed',
    width: '1px',
    height: '1px',
    opacity: '0',
    pointerEvents: 'none',
    left: '0',
    bottom: '0',
  })
  cameraVideo.srcObject = cameraStream
  document.body.appendChild(cameraVideo)
  await cameraVideo.play()

  detectStatus.textContent = '手検出モデルを読み込んでいます…'
  handLandmarker = await createHandLandmarker()
  lastVideoTime = -1
  lastInferenceTime = 0
  consecutiveHandFrames = 0
  isDetecting = true
  detectLabel.textContent = '検出を停止'
  detectStatus.textContent = '手をカメラにかざしてください'
  detectionFrame = requestAnimationFrame(detectHands)
}

detectButton.addEventListener('click', async () => {
  if (isDetecting) {
    stopHandDetection()
    detectStatus.textContent = '手の検出を停止しました'
    return
  }

  detectButton.disabled = true
  detectStatus.textContent = 'カメラを起動しています…'
  try {
    await startHandDetection()
  } catch (error) {
    stopHandDetection()
    const errorName = error instanceof DOMException ? error.name : ''
    if (errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError') {
      detectStatus.textContent = 'カメラの使用が許可されませんでした。ブラウザの設定を確認してください。'
    } else if (errorName === 'NotFoundError' || errorName === 'DevicesNotFoundError') {
      detectStatus.textContent = 'カメラが見つかりませんでした。'
    } else if (error instanceof TypeError && !window.isSecureContext) {
      detectStatus.textContent = 'カメラを使うにはlocalhostまたはHTTPSで開いてください。'
    } else {
      detectStatus.textContent = 'カメラまたは手検出モデルを起動できませんでした。ネット接続とカメラ設定を確認してください。'
    }
  } finally {
    detectButton.disabled = false
  }
})
}

