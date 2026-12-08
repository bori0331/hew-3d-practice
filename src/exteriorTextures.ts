// =====================================================================
// 家の外側（外壁・屋根・ドア・基礎）の質感を、画像ファイルを使わずに canvas で描く。
//   map     … 色の模様（板の色むら・木目など）
//   bumpMap … 凹凸の模様（板の重なりの段差・瓦の段・目地など）。光の当たり方で立体に見える
// どれも「1 枚の画像が何メートル分か（metersPerTile）」を持っていて、
// 使う側で repeat を決めると、家の大きさに対して模様の大きさがそろいます。
// =====================================================================
import * as THREE from 'three'

export type ExteriorKind = 'lapSiding' | 'panelSiding' | 'plaster'
export type RoofKind = 'shingle' | 'standingSeam' | 'kawara'
export type SurfaceTextures = { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; metersPerTile: number }

const SIZE = 512

/** 毎回同じ模様になる乱数（見た目が再読み込みのたびに変わらないように） */
function seeded(seed: number) {
  let value = seed
  return () => {
    value = (value * 16807) % 2147483647
    return (value - 1) / 2147483646
  }
}

function canvasPair() {
  const make = () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SIZE
    return { canvas, context: canvas.getContext('2d')! }
  }
  return { color: make(), bump: make() }
}

function finish(color: HTMLCanvasElement, bump: HTMLCanvasElement, metersPerTile: number, maxAnisotropy: number): SurfaceTextures {
  const map = new THREE.CanvasTexture(color)
  map.colorSpace = THREE.SRGBColorSpace
  const bumpMap = new THREE.CanvasTexture(bump)
  for (const texture of [map, bumpMap]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.anisotropy = maxAnisotropy
  }
  return { map, bumpMap, metersPerTile }
}

/** 細かいざらつき（塗装・セメントの粒） */
function grain(context: CanvasRenderingContext2D, random: () => number, count: number, alpha: number) {
  for (let i = 0; i < count; i++) {
    const shade = Math.floor(random() * 255)
    context.fillStyle = `rgba(${shade},${shade},${shade},${alpha * random()})`
    const size = 0.6 + random() * 1.6
    context.fillRect(random() * SIZE, random() * SIZE, size, size)
  }
}

