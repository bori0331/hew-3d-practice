import './h04.css'
import * as THREE from 'three'
import { createHouseModel } from './houseModel'
import { selectedStyle } from './genre'
import { createTimeOfDay, mountTimeControl } from './timeOfDay'
import { saveDesign } from './design'
import { disposeScene, type FlowApi, type Mounted } from './flow'

export function mount(app: HTMLElement, flow: FlowApi): Mounted {
  document.title = 'HOLO HOUSE | 壁と床 H-04'
  const listeners = new AbortController()
  let alive = true
  let animationFrameId = 0

  type SurfaceOption = { name: string; color: number; roughness: number; insideColor?: number; woodGrain?: boolean }
  const wallOptions: SurfaceOption[] = [
    { name: 'H-01 チャコール', color: 0x454b52, insideColor: 0xf5f4f0, roughness: 0.84 },
    { name: 'ウォームホワイト', color: 0xe2dace, insideColor: 0xf7f4ef, roughness: 0.88 },
    { name: 'セージ', color: 0x81968c, insideColor: 0xe2e8df, roughness: 0.9 },
    { name: 'オーク', color: 0x876344, insideColor: 0xc39a70, roughness: 0.78 },
  ]
  const floorOptions: SurfaceOption[] = [
    { name: 'バーチ', color: 0xffffff, roughness: 0.9, woodGrain: true },
    { name: 'ハニーオーク', color: 0xc49a6c, roughness: 0.82, woodGrain: true },
    { name: 'ライトタイル', color: 0xe0ded5, roughness: 0.42 },
    { name: 'ストーン', color: 0x969b98, roughness: 0.72 },
  ]
  const gardenOptions = [
    { name: '春', sky: 0x9bcde2, ground: 0xeaf4f8, grass: 0x8cb66f, flower: 0xe58d9b, leaf: 0x5d914d, treeLeaf: 0x609b50, stem: 0x477646, soil: 0x594535 },
    { name: '夏', sky: 0x73bfe8, ground: 0xeaf4f8, grass: 0x5b9a48, flower: 0xf0cf64, leaf: 0x367344, treeLeaf: 0x347840, stem: 0x326b3d, soil: 0x51402d },
    { name: '秋', sky: 0xe5b38d, ground: 0xe6e0d2, grass: 0x9a884e, flower: 0xd87c45, leaf: 0x9b6038, treeLeaf: 0xb9562b, stem: 0x735039, soil: 0x60412d },
    { name: '冬', sky: 0xb9cad7, ground: 0xe3eaed, grass: 0xc5d2d0, flower: 0xd8e3e4, leaf: 0x82979a, treeLeaf: 0x9eacac, stem: 0x788c8b, soil: 0x756e62 },
  ]

  app.innerHTML = `
    <main class="h04-screen">
      <header class="h04-header">
        <span class="h04-logo">HOLO HOUSE</span>
        <span class="h04-code">H-04&nbsp; / &nbsp;INTERIOR DESIGN</span>
      </header>
      <section class="h04-stage" id="h04-stage" aria-label="家と風景の3D表示">
        <h1 class="h04-stage-title" id="h04-title">壁と床を選ぶ</h1>
        <aside class="h04-slide-panel" aria-label="壁、床、庭のスライド選択">
          <p class="h04-slide-heading"><span id="h04-category-title">INTERIOR</span><span id="h04-count">01 / 04</span></p>
          <div class="h04-category-tabs" role="tablist" aria-label="選ぶ場所">
            <button class="h04-category" type="button" role="tab" data-category="wall" aria-selected="true">壁</button>
            <button class="h04-category" type="button" role="tab" data-category="floor" aria-selected="false">床</button>
            <button class="h04-category" type="button" role="tab" data-category="garden" aria-selected="false">庭</button>
          </div>
          <div class="h04-options" id="h04-options"></div>
          <p class="h04-slide-hint">← → 選択　・　↑ ↓ 項目</p>
        </aside>
      </section>
      <footer class="h04-bottom">
        <p class="h04-caption">壁・床・庭を選んで、家をコーディネート。</p>
        <nav class="h04-controls" aria-label="素材を切り替え">
          <button class="h04-nav" id="h04-prev" type="button">戻る</button>
          <button class="h04-nav" id="h04-next" type="button">次へ</button>
        </nav>
      </footer>
    </main>
  `

  const stage = document.querySelector<HTMLDivElement>('#h04-stage')!
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x9bcde2)
  scene.fog = null
  const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 120)
  camera.position.set(7, 6, 21.5)
  camera.lookAt(2.4, 1.3, 1.6)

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
  sun.shadow.camera.left = -9
  sun.shadow.camera.right = 9
  sun.shadow.camera.top = 9
  sun.shadow.camera.bottom = -9
  scene.add(sun)

  const groundMaterial = new THREE.MeshStandardMaterial({ color: gardenOptions[0].ground, roughness: 1 })
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), groundMaterial)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.03
  ground.receiveShadow = true
  scene.add(ground)

  const tileGrid = new THREE.GridHelper(80, 160, 0x9ca7aa, 0xb8c1c4)
  tileGrid.position.y = -0.024
  for (const material of Array.isArray(tileGrid.material) ? tileGrid.material : [tileGrid.material]) {
    material.transparent = true
    material.opacity = 0.52
    material.depthWrite = false
  }
  scene.add(tileGrid)

  const houseStyle = selectedStyle() // H-02 で選んだジャンルの家（庭付き）
  const houseModel = createHouseModel(true, houseStyle)
  const house = houseModel.house
  // 時間帯（朝・昼・夕方・夜）。右上のボタンで切り替え、H-05 にも引き継ぐ
  const time = createTimeOfDay({ scene, renderer, sun, hemi, house, interiorPosition: [0, 1.2, 0], lantern: houseModel.gardenLantern, grids: [tileGrid] })
  mountTimeControl(stage, time)
  scene.add(house)

  const plasterCanvas = document.createElement('canvas')
  plasterCanvas.width = 512
  plasterCanvas.height = 512
  const plasterContext = plasterCanvas.getContext('2d')!
  plasterContext.fillStyle = '#eeeeea'
  plasterContext.fillRect(0, 0, 512, 512)
  let plasterSeed = 86421
  const nextPlasterNoise = () => { plasterSeed = (plasterSeed * 16807) % 2147483647; return (plasterSeed - 1) / 2147483646 }
  for (let i = 0; i < 12500; i++) {
    const shade = Math.floor(112 + nextPlasterNoise() * 124)
    plasterContext.fillStyle = `rgba(${shade}, ${shade}, ${shade - 2}, ${0.035 + nextPlasterNoise() * 0.12})`
    const size = 0.5 + nextPlasterNoise() * 2.2
    plasterContext.fillRect(nextPlasterNoise() * 512, nextPlasterNoise() * 512, size, size)
  }
  const plasterTexture = new THREE.CanvasTexture(plasterCanvas)
  plasterTexture.colorSpace = THREE.SRGBColorSpace
  plasterTexture.wrapS = THREE.RepeatWrapping
  plasterTexture.wrapT = THREE.RepeatWrapping
  plasterTexture.repeat.set(2, 2)
  const plasterBump = new THREE.CanvasTexture(plasterCanvas)
  plasterBump.wrapS = THREE.RepeatWrapping
  plasterBump.wrapT = THREE.RepeatWrapping
  plasterBump.repeat.set(2, 2)
  // 漆喰の模様は部屋の内側の壁だけ（外壁はジャンルの仕上げのまま）
  for (const material of houseModel.wallMaterials.slice(1)) {
    material.map = plasterTexture
    material.bumpMap = plasterBump
    material.bumpScale = 0.012
    material.roughness = Math.max(material.roughness, 0.86)
    material.needsUpdate = true
  }
  house.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const materials = Array.isArray(object.material) ? object.material : [object.material]
    const isTransparent = materials.some((material) => material.transparent)
    object.castShadow = object !== houseModel.seasons.grassBlades && !isTransparent
    object.receiveShadow = object !== houseModel.seasons.grassBlades && !isTransparent
  })

  const tree = new THREE.Group()
  tree.position.set(6.25, 0, -2.8)
  house.add(tree)
  const treeTrunkMaterial = new THREE.MeshStandardMaterial({ color: 0x70503a, roughness: 0.95 })
  const treeLeafMaterial = new THREE.MeshStandardMaterial({ color: gardenOptions[0].treeLeaf, roughness: 0.9 })
  const blossomMaterial = new THREE.MeshStandardMaterial({ color: 0xf3a9c1, roughness: 0.82 })
  const snowMaterial = new THREE.MeshStandardMaterial({ color: 0xf5fbff, roughness: 0.95 })
  const addTreeBranch = (start: THREE.Vector3, end: THREE.Vector3, radius: number) => {
    const direction = new THREE.Vector3().subVectors(end, start)
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius, direction.length(), 8), treeTrunkMaterial)
    branch.position.copy(start).add(end).multiplyScalar(0.5)
    branch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())
    branch.castShadow = true
    tree.add(branch)
  }
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 2.55, 10), treeTrunkMaterial)
  trunk.position.y = 1.275
  trunk.castShadow = true
  tree.add(trunk)
  const canopyPoints = [
    [-0.62, 2.48, 0, 0.82], [0.48, 2.55, -0.1, 0.86], [0, 3.05, 0.12, 0.98],
    [-0.38, 3.58, -0.05, 0.77], [0.48, 3.62, 0.06, 0.76], [0.06, 4.05, 0.02, 0.66],
  ] as const
  for (const [x, y, z] of [[-0.72, 2.15, 0], [0.72, 2.2, 0.02], [-0.44, 2.75, 0.04], [0.55, 2.78, -0.04]]) {
    addTreeBranch(new THREE.Vector3(0, 1.7, 0), new THREE.Vector3(x, y, z), 0.075)
  }
  const treeCanopy = new THREE.Group()
  tree.add(treeCanopy)
  const canopyGeometry = new THREE.SphereGeometry(1, 14, 10)
  for (const [x, y, z, scale] of canopyPoints) {
    const leaf = new THREE.Mesh(canopyGeometry, treeLeafMaterial)
    leaf.position.set(x, y, z)
    leaf.scale.set(scale, scale * 0.84, scale)
    leaf.castShadow = true
    treeCanopy.add(leaf)
  }
  const springBlossoms = new THREE.Group()
  tree.add(springBlossoms)
  for (let i = 0; i < 38; i++) {
    const angle = i * 2.399
    const radius = 0.3 + (i % 7) * 0.085
    const blossom = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 6), blossomMaterial)
    blossom.position.set(Math.cos(angle) * radius, 2.35 + (i % 6) * 0.29, Math.sin(angle) * radius)
    blossom.scale.set(1, 0.78, 0.72)
    springBlossoms.add(blossom)
  }
  const snowyCanopy = new THREE.Group()
  tree.add(snowyCanopy)
  for (const [x, y, z, scale] of canopyPoints) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), snowMaterial)
    cap.position.set(x, y + 0.12, z)
    cap.scale.set(scale * 0.96, scale * 0.64, scale * 0.96)
    cap.castShadow = true
    snowyCanopy.add(cap)
  }
  springBlossoms.visible = true
  snowyCanopy.visible = false

  const autumnLeaves = new THREE.Group()
  house.add(autumnLeaves)
  const fallenLeafMaterials = [0xc65b32, 0xd48b39, 0x9d4832, 0xd4ad49].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 1 }))
  const leafGeometry = new THREE.SphereGeometry(1, 6, 4)
  let leafSeed = 5137
  const nextLeafRandom = () => { leafSeed = (leafSeed * 16807) % 2147483647; return (leafSeed - 1) / 2147483646 }
  for (let i = 0; i < 100; i++) {
    const leaf = new THREE.Mesh(leafGeometry, fallenLeafMaterials[i % fallenLeafMaterials.length])
    const onLawn = i < 46
    leaf.position.set(onLawn ? 2.9 + nextLeafRandom() * 2.45 : -2.4 + nextLeafRandom() * 7.2, onLawn ? 0.035 : 0.018, onLawn ? -1.9 + nextLeafRandom() * 3.8 : 2.9 + nextLeafRandom() * 1.1)
    leaf.scale.set(0.075 + nextLeafRandom() * 0.06, 0.012, 0.035 + nextLeafRandom() * 0.035)
    leaf.rotation.y = nextLeafRandom() * Math.PI
    autumnLeaves.add(leaf)
  }
  autumnLeaves.visible = false

  const winterSnow = new THREE.Group()
  house.add(winterSnow)
  const snowMoundGeometry = new THREE.SphereGeometry(1, 12, 8)
  for (const [x, z, scale] of [
    [3.15, -1.55, 0.58], [4.15, -1.45, 0.67], [5.05, -1.6, 0.57], [3.55, -0.35, 0.58], [4.65, 0.1, 0.72], [3.25, 1.25, 0.64], [5.05, 1.15, 0.6],
    [-2.25, 3.35, 0.55], [-0.7, 3.7, 0.7], [0.9, 3.45, 0.62], [2.5, 3.8, 0.68], [4.6, 3.45, 0.55],
  ] as const) {
    const mound = new THREE.Mesh(snowMoundGeometry, snowMaterial)
    mound.position.set(x, 0.04, z)
    mound.scale.set(scale, 0.065 + scale * 0.04, scale * 0.72)
    winterSnow.add(mound)
  }
  winterSnow.visible = false

  let selectedCategory: 'wall' | 'floor' | 'garden' = 'wall'
  const selectedIndex = { wall: 0, floor: 0, garden: 0 }
  const title = document.querySelector<HTMLHeadingElement>('#h04-title')!
  const count = document.querySelector<HTMLSpanElement>('#h04-count')!
  const categoryTitle = document.querySelector<HTMLSpanElement>('#h04-category-title')!
  const options = document.querySelector<HTMLDivElement>('#h04-options')!
  const categoryButtons = document.querySelectorAll<HTMLButtonElement>('.h04-category')
  let activeWallGroup = houseModel.wallSlideGroup
  let activeFloorMesh = houseModel.floorMesh
  let wallTargets = houseModel.wallMaterials.map((material) => ({ material, color: material.color.clone(), roughness: material.roughness }))
  const birchFloorTexture = houseModel.floorMaterial.map
  let floorTarget = { material: houseModel.floorMaterial, color: houseModel.floorMaterial.color.clone(), roughness: houseModel.floorMaterial.roughness, map: birchFloorTexture }
  const gardenTargets = {
    sky: new THREE.Color(gardenOptions[0].sky),
    ground: new THREE.Color(gardenOptions[0].ground),
    grass: new THREE.Color(gardenOptions[0].grass),
    flower: new THREE.Color(gardenOptions[0].flower),
    leaf: new THREE.Color(gardenOptions[0].leaf),
    treeLeaf: new THREE.Color(gardenOptions[0].treeLeaf),
    stem: new THREE.Color(gardenOptions[0].stem),
    soil: new THREE.Color(gardenOptions[0].soil),
  }
  const gardenMaterials = houseModel.seasons
  const gardenSoil = houseModel.soilMaterial
  const materialTargets: Array<{ material: THREE.MeshStandardMaterial; color: THREE.Color; roughness: number }> = []
  let switchingDirection: 'next' | 'previous' | '' = ''
  let surfaceMotion: {
    incoming: THREE.Object3D
    outgoing: THREE.Object3D
    axis: 'x' | 'z'
    direction: number
    start: number
    base: number
    distance: number
    finish: () => void
  } | undefined

  function finishSurfaceMotion() {
    if (!surfaceMotion) return
    const motion = surfaceMotion
    motion.incoming.position[motion.axis] = motion.base
    motion.outgoing.parent?.remove(motion.outgoing)
    motion.finish()
    surfaceMotion = undefined
  }

  function startWallReplacement(choice: SurfaceOption, direction: 'next' | 'previous' | '') {
    finishSurfaceMotion()
    const outgoing = activeWallGroup
    const incoming = outgoing.clone(true)
    const clonedMaterials = new Map<THREE.Material, THREE.Material>()
    incoming.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const sources: THREE.Material[] = (Array.isArray(object.material) ? object.material : [object.material])
        .filter((material): material is THREE.Material => material !== undefined)
      const materials = sources.map((source) => {
        let clone = clonedMaterials.get(source)
        if (!clone) {
          clone = source.clone()
          const wallIndex = wallTargets.findIndex((target) => target.material === source)
          if (wallIndex === 0 && clone instanceof THREE.MeshStandardMaterial) {
            clone.color.setHex(choice.color)
            clone.roughness = choice.roughness
          } else if (wallIndex === 1 && clone instanceof THREE.MeshStandardMaterial) {
            clone.color.setHex(choice.insideColor ?? choice.color)
            clone.roughness = choice.roughness
          }
          clonedMaterials.set(source, clone)
        }
        return clone
      })
      object.material = Array.isArray(object.material) ? materials : materials[0]
    })
    const parent = outgoing.parent
    if (!parent) return
    const base = outgoing.position.x
    const slideDirection = direction === 'previous' ? -1 : 1
    const nextWallTargets = wallTargets.map((target) => {
      const material = clonedMaterials.get(target.material) as THREE.MeshStandardMaterial
      return { material, color: material.color.clone(), roughness: material.roughness }
    })
    incoming.position.x = base + slideDirection * 1.05
    parent.add(incoming)
    surfaceMotion = {
      incoming, outgoing, axis: 'x', direction: slideDirection, start: performance.now(), base,
      distance: 1.05,
      finish: () => { activeWallGroup = incoming; wallTargets = nextWallTargets; refreshMaterialTargets() },
    }
  }

  function startFloorReplacement(option: SurfaceOption, direction: 'next' | 'previous' | '') {
    finishSurfaceMotion()
    const outgoing = activeFloorMesh
    const incoming = outgoing.clone()
    const material = floorTarget.material.clone()
    material.color.setHex(option.color)
    material.roughness = option.roughness
    material.map = option.woodGrain ? birchFloorTexture : null
    incoming.material = material
    const parent = outgoing.parent
    if (!parent) return
    const base = outgoing.position.x
    const slideDirection = direction === 'previous' ? -1 : 1
    incoming.position.x = base + slideDirection * 0.8
    parent.add(incoming)
    surfaceMotion = {
      incoming, outgoing, axis: 'x', direction: slideDirection, start: performance.now(), base,
      distance: 0.8,
      finish: () => {
        activeFloorMesh = incoming
        floorTarget = { material, color: material.color.clone(), roughness: material.roughness, map: birchFloorTexture }
        refreshMaterialTargets()
      },
    }
  }

  function refreshMaterialTargets() {
    materialTargets.length = 0
    materialTargets.push(...wallTargets, floorTarget)
    gardenMaterials.petalMaterials.forEach((material) => materialTargets.push({ material, color: gardenTargets.flower, roughness: material.roughness }))
    for (const [material, color] of [
      [treeLeafMaterial, gardenTargets.treeLeaf],
      [gardenMaterials.flowerCenterMaterial, gardenTargets.flower], [gardenMaterials.leafMaterial, gardenTargets.leaf],
      [gardenMaterials.stemMaterial, gardenTargets.stem], [gardenMaterials.grassMaterial, gardenTargets.grass], [gardenSoil, gardenTargets.soil],
    ] as Array<[THREE.MeshStandardMaterial, THREE.Color]>) {
      materialTargets.push({ material, color, roughness: material.roughness })
    }
  }

  function currentOptions(): SurfaceOption[] {
    if (selectedCategory === 'wall') return wallOptions
    if (selectedCategory === 'floor') return floorOptions
    return gardenOptions.map((item) => ({ name: `${item.name}の庭`, color: item.flower, roughness: 0.9 }))
  }

  function triggerSlide(direction: 'next' | 'previous') {
    options.classList.remove('is-next', 'is-previous')
    void options.offsetWidth
    options.classList.add(direction === 'next' ? 'is-next' : 'is-previous')
    window.setTimeout(() => options.classList.remove('is-next', 'is-previous'), 320)
  }

  function renderOptions() {
    const items = currentOptions()
    const activeIndex = selectedIndex[selectedCategory]
    const previous = (activeIndex + items.length - 1) % items.length
    const next = (activeIndex + 1) % items.length
    const indices = [previous, activeIndex, next]
    options.dataset.category = selectedCategory
    options.innerHTML = `<div class="h04-option-track">${indices.map((index) => {
      const item = items[index]
      return `
    <button class="h04-option" type="button" data-option="${index}" aria-pressed="${index === activeIndex}" style="--swatch:#${item.color.toString(16).padStart(6, '0')}">
      <span class="h04-option-meta"><span class="h04-option-number">0${index + 1} / 0${items.length}</span><span class="h04-option-name">${item.name}</span></span>
      <span class="h04-option-marker" aria-hidden="true"></span>
    </button>
  `}).join('')}</div>`
    count.textContent = `0${activeIndex + 1} / 0${items.length}`
    title.textContent = selectedCategory === 'wall' ? '壁の仕上げを選択' : selectedCategory === 'floor' ? '床の仕上げを選択' : '庭の季節を選択'
    categoryTitle.textContent = selectedCategory === 'wall' || selectedCategory === 'floor' ? 'INTERIOR' : 'GARDEN'
    categoryButtons.forEach((button) => button.setAttribute('aria-selected', button.dataset.category === selectedCategory ? 'true' : 'false'))
    if (switchingDirection) {
      const direction = switchingDirection
      switchingDirection = ''
      triggerSlide(direction)
    }
  }

  function selectOption(index: number, direction: 'next' | 'previous' | '' = '') {
    const items = currentOptions()
    const nextIndex = (index + items.length) % items.length
    if (direction) switchingDirection = direction
    else if (nextIndex !== selectedIndex[selectedCategory]) switchingDirection = nextIndex > selectedIndex[selectedCategory] ? 'next' : 'previous'
    selectedIndex[selectedCategory] = (index + items.length) % items.length
    const item = items[selectedIndex[selectedCategory]]
    materialTargets.length = 0
    if (selectedCategory === 'wall') {
      const wallChoice = wallOptions[selectedIndex.wall]
      startWallReplacement(wallChoice, switchingDirection)
      refreshMaterialTargets()
    } else if (selectedCategory === 'floor') {
      startFloorReplacement(item, switchingDirection)
      refreshMaterialTargets()
    } else {
      const season = gardenOptions[selectedIndex.garden]
      gardenTargets.sky.setHex(season.sky)
      gardenTargets.ground.setHex(season.ground)
      gardenTargets.grass.setHex(season.grass)
      gardenTargets.flower.setHex(season.flower)
      gardenTargets.leaf.setHex(season.leaf)
      gardenTargets.treeLeaf.setHex(season.treeLeaf)
      gardenTargets.stem.setHex(season.stem)
      gardenTargets.soil.setHex(season.soil)
      springBlossoms.visible = selectedIndex.garden === 0
      autumnLeaves.visible = selectedIndex.garden === 2
      snowyCanopy.visible = selectedIndex.garden === 3
      winterSnow.visible = selectedIndex.garden === 3
      refreshMaterialTargets()
    }
    rememberDesign()
    renderOptions()
  }

  /** 選んだ壁・床・庭を覚えておく（H-08 の「あなたの家」で使う） */
  function rememberDesign() {
    const wall = wallOptions[selectedIndex.wall]
    const floor = floorOptions[selectedIndex.floor]
    saveDesign({
      wall: { name: wall.name, color: wall.color, insideColor: wall.insideColor },
      floor: { name: floor.name, color: floor.color, woodGrain: floor.woodGrain },
      garden: { name: gardenOptions[selectedIndex.garden].name, index: selectedIndex.garden },
    })
  }

  categoryButtons.forEach((button) => button.addEventListener('click', () => {
    selectedCategory = button.dataset.category as 'wall' | 'floor' | 'garden'
    renderOptions()
  }))
  document.querySelector('#h04-prev')!.addEventListener('click', () => flow.go('H03'))
  document.querySelector('#h04-next')!.addEventListener('click', () => flow.leave('H05'))
  options.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('.h04-option')
    if (button) selectOption(Number(button.dataset.option))
  })
  window.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); selectOption(selectedIndex[selectedCategory] - 1, 'previous') }
    if (event.key === 'ArrowRight') { event.preventDefault(); selectOption(selectedIndex[selectedCategory] + 1, 'next') }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const categories: Array<'wall' | 'floor' | 'garden'> = ['wall', 'floor', 'garden']
      const offset = event.key === 'ArrowDown' ? 1 : -1
      selectedCategory = categories[(categories.indexOf(selectedCategory) + offset + categories.length) % categories.length]
      switchingDirection = event.key === 'ArrowDown' ? 'next' : 'previous'
      renderOptions()
    }
  }, { signal: listeners.signal })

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
  renderOptions()
  rememberDesign() // 何も選ばずに進んでも、最初の選択を覚えておく

  // 場面に入ったときのカメラ：少し遠く・高い位置から、いつもの位置へゆっくり降りてくる
  const cameraHome = camera.position.clone()
  const cameraLook = new THREE.Vector3(2.4, 1.3, 1.6)
  const cameraIntro = new THREE.Vector3(13, 11, 27)
  const INTRO_MS = 2200
  let introStart = 0 // 最初に描いたフレームから数える（重い準備の時間を含めない）

  function animate() {
    if (!alive) return
    animationFrameId = requestAnimationFrame(animate)
    if (!introStart) introStart = performance.now()
    const introT = Math.min(1, (performance.now() - introStart) / INTRO_MS)
    if (introT < 1 || camera.position.distanceToSquared(cameraHome) > 1e-6) {
      const eased = 1 - Math.pow(1 - introT, 4)
      camera.position.lerpVectors(cameraIntro, cameraHome, eased)
      camera.lookAt(cameraLook)
    }
    if (surfaceMotion) {
      const elapsed = performance.now() - surfaceMotion.start
      const progress = Math.min(elapsed / 460, 1)
      const easedProgress = 1 - (1 - progress) ** 3
      surfaceMotion.incoming.position[surfaceMotion.axis] = surfaceMotion.base + (1 - easedProgress) * surfaceMotion.distance * surfaceMotion.direction
      if (progress >= 1) {
        finishSurfaceMotion()
      }
    }
    materialTargets.forEach((target) => {
      target.material.color.lerp(target.color, 0.14)
      target.material.roughness += (target.roughness - target.material.roughness) * 0.14
    })
    // 空の色 = 季節の空 × 時間帯の色味（朝・昼・夕方・夜）
    time.update()
    const sky = time.sky(gardenTargets.sky)
    if (scene.background instanceof THREE.Color) scene.background.lerp(sky, 0.045)
    if (scene.fog) scene.fog.color.lerp(sky, 0.045)
    groundMaterial.color.lerp(gardenTargets.ground, 0.045)
    renderer.render(scene, camera)
  }
  animate()

  // ?category=garden のように指定されたら、そのタブを開いた状態で始める（H-05 の「外装・庭」から来たとき用）
  const requestedCategory = new URLSearchParams(window.location.search).get('category')
  if (requestedCategory === 'wall' || requestedCategory === 'floor' || requestedCategory === 'garden') {
    document.querySelector<HTMLButtonElement>(`.h04-category[data-category="${requestedCategory}"]`)?.click()
  }

  // H-04 はここで止まって操作してもらう場面。選んだ項目の数で進行バーを少しずつ伸ばす
  flow.progress(0.5)
  let interactions = 0
  const markProgress = () => flow.progress(0.5 + 0.5 * Math.min(1, ++interactions / 6))
  app.addEventListener('click', markProgress, { signal: listeners.signal })
  window.addEventListener('keydown', markProgress, { signal: listeners.signal })

  return {
    dispose() {
      alive = false
      cancelAnimationFrame(animationFrameId)
      listeners.abort()
      resizeObserver.disconnect()
      finishSurfaceMotion()
      time.dispose()
      disposeScene(scene)
      renderer.dispose()
    },
    snapshot() {
      renderer.render(scene, camera)
      return renderer.domElement.toDataURL('image/jpeg', 0.9)
    },
  }
}
