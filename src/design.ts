// =====================================================================
// 体験の中で選んだもの（壁・床・庭・時間帯・家具・注文）を、画面をまたいで受け渡す
//   H-04 … 壁・床・庭（季節）を saveDesign で保存
//   H-05 … 上から見た配置の画像と、置いた家具の名前を保存
//   H-07 … 注文番号と合計を保存
//   H-08 … これらをまとめて「あなたの家」として見せ、運用 API に完成状態（snapshot）を送る
// どれも sessionStorage（ブラウザのタブを閉じると消える）に入れる。
// =====================================================================
import { selectedGenre } from './genre'
import { savedTimeOfDay } from './timeOfDay'

export type DesignChoice = { name: string; color: number; insideColor?: number; woodGrain?: boolean }
export type Design = { wall?: DesignChoice; floor?: DesignChoice; garden?: { name: string; index: number } }
export type Order = { orderId: string; total: number; sessionId?: number; items: Array<{ name: string; count: number; price: number }> }

const DESIGN_KEY = 'holoHouseDesign'
const IMAGE_KEY = 'holoHousePlanImage'
const FURNITURE_KEY = 'holoHouseFurnitureNames'
const ORDER_KEY = 'holoHouseOrder'

function read<T>(key: string): T | null {
  try { return JSON.parse(sessionStorage.getItem(key) ?? 'null') as T | null } catch { return null }
}
function write(key: string, value: unknown) {
  try { sessionStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value)) } catch { /* 入りきらないときは保存しない */ }
}

export const saveDesign = (design: Design) => write(DESIGN_KEY, design)
export const readDesign = () => read<Design>(DESIGN_KEY) ?? {}

/** H-05 の上から見た配置の画像（JPEG の data URL） */
export const savePlanImage = (dataUrl: string) => write(IMAGE_KEY, dataUrl)
export const readPlanImage = () => sessionStorage.getItem(IMAGE_KEY)

/** H-05 で置いた家具の名前と数 */
export const saveFurniture = (names: Array<{ name: string; count: number }>) => write(FURNITURE_KEY, names)
export const readFurniture = () => read<Array<{ name: string; count: number }>>(FURNITURE_KEY) ?? []

/** H-05 で置いた家具の 3D（形・位置・向き）をそのまま覚えておく。H-08 で同じ配置を出す */
const LAYOUT_KEY = 'holoHouseFurnitureLayout'
export const saveLayout = (objects: object[]) => write(LAYOUT_KEY, objects)
export const readLayout = () => read<object[]>(LAYOUT_KEY) ?? []

/** H-04 の庭（季節）と同じ色 */
export const SEASONS = [
  { sky: 0x9bcde2, grass: 0x8cb66f, flower: 0xe58d9b },
  { sky: 0x73bfe8, grass: 0x5b9a48, flower: 0xf0cf64 },
  { sky: 0xe5b38d, grass: 0x9a884e, flower: 0xd87c45 },
  { sky: 0xb9cad7, grass: 0xc5d2d0, flower: 0xd8e3e4 },
]

type DesignTarget = {
  wallMaterials: Array<{ color: { setHex(v: number): unknown } }>
  floorMaterial: { color: { setHex(v: number): unknown }; map: unknown; needsUpdate: boolean }
  seasons: { grassMaterial: { color: { setHex(v: number): unknown } }; petalMaterials: Array<{ color: { setHex(v: number): unknown } }> }
}
/** H-04 で選んだ壁・床・庭（季節）を、家のモデルに反映する（H-05・H-08 で使う） */
export function applyDesign(model: DesignTarget, design: Design = readDesign()) {
  const [exterior, interior] = model.wallMaterials
  if (design.wall) {
    exterior.color.setHex(design.wall.color)
    interior.color.setHex(design.wall.insideColor ?? design.wall.color)
  }
  if (design.floor) {
    model.floorMaterial.color.setHex(design.floor.color)
    if (!design.floor.woodGrain) model.floorMaterial.map = null
    model.floorMaterial.needsUpdate = true
  }
  const season = SEASONS[design.garden?.index ?? 0] ?? SEASONS[0]
  model.seasons.grassMaterial.color.setHex(season.grass)
  model.seasons.petalMaterials.forEach((m) => m.color.setHex(season.flower))
  return season
}

export const saveOrder = (order: Order) => write(ORDER_KEY, order)
export const readOrder = () => read<Order>(ORDER_KEY)

const TIME_LABEL = { morning: '朝', day: '昼', evening: '夕方', night: '夜' } as const

/** 運用 API に送る「完成状態」（sessions.snapshot。形式は未定なので、読みやすい JSON にする） */
export function buildSnapshot(thumbnail: string | null) {
  const design = readDesign()
  return JSON.stringify({
    version: 1,
    savedAt: new Date().toISOString(),
    genre: selectedGenre()?.style ?? null,
    wall: design.wall?.name ?? null,
    floor: design.floor?.name ?? null,
    garden: design.garden?.name ?? null,
    timeOfDay: TIME_LABEL[savedTimeOfDay()],
    furniture: readFurniture(),
    orderId: readOrder()?.orderId ?? null,
    thumbnail, // 小さな縮小画像（JPEG の data URL）。不要なら null
  })
}

/** 次の体験のために、選んだものを全部消す（H-08 から H-01 に戻るとき） */
export function clearExperience() {
  for (const key of [DESIGN_KEY, IMAGE_KEY, FURNITURE_KEY, LAYOUT_KEY, ORDER_KEY, 'holoHouseSelectedGenre', 'holoHouseTimeOfDay', 'holoHouseStripeReturn']) sessionStorage.removeItem(key)
}
