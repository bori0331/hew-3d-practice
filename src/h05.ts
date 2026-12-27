import './h05.css'
import * as THREE from 'three'
import { createHouseModel } from './houseModel'
import { selectedStyle } from './genre'
import { createTimeOfDay, mountTimeControl } from './timeOfDay'
import { applyDesign, saveFurniture, saveLayout, savePlanImage } from './design'
import { createIdleNotice, startIdleReturn } from './idleReturn'
import { goToScreen } from './navigation'
import { CATALOG, PLACED_KEY, ensureCatalog } from './shopData'

type FurnitureType = {
  id: string; name: string; note: string; width: number; depth: number; cost: number; stock: number; color: number; glyph: string
}
type PlacedFurniture = { id: number; type: FurnitureType; col: number; row: number; rotation: 0 | 1 | 2 | 3; object: THREE.Group; placed: boolean }
type HandLandmarker = {
  detectForVideo: (video: HTMLVideoElement, timestamp: number) => { landmarks: Array<Array<{ x: number; y: number }>> }
  close: () => void
}

// ---------------------------------------------------------------
// H-06（購入選択）への受け渡し
//   置いた家具を DB の商品に突き合わせて、sessionStorage に保存してから H-06 へ進みます。
//   H-05 の家具は見た目用の種類（bed / desk など）なので、DB の商品名で対応を取ります。
// ---------------------------------------------------------------
const DB_NAME_HINT: Record<string, string> = {
  bed: 'ベッド',
  desk: 'テーブル',
  shelf: '本棚',
  chair: 'チェア',
  rug: 'カーペット',
  plant: '観葉植物',
}

async function finishPlacement() {
  const placedPieces = pieces.filter((piece) => piece.placed)
  if (placedPieces.length === 0) {
    statusElement.textContent = '家具がまだ置かれていません。1つ以上置いてから進んでください'
    return
  }

  const { fromApi } = await ensureCatalog() // DB から商品を読み込む（失敗しても、前回の商品か退避データで続行）

  const counts = new Map<string, number>()
  const missing: string[] = []
  for (const piece of placedPieces) {
    const hint = DB_NAME_HINT[piece.type.id] ?? piece.type.name
    const item = CATALOG.find((c) => c.name.includes(hint))
    if (!item) {
      if (!missing.includes(piece.type.name)) missing.push(piece.type.name)
      continue
    }
    counts.set(item.id, (counts.get(item.id) ?? 0) + 1)
  }

  // API から読めないときは、名前が合わなくても止めない（H-06 はサンプルの商品で動く）
  if (counts.size === 0 && fromApi) {
    statusElement.textContent = '置いた家具が商品マスタに見つかりません。管理画面で登録してください'
    return
  }

  const rows = [...counts].map(([id, count]) => ({ id, count }))
  try {
    sessionStorage.setItem(PLACED_KEY, JSON.stringify(rows))
  } catch {
    /* 保存できなくても H-06 はサンプルで動く */
  }

  if (missing.length > 0) {
    console.warn('[holo] 商品マスタに無いため購入対象から外しました:', missing.join('、'))
  }
  // H-08 の「あなたの家」用に、上から見た配置の画像と、置いた家具の名前を覚えておく
  try {
    renderer.render(scene, camera)
    const full = renderer.domElement
    const thumb = document.createElement('canvas')
    const width = 900
    thumb.width = width
    thumb.height = Math.round((full.height / full.width) * width)
    thumb.getContext('2d')!.drawImage(full, 0, 0, thumb.width, thumb.height)
    savePlanImage(thumb.toDataURL('image/jpeg', 0.82))
  } catch { /* 画像が作れなくても先へ進む */ }
  const nameCounts = new Map<string, number>()
  for (const piece of placedPieces) nameCounts.set(piece.type.name, (nameCounts.get(piece.type.name) ?? 0) + 1)
  try { saveLayout(placedPieces.map((piece) => { piece.object.updateMatrix(); return piece.object.toJSON() })) } catch { /* 入りきらなければ省略 */ }
  saveFurniture([...nameCounts].map(([name, count]) => ({ name, count })))
  if (!goToScreen('H06')) {
    statusElement.textContent = '購入画面へ移動できませんでした'
  }
}

