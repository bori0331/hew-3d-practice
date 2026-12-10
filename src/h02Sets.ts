// =====================================================================
// H-02：ジャンルごとの「庭と空気感」（家のまわりの地面・木・小物）
//   モダン   … コンクリートの床、植栽ボックスの細い草、樹形のすっとしたオリーブ
//   ナチュラル … 芝生、飛び石、丸く茂る広葉樹と植え込み
//   和風     … 白砂に砂紋、苔、飛び石、石灯籠、松、竹垣
// 家は houseModel.ts（H-03 と共通）。ここで作るのは家のまわりだけです。
// 単位は H-02 の縮尺（家の幅がおよそ 2.8）です。
// =====================================================================
import * as THREE from 'three'
import type { HouseStyle } from './houseModel'

export type GenreSet = { group: THREE.Group; lantern?: THREE.PointLight; lanternGlass?: THREE.MeshStandardMaterial }

/** 毎回同じ形になる乱数 */
function seeded(seed: number) {
  let value = seed
  return () => {
    value = (value * 16807) % 2147483647
    return (value - 1) / 2147483646
  }
}

function canvasTexture(size: number, draw: (context: CanvasRenderingContext2D, size: number) => void, repeat: number, srgb = true) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  draw(canvas.getContext('2d')!, size)
  const texture = new THREE.CanvasTexture(canvas)
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(repeat, repeat)
  texture.anisotropy = 8
  return texture
}

/**
 * 葉のかたまり。小さな粒をたくさん寄せ集めて、細かな茂みにする
 * （1 つの大きな多面体や大きな球だと、作りものっぽく見えるため）。
 * 粒はまとめて 1 回で描く（InstancedMesh）ので、数が多くても重くならない。
 * squash で縦方向をつぶす（松の平たい枝葉など）。
 */
function foliage(radius: number, color: number, random: () => number, squash = 1) {
  const count = Math.round(40 + radius * 160)
  const geometry = new THREE.IcosahedronGeometry(1, 1)
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 })
  const leaves = new THREE.InstancedMesh(geometry, material, count)
  const base = new THREE.Color(color)
  const matrix = new THREE.Matrix4()
  const quaternion = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const position = new THREE.Vector3()
  const scale = new THREE.Vector3()
  for (let i = 0; i < count; i++) {
    // 外側ほど多く置いて、輪郭を細かくする
    const direction = new THREE.Vector3(random() - 0.5, (random() - 0.5) * squash, random() - 0.5).normalize()
    position.copy(direction).multiplyScalar(radius * (0.45 + Math.pow(random(), 0.4) * 0.55))
    const size = radius * (0.09 + random() * 0.1)
    scale.set(size, size * (0.6 + squash * 0.3), size)
    quaternion.setFromEuler(euler.set(random() * 3, random() * 3, random() * 3))
    leaves.setMatrixAt(i, matrix.compose(position, quaternion, scale))
    // 上の粒ほど明るく（日が当たる）、下の粒ほど暗く
    const light = (direction.y + 1) / 2
    leaves.setColorAt(i, base.clone().offsetHSL((random() - 0.5) * 0.04, (random() - 0.5) * 0.1, (light - 0.5) * 0.12 + (random() - 0.5) * 0.06))
  }
  leaves.castShadow = true
  leaves.receiveShadow = true
  return leaves
}

function trunk(height: number, radius: number, color: number, bend = 0) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(bend * 0.4, height * 0.4, 0),
    new THREE.Vector3(bend, height, bend * 0.3),
  ])
  const geometry = new THREE.TubeGeometry(curve, 12, radius, 7, false)
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.95 }))
  mesh.castShadow = true
  return mesh
}

/** 平たい石（飛び石・沓脱石など） */
function stone(radius: number, height: number, color: number, random: () => number) {
  const geometry = new THREE.CylinderGeometry(radius, radius * 1.08, height, 22, 1)
  const position = geometry.attributes.position
  const phase = random() * Math.PI * 2 // 石ごとに形を変える
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i)
    // 角度ごとにゆるく形を崩す（となりの頂点と同じ角度なら同じ量にして、なめらかに）
    const angle = Math.atan2(z, x)
    const k = 0.88 + Math.sin(angle * 2 + phase) * 0.08 + Math.sin(angle * 3 + phase * 1.7) * 0.05
    position.setX(i, x * k)
    position.setZ(i, z * k * 0.85)
  }
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.92 }))
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function groundDisc(radius: number, material: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), material)
  mesh.rotation.x = -Math.PI / 2
  mesh.receiveShadow = true
  return mesh
}

