// =====================================================================
// H-02：ジャンル選択
//   ・ジャンルごとに「別の世界」を用意して、カメラがその間を移動する
//     （家の作り・庭・光・背景色・文字の組み方が、それぞれのジャンルらしく変わる）
//   ・左右スワイプ / 矢印キー / 下のジャンル名 で切り替え
//   ・「長押しで決定」（画面中央の家を 1 秒押す、またはボタンを 1 秒押す）で H-03 へ
// 家の形は houseModel.ts（H-03 と共通）、庭は h02Sets.ts。
// =====================================================================
import './h02.css'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createHouse, ROOM } from './houseModel'
import type { HouseStyle } from './houseModel'
import { createGenreSet } from './h02Sets'
import { disposeScene, type FlowApi, type Mounted } from './flow'
import { getTheme, onThemeChange } from './theme'
import { setAmbience, sfx } from './sound'

// ---------------------------------------------------------------------
// 1. ジャンルの中身（文章・光・カメラ）
// ---------------------------------------------------------------------
type Mood = {
  background: number
  sun: number; sunIntensity: number; sunOffset: [number, number, number]
  sky: number; ground: number; hemiIntensity: number
  environment: number; exposure: number; lantern: number
}
type Genre = {
  style: HouseStyle
  name: string
  tagline: string
  description: string
  features: string[]
  camera: { position: [number, number, number]; target: [number, number, number] }
  mood: { light: Mood; dark: Mood }
}

const GENRES: Genre[] = [
  {
    style: 'modern',
    name: 'モダン',
    tagline: '線を引くように、暮らしを整える。',
    description: '水平な屋根と大きな窓。飾りを省いて、光と素材の質感だけで空間をつくります。',
    features: ['陸屋根', '大きな窓', '木のルーバー'],
    camera: { position: [2.4, 2.3, 7.4], target: [-0.9, 0.95, 0.2] },
    mood: {
      light: { background: 0xe8e9e8, sun: 0xffffff, sunIntensity: 3.6, sunOffset: [-5, 11, 6], sky: 0xf4f7fa, ground: 0xc9c6bf, hemiIntensity: 0.6, environment: 0.6, exposure: 1.05, lantern: 0 },
      dark: { background: 0x25282a, sun: 0xffd8b0, sunIntensity: 2.0, sunOffset: [-7, 4, 5], sky: 0x6d7c8c, ground: 0x1d1f21, hemiIntensity: 0.4, environment: 0.3, exposure: 1.0, lantern: 0 },
    },
  },
  {
    style: 'natural',
    name: 'ナチュラル',
    tagline: '木と緑に囲まれて、ゆっくり朝を迎える。',
    description: '板張りの外壁と、庭へひらくウッドデッキ。手ざわりのある素材が、家族の時間をやわらかく包みます。',
    features: ['切妻屋根', '板張りの外壁', 'ウッドデッキ'],
    camera: { position: [-1.4, 2.1, 7.6], target: [-1.0, 1.0, 0.4] },
    mood: {
      light: { background: 0xefe6d6, sun: 0xffe0b0, sunIntensity: 3.1, sunOffset: [-8, 7, 6], sky: 0xfff3e0, ground: 0x9aa36f, hemiIntensity: 0.75, environment: 0.5, exposure: 1.05, lantern: 0 },
      dark: { background: 0x2b2924, sun: 0xffb877, sunIntensity: 1.8, sunOffset: [-9, 3.5, 5], sky: 0x6a6050, ground: 0x202418, hemiIntensity: 0.4, environment: 0.28, exposure: 1.0, lantern: 0 },
    },
  },
  {
    style: 'japanese',
    name: '和風',
    tagline: '軒の影に、季節がうつろう。',
    description: '深い軒と縁側、格子の窓。白砂の庭とひと続きになる、静かな住まいです。',
    features: ['寄棟の瓦屋根', '縁側', '格子の窓'],
    camera: { position: [0.3, 1.45, 7.8], target: [1.05, 0.95, 0.3] },
    mood: {
      light: { background: 0xe7ddcc, sun: 0xffcf98, sunIntensity: 2.8, sunOffset: [-8, 5, 5], sky: 0xf3e2c9, ground: 0x8c8476, hemiIntensity: 0.55, environment: 0.45, exposure: 1.02, lantern: 0.15 },
      dark: { background: 0x1d1f23, sun: 0xa9bde0, sunIntensity: 0.9, sunOffset: [6, 9, 3], sky: 0x3a4660, ground: 0x14161a, hemiIntensity: 0.4, environment: 0.18, exposure: 1.05, lantern: 1 },
    },
  },
]