const catalog: FurnitureType[] = [
  { id: 'bed', name: 'ベッド', note: '2 × 3 マス', width: 2, depth: 3, cost: 3, stock: 1, color: 0xd7c8bb, glyph: 'BED' },
  { id: 'desk', name: 'デスク', note: '2 × 1 マス', width: 2, depth: 1, cost: 2, stock: 1, color: 0xa57c5d, glyph: 'DESK' },
  { id: 'shelf', name: '棚', note: '1 × 2 マス', width: 1, depth: 2, cost: 2, stock: 2, color: 0x9b7655, glyph: 'SHELF' },
  { id: 'chair', name: 'チェア', note: '1 × 1 マス', width: 1, depth: 1, cost: 1, stock: 1, color: 0x72a6a1, glyph: 'CHAIR' },
  { id: 'rug', name: 'ラグ', note: '3 × 2 マス', width: 3, depth: 2, cost: 2, stock: 1, color: 0x78aaa5, glyph: 'RUG' },
  { id: 'plant', name: '観葉植物', note: '1 × 1 マス', width: 1, depth: 1, cost: 1, stock: 2, color: 0x82a66f, glyph: 'PLANT' },
]

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <main class="h05-screen">
    <header class="h05-header">
      <a class="h05-logo" href="?" aria-label="HOLO HOUSE トップ">HOLO HOUSE</a>
            <button class="h05-menu-button" id="h05-menu-open" type="button" aria-expanded="false">メニュー</button>
    </header>
    <section class="h05-workspace">
      <div class="h05-board-column">
        <div class="h05-board-heading"><div><h1>家具・小物を配置</h1></div><span class="h05-board-tag" id="h05-camera-label">移動中</span></div>
        <div class="h05-room-board" id="h05-stage" aria-label="H-04の家を俯瞰した家具配置画面">
          <div class="h05-stage-caption"><span id="h05-stage-status">H-04から移動中</span><span class="h05-stage-legend"><i></i>玄関ドア</span></div>
          <div class="h05-hand-pointer" id="h05-hand-pointer" aria-hidden="true"><span></span></div>
        </div>
        <div class="h05-board-footer"><span id="h05-status">カメラが真上へ移動しています…</span></div>
      </div>
      <aside class="h05-tools">
        <section class="h05-points-card"><div><p class="h05-eyebrow">残りポイント</p><strong id="h05-points">16</strong><span> / 16 pt</span></div><div class="h05-points-meter"><i id="h05-meter"></i></div></section>
        <section class="h05-inventory"><div class="h05-section-title"><div><h2>置くものを選ぶ</h2></div><span id="h05-count">0 / 8</span></div><div class="h05-catalog" id="h05-catalog"></div></section>
        <section class="h05-hand-card"><div class="h05-hand-copy"><span class="h05-camera-mark">◎</span><div><strong>手でつかむ</strong><p id="h05-hand-status">指が触れている間だけつかみます</p></div></div><button class="h05-camera-button" id="h05-camera-button" type="button">カメラを起動</button><div class="h05-sensitivity"><label for="h05-sensitivity">操作感度 <output id="h05-sensitivity-value">70%</output></label><input id="h05-sensitivity" type="range" min="50" max="100" step="5" value="70"></div><video id="h05-video" playsinline muted></video></section>
        <div class="h05-tool-hint"><span>操作</span><p>家具を選ぶ → つかんで移動 → 離して設置。Rキーまたはボタンで90°ずつ回転し、360°まで向きを変えられます。</p><button class="h05-rotate-button" id="h05-rotate" type="button">↻　選択中の家具を90°ずつ回転</button></div>
        <button class="h05-next-button" id="h05-next" type="button"><span>配置を完了</span><span>次へ　→</span></button>
      </aside>
    </section>
    
    <div class="h05-menu-backdrop" id="h05-menu" hidden>
      <section class="h05-menu-card" role="dialog" aria-modal="true" aria-labelledby="h05-menu-title">
        <button class="h05-menu-close" id="h05-menu-close" type="button" aria-label="メニューを閉じる">×</button>
        <h2 id="h05-menu-title">カスタマイズ</h2>
        <a href="?screen=H04"><span>01</span><span>壁・床を選ぶ</span><span>↗</span></a>
        <a class="is-current" href="?screen=H05"><span>02</span><span>家具を配置</span><span>●</span></a>
        <a href="?screen=H04&category=garden"><span>03</span><span>外装・庭</span><span>↗</span></a>
        <button id="h05-menu-finish" type="button"><span>04</span><span>購入へ進む</span><span>→</span></button>
      </section>
    </div>
  </main>