// ---------------------------------------------------------------------
// モダン
// ---------------------------------------------------------------------
function modernSet(): GenreSet {
  const group = new THREE.Group()
  const random = seeded(311)
  // 大判のコンクリート平板（目地 0.9m）
  const slabMap = canvasTexture(512, (c, s) => {
    c.fillStyle = '#d9d7d2'
    c.fillRect(0, 0, s, s)
    for (let i = 0; i < 30000; i++) {
      const g = Math.floor(170 + random() * 70)
      c.fillStyle = `rgba(${g},${g},${g},${random() * 0.25})`
      c.fillRect(random() * s, random() * s, 1.5, 1.5)
    }
    c.fillStyle = 'rgba(90,90,90,0.45)'
    for (let i = 0; i <= 2; i++) {
      c.fillRect(0, (i * s) / 2, s, 3)
      c.fillRect((i * s) / 2, 0, 3, s)
    }
  }, 4)
  const slab = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.06, 6.4), new THREE.MeshStandardMaterial({ map: slabMap, roughness: 0.9 }))
  slab.position.set(0, -0.03, 0.4)
  slab.receiveShadow = true
  group.add(slab)

  // 植栽ボックス（コンクリート）と細い草
  const planter = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.34, 0.42), new THREE.MeshStandardMaterial({ color: 0xa8a6a1, roughness: 0.9 }))
  planter.position.set(-2.55, 0.17, 1.9)
  planter.castShadow = planter.receiveShadow = true
  group.add(planter)
  const grassMaterial = new THREE.MeshStandardMaterial({ color: 0x7d8f5a, roughness: 0.9 })
  for (let i = 0; i < 90; i++) {
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.35 + random() * 0.35, 3), grassMaterial)
    blade.position.set(-3.65 + random() * 2.2, 0.34 + 0.2, 1.75 + random() * 0.3)
    blade.rotation.set((random() - 0.5) * 0.6, random() * 3, (random() - 0.5) * 0.6)
    blade.castShadow = true
    group.add(blade)
  }

  // すっと立つオリーブ（細い幹 + 銀緑の小さな葉のかたまり）
  const olive = new THREE.Group()
  olive.add(trunk(1.5, 0.05, 0x6f655a, 0.25))
  for (let i = 0; i < 6; i++) {
    const leaf = foliage(0.28 + random() * 0.14, 0x8a9a78, random, 0.75)
    leaf.position.set(0.25 + (random() - 0.5) * 0.7, 1.35 + random() * 0.55, (random() - 0.5) * 0.5)
    olive.add(leaf)
  }
  olive.position.set(2.35, 0, 1.6)
  group.add(olive)

  // 低い黒の外構の壁（敷地の奥を区切る）
  const wall = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.55, 0.08), new THREE.MeshStandardMaterial({ color: 0x3a3e41, roughness: 0.7 }))
  wall.position.set(0, 0.275, -2.75)
  wall.castShadow = wall.receiveShadow = true
  group.add(wall)
  return { group }
}

// ---------------------------------------------------------------------
// ナチュラル
// ---------------------------------------------------------------------
function naturalSet(): GenreSet {
  const group = new THREE.Group()
  const random = seeded(521)
  const lawnMap = canvasTexture(512, (c, s) => {
    c.fillStyle = '#8aa56a'
    c.fillRect(0, 0, s, s)
    for (let i = 0; i < 26000; i++) {
      const g = 110 + Math.floor(random() * 80)
      c.fillStyle = `rgba(${g - 40},${g},${g - 70},${0.25 + random() * 0.4})`
      c.fillRect(random() * s, random() * s, 1, 2 + random() * 3)
    }
  }, 6)
  group.add(groundDisc(6.2, new THREE.MeshStandardMaterial({ map: lawnMap, roughness: 1 })))

  // 飛び石（デッキから手前へ）
  for (let i = 0; i < 5; i++) {
    const s = stone(0.22 + random() * 0.06, 0.05, 0xc9c2b4, random)
    s.position.set(0.2 + Math.sin(i * 0.9) * 0.35, 0.02, 2.35 + i * 0.55)
    group.add(s)
  }

  // 丸く茂る広葉樹 2 本
  const tree = (x: number, z: number, scale: number) => {
    const t = new THREE.Group()
    t.add(trunk(1.2, 0.07, 0x6b513a, 0.1))
    for (let i = 0; i < 7; i++) {
      const leaf = foliage(0.42 + random() * 0.2, [0x6f8f4e, 0x7e9c57, 0x668645][i % 3], random, 0.85)
      leaf.position.set((random() - 0.5) * 0.9, 1.45 + random() * 0.75, (random() - 0.5) * 0.8)
      t.add(leaf)
    }
    t.position.set(x, 0, z)
    t.scale.setScalar(scale)
    group.add(t)
  }
  tree(2.9, -1.3, 1.2) // 家の右奥の大きな木
  tree(3.6, 1.8, 0.7) // 右手前の小さな木（左は文章の場所なので空けておく）

  // 植え込み（家の足元）
  for (const [x, z, r] of [[-1.75, 1.35, 0.26], [-1.4, 1.45, 0.2], [1.55, 1.4, 0.24], [1.9, 1.3, 0.18], [-2.9, 1.9, 0.3]] as const) {
    const bush = foliage(r, 0x5f7f45, random, 0.8)
    bush.position.set(x, r * 0.6, z)
    group.add(bush)
  }
  return { group }
}