// ---------------------------------------------------------------------
// 外壁
// ---------------------------------------------------------------------
export function createExteriorTextures(kind: ExteriorKind, maxAnisotropy: number): SurfaceTextures {
  const { color, bump } = canvasPair()
  const random = seeded(kind === 'lapSiding' ? 1201 : kind === 'panelSiding' ? 3307 : 5521)
  const c = color.context
  const b = bump.context
  c.fillStyle = '#ffffff'
  c.fillRect(0, 0, SIZE, SIZE)
  b.fillStyle = '#808080'
  b.fillRect(0, 0, SIZE, SIZE)

  if (kind === 'lapSiding') {
    // 横張りの板（下見板張り）。1 枚 = 高さ 0.16m、画像 1 枚で 1.6m 分
    const rows = 10
    const rowHeight = SIZE / rows
    for (let row = 0; row < rows; row++) {
      const y = row * rowHeight
      // 板ごとの色むら（同じ色の板は 2 枚と並ばない程度に）
      const tone = 236 + Math.floor(random() * 18)
      c.fillStyle = `rgb(${tone},${tone - 3},${tone - 8})`
      c.fillRect(0, y, SIZE, rowHeight)
      // 木目（横に流れる細い筋）
      for (let i = 0; i < 26; i++) {
        c.strokeStyle = `rgba(120,95,60,${0.03 + random() * 0.05})`
        c.lineWidth = 0.6 + random() * 1.2
        const gy = y + 3 + random() * (rowHeight - 6)
        c.beginPath()
        c.moveTo(0, gy)
        c.bezierCurveTo(SIZE * 0.3, gy + (random() - 0.5) * 4, SIZE * 0.7, gy + (random() - 0.5) * 4, SIZE, gy)
        c.stroke()
      }
      // 板の重なり：上の板の下端が影になり、少し出っ張る
      const shade = c.createLinearGradient(0, y, 0, y + rowHeight)
      shade.addColorStop(0, 'rgba(0,0,0,0.16)')
      shade.addColorStop(0.12, 'rgba(0,0,0,0)')
      shade.addColorStop(0.9, 'rgba(255,255,255,0)')
      shade.addColorStop(1, 'rgba(255,255,255,0.08)')
      c.fillStyle = shade
      c.fillRect(0, y, SIZE, rowHeight)
      const ramp = b.createLinearGradient(0, y, 0, y + rowHeight)
      ramp.addColorStop(0, '#3a3a3a') // 段差の奥
      ramp.addColorStop(0.08, '#707070')
      ramp.addColorStop(1, '#bdbdbd') // 板の下端ほど手前
      b.fillStyle = ramp
      b.fillRect(0, y, SIZE, rowHeight)
    }
    // ところどころの縦の継ぎ目
    for (let row = 0; row < rows; row++) {
      const x = random() * SIZE
      c.fillStyle = 'rgba(60,45,30,0.25)'
      c.fillRect(x, row * rowHeight + 2, 1.5, rowHeight - 3)
      b.fillStyle = '#404040'
      b.fillRect(x, row * rowHeight + 2, 1.5, rowHeight - 3)
    }
    grain(c, random, 9000, 0.05)
    return finish(color.canvas, bump.canvas, 1.6, maxAnisotropy)
  }

  if (kind === 'panelSiding') {
    // 大きな外壁パネル（窯業系サイディング風）。縦 0.45m × 横 0.9m の目地、画像 1 枚で 1.8m 分
    grain(c, random, 26000, 0.07)
    grain(b, random, 20000, 0.12)
    const cols = 2
    const rows = 4
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const tone = 248 + Math.floor(random() * 7)
        c.fillStyle = `rgba(${tone},${tone},${tone - 2},0.35)`
        c.fillRect(col * SIZE / cols, row * SIZE / rows, SIZE / cols, SIZE / rows)
      }
    }
    c.fillStyle = 'rgba(40,40,40,0.35)'
    b.fillStyle = '#2a2a2a'
    for (let row = 0; row < rows; row++) {
      c.fillRect(0, row * SIZE / rows, SIZE, 2)
      b.fillRect(0, row * SIZE / rows, SIZE, 2)
    }
    for (let row = 0; row < rows; row++) {
      // 縦の目地は段ごとに半分ずらす（レンガ張りのように）
      const offset = row % 2 === 0 ? 0 : SIZE / cols / 2
      for (let col = 0; col <= cols; col++) {
        const x = (col * SIZE / cols + offset) % SIZE
        c.fillRect(x, row * SIZE / rows, 2, SIZE / rows)
        b.fillRect(x, row * SIZE / rows, 2, SIZE / rows)
      }
    }
    return finish(color.canvas, bump.canvas, 1.8, maxAnisotropy)
  }

  // 塗り壁（和風の漆喰・聚楽壁）：細かな砂粒とゆるいコテむら
  for (let i = 0; i < 70; i++) {
    const x = random() * SIZE
    const y = random() * SIZE
    const r = 30 + random() * 80
    const blot = c.createRadialGradient(x, y, 0, x, y, r)
    const dark = random() < 0.5
    blot.addColorStop(0, dark ? 'rgba(120,105,80,0.025)' : 'rgba(255,255,255,0.05)')
    blot.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = blot
    c.fillRect(x - r, y - r, r * 2, r * 2)
  }
  grain(c, random, 30000, 0.045)
  grain(b, random, 50000, 0.2)
  return finish(color.canvas, bump.canvas, 1.2, maxAnisotropy)
}