`

const stage = document.querySelector<HTMLDivElement>('#h05-stage')!
const statusElement = document.querySelector<HTMLSpanElement>('#h05-status')!
const stageStatus = document.querySelector<HTMLSpanElement>('#h05-stage-status')!
const cameraLabel = document.querySelector<HTMLSpanElement>('#h05-camera-label')!
const pointsElement = document.querySelector<HTMLElement>('#h05-points')!
const meter = document.querySelector<HTMLElement>('#h05-meter')!
const countElement = document.querySelector<HTMLElement>('#h05-count')!
const catalogElement = document.querySelector<HTMLDivElement>('#h05-catalog')!
const menu = document.querySelector<HTMLDivElement>('#h05-menu')!
const video = document.querySelector<HTMLVideoElement>('#h05-video')!
const cameraButton = document.querySelector<HTMLButtonElement>('#h05-camera-button')!
const handStatus = document.querySelector<HTMLParagraphElement>('#h05-hand-status')!
const handCard = document.querySelector<HTMLElement>('.h05-hand-card')!
const handPointer = document.querySelector<HTMLDivElement>('#h05-hand-pointer')!
const sensitivitySlider = document.querySelector<HTMLInputElement>('#h05-sensitivity')!
const sensitivityValue = document.querySelector<HTMLOutputElement>('#h05-sensitivity-value')!

const pointLimit = 16
let remainingPoints = pointLimit
let nextPieceId = 1
let selectedType: FurnitureType | null = null
let selectedRotation: 0 | 1 | 2 | 3 = 0
const stockLeft = new Map(catalog.map((item) => [item.id, item.stock]))
const pieces: PlacedFurniture[] = []
let drag: { piece: PlacedFurniture; isNew: boolean; startCol: number; startRow: number; startRotation: 0 | 1 | 2 | 3 } | null = null
let lastDragClient = { x: 0, y: 0 }
let cameraStream: MediaStream | null = null
let handLandmarker: HandLandmarker | null = null
let handFrame = 0
let wasPinching = false
let smoothedHandPosition: { x: number; y: number } | null = null
let cameraSensitivity = 0.7
let lastHandTime = -1

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9bcde2)
const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 120)
const arrivalPosition = new THREE.Vector3(7, 6, 21.5)
const arrivalTarget = new THREE.Vector3(2.4, 1.3, 1.6)
const overheadPosition = new THREE.Vector3(0, 15.5, 0.05)
const overheadTarget = new THREE.Vector3(0, 0.4, 0)
camera.position.copy(arrivalPosition)
camera.lookAt(arrivalTarget)
const arrivalQuaternion = camera.quaternion.clone()
camera.position.copy(overheadPosition)
camera.up.set(0, 0, -1)
camera.lookAt(overheadTarget)
const overheadQuaternion = camera.quaternion.clone()
camera.position.copy(arrivalPosition)
camera.quaternion.copy(arrivalQuaternion)

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.12
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
stage.prepend(renderer.domElement)

const hemi = new THREE.HemisphereLight(0xe8f6ff, 0x59634c, 2.15)
scene.add(hemi)
const sun = new THREE.DirectionalLight(0xffedcf, 3)
sun.position.set(-5, 9, 7)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
sun.shadow.camera.left = -15
sun.shadow.camera.right = 15
sun.shadow.camera.top = 15
sun.shadow.camera.bottom = -15
scene.add(sun)

const outsideGround = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshStandardMaterial({ color: 0xf7f8f5, roughness: 0.96 }))
outsideGround.rotation.x = -Math.PI / 2
outsideGround.position.y = -0.035
outsideGround.receiveShadow = true
scene.add(outsideGround)
const outsideTileGrid = new THREE.GridHelper(100, 200, 0x98a4a3, 0xc0c9c7)
outsideTileGrid.position.y = -0.028
for (const material of Array.isArray(outsideTileGrid.material) ? outsideTileGrid.material : [outsideTileGrid.material]) {
  material.transparent = true
  material.opacity = 0.58
  material.depthWrite = false
}
scene.add(outsideTileGrid)

const houseModel = createHouseModel(true, selectedStyle()) // H-02 で選んだジャンルの家（庭付き）
// 時間帯（朝・昼・夕方・夜）。H-04 で選んだものを引き継ぎ、盤面の右上で切り替えられる
const baseSky = new THREE.Color(0x9bcde2)
const time = createTimeOfDay({ scene, renderer, sun, hemi, house: houseModel.house, interiorPosition: [0, 1.2, 0], lantern: houseModel.gardenLantern, grids: [outsideTileGrid] })
mountTimeControl(stage, time)
const house = houseModel.house
const room = houseModel.room
houseModel.furniture.visible = false
const designSeason = applyDesign(houseModel) // H-04 で選んだ壁・床・庭をそのまま使う
baseSky.setHex(designSeason.sky)
scene.add(house)
house.traverse((object) => {
  if (!(object instanceof THREE.Mesh)) return
  const materials = Array.isArray(object.material) ? object.material : [object.material]
  const transparent = materials.some((material) => material.transparent)
  object.castShadow = !transparent && object !== houseModel.seasons.grassBlades
  object.receiveShadow = !transparent && object !== houseModel.seasons.grassBlades
})

// Give the H-04 transition a familiar tree silhouette at the far side of the yard.
const tree = new THREE.Group()
tree.position.set(6.25, 0, -2.8)
house.add(tree)
const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x70503a, roughness: 0.95 })
const canopyMaterial = new THREE.MeshStandardMaterial({ color: 0x609b50, roughness: 0.9 })
const blossomMaterial = new THREE.MeshStandardMaterial({ color: 0xf3a9c1, roughness: 0.82 })
const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 2.55, 10), trunkMaterial)
trunk.position.y = 1.275
trunk.castShadow = true
tree.add(trunk)
for (const [x, y, z, size] of [
  [-0.62, 2.48, 0, 0.82], [0.48, 2.55, -0.1, 0.86], [0, 3.05, 0.12, 0.98],
  [-0.38, 3.58, -0.05, 0.77], [0.48, 3.62, 0.06, 0.76], [0.06, 4.05, 0.02, 0.66],
] as const) {
  const foliage = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), canopyMaterial)
  foliage.position.set(x, y, z)
  foliage.scale.set(size, size * 0.84, size)
  foliage.castShadow = true
  tree.add(foliage)
}
for (let i = 0; i < 38; i++) {
  const angle = i * 2.399
  const radius = 0.3 + (i % 7) * 0.085
  const blossom = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 6), blossomMaterial)
  blossom.position.set(Math.cos(angle) * radius, 2.35 + (i % 6) * 0.29, Math.sin(angle) * radius)
  blossom.scale.set(1, 0.78, 0.72)
  tree.add(blossom)
}

const gridSize = 1.62
const cells = 8
const cellSize = gridSize / cells
const gridFloorY = 0.224
const roomGrid = new THREE.GridHelper(gridSize, cells, 0x647976, 0x94a5a2)
roomGrid.position.y = gridFloorY
for (const material of Array.isArray(roomGrid.material) ? roomGrid.material : [roomGrid.material]) {
  material.transparent = true
  material.opacity = 0.72
  material.depthWrite = false
}
room.add(roomGrid)

// Mark the entrance at the east edge of the room grid without changing the walls.
const entranceMarker = new THREE.Mesh(
  new THREE.BoxGeometry(0.075, 0.018, 0.24),
  new THREE.MeshBasicMaterial({ color: 0x27b8ad, transparent: true, opacity: 0.9, depthWrite: false }),
)
entranceMarker.position.set(gridSize / 2 - 0.034, gridFloorY + 0.016, 0.42)
entranceMarker.renderOrder = 3
room.add(entranceMarker)
const entranceKnob = new THREE.Mesh(
  new THREE.SphereGeometry(0.018, 10, 8),
  new THREE.MeshBasicMaterial({ color: 0xf2d18a, depthWrite: false }),
)
entranceKnob.position.set(gridSize / 2 - 0.027, gridFloorY + 0.03, 0.37)
entranceKnob.renderOrder = 4
room.add(entranceKnob)

const placementPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(gridSize, gridSize),
  new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
)
placementPlane.rotation.x = -Math.PI / 2
placementPlane.position.y = gridFloorY + 0.003
room.add(placementPlane)

const cursor = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x218f84, depthTest: false }))
cursor.visible = false
cursor.renderOrder = 10
room.add(cursor)
const pointer = new THREE.Vector2()
const raycaster = new THREE.Raycaster()
const localHit = new THREE.Vector3()
const heldMaterials = {
  wood: new THREE.MeshStandardMaterial({ color: 0xa57c5d, roughness: 0.78 }),
  paleWood: new THREE.MeshStandardMaterial({ color: 0xc2a17b, roughness: 0.78 }),
  fabric: new THREE.MeshStandardMaterial({ color: 0xd9e0d7, roughness: 0.96 }),
  blanket: new THREE.MeshStandardMaterial({ color: 0x78aaa5, roughness: 0.9 }),
  teal: new THREE.MeshStandardMaterial({ color: 0x72a6a1, roughness: 0.86 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x668950, roughness: 0.92 }),
  pot: new THREE.MeshStandardMaterial({ color: 0xb97959, roughness: 0.92 }),
}

let introStarted = performance.now()
let cameraReady = false

function setMesh(group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, position: [number, number, number]) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(...position)
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
}

function buildFurniture(type: FurnitureType) {
  const group = new THREE.Group()
  group.userData.furnitureType = type.id
  const width = type.width * cellSize * 0.88
  const depth = type.depth * cellSize * 0.88
  if (type.id === 'bed') {
    setMesh(group, new THREE.BoxGeometry(width, 0.12, depth), heldMaterials.wood, [0, 0.07, 0])
    setMesh(group, new THREE.BoxGeometry(width * 0.94, 0.1, depth * 0.9), heldMaterials.fabric, [0, 0.17, 0])
    setMesh(group, new THREE.BoxGeometry(width * 0.9, 0.045, depth * 0.42), heldMaterials.blanket, [0, 0.23, depth * 0.22])
    for (const x of [-width * 0.29, width * 0.29]) setMesh(group, new THREE.BoxGeometry(width * 0.24, 0.035, depth * 0.15), heldMaterials.fabric, [x, 0.24, -depth * 0.34])
  } else if (type.id === 'desk') {
    setMesh(group, new THREE.BoxGeometry(width, 0.065, depth), heldMaterials.paleWood, [0, 0.55, 0])
    for (const x of [-width * 0.4, width * 0.4]) for (const z of [-depth * 0.34, depth * 0.34]) setMesh(group, new THREE.BoxGeometry(0.035, 0.52, 0.035), heldMaterials.wood, [x, 0.27, z])
  } else if (type.id === 'shelf') {
    setMesh(group, new THREE.BoxGeometry(width, 0.55, depth), heldMaterials.wood, [0, 0.3, 0])
    for (const y of [0.13, 0.31, 0.49]) setMesh(group, new THREE.BoxGeometry(width * 0.86, 0.025, depth * 0.78), heldMaterials.paleWood, [0, y, 0])
  } else if (type.id === 'chair') {
    setMesh(group, new THREE.BoxGeometry(width * 0.78, 0.08, depth * 0.78), heldMaterials.teal, [0, 0.34, 0.025])
    setMesh(group, new THREE.BoxGeometry(width * 0.78, 0.37, 0.045), heldMaterials.wood, [0, 0.54, -depth * 0.34])
    for (const x of [-width * 0.3, width * 0.3]) for (const z of [-depth * 0.3, depth * 0.3]) setMesh(group, new THREE.BoxGeometry(0.025, 0.32, 0.025), heldMaterials.wood, [x, 0.16, z])
  } else if (type.id === 'rug') {
    setMesh(group, new THREE.BoxGeometry(width, 0.025, depth), heldMaterials.blanket, [0, 0.025, 0])
  } else {
    setMesh(group, new THREE.CylinderGeometry(0.07, 0.09, 0.16, 10), heldMaterials.pot, [0, 0.09, 0])
    setMesh(group, new THREE.SphereGeometry(0.15, 10, 8), heldMaterials.leaf, [0, 0.31, 0])
    for (const [x, z] of [[-0.1, 0.04], [0.08, -0.08], [0.05, 0.1]]) setMesh(group, new THREE.SphereGeometry(0.085, 8, 6), heldMaterials.leaf, [x, 0.38, z])
  }
  return group
}

function pieceSize(piece: Pick<PlacedFurniture, 'type' | 'rotation'>) {
  return piece.rotation % 2 === 0
    ? { width: piece.type.width, depth: piece.type.depth }
    : { width: piece.type.depth, depth: piece.type.width }
}

function groupPosition(col: number, row: number, piece: Pick<PlacedFurniture, 'type' | 'rotation'>) {
  const size = pieceSize(piece)
  return {
    x: -gridSize / 2 + (col + size.width / 2) * cellSize,
    z: -gridSize / 2 + (row + size.depth / 2) * cellSize,
  }
}

function setPieceGridPosition(piece: PlacedFurniture) {
  const center = groupPosition(piece.col, piece.row, piece)
  piece.object.position.set(center.x, gridFloorY, center.z)
}

function renderCatalog() {
  catalogElement.innerHTML = catalog.map((item) => {
    const stock = stockLeft.get(item.id) ?? 0
    const unavailable = stock <= 0 || item.cost > remainingPoints
    return `<button class="h05-item ${selectedType?.id === item.id ? 'is-selected' : ''}" type="button" data-type="${item.id}" ${unavailable ? 'disabled' : ''}>
      <span class="h05-item-figure" style="--item-color:#${item.color.toString(16).padStart(6, '0')}"><i>${item.glyph}</i></span>
      <span class="h05-item-info"><strong>${item.name}</strong><small>${item.note} ・ ${item.cost} pt</small></span>
      <span class="h05-item-stock">×${stock}</span>
    </button>`
  }).join('')
}

function renderPoints() {
  pointsElement.textContent = String(remainingPoints)
  meter.style.width = `${(remainingPoints / pointLimit) * 100}%`
  countElement.textContent = `${pieces.filter((piece) => piece.placed).length} / 8`
  renderCatalog()
}

function cellAt(clientX: number, clientY: number) {
  const rect = renderer.domElement.getBoundingClientRect()
  if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null
  pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
  raycaster.setFromCamera(pointer, camera)
  const hits = raycaster.intersectObject(placementPlane, false)
  if (!hits.length) return null
  room.worldToLocal(localHit.copy(hits[0].point))
  const col = Math.floor((localHit.x + gridSize / 2) / cellSize)
  const row = Math.floor((localHit.z + gridSize / 2) / cellSize)
  if (col < 0 || col > 7 || row < 0 || row > 7) return null
  return { col, row }
}

function hoveredPiece(clientX: number, clientY: number) {
  const rect = renderer.domElement.getBoundingClientRect()
  pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
  raycaster.setFromCamera(pointer, camera)
  const hits = raycaster.intersectObjects(pieces.map((piece) => piece.object), true)
  if (!hits.length) return undefined
  const root = hits[0].object
  let node: THREE.Object3D | null = root
  while (node && !Number.isInteger(node.userData.pieceId)) node = node.parent
  const id = node?.userData.pieceId as number | undefined
  return pieces.find((piece) => piece.id === id && piece.placed)
}

function fits(piece: PlacedFurniture, col: number, row: number) {
  const size = pieceSize(piece)
  if (col < 0 || row < 0 || col + size.width > cells || row + size.depth > cells) return false
  return !pieces.some((other) => {
    if (other.id === piece.id || !other.placed) return false
    const otherSize = pieceSize(other)
    return col < other.col + otherSize.width && col + size.width > other.col
      && row < other.row + otherSize.depth && row + size.depth > other.row
  })
}

function showCellCursor(piece: PlacedFurniture, valid: boolean) {
  const size = pieceSize(piece)
  const center = groupPosition(piece.col, piece.row, piece)
  const left = center.x - size.width * cellSize / 2
  const right = center.x + size.width * cellSize / 2
  const back = center.z - size.depth * cellSize / 2
  const front = center.z + size.depth * cellSize / 2
  cursor.geometry.dispose()
  cursor.geometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(left, gridFloorY + 0.018, back), new THREE.Vector3(right, gridFloorY + 0.018, back),
    new THREE.Vector3(right, gridFloorY + 0.018, front), new THREE.Vector3(left, gridFloorY + 0.018, front),
  ])
  ;(cursor.material as THREE.LineBasicMaterial).color.setHex(valid ? 0x218f84 : 0xd95860)
  cursor.visible = true
}

function moveDrag(clientX: number, clientY: number) {
  if (!drag) return
  lastDragClient = { x: clientX, y: clientY }
  const cell = cellAt(clientX, clientY)
  if (!cell) { cursor.visible = false; return }
  const size = pieceSize(drag.piece)
  drag.piece.col = Math.min(cell.col, cells - size.width)
  drag.piece.row = Math.min(cell.row, cells - size.depth)
  setPieceGridPosition(drag.piece)
  const valid = fits(drag.piece, drag.piece.col, drag.piece.row)
  showCellCursor(drag.piece, valid)
}

function beginDrag(clientX: number, clientY: number, existingPiece?: PlacedFurniture) {
  if (!cameraReady) { statusElement.textContent = 'カメラが真上に着くまでお待ちください'; return false }
  const cell = cellAt(clientX, clientY)
  if (!cell) return false
  let piece = existingPiece
  let isNew = false
  if (!piece && selectedType) {
    const stock = stockLeft.get(selectedType.id) ?? 0
    if (!stock || selectedType.cost > remainingPoints) { statusElement.textContent = 'ポイントか在庫が足りません'; return false }
    const object = buildFurniture(selectedType)
    const id = nextPieceId++
    object.userData.pieceId = id
    object.traverse((child) => { child.userData.pieceId = id })
    room.add(object)
    piece = { id, type: selectedType, col: cell.col, row: cell.row, rotation: selectedRotation, object, placed: false }
    object.rotation.y = -piece.rotation * Math.PI / 2
    pieces.push(piece)
    isNew = true
  }
  if (!piece) return false
  drag = { piece, isNew, startCol: piece.col, startRow: piece.row, startRotation: piece.rotation }
  lastDragClient = { x: clientX, y: clientY }
  moveDrag(clientX, clientY)
  statusElement.textContent = 'マスに合わせて移動し、離して設置'
  return true
}

function finishDrag(clientX = lastDragClient.x, clientY = lastDragClient.y) {
  if (!drag) return
  const active = drag
  const cell = cellAt(clientX, clientY)
  const valid = !!cell && fits(active.piece, active.piece.col, active.piece.row)
  if (valid) {
    active.piece.placed = true
    if (active.isNew) {
      remainingPoints -= active.piece.type.cost
      stockLeft.set(active.piece.type.id, (stockLeft.get(active.piece.type.id) ?? 1) - 1)
      selectedType = null
      selectedRotation = 0
    }
    statusElement.textContent = `${active.piece.type.name}を設置しました`
  } else if (active.isNew) {
    room.remove(active.piece.object)
    pieces.splice(pieces.indexOf(active.piece), 1)
    statusElement.textContent = '置けない場所です。空いているマスを選んでください'
  } else {
    active.piece.col = active.startCol
    active.piece.row = active.startRow
    active.piece.rotation = active.startRotation
    active.piece.object.rotation.y = -active.startRotation * Math.PI / 2
    setPieceGridPosition(active.piece)
    statusElement.textContent = '重ならないマスへ移動してください'
  }
  drag = null
  cursor.visible = false
  renderPoints()
}

function rotateSelectedFurniture() {
  if (drag) {
    const piece = drag.piece
    const previousRotation = piece.rotation
    const previousCol = piece.col
    const previousRow = piece.row
    piece.rotation = ((piece.rotation + 1) % 4) as PlacedFurniture['rotation']
    piece.object.rotation.y = -piece.rotation * Math.PI / 2
    const size = pieceSize(piece)
    piece.col = Math.min(piece.col, cells - size.width)
    piece.row = Math.min(piece.row, cells - size.depth)
    if (!fits(piece, piece.col, piece.row)) {
      piece.rotation = previousRotation
      piece.col = previousCol
      piece.row = previousRow
      piece.object.rotation.y = -piece.rotation * Math.PI / 2
      statusElement.textContent = '回転後の家具が隣の家具と重なります'
      return
    }
    setPieceGridPosition(piece)
    showCellCursor(piece, true)
    const angle = piece.rotation === 0 ? 360 : piece.rotation * 90
    statusElement.textContent = `${piece.type.name}を${angle}°に回転しました`
    return
  }
  if (selectedType) {
    selectedRotation = ((selectedRotation + 1) % 4) as PlacedFurniture['rotation']
    statusElement.textContent = `${selectedType.name}の配置向きを${selectedRotation * 90}°にしました`
    return
  }
  statusElement.textContent = '家具を選ぶか、配置中の家具をつかんでください'
}

catalogElement.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('.h05-item')
  const item = catalog.find((candidate) => candidate.id === button?.dataset.type)
  if (!item || button?.disabled) return
  selectedType = item
  selectedRotation = 0
  statusElement.textContent = `${item.name}を選択中。部屋のグリッドをつかんで配置`
  renderCatalog()
})

renderer.domElement.addEventListener('pointerdown', (event) => {
  const existing = hoveredPiece(event.clientX, event.clientY)
  if (!beginDrag(event.clientX, event.clientY, existing)) return
  event.preventDefault()
  renderer.domElement.setPointerCapture(event.pointerId)
})
renderer.domElement.addEventListener('pointermove', (event) => moveDrag(event.clientX, event.clientY))
renderer.domElement.addEventListener('pointerup', (event) => finishDrag(event.clientX, event.clientY))
renderer.domElement.addEventListener('pointercancel', () => {
  if (!drag) return
  const active = drag
  if (active.isNew) {
    room.remove(active.piece.object)
    pieces.splice(pieces.indexOf(active.piece), 1)
  } else {
    active.piece.col = active.startCol
    active.piece.row = active.startRow
    active.piece.rotation = active.startRotation
    active.piece.object.rotation.y = -active.startRotation * Math.PI / 2
    setPieceGridPosition(active.piece)
  }
  drag = null
  cursor.visible = false
})
renderer.domElement.addEventListener('dblclick', (event) => {
  const piece = hoveredPiece(event.clientX, event.clientY)
  if (!piece) return
  room.remove(piece.object)
  pieces.splice(pieces.indexOf(piece), 1)
  remainingPoints += piece.type.cost
  stockLeft.set(piece.type.id, (stockLeft.get(piece.type.id) ?? 0) + 1)
  statusElement.textContent = `${piece.type.name}を戻しました`
  renderPoints()
})

function resize() {
  const { width, height } = stage.getBoundingClientRect()
  if (!width || !height) return
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  renderer.setSize(width, height, false)
}
new ResizeObserver(resize).observe(stage)
resize()

function openMenu(open: boolean) {
  menu.hidden = !open
  document.querySelector<HTMLButtonElement>('#h05-menu-open')!.setAttribute('aria-expanded', String(open))
}
document.querySelector('#h05-menu-open')!.addEventListener('click', () => openMenu(Boolean(menu.hidden)))
document.querySelector('#h05-menu-close')!.addEventListener('click', () => openMenu(false))
menu.addEventListener('click', (event) => { if (event.target === menu) openMenu(false) })
document.querySelector('#h05-menu-finish')!.addEventListener('click', () => {
  openMenu(false)
  void finishPlacement()
})
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') openMenu(false)
  if (event.key.toLowerCase() === 'r' && menu.hidden) {
    event.preventDefault()
    rotateSelectedFurniture()
  }
})
document.querySelector<HTMLButtonElement>('#h05-rotate')!.addEventListener('click', rotateSelectedFurniture)
document.querySelector('#h05-next')!.addEventListener('click', () => {
  void finishPlacement()
})

async function startHandCamera() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('カメラを利用できません')
  cameraStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: 640, height: 480 } })
  video.srcObject = cameraStream
  await video.play()
  handCard.classList.add('is-camera-on')
  const version = '1.2.3'
  const cdn = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${version}`
  const api = await import(/* @vite-ignore */ `${cdn}/vision_bundle.mjs`) as {
    FilesetResolver: { forVisionTasks: (path: string) => Promise<unknown> }
    HandLandmarker: { createFromOptions: (vision: unknown, options: Record<string, unknown>) => Promise<HandLandmarker> }
  }
  const vision = await api.FilesetResolver.forVisionTasks(`${cdn}/wasm`)
  const baseOptions = { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', delegate: 'GPU' }
  const options = { baseOptions, runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: 0.6 }
  try { handLandmarker = await api.HandLandmarker.createFromOptions(vision, options) }
  catch { handLandmarker = await api.HandLandmarker.createFromOptions(vision, { ...options, baseOptions: { ...baseOptions, delegate: 'CPU' } }) }
  cameraButton.textContent = 'カメラを停止'
  handStatus.textContent = '指が触れている間つかみ、離すと設置'
  handFrame = requestAnimationFrame(detectHand)
}