// ---------------------------------------------------------------------
// 和風
// ---------------------------------------------------------------------
function japaneseSet(): GenreSet {
  const group = new THREE.Group()
  const random = seeded(733)
  // 白砂の砂紋（平行な筋）
  const gravelMap = canvasTexture(512, (c, s) => {
    c.fillStyle = '#e4e0d6'
    c.fillRect(0, 0, s, s)
    for (let i = 0; i < 40000; i++) {
      const g = 180 + Math.floor(random() * 70)
      c.fillStyle = `rgba(${g},${g - 2},${g - 8},${0.3 + random() * 0.5})`
      c.fillRect(random() * s, random() * s, 1.6, 1.6)
    }
    for (let y = 0; y < s; y += 16) {
      c.fillStyle = 'rgba(120,112,98,0.22)'
      c.fillRect(0, y, s, 3)
      c.fillStyle = 'rgba(255,255,255,0.35)'
      c.fillRect(0, y + 4, s, 2)
    }
  }, 5)
  const gravel = new THREE.Mesh(new THREE.PlaneGeometry(9, 7), new THREE.MeshStandardMaterial({ map: gravelMap, roughness: 1 }))
  gravel.rotation.x = -Math.PI / 2
  gravel.position.z = 0.6
  gravel.receiveShadow = true
  group.add(gravel)

  // 苔の島
  const moss = new THREE.MeshStandardMaterial({ color: 0x5d6e3e, roughness: 1 })
  for (const [x, z, r] of [[-2.7, 1.9, 0.7], [2.9, -0.4, 0.8], [2.4, 2.4, 0.45]] as const) {
    const island = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), moss)
    island.scale.y = 0.12
    island.position.set(x, 0, z)
    island.receiveShadow = true
    group.add(island)
  }

  // 飛び石
  for (let i = 0; i < 4; i++) {
    const s = stone(0.2 + random() * 0.05, 0.06, 0x8c877e, random)
    s.position.set(-0.15 + (i % 2) * 0.32, 0.03, 2.25 + i * 0.5)
    group.add(s)
  }

  // 石灯籠（基礎・竿・火袋・笠・宝珠）
  const lanternGroup = new THREE.Group()
  const stoneMaterial = new THREE.MeshStandardMaterial({ color: 0x9a958b, roughness: 0.95 })
  const part = (geometry: THREE.BufferGeometry, y: number) => {
    const mesh = new THREE.Mesh(geometry, stoneMaterial)
    mesh.position.y = y
    mesh.castShadow = mesh.receiveShadow = true
    lanternGroup.add(mesh)
  }
  part(new THREE.CylinderGeometry(0.2, 0.24, 0.1, 6), 0.05)
  part(new THREE.CylinderGeometry(0.07, 0.09, 0.5, 8), 0.35)
  part(new THREE.CylinderGeometry(0.17, 0.15, 0.08, 6), 0.64)
  const lanternGlass = new THREE.MeshStandardMaterial({ color: 0xf4e3c0, emissive: 0xffb760, emissiveIntensity: 0, roughness: 0.6 })
  const fire = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.2), lanternGlass)
  fire.position.y = 0.77
  lanternGroup.add(fire)
  part(new THREE.ConeGeometry(0.3, 0.16, 6), 0.94)
  part(new THREE.SphereGeometry(0.05, 10, 8), 1.05)
  const lantern = new THREE.PointLight(0xffb15c, 0, 3, 2)
  lantern.position.y = 0.77
  lanternGroup.add(lantern)
  lanternGroup.position.set(-1.9, 0, 2.2)
  group.add(lanternGroup)

  // 松（曲がった幹 + 水平に重なる平たい葉のかたまり）
  const pine = new THREE.Group()
  pine.add(trunk(1.6, 0.075, 0x5a4a3c, -0.6))
  for (const [x, y, z, r] of [[-0.65, 1.55, 0.05, 0.48], [-0.2, 1.25, 0.1, 0.38], [-0.95, 1.2, -0.1, 0.32], [-0.45, 1.85, 0, 0.3]] as const) {
    const pad = foliage(r, 0x3f5634, random, 0.32)
    pad.position.set(x, y, z)
    pine.add(pad)
  }
  pine.position.set(2.5, 0, 1.0)
  group.add(pine)

  // 竹垣（奥）
  const bamboo = new THREE.MeshStandardMaterial({ color: 0xa9965f, roughness: 0.7 })
  for (let i = 0; i < 60; i++) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 6), bamboo)
    pole.position.set(-4.3 + i * 0.145, 0.45, -2.7)
    pole.castShadow = true
    group.add(pole)
  }
  for (const y of [0.3, 0.7]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 8.8, 6), new THREE.MeshStandardMaterial({ color: 0x5b4a33, roughness: 0.8 }))
    rail.rotation.z = Math.PI / 2
    rail.position.set(0, y, -2.66)
    group.add(rail)
  }
  return { group, lantern, lanternGlass }
}