// ---------------------------------------------------------------------
// 屋根（画像の横の線 = 棟と平行。上が棟側）
// ---------------------------------------------------------------------
export function createRoofTextures(kind: RoofKind, maxAnisotropy: number): SurfaceTextures {
  const { color, bump } = canvasPair()
  const random = seeded(kind === 'shingle' ? 7001 : kind === 'standingSeam' ? 7103 : 7207)
  const c = color.context
  const b = bump.context
  c.fillStyle = '#ffffff'
  c.fillRect(0, 0, SIZE, SIZE)
  b.fillStyle = '#808080'
  b.fillRect(0, 0, SIZE, SIZE)

  if (kind === 'standingSeam') {
    // 金属屋根（立平葺き）：流れ方向に 0.42m おきのはぜ（細い立ち上がり）。画像 1 枚で 1.68m 分
    const seams = 4
    for (let i = 0; i < seams; i++) {
      const x = (i + 0.5) * SIZE / seams
      const panel = c.createLinearGradient(x - SIZE / seams / 2, 0, x + SIZE / seams / 2, 0)
      panel.addColorStop(0, 'rgba(255,255,255,0.06)')
      panel.addColorStop(0.5, 'rgba(0,0,0,0)')
      panel.addColorStop(1, 'rgba(0,0,0,0.05)')
      c.fillStyle = panel
      c.fillRect(x - SIZE / seams / 2, 0, SIZE / seams, SIZE)
      const seamX = i * SIZE / seams
      c.fillStyle = 'rgba(255,255,255,0.35)'
      c.fillRect(seamX, 0, 2, SIZE)
      c.fillStyle = 'rgba(0,0,0,0.3)'
      c.fillRect(seamX + 2, 0, 3, SIZE)
      b.fillStyle = '#e8e8e8'
      b.fillRect(seamX - 1, 0, 4, SIZE)
    }
    grain(c, random, 4000, 0.03)
    return finish(color.canvas, bump.canvas, 1.68, maxAnisotropy)
  }

  // 段になって重なる屋根材（シングル材 / 瓦）
  const rows = kind === 'shingle' ? 8 : 6
  const rowHeight = SIZE / rows
  const tabs = kind === 'shingle' ? 6 : 8
  const tabWidth = SIZE / tabs
  for (let row = 0; row < rows; row++) {
    const y = row * rowHeight
    const offset = row % 2 === 0 ? 0 : tabWidth / 2
    for (let tab = -1; tab <= tabs; tab++) {
      const x = tab * tabWidth + offset
      const tone = kind === 'shingle' ? 215 + Math.floor(random() * 40) : 228 + Math.floor(random() * 22)
      c.fillStyle = `rgb(${tone},${tone},${tone})`
      if (kind === 'kawara') {
        // 瓦：丸みのある波。山が明るく、谷が暗い
        const wave = c.createLinearGradient(x, 0, x + tabWidth, 0)
        wave.addColorStop(0, `rgb(${tone - 40},${tone - 40},${tone - 38})`)
        wave.addColorStop(0.5, `rgb(${tone},${tone},${tone})`)
        wave.addColorStop(1, `rgb(${tone - 40},${tone - 40},${tone - 38})`)
        c.fillStyle = wave
        const bwave = b.createLinearGradient(x, 0, x + tabWidth, 0)
        bwave.addColorStop(0, '#505050')
        bwave.addColorStop(0.5, '#d0d0d0')
        bwave.addColorStop(1, '#505050')
        b.fillStyle = bwave
        b.fillRect(x, y, tabWidth, rowHeight)
      }
      c.fillRect(x, y, tabWidth, rowHeight)
      if (kind === 'shingle') {
        // シングル材：表面のざらつき（石粒）と、1 枚ずつの切れ目
        c.fillStyle = 'rgba(0,0,0,0.35)'
        c.fillRect(x, y, 2, rowHeight)
        b.fillStyle = '#404040'
        b.fillRect(x, y, 2, rowHeight)
      }
    }
    // 上の段の下端の影（重なりの段差）
    const shade = c.createLinearGradient(0, y, 0, y + rowHeight)
    shade.addColorStop(0, 'rgba(0,0,0,0.4)')
    shade.addColorStop(0.18, 'rgba(0,0,0,0)')
    c.fillStyle = shade
    c.fillRect(0, y, SIZE, rowHeight)
    const ramp = b.createLinearGradient(0, y, 0, y + rowHeight)
    ramp.addColorStop(0, 'rgba(0,0,0,0.6)')
    ramp.addColorStop(0.15, 'rgba(0,0,0,0)')
    ramp.addColorStop(1, 'rgba(255,255,255,0.35)')
    b.fillStyle = ramp
    b.fillRect(0, y, SIZE, rowHeight)
  }
  grain(c, random, kind === 'shingle' ? 60000 : 12000, kind === 'shingle' ? 0.18 : 0.05)
  if (kind === 'shingle') grain(b, random, 40000, 0.3)
  return finish(color.canvas, bump.canvas, kind === 'shingle' ? 1.6 : 1.5, maxAnisotropy)
}

