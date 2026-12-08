// =====================================================================
// H-03：選んだ家を分解して、部屋の中を見せる演出画面
//   STEP 1  H-02 で選んだ家（外観）を表示
//   STEP 2  屋根（天井）と手前の壁 2 面が、それぞれ別方向へ分解していく
//   STEP 3  分解と同時に、その 3 つが透明になる
//           → 残った「床・左の壁・奥の壁」が H-04 で壁紙・床を変える対象になる
//   STEP 4  演出が完了したら、少し余韻をおいて自動で H-04 へ（flow.ts がつなぐ）
// 家のモデルは houseModel.ts（H-02 と共通）で作っています。
// =====================================================================
import './h03.css'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createHouse, normalizeStyle } from './houseModel'
import type { HousePart, PartName } from './houseModel'
import { type FlowApi, type Mounted } from './flow'

/** 演出が終わってから、自動で H-04 へ進むまでの余韻（ミリ秒） */
const AUTO_NEXT_MS = 1400

export function mount(app: HTMLElement, flow: FlowApi): Mounted {
  let alive = true
  let autoNextTimer: number | undefined

  // ---------------------------------------------------------------
  // 1. 設定値（数字を変えると演出を調整できます）
  // ---------------------------------------------------------------

  /** 演出のタイミング（単位：秒） */
  const TIMING = {
    separateStart: 1.4, // 分解を始める時刻（それまでは家の外観を見せる）
    separateDuration: 2.6, // 1パーツが動き終わるまでの長さ
    fadeStart: 1.4, // 透明化を始める時刻（分解と同時）
    fadeDuration: 3.0, // 透明化にかける長さ
    cameraStart: 0.9, // カメラが回り込み始める時刻
    cameraDuration: 4.2,
    total: 5.4, // この時刻で演出完了
  }

  /** 最終的な不透明度（0 = 完全に透明 / 1 = 不透明）。薄く構造が見える程度。 */
  const FINAL_OPACITY = 0.08

  /** 分解するパーツ。ここに無いパーツ（床・左壁・奥壁）は動かさず、不透明のまま残す。 */
  const MOTION: { name: PartName; offset: THREE.Vector3; delay: number; spinY: number }[] = [
    { name: 'ceiling', offset: new THREE.Vector3(0, 1.8, 0), delay: 0, spinY: 0.3 }, // 屋根と天井：上へ（少しひねりながら）
    { name: 'front', offset: new THREE.Vector3(0, 0, 2.2), delay: 0.2, spinY: 0 }, // 手前の壁：手前へ
    { name: 'right', offset: new THREE.Vector3(2.4, 0, 0), delay: 0.35, spinY: 0 }, // 右の壁：右へ
  ]

  // ---------------------------------------------------------------
  // 2. H-02 で選んだジャンルを読み込む
  // ---------------------------------------------------------------
  type SavedGenre = { name?: string; style?: string }
  let selected: SavedGenre = { name: 'ナチュラル', style: 'natural' }
  try {
    const saved = sessionStorage.getItem('holoHouseSelectedGenre')
    if (saved) selected = JSON.parse(saved) as SavedGenre
  } catch {
    /* 読み込めない場合は初期値（ナチュラル）を使う */
  }
  const genreName = selected.name ?? 'ナチュラル'
  const houseStyle = normalizeStyle(selected.style)

  // ---------------------------------------------------------------
  // 3. 画面（HTML）
  // ---------------------------------------------------------------
  document.title = 'HOLO HOUSE | 部屋の構造 H-03'
  app.innerHTML = `
    <main class="room-screen">
      <header class="room-header">
        <div class="room-logo">HOLO HOUSE</div>
        <div class="room-heading">
          <h1>部屋の構造</h1>
          <p id="room-subtitle"></p>
        </div>
        <span class="room-code">H-03 / ROOM STRUCTURE</span>
      </header>
      <section class="room-stage" id="room-stage" aria-label="家を分解する3D表示"></section>
      <footer class="room-footer">
        <button class="room-nav" id="prev-screen" type="button"><span>‹</span> PREV</button>
        <div class="room-status">
          <p class="room-phase" id="room-phase" aria-live="polite"></p>
          <div class="room-progress"><i id="room-progress"></i></div>
          <button class="room-replay" id="replay" type="button">もう一度見る</button>
        </div>
        <button class="room-nav room-next" id="next-screen" type="button" disabled>NEXT <span>›</span></button>
      </footer>
      <p class="room-message" id="room-message" aria-live="polite"></p>
    </main>
  `
  const stage = document.querySelector<HTMLElement>('#room-stage')!
  const phaseText = document.querySelector<HTMLElement>('#room-phase')!
  const progressBar = document.querySelector<HTMLElement>('#room-progress')!
  const messageText = document.querySelector<HTMLElement>('#room-message')!
  const prevButton = document.querySelector<HTMLButtonElement>('#prev-screen')!
  const nextButton = document.querySelector<HTMLButtonElement>('#next-screen')!
  const replayButton = document.querySelector<HTMLButtonElement>('#replay')!
  document.querySelector<HTMLElement>('#room-subtitle')!.textContent = `選んだ「${genreName}」の家を分解して、部屋の中を見てみましょう`

  // ---------------------------------------------------------------
  // 4. Three.js の土台（Renderer / Scene / Camera）
  // ---------------------------------------------------------------
  let renderer: THREE.WebGLRenderer
  try {
    // alpha: true … 背景を透明にして、CSS の淡いグレーの背景をそのまま見せる
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  } catch {
    messageText.textContent = 'このブラウザでは3D表示を開始できませんでした。'
    throw new Error('WebGL is not available')
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping // 白い壁が灰色に沈みにくい
  renderer.toneMappingExposure = 1.0
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.domElement.className = 'room-canvas'
  stage.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100)

  // 後片付け用：作った Geometry / Material / Texture をここに集めて、最後にまとめて dispose する
  const disposables: { dispose(): void }[] = []

  // ---------------------------------------------------------------
  // 5. ライティング（窓から入る自然光 + 部屋全体のやわらかい環境光）
  // ---------------------------------------------------------------
  // 環境光：リアルな反射・陰影のための「室内の環境マップ」（外部ファイル不要）
  const pmrem = new THREE.PMREMGenerator(renderer)
  const roomEnvironment = new RoomEnvironment()
  const environmentTarget = pmrem.fromScene(roomEnvironment, 0.04)
  scene.environment = environmentTarget.texture
  scene.environmentIntensity = 0.62
  roomEnvironment.dispose()
  pmrem.dispose()
  disposables.push(environmentTarget)

  // 太陽光：奥の窓の外から差し込み、床に窓の形の光と影を作る
  const sun = new THREE.DirectionalLight(0xfff1dc, 4.2)
  sun.position.set(-2.4, 7, -9)
  sun.target.position.set(0, 0.8, 0)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.left = -8
  sun.shadow.camera.right = 8
  sun.shadow.camera.top = 8
  sun.shadow.camera.bottom = -8
  sun.shadow.camera.near = 0.5
  sun.shadow.camera.far = 30
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  scene.add(sun, sun.target)

  // 補助光：手前から入るやわらかい光（影は作らない）。壁の影が真っ黒にならないようにする。
  const fill = new THREE.DirectionalLight(0xf2f5ff, 1.05)
  fill.position.set(3, 5, 9)
  scene.add(fill)

  // 反射光：上の面は白い光、下の面は床で跳ね返った暖かい光（天井や壁の下側が暗く沈まないようにする）
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe3c6a6, 0.75))

  // ---------------------------------------------------------------
  // 6. 家（H-02 と共通のモデル）
  // ---------------------------------------------------------------
  const house = createHouse(houseStyle, { detail: 'full', maxAnisotropy: renderer.capabilities.getMaxAnisotropy() })
  scene.add(house.group)
  disposables.push(house)

  /** 分解するパーツ（MOTION の設定とパーツ本体を結びつけたもの） */
  type MovingPart = { part: HousePart; offset: THREE.Vector3; delay: number; spinY: number; isTransparent: boolean }
  const movingParts: MovingPart[] = MOTION.map((m) => ({ part: house.parts[m.name], offset: m.offset, delay: m.delay, spinY: m.spinY, isTransparent: false }))

  // ---------------------------------------------------------------
  // 7. アニメーション（時間に合わせて、位置・透明度・カメラを毎フレーム決める）
  // ---------------------------------------------------------------
  const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
  const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
  const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2

  // カメラ：最初は H-02 と同じ「家を正面から見る」位置。最後は右手前から、残った壁と床を見下ろす位置。
  const cameraPose = {
    start: { direction: new THREE.Vector3(0, 0.2, 1).normalize(), distance: 13, target: new THREE.Vector3(0, 1.9, 0) },
    end: { direction: new THREE.Vector3(0.62, 0.52, 1).normalize(), distance: 16.5, target: new THREE.Vector3(0.2, 1.6, 0) },
  }
  const tmpDirection = new THREE.Vector3()
  const tmpTarget = new THREE.Vector3()

  function updateCamera(time: number) {
    const progress = easeInOutCubic(clamp01((time - TIMING.cameraStart) / TIMING.cameraDuration))
    tmpDirection.lerpVectors(cameraPose.start.direction, cameraPose.end.direction, progress).normalize()
    tmpTarget.lerpVectors(cameraPose.start.target, cameraPose.end.target, progress)
    // 縦長の画面（スマホなど）では、全体が収まるようにカメラを少し遠ざける
    const aspectScale = Math.max(1, 1.7 / camera.aspect)
    const distance = THREE.MathUtils.lerp(cameraPose.start.distance, cameraPose.end.distance, progress) * aspectScale
    camera.position.copy(tmpTarget).addScaledVector(tmpDirection, distance)
    camera.lookAt(tmpTarget)
  }

  /** 透明化の ON/OFF 切り替え。transparent を変えたときだけ needsUpdate が必要。 */
  function setTransparentMode(moving: MovingPart, enabled: boolean) {
    if (moving.isTransparent === enabled) return
    moving.isTransparent = enabled
    for (const material of moving.part.materials) {
      const isGlass = material.userData.glass === true // ガラスは最初から半透明
      material.transparent = enabled || isGlass
      // 透明化中は depthWrite を切る。切らないと、透明な壁が後ろのパーツを隠してしまう。
      material.depthWrite = !(enabled || isGlass)
      material.needsUpdate = true
    }
  }

  function applyTimeline(time: number) {
    const fadeProgress = clamp01((time - TIMING.fadeStart) / TIMING.fadeDuration)
    const factor = 1 - (1 - FINAL_OPACITY) * easeInOutSine(fadeProgress)

    for (const moving of movingParts) {
      // (1) 分解：パーツごとに少しずつ時間をずらして動かす
      const local = easeInOutCubic(clamp01((time - TIMING.separateStart - moving.delay) / TIMING.separateDuration))
      moving.part.group.position.copy(moving.part.home).addScaledVector(moving.offset, local)
      moving.part.group.rotation.y = moving.spinY * local

      // (2) 透明化：分解と同時に、不透明度を 1 → FINAL_OPACITY へ
      setTransparentMode(moving, fadeProgress > 0)
      for (const material of moving.part.materials) {
        const base = typeof material.userData.baseOpacity === 'number' ? (material.userData.baseOpacity as number) : 1
        material.opacity = base * factor
      }
      // 輪郭線は逆に、透明になるにつれて浮かび上がらせる
      moving.part.edgeMaterial.opacity = 0.5 * clamp01((fadeProgress - 0.25) / 0.75)
    }

    // (3) カメラ
    updateCamera(time)
  }

  // ---------------------------------------------------------------
  // 8. 画面の状態（STEP 表示・進行バー・ボタン）
  // ---------------------------------------------------------------
  type Phase = 'assemble' | 'separate' | 'done'
  let currentPhase: Phase | null = null

  function updatePhase(time: number, isFinished: boolean) {
    const phase: Phase = isFinished ? 'done' : time < TIMING.separateStart ? 'assemble' : 'separate'
    progressBar.style.width = `${Math.round(clamp01(time / TIMING.total) * 100)}%`
    flow.progress(clamp01(time / TIMING.total))
    if (phase === currentPhase) return
    currentPhase = phase

    const labels: Record<Phase, string> = {
      assemble: 'STEP 1 ｜ 選んだ家',
      separate: 'STEP 2・3 ｜ 屋根と手前の壁を分解しながら透明化',
      done: 'まもなく壁と床の選択へ進みます',
    }
    phaseText.textContent = labels[phase]
    nextButton.disabled = false // 映像の途中でも NEXT で先へ進める
    replayButton.hidden = phase !== 'done'
    // 映像のように、演出が終わったら少し余韻をおいて自動で H-04 へ
    if (phase === 'done' && autoNextTimer === undefined) autoNextTimer = window.setTimeout(() => flow.go('H04'), AUTO_NEXT_MS)
  }

  // ---------------------------------------------------------------
  // 9. 実行ループ（requestAnimationFrame）
  // ---------------------------------------------------------------
  let elapsed = 0
  let isFinished = false
  let lastFrameTime = performance.now()
  let animationFrameId = 0

  function frame(now: number) {
    if (!alive) return
    animationFrameId = requestAnimationFrame(frame)
    // タブを切り替えて戻ったときに演出が飛ばないよう、1フレームの進みは最大 0.1 秒にする
    const delta = Math.min((now - lastFrameTime) / 1000, 0.1)
    lastFrameTime = now

    if (!isFinished) {
      elapsed += delta
      if (elapsed >= TIMING.total) {
        elapsed = TIMING.total
        isFinished = true
      }
    }
    applyTimeline(elapsed)
    updatePhase(elapsed, isFinished)
    renderer.render(scene, camera)
  }

  function resize() {
    const { width, height } = stage.getBoundingClientRect()
    if (!width || !height) return
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
  }
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(stage)
  resize()

  // ---------------------------------------------------------------
  // 10. ボタン操作
  // ---------------------------------------------------------------
  const onPrev = () => flow.go('H02')
  const onNext = () => flow.go('H04')
  const onReplay = () => {
    if (autoNextTimer !== undefined) window.clearTimeout(autoNextTimer)
    autoNextTimer = undefined
    elapsed = 0
    isFinished = false
    currentPhase = null
    messageText.textContent = ''
  }
  prevButton.addEventListener('click', onPrev)
  nextButton.addEventListener('click', onNext)
  replayButton.addEventListener('click', onReplay)

  // ---------------------------------------------------------------
  // 11. 後片付け（ページを離れるときに、使ったものを解放する）
  // ---------------------------------------------------------------
  function dispose() {
    alive = false
    if (autoNextTimer !== undefined) window.clearTimeout(autoNextTimer)
    cancelAnimationFrame(animationFrameId)
    resizeObserver.disconnect()
    prevButton.removeEventListener('click', onPrev)
    nextButton.removeEventListener('click', onNext)
    replayButton.removeEventListener('click', onReplay)
    for (const item of disposables) item.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }
  animationFrameId = requestAnimationFrame(frame)

  return {
    dispose,
    snapshot() {
      renderer.render(scene, camera)
      return renderer.domElement.toDataURL('image/png')
    },
  }
}