export function createGenreSet(style: HouseStyle): GenreSet {
  if (style === 'modern') return modernSet()
  if (style === 'natural') return naturalSet()
  return japaneseSet()
}

/**
 * H-04 / H-05 の庭に置く「ジャンルらしい植栽」（家の右の芝生の上に置く）。
 * モダン … オリーブ + 細い草の植栽ボックス / ナチュラル … 丸い広葉樹と植え込み / 和風 … 松 + 石灯籠
 * 戻り値の lantern は和風だけ（夜に灯す）。
 */
export function createGardenAccent(style: HouseStyle): GenreSet {
  const group = new THREE.Group()
  const random = seeded(style === 'modern' ? 911 : style === 'natural' ? 922 : 933)
  if (style === 'modern') {
    const olive = new THREE.Group()
    olive.add(trunk(1.5, 0.05, 0x6f655a, 0.25))
    for (let i = 0; i < 6; i++) {
      const leaf = foliage(0.28 + random() * 0.14, 0x8a9a78, random, 0.75)
      leaf.position.set(0.25 + (random() - 0.5) * 0.7, 1.35 + random() * 0.55, (random() - 0.5) * 0.5)
      olive.add(leaf)
    }
    group.add(olive)
    const planter = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.3, 0.36), new THREE.MeshStandardMaterial({ color: 0xa8a6a1, roughness: 0.9 }))
    planter.position.set(0.2, 0.15, 1.3)
    planter.castShadow = planter.receiveShadow = true
    group.add(planter)
    const grass = new THREE.MeshStandardMaterial({ color: 0x7d8f5a, roughness: 0.9 })
    for (let i = 0; i < 50; i++) {
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.3 + random() * 0.3, 3), grass)
      blade.position.set(-0.45 + random() * 1.3, 0.45, 1.18 + random() * 0.24)
      blade.rotation.set((random() - 0.5) * 0.6, random() * 3, (random() - 0.5) * 0.6)
      group.add(blade)
    }
    return { group }
  }
  if (style === 'natural') {
    const tree = new THREE.Group()
    tree.add(trunk(1.2, 0.07, 0x6b513a, 0.1))
    for (let i = 0; i < 7; i++) {
      const leaf = foliage(0.42 + random() * 0.2, [0x6f8f4e, 0x7e9c57, 0x668645][i % 3], random, 0.85)
      leaf.position.set((random() - 0.5) * 0.9, 1.45 + random() * 0.75, (random() - 0.5) * 0.8)
      tree.add(leaf)
    }
    group.add(tree)
    for (const [x, z, r] of [[0.7, 1.1, 0.24], [0.95, 1.3, 0.18], [-0.6, 1.2, 0.22]] as const) {
      const bush = foliage(r, 0x5f7f45, random, 0.8)
      bush.position.set(x, r * 0.6, z)
      group.add(bush)
    }
    return { group }
  }
  const japanese = japaneseSet()
  // 和風セットから、松と石灯籠だけを持ってくる（砂利・竹垣・苔は H-02 用）
  const keep = japanese.group.children.filter((child) => child instanceof THREE.Group)
  for (const child of keep) {
    child.position.x -= child.position.x > 0 ? 2.3 : -1.6
    child.position.z -= 1.0
    group.add(child)
  }
  return { group, lantern: japanese.lantern, lanternGlass: japanese.lanternGlass }
}