function stopHandCamera() {
  cancelAnimationFrame(handFrame)
  cameraStream?.getTracks().forEach((track) => track.stop())
  cameraStream = null
  video.srcObject = null
  handLandmarker?.close()
  handLandmarker = null
  handCard.classList.remove('is-camera-on')
  handPointer.classList.remove('is-visible', 'is-pinching')
  wasPinching = false
  smoothedHandPosition = null
  handStatus.textContent = 'カメラでピンチ操作'
  cameraButton.textContent = 'カメラを起動'
  if (drag) finishDrag()
}

function detectHand(timestamp: number) {
  if (!handLandmarker || !video.srcObject) return
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime !== lastHandTime) {
    lastHandTime = video.currentTime
    const landmarks = handLandmarker.detectForVideo(video, timestamp).landmarks[0]
    if (landmarks) {
      const tip = landmarks[8]
      const thumb = landmarks[4]
      const distance = Math.hypot(tip.x - thumb.x, tip.y - thumb.y)
      const rect = renderer.domElement.getBoundingClientRect()
      const centeredX = (1 - tip.x - 0.5) * cameraSensitivity + 0.5
      const centeredY = (tip.y - 0.5) * cameraSensitivity + 0.5
      const targetX = rect.left + centeredX * rect.width
      const targetY = rect.top + centeredY * rect.height
      if (!smoothedHandPosition) smoothedHandPosition = { x: targetX, y: targetY }
      else {
        smoothedHandPosition.x += (targetX - smoothedHandPosition.x) * 0.32
        smoothedHandPosition.y += (targetY - smoothedHandPosition.y) * 0.32
      }
      const x = smoothedHandPosition.x
      const y = smoothedHandPosition.y
      // A near-touch is a hold; any separation immediately releases the furniture.
      const pinching = distance <= 0.035
      handPointer.style.left = `${(x - rect.left) / rect.width * 100}%`
      handPointer.style.top = `${(y - rect.top) / rect.height * 100}%`
      handPointer.classList.add('is-visible')
      handPointer.classList.toggle('is-pinching', pinching)
      if (pinching && !wasPinching) {
        const piece = hoveredPiece(x, y)
        const started = beginDrag(x, y, piece)
        wasPinching = started
        if (!started) statusElement.textContent = selectedType
          ? '手先を8×8マスの上に合わせて、つまんでください'
          : '先に家具を選んでください'
      } else if (pinching && wasPinching) moveDrag(x, y)
      else if (!pinching && wasPinching) {
        finishDrag(x, y)
        wasPinching = false
      }
    } else {
      handPointer.classList.remove('is-visible', 'is-pinching')
      if (wasPinching) finishDrag()
      wasPinching = false
      smoothedHandPosition = null
    }
  }
  handFrame = requestAnimationFrame(detectHand)
}