/**
 * 3 つの世界は「回転台」の上に、120° ずつ円形に並べる（前の H-02 のカルーセルのなごり）。
 * 正面の世界が大きく、左右の奥に隣のジャンルの家が小さく見える。
 * 切り替えると回転台がくるっと回り、その途中でカメラが引いて 3 つの世界の全景を見せる。
 */
const RING_RADIUS = 9.5
const STEP = (Math.PI * 2) / 3
const MOVE_MS = 2100
const HOLD_MS = 1000
const DOLLY_MS = 1100

export function mount(app: HTMLElement, flow: FlowApi): Mounted {
  document.title = 'HOLO HOUSE | ジャンル選択 H-02'
  const listeners = new AbortController()
  const { signal } = listeners
  let alive = true
  let animationFrameId = 0

  // -------------------------------------------------------------------
  // 2. 画面（HTML）
  // -------------------------------------------------------------------
  app.innerHTML = `
    <main class="genre-screen" id="genre-screen">
      <div class="model-stage" id="model-stage" aria-label="住まいのスタイルの 3D 表示"></div>
      <header class="genre-header">
        <div class="genre-logo">HOLO HOUSE</div>
        <p class="genre-lead">住まいのスタイルを選ぶ</p>
      </header>
      <section class="genre-copy" id="genre-copy" aria-live="polite">
        <p class="genre-index"><span id="genre-index"></span><span class="genre-index-total"> / 03</span></p>
        <h1 class="genre-title" id="genre-title"></h1>
        <p class="genre-tagline" id="genre-tagline"></p>
        <p class="genre-description" id="genre-description"></p>
        <ul class="genre-features" id="genre-features"></ul>
      </section>
      <nav class="genre-switch" aria-label="スタイルを切り替える">
        ${GENRES.map((genre, index) => `<button type="button" class="genre-switch-item" data-index="${index}">${genre.name}</button>`).join('')}
      </nav>
      <button type="button" class="genre-choose" id="genre-choose">
        <span class="genre-choose-fill" aria-hidden="true"></span>
        <span class="genre-choose-label">長押しでこの家に決める</span>
      </button>
      <p class="screen-message" id="screen-message" aria-live="polite"></p>
    </main>
  `
  const screen = app.querySelector<HTMLElement>('#genre-screen')!
  const stage = app.querySelector<HTMLDivElement>('#model-stage')!
  const copy = app.querySelector<HTMLElement>('#genre-copy')!
  const indexText = app.querySelector<HTMLElement>('#genre-index')!
  const titleText = app.querySelector<HTMLElement>('#genre-title')!
  const taglineText = app.querySelector<HTMLElement>('#genre-tagline')!
  const descriptionText = app.querySelector<HTMLElement>('#genre-description')!
  const featureList = app.querySelector<HTMLUListElement>('#genre-features')!
  const switchButtons = [...app.querySelectorAll<HTMLButtonElement>('.genre-switch-item')]
  const chooseButton = app.querySelector<HTMLButtonElement>('#genre-choose')!
  const message = app.querySelector<HTMLParagraphElement>('#screen-message')!

  // -------------------------------------------------------------------
  // 3. 3D の土台
  // -------------------------------------------------------------------
  const scene = new THREE.Scene()
  const background = new THREE.Color()
  scene.background = background
  scene.fog = new THREE.Fog(background, 14, 40) // 奥の世界が、少しかすんで見える程度

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120)
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.AgXToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.VSMShadowMap
  renderer.domElement.className = 'stage-canvas'
  stage.appendChild(renderer.domElement)

  const pmrem = new THREE.PMREMGenerator(renderer)
  const studio = new RoomEnvironment()
  const environment = pmrem.fromScene(studio, 0.04)
  scene.environment = environment.texture
  studio.dispose()
  pmrem.dispose()

  const sun = new THREE.DirectionalLight(0xffffff, 3)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 40 })
  sun.shadow.radius = 7
  sun.shadow.blurSamples = 16
  sun.shadow.bias = -0.0004
  scene.add(sun, sun.target)
  const hemi = new THREE.HemisphereLight(0xffffff, 0xcccccc, 0.6)
  scene.add(hemi)

  // 世界の外側の地面（霧で背景になじむ）
  const outerGround = new THREE.Mesh(new THREE.CircleGeometry(90, 64), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }))
  outerGround.rotation.x = -Math.PI / 2
  outerGround.position.set(0, -0.01, -RING_RADIUS)
  outerGround.receiveShadow = true
  scene.add(outerGround)

  // -------------------------------------------------------------------
  // 4. 3 つの世界（家 + 庭）を回転台に並べる
  //    回転台の中心は正面の家のうしろ。回転台が回ると、選んだ世界が正面（原点）に来る
  // -------------------------------------------------------------------
  const ring = new THREE.Group()
  ring.position.z = -RING_RADIUS
  scene.add(ring)
  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy()
  const houseDisposers: Array<() => void> = []
  const lanterns: Array<{ light: THREE.PointLight; glass: THREE.MeshStandardMaterial }> = []
  GENRES.forEach((genre, index) => {
    const world = new THREE.Group()
    const angle = index * STEP
    world.position.set(Math.sin(angle) * RING_RADIUS, 0, Math.cos(angle) * RING_RADIUS)
    world.rotation.y = angle // 家の正面が回転台の外側を向く
    const house = createHouse(genre.style, { detail: 'full', maxAnisotropy })
    const scale = 0.48
    house.group.scale.setScalar(scale)
    house.group.position.y = ROOM.thickness * scale
    house.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      object.castShadow = !materials.some((material) => material.userData.glass === true)
      object.receiveShadow = true
    })
    houseDisposers.push(() => house.dispose())
    world.add(house.group)
    const set = createGenreSet(genre.style)
    world.add(set.group)
    if (set.lantern && set.lanternGlass) lanterns.push({ light: set.lantern, glass: set.lanternGlass })
    ring.add(world)
  })

  // -------------------------------------------------------------------
  // 5. 光と色（ジャンル × テーマ）。切り替え中はなめらかに混ぜる
  // -------------------------------------------------------------------
  const moodOf = (index: number) => GENRES[index].mood[getTheme() === 'dark' ? 'dark' : 'light']
  const mixColor = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t)
  const lerp = THREE.MathUtils.lerp
  function applyMood(from: Mood, to: Mood, t: number, worldX: number) {
    background.copy(mixColor(from.background, to.background, t))
    scene.fog?.color.copy(background)
    ;(outerGround.material as THREE.MeshStandardMaterial).color.copy(background).multiplyScalar(getTheme() === 'dark' ? 1.15 : 0.97)
    sun.color.copy(mixColor(from.sun, to.sun, t))
    sun.intensity = lerp(from.sunIntensity, to.sunIntensity, t)
    const offset = from.sunOffset.map((value, i) => lerp(value, to.sunOffset[i], t))
    sun.position.set(worldX + offset[0], offset[1], offset[2])
    sun.target.position.set(worldX, 0, 0)
    hemi.color.copy(mixColor(from.sky, to.sky, t))
    hemi.groundColor.copy(mixColor(from.ground, to.ground, t))
    hemi.intensity = lerp(from.hemiIntensity, to.hemiIntensity, t)
    scene.environmentIntensity = lerp(from.environment, to.environment, t)
    renderer.toneMappingExposure = lerp(from.exposure, to.exposure, t)
    const lantern = lerp(from.lantern, to.lantern, t)
    for (const item of lanterns) {
      item.light.intensity = lantern * 2.2
      item.glass.emissiveIntensity = lantern * 1.6
    }
  }

  // -------------------------------------------------------------------
  // 6. カメラの移動（世界から世界へ）
  // -------------------------------------------------------------------
  const cameraPose = (index: number) => {
    const { position, target } = GENRES[index].camera
    return {
      position: new THREE.Vector3(...position),
      target: new THREE.Vector3(...target),
    }
  }
  let selectedIndex = 1
  let move: { from: number; to: number; start: number } | null = null
  let dollyStart: number | null = null
  const lookAt = new THREE.Vector3()
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

  function updateCamera(now: number) {
    let from = selectedIndex, to = selectedIndex, t = 1
    if (move) {
      t = Math.min(1, (now - move.start) / MOVE_MS)
      from = move.from
      to = move.to
      if (t >= 1) move = null
    }
    const k = ease(t)
    const a = cameraPose(from), b = cameraPose(to)
    camera.position.lerpVectors(a.position, b.position, k)
    lookAt.lerpVectors(a.target, b.target, k)
    // 移動の途中は少し高く・引いて、世界をまたぐ感じを出す
    // 回転台を回す（いちばん近い向きに回る）
    const delta = ((to - from + 4) % 3) - 1 // -1 / 0 / +1
    ring.rotation.y = -(from * STEP + delta * STEP * k)
    // 回っている途中は、カメラが高く・遠くへ引いて 3 つの世界の全景を見せる
    const arc = from === to ? 0 : Math.sin(Math.PI * Math.min(1, k * 1.08))
    camera.position.y += arc * 4.2
    camera.position.z += arc * 10
    lookAt.y -= arc * 0.4
    lookAt.z -= arc * RING_RADIUS * 0.55
    // 止まっているときも、ほんの少しだけ呼吸するように動かす
    const sway = now / 1000
    camera.position.x += Math.sin(sway * 0.35) * 0.18
    camera.position.y += Math.sin(sway * 0.5) * 0.04
    // 決定したら家へ寄る
    if (dollyStart !== null) {
      const d = ease(Math.min(1, (now - dollyStart) / DOLLY_MS))
      const houseCenter = new THREE.Vector3(0, 0.9, 0.6)
      camera.position.lerp(houseCenter.clone().add(new THREE.Vector3(0, 0.35, 3.6)), d * 0.75)
      lookAt.lerp(houseCenter, d)
    }
    camera.lookAt(lookAt)
    applyMood(moodOf(from), moodOf(to), k, 0)
  }

  // -------------------------------------------------------------------
  // 7. 文章の切り替え
  // -------------------------------------------------------------------
  function renderCopy() {
    const genre = GENRES[selectedIndex]
    screen.dataset.genre = genre.style
    indexText.textContent = String(selectedIndex + 1).padStart(2, '0')
    titleText.textContent = genre.name
    taglineText.textContent = genre.tagline
    descriptionText.textContent = genre.description
    featureList.innerHTML = genre.features.map((feature) => `<li>${feature}</li>`).join('')
    switchButtons.forEach((button, index) => button.setAttribute('aria-current', index === selectedIndex ? 'true' : 'false'))
  }

  function selectGenre(index: number) {
    if (dollyStart !== null) return
    const next = (index + GENRES.length) % GENRES.length
    if (next === selectedIndex) return
    move = { from: selectedIndex, to: next, start: performance.now() }
    selectedIndex = next
    setAmbience(GENRES[next].style) // 環境音もそのジャンルのものへ
    sfx.whoosh()
    message.textContent = ''
    copy.classList.add('is-changing')
    window.setTimeout(() => {
      renderCopy()
      copy.classList.remove('is-changing')
    }, 420)
    flow.progress(0.15 + 0.15 * selectedIndex)
  }

  // -------------------------------------------------------------------
  // 8. 長押しで決定
  // -------------------------------------------------------------------
  let holdStart: number | null = null
  function startHold() {
    if (dollyStart !== null || move) return
    holdStart = performance.now()
    screen.classList.add('is-holding')
  }
  function cancelHold() {
    holdStart = null
    screen.classList.remove('is-holding')
    chooseButton.style.setProperty('--hold', '0')
  }
  function choose() {
    sfx.confirm()
    const genre = GENRES[selectedIndex]
    sessionStorage.setItem('holoHouseSelectedGenre', JSON.stringify({ name: genre.name, description: genre.description, style: genre.style }))
    message.textContent = `「${genre.name}」の家に決めました`
    screen.classList.add('is-chosen')
    cancelHold()
    dollyStart = performance.now()
    window.setTimeout(() => flow.go('H03'), DOLLY_MS - 150)
  }
  function updateHold(now: number) {
    if (holdStart === null) return
    const progress = Math.min(1, (now - holdStart) / HOLD_MS)
    chooseButton.style.setProperty('--hold', String(progress))
    flow.progress(0.45 + progress * 0.4)
    if (progress >= 1) choose()
  }

  chooseButton.addEventListener('pointerdown', (event) => { event.preventDefault(); startHold() }, { signal })
  for (const name of ['pointerup', 'pointerleave', 'pointercancel'] as const) chooseButton.addEventListener(name, cancelHold, { signal })
  chooseButton.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (dollyStart === null) choose() } }, { signal })
  switchButtons.forEach((button) => button.addEventListener('click', () => selectGenre(Number(button.dataset.index)), { signal }))

  // 画面（家）の長押し・スワイプ
  let pointerStart: { x: number; y: number } | null = null
  stage.addEventListener('pointerdown', (event) => {
    pointerStart = { x: event.clientX, y: event.clientY }
    const rect = stage.getBoundingClientRect()
    const rx = (event.clientX - rect.left) / rect.width
    const ry = (event.clientY - rect.top) / rect.height
    if (rx > 0.3 && rx < 0.7 && ry > 0.2 && ry < 0.8) startHold()
  }, { signal })
  stage.addEventListener('pointermove', (event) => {
    if (pointerStart && Math.abs(event.clientX - pointerStart.x) > 20) cancelHold()
  }, { signal })
  stage.addEventListener('pointerup', (event) => {
    if (pointerStart) {
      const dx = event.clientX - pointerStart.x
      const dy = event.clientY - pointerStart.y
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) selectGenre(selectedIndex + (dx < 0 ? 1 : -1))
    }
    pointerStart = null
    cancelHold()
  }, { signal })
  for (const name of ['pointerleave', 'pointercancel'] as const) stage.addEventListener(name, () => { pointerStart = null; cancelHold() }, { signal })
  window.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') selectGenre(selectedIndex - 1)
    if (event.key === 'ArrowRight') selectGenre(selectedIndex + 1)
  }, { signal })

  // -------------------------------------------------------------------
  // 9. 描画ループ
  // -------------------------------------------------------------------
  function resize() {
    const { width, height } = stage.getBoundingClientRect()
    if (!width || !height) return
    camera.aspect = width / height
    // 縦長の画面では少し引いて、家全体が入るようにする
    camera.fov = width / height < 1 ? 46 : 34
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
  }
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(stage)
  resize()

  function animate(now: number) {
    if (!alive) return
    animationFrameId = requestAnimationFrame(animate)
    updateHold(now)
    updateCamera(now)
    renderer.render(scene, camera)
  }
  const stopThemeWatch = onThemeChange(() => { /* 次のフレームの applyMood で新しいテーマの色になる */ })

  renderCopy()
  setAmbience(GENRES[selectedIndex].style)
  flow.progress(0.3)
  animationFrameId = requestAnimationFrame(animate)

  return {
    dispose() {
      alive = false
      stopThemeWatch()
      cancelAnimationFrame(animationFrameId)
      listeners.abort()
      resizeObserver.disconnect()
      for (const dispose of houseDisposers) dispose()
      disposeScene(scene)
      environment.dispose()
      renderer.dispose()
    },
    snapshot() {
      renderer.render(scene, camera)
      return renderer.domElement.toDataURL('image/jpeg', 0.9)
    },
  }
}
