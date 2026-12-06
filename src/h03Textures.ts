// H-03 用：画像ファイルを使わず、コードで「木目の床」と「塗り壁」のテクスチャを作るファイルです。
import * as THREE from 'three'

/** 床の木の色（HSL）。ジャンルごとに変えられます。 */
export type FloorTone = { hue: number; saturation: number; lightness: number }

/** 乱数を毎回同じ並びにする関数（毎回同じ木目になる）。 */
function createRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function createCanvas(size: number) {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is not available')
  return { canvas, context }
}

// ---------------------------------------------------------------
// 床（フローリング）
// ---------------------------------------------------------------

type GrainLine = { y: number; width: number; alpha: number; phase: number; amplitude: number; dark: boolean }
type Plank = { x: number; y: number; length: number; height: number; hue: number; saturation: number; lightness: number; grains: GrainLine[] }

/** 板の配置（位置・色・木目の線）を先に決めておく。色用・凹凸用・粗さ用で同じ配置を使うため。 */
function createPlanks(size: number, tone: FloorTone): Plank[] {
  const random = createRandom(20260601)
  const rows = 16 // 1枚のテクスチャに並べる板の列数
  const rowHeight = size / rows
  const plankLength = size / 2 // 板の長さ（2枚で1周するので、つなぎ目なく繰り返せる）
  const planks: Plank[] = []

  for (let row = 0; row < rows; row++) {
    const offset = random() * plankLength // 列ごとに板の継ぎ目をずらす
    for (let i = 0; i < 2; i++) {
      const grains: GrainLine[] = []
      for (let g = 0; g < 26; g++) {
        grains.push({
          y: random() * rowHeight,
          width: 0.6 + random() * 1.6,
          alpha: 0.05 + random() * 0.16,
          phase: random() * Math.PI * 2,
          amplitude: 0.6 + random() * 2.2,
          dark: random() > 0.35,
        })
      }
      planks.push({
        x: offset + i * plankLength,
        y: row * rowHeight,
        length: plankLength,
        height: rowHeight,
        hue: tone.hue + (random() - 0.5) * 6,
        saturation: tone.saturation + (random() - 0.5) * 8,
        lightness: tone.lightness + (random() - 0.5) * 11,
        grains,
      })
    }
  }
  return planks
}

type FloorMode = 'color' | 'bump' | 'roughness'

function drawFloor(context: CanvasRenderingContext2D, size: number, planks: Plank[], mode: FloorMode) {
  // 隙間（板と板の境目）の色
  context.fillStyle = mode === 'color' ? '#2a1a10' : mode === 'bump' ? '#202020' : '#ffffff'
  context.fillRect(0, 0, size, size)

  const gap = Math.max(2, size / 700)
  for (const plank of planks) {
    // 右端からはみ出す板は、反対側にも描いて繰り返しの継ぎ目を消す
    for (const shift of [0, -size]) {
      context.save()
      context.translate(plank.x + shift, plank.y)
      context.beginPath()
      context.rect(gap / 2, gap / 2, plank.length - gap, plank.height - gap)
      context.clip()

      if (mode === 'color') context.fillStyle = `hsl(${plank.hue} ${plank.saturation}% ${plank.lightness}%)`
      else if (mode === 'bump') context.fillStyle = `hsl(0 0% ${64 + (plank.lightness % 5)}%)`
      else context.fillStyle = `hsl(0 0% ${52 + (plank.lightness % 6)}%)` // 粗さ：ニスを塗った半つや
      context.fillRect(0, 0, plank.length, plank.height)

      // 木目の線
      for (const grain of plank.grains) {
        context.beginPath()
        for (let x = 0; x <= plank.length; x += 24) {
          const y = grain.y + Math.sin(x * 0.012 + grain.phase) * grain.amplitude
          if (x === 0) context.moveTo(x, y)
          else context.lineTo(x, y)
        }
        context.lineWidth = grain.width
        if (mode === 'color') context.strokeStyle = grain.dark ? `rgba(60, 32, 14, ${grain.alpha})` : `rgba(255, 238, 205, ${grain.alpha * 0.7})`
        else context.strokeStyle = grain.dark ? `rgba(0, 0, 0, ${grain.alpha * 0.6})` : `rgba(255, 255, 255, ${grain.alpha * 0.4})`
        context.stroke()
      }
      context.restore()
    }
  }
}

/** 木目のフローリング用テクスチャ（色・凹凸・粗さ）。1枚で約 2.4m 四方を表します。 */
export function createWoodFloorTextures(tone: FloorTone, maxAnisotropy: number) {
  const size = 2048
  const planks = createPlanks(size, tone)
  const make = (mode: FloorMode) => {
    const { canvas, context } = createCanvas(size)
    drawFloor(context, size, planks, mode)
    const texture = new THREE.CanvasTexture(canvas)
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.anisotropy = Math.min(8, maxAnisotropy)
    if (mode === 'color') texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }
  return { map: make('color'), bumpMap: make('bump'), roughnessMap: make('roughness'), metersPerTile: 2.4 }
}

// ---------------------------------------------------------------
// 壁・天井（白い塗装壁）
// ---------------------------------------------------------------

/** ほんの少しザラつきのある白い壁のテクスチャ。1枚で約 1.2m 四方。 */
export function createWallTextures(maxAnisotropy: number) {
  const size = 512
  const random = createRandom(777)

  const makeNoise = (base: number, amount: number, srgb: boolean) => {
    // 小さい画像にノイズを描いて拡大し、なめらかなムラにする
    const small = createCanvas(128)
    const image = small.context.createImageData(128, 128)
    for (let i = 0; i < image.data.length; i += 4) {
      const value = base + (random() - 0.5) * amount
      image.data[i] = value
      image.data[i + 1] = value
      image.data[i + 2] = value
      image.data[i + 3] = 255
    }
    small.context.putImageData(image, 0, 0)

    const { canvas, context } = createCanvas(size)
    context.imageSmoothingEnabled = true
    context.drawImage(small.canvas, 0, 0, size, size)
    const texture = new THREE.CanvasTexture(canvas)
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.anisotropy = Math.min(8, maxAnisotropy)
    if (srgb) texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }

  // 色：ほぼ白（材質の color と掛け算される）／凹凸：弱いザラつき
  return { map: makeNoise(244, 14, true), bumpMap: makeNoise(128, 90, false), metersPerTile: 1.2 }
}

/** 元のテクスチャを複製して、繰り返し回数だけ変えたものを返す（壁ごとにサイズが違うため）。 */
export function cloneWithRepeat(texture: THREE.Texture, repeatX: number, repeatY: number) {
  const copy = texture.clone()
  copy.repeat.set(repeatX, repeatY)
  copy.needsUpdate = true
  return copy
}