// ---------------------------------------------------------------------
// ドア（木目 + 2 枚の鏡板の彫り込み）。画像 1 枚 = ドア 1 枚
// ---------------------------------------------------------------------
export function createDoorTextures(maxAnisotropy: number): SurfaceTextures {
  const { color, bump } = canvasPair()
  const random = seeded(9091)
  const c = color.context
  const b = bump.context
  c.fillStyle = '#ffffff'
  c.fillRect(0, 0, SIZE, SIZE)
  // 縦に流れる木目
  for (let i = 0; i < 160; i++) {
    c.strokeStyle = `rgba(90,60,30,${0.04 + random() * 0.08})`
    c.lineWidth = 0.8 + random() * 2
    const x = random() * SIZE
    c.beginPath()
    c.moveTo(x, 0)
    c.bezierCurveTo(x + (random() - 0.5) * 14, SIZE * 0.33, x + (random() - 0.5) * 14, SIZE * 0.66, x + (random() - 0.5) * 8, SIZE)
    c.stroke()
  }
  b.fillStyle = '#9a9a9a'
  b.fillRect(0, 0, SIZE, SIZE)
  // 鏡板（上下 2 枚）。枠より一段へこませる
  const panels = [[0.18, 0.08, 0.64, 0.36], [0.18, 0.52, 0.64, 0.4]]
  for (const [px, py, pw, ph] of panels) {
    const x = px * SIZE, y = py * SIZE, w = pw * SIZE, h = ph * SIZE
    c.fillStyle = 'rgba(0,0,0,0.07)'
    c.fillRect(x, y, w, h)
    c.strokeStyle = 'rgba(0,0,0,0.28)'
    c.lineWidth = 3
    c.strokeRect(x, y, w, h)
    c.strokeStyle = 'rgba(255,255,255,0.18)'
    c.lineWidth = 2
    c.strokeRect(x + 4, y + 4, w - 8, h - 8)
    b.fillStyle = '#5a5a5a'
    b.fillRect(x, y, w, h)
    b.strokeStyle = '#2a2a2a'
    b.lineWidth = 5
    b.strokeRect(x, y, w, h)
  }
  grain(c, random, 6000, 0.04)
  return finish(color.canvas, bump.canvas, 1, maxAnisotropy)
}

/** 基礎のコンクリート */
export function createConcreteTextures(maxAnisotropy: number): SurfaceTextures {
  const { color, bump } = canvasPair()
  const random = seeded(4421)
  color.context.fillStyle = '#ffffff'
  color.context.fillRect(0, 0, SIZE, SIZE)
  bump.context.fillStyle = '#808080'
  bump.context.fillRect(0, 0, SIZE, SIZE)
  grain(color.context, random, 50000, 0.14)
  grain(bump.context, random, 50000, 0.3)
  return finish(color.canvas, bump.canvas, 1, maxAnisotropy)
}

/** 縦に並ぶ板（焼杉の外壁・ウッドデッキ・格子）。1 枚 = 幅 0.12m、画像 1 枚で 0.96m 分。色は使う側で付ける */
export function createBoardTextures(maxAnisotropy: number): SurfaceTextures {
  const { color, bump } = canvasPair()
  const random = seeded(6113)
  const c = color.context
  const b = bump.context
  const boards = 8
  const boardWidth = SIZE / boards
  for (let i = 0; i < boards; i++) {
    const x = i * boardWidth
    const tone = 222 + Math.floor(random() * 30)
    c.fillStyle = `rgb(${tone},${tone},${tone})`
    c.fillRect(x, 0, boardWidth, SIZE)
    b.fillStyle = '#a0a0a0'
    b.fillRect(x, 0, boardWidth, SIZE)
    // 木目（縦に流れる、少し波打つ筋）
    for (let g = 0; g < 14; g++) {
      c.strokeStyle = `rgba(0,0,0,${0.05 + random() * 0.1})`
      c.lineWidth = 0.6 + random() * 1.6
      const gx = x + 4 + random() * (boardWidth - 8)
      c.beginPath()
      c.moveTo(gx, 0)
      c.bezierCurveTo(gx + (random() - 0.5) * 8, SIZE * 0.35, gx + (random() - 0.5) * 8, SIZE * 0.7, gx, SIZE)
      c.stroke()
    }
    // 板と板のすき間（暗く、奥まって見える）
    c.fillStyle = 'rgba(0,0,0,0.55)'
    c.fillRect(x, 0, 3, SIZE)
    b.fillStyle = '#202020'
    b.fillRect(x, 0, 3, SIZE)
  }
  grain(c, random, 12000, 0.06)
  return finish(color.canvas, bump.canvas, 0.96, maxAnisotropy)
}