cameraButton.addEventListener('click', async () => {
  if (cameraStream) { stopHandCamera(); return }
  cameraButton.disabled = true
  handStatus.textContent = 'カメラを準備しています…'
  try { await startHandCamera() }
  catch (error) {
    stopHandCamera()
    handStatus.textContent = error instanceof DOMException && error.name === 'NotAllowedError' ? 'カメラの許可が必要です' : 'カメラを起動できませんでした'
  } finally { cameraButton.disabled = false }
})

sensitivitySlider.addEventListener('input', () => {
  cameraSensitivity = Number(sensitivitySlider.value) / 100
  sensitivityValue.value = `${sensitivitySlider.value}%`
  sensitivityValue.textContent = `${sensitivitySlider.value}%`
})

function animate(now: number) {
  requestAnimationFrame(animate)
  const elapsed = now - introStarted
  const progress = Math.min(elapsed / 1900, 1)
  const eased = progress * progress * (3 - 2 * progress)
  camera.position.lerpVectors(arrivalPosition, overheadPosition, eased)
  camera.quaternion.slerpQuaternions(arrivalQuaternion, overheadQuaternion, eased)
  if (progress >= 1 && !cameraReady) {
    cameraReady = true
    cameraLabel.textContent = '真上から'
    stageStatus.textContent = '真上から家具を配置'
    statusElement.textContent = '家具を選び、真上から8 × 8マスに配置'
    handStatus.textContent = '指が触れている間つかみ、離すと設置'
  }
  time.update()
  ;(scene.background as THREE.Color).copy(time.sky(baseSky))
  renderer.render(scene, camera)
}

camera.position.copy(arrivalPosition)
camera.quaternion.copy(arrivalQuaternion)
requestAnimationFrame(animate)
renderCatalog()
renderPoints()
// 遷移図：30 秒操作がなければ H-01 へ（メニューを開いているときも同じ）
startIdleReturn(createIdleNotice())
