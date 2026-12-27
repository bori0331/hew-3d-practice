// =====================================================================
// H-06（購入選択）と H-07（購入確認）で共有するデータ・道具
//   - 商品カタログ（仮データ）
//   - H-05 で「配置した品」を受け取る口（sessionStorage）
//   - H-06 で「選んだ品」を H-07 に渡す口（sessionStorage）
//   - 金額表示・商品アイコン
// =====================================================================

import { fetchCategories, fetchItems } from './holoApi'

/** カテゴリ。外装と庭は Ver1.0 送りにしたので外してあります（docs/05_Ver1.0以降の宿題.md）。
 *  DB の items.item_type も furniture / wallpaper / floor の3つだけです。 */
export type CategoryId = 'floor' | 'wallpaper' | 'furniture'
export const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'floor', label: '床' },
  { id: 'wallpaper', label: '壁紙' },
  { id: 'furniture', label: '家具' },
]
export const categoryLabel = (id: CategoryId) => CATEGORIES.find((c) => c.id === id)?.label ?? ''

type IconId = 'chest' | 'bed' | 'sofa' | 'lamp' | 'floor' | 'wallpaper' | 'roof' | 'flower'

export type ShopItem = {
  id: string
  name: string
  price: number // 1つあたりの金額（円）
  category: CategoryId
  icon: IconId // 画像が無いときに表示する仮アイコン
  imageUrl?: string // 商品画像があれば、これを優先して表示する
}

/**
 * 商品カタログ。
 *
 * ensureCatalog() が成功すると、DB（GET /api/items）の中身で置き換わります。
 * API に繋がらなければ、前回 DB から読み込んだ商品を使います。
 * 下の配列は、まだ一度も DB から読み込んでいない端末と、Stripe 決済モードで使う退避データです。
 * 展示では通信断が必ず起きるので、消さずに残してください。
 */
export let CATALOG: ShopItem[] = [
  { id: 'floor-oak', name: 'オーク調フローリング', price: 24800, category: 'floor', icon: 'floor' },
  { id: 'wall-white', name: 'ホワイト塗り壁紙', price: 9800, category: 'wallpaper', icon: 'wallpaper' },
  { id: 'tansu', name: 'タンス', price: 42800, category: 'furniture', icon: 'chest' },
  { id: 'bed', name: 'ベッド', price: 68000, category: 'furniture', icon: 'bed' },
  { id: 'sofa', name: '2人掛けソファ', price: 54800, category: 'furniture', icon: 'sofa' },
  { id: 'floor-lamp', name: 'フロアライト', price: 12800, category: 'furniture', icon: 'lamp' },
]

// ---------------------------------------------------------------
// 本データ（DB）の読み込み
// ---------------------------------------------------------------

/** 家具カテゴリ名 → 仮アイコン */
const ICON_BY_CATEGORY: Record<string, IconId> = {
  椅子: 'sofa', テーブル: 'chest', 照明: 'lamp', 収納: 'chest', 装飾: 'flower',
}

let catalogLoaded = false

/** DB から読み込んだ商品を覚えておく場所（localStorage）。ブラウザを閉じても残る */
const CACHE_KEY = 'holoHouseCatalog'

function loadCache(): ShopItem[] | null {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as ShopItem[] | null
  } catch {
    return null
  }
}

/**
 * DB から商品を読み込んで CATALOG を差し替える。
 * 画面を描く前に 1 回だけ呼ぶ（main.ts でやっています）。
 * 失敗しても例外は投げません。前回読み込んだ商品か、それも無ければ退避データで動きます。
 * fromApi は、API から読めたかどうか（読めたけれど商品が 0 件のときも true）。
 */
export async function ensureCatalog(): Promise<{ fromApi: boolean }> {
  if (catalogLoaded) return { fromApi: true }
  // Stripe を使うとき（VITE_STRIPE_API_URL あり）は DB の商品に差し替えない。
  // Stripe サーバーは下の退避データの id（floor-oak など）しか知らないため、
  // DB の番号の id で送ると「不明な商品」になって決済ページが開かなくなる。
  if (import.meta.env.VITE_STRIPE_API_URL) {
    console.log('[holo] Stripe 決済モードなので、商品は退避データを使います')
    return { fromApi: false }
  }
  // 前回読み込んだ商品があれば、先に入れておく。API から読めなければ、このまま動く
  const cache = loadCache()
  if (cache) CATALOG = cache
  try {
    const [items, categories] = await Promise.all([fetchItems(), fetchCategories()])
    if (items.length === 0) {
      console.warn('[holo] DB に商品が 1 件も登録されていません')
      return { fromApi: true } // API は動いているので、合う商品が無ければ H-05 で止めて登録を促す
    }

    const catName = new Map(categories.map((c) => [c.category_id, c.name]))
    CATALOG = items.map((it) => ({
      id: String(it.item_id),          // DB の item_id。購入時にそのまま送る
      name: it.name,
      price: it.price,
      category: it.item_type as CategoryId,
      icon:
        it.item_type === 'wallpaper' ? 'wallpaper'
        : it.item_type === 'floor' ? 'floor'
        : ICON_BY_CATEGORY[catName.get(it.category_id ?? -1) ?? ''] ?? 'chest',
    }))
    catalogLoaded = true
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(CATALOG))
    } catch {
      /* 保存できなくても、今の画面は動く */
    }
    console.log(`[holo] 商品 ${CATALOG.length} 件を DB から読み込みました`)
    return { fromApi: true }
  } catch (err) {
    console.warn(`[holo] API から商品を読めません。${cache ? '前回読み込んだ商品' : '退避データ'}で続行します`, err)
    return { fromApi: false }
  }
}

// ---------------------------------------------------------------
// H-05 から受け取る「配置した品」
//   sessionStorage の 'holoHousePlacedItems' に、次の形の JSON を入れてください。
//   例：[{"id":"tansu","count":1},{"id":"floor-lamp","count":2}]
//   id は上の CATALOG の id。count は置いた数。
// ---------------------------------------------------------------
export const PLACED_KEY = 'holoHousePlacedItems'
const SELECTION_KEY = 'holoHouseSelection'

export type PlacedEntry = { item: ShopItem; count: number }

/** デモ用：H-05 がまだ配置データを保存していないときに表示するサンプル。
 *  DB の商品が CATALOG に入っていれば、その先頭6件を使うので本物の商品が並びます。 */
function sampleRows(): { id: string; count: number }[] {
  // 家具だけに偏らないよう、3カテゴリから拾う
  const pick = (c: CategoryId, n: number) => CATALOG.filter((i) => i.category === c).slice(0, n)
  const chosen = [...pick('furniture', 4), ...pick('wallpaper', 1), ...pick('floor', 1)]
  const rows = (chosen.length > 0 ? chosen : CATALOG.slice(0, 6)).map((item) => ({ id: item.id, count: 1 }))
  return rows
}

function toEntries(rows: { id: string; count: number }[]): PlacedEntry[] {
  const entries: PlacedEntry[] = []
  for (const row of rows) {
    const item = CATALOG.find((c) => c.id === row.id)
    const count = Math.floor(Number(row.count))
    if (item && count >= 1) entries.push({ item, count })
  }
  return entries
}

/** 配置した品を読み込む。保存が無い（または読めない）ときは、サンプルを返す。 */
export function loadPlacedItems(): { entries: PlacedEntry[]; isSample: boolean } {
  try {
    const saved = sessionStorage.getItem(PLACED_KEY)
    if (saved) {
      const entries = toEntries(JSON.parse(saved) as { id: string; count: number }[])
      if (entries.length > 0) return { entries, isSample: false }
    }
  } catch {
    /* 読み込めない場合はサンプルを使う */
  }
  return { entries: toEntries(sampleRows()), isSample: true }
}

// ---------------------------------------------------------------
// H-06 → H-07 に渡す「選んだ品」（商品 id の配列）
// ---------------------------------------------------------------
export function loadSelection(): string[] {
  try {
    const saved = sessionStorage.getItem(SELECTION_KEY)
    if (saved) return (JSON.parse(saved) as string[]).filter((id) => typeof id === 'string')
  } catch {
    /* 無視 */
  }
  return []
}
export function saveSelection(ids: string[]) {
  try {
    sessionStorage.setItem(SELECTION_KEY, JSON.stringify(ids))
  } catch {
    /* 保存できなくても画面は動かす */
  }
}
export function clearSelection() {
  try {
    sessionStorage.removeItem(SELECTION_KEY)
  } catch {
    /* 無視 */
  }
}

// ---------------------------------------------------------------
// 表示用の道具
// ---------------------------------------------------------------
export const formatYen = (value: number) => `¥${value.toLocaleString('ja-JP')}`

/** 商品の小さな画像。imageUrl があればそれを、無ければ線画の仮アイコンを返す（HTML文字列）。 */
export function thumbnailHtml(item: ShopItem): string {
  if (item.imageUrl) return `<img class="thumb-image" src="${item.imageUrl}" alt="" />`
  return `<svg class="thumb-icon" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[item.icon]}</svg>`
}

const ICONS: Record<IconId, string> = {
  chest:
    '<rect x="14" y="10" width="36" height="42" rx="2"/><line x1="14" y1="24" x2="50" y2="24"/><line x1="14" y1="38" x2="50" y2="38"/><circle cx="32" cy="17" r="1.6"/><circle cx="32" cy="31" r="1.6"/><circle cx="32" cy="45" r="1.6"/><line x1="18" y1="52" x2="18" y2="56"/><line x1="46" y1="52" x2="46" y2="56"/>',
  bed: '<rect x="8" y="30" width="48" height="14" rx="2"/><rect x="8" y="18" width="6" height="30" rx="1"/><rect x="18" y="24" width="14" height="6" rx="2"/><line x1="8" y1="48" x2="8" y2="53"/><line x1="56" y1="44" x2="56" y2="53"/>',
  sofa: '<rect x="12" y="20" width="40" height="16" rx="4"/><rect x="8" y="30" width="10" height="16" rx="3"/><rect x="46" y="30" width="10" height="16" rx="3"/><rect x="16" y="34" width="32" height="12" rx="2"/><line x1="14" y1="46" x2="14" y2="51"/><line x1="50" y1="46" x2="50" y2="51"/>',
  lamp: '<path d="M20 10 L44 10 L38 28 L26 28 Z"/><line x1="32" y1="28" x2="32" y2="52"/><ellipse cx="32" cy="54" rx="10" ry="3"/>',
  floor:
    '<path d="M10 22 L54 22 L62 50 L2 50 Z"/><line x1="6" y1="32" x2="58" y2="32"/><line x1="4" y1="41" x2="60" y2="41"/><line x1="26" y1="22" x2="19" y2="50"/><line x1="40" y1="22" x2="47" y2="50"/>',
  wallpaper:
    '<rect x="10" y="10" width="44" height="44" rx="2"/><line x1="21" y1="10" x2="21" y2="54"/><line x1="32" y1="10" x2="32" y2="54"/><line x1="43" y1="10" x2="43" y2="54"/><circle cx="26.5" cy="24" r="1.4"/><circle cx="37.5" cy="38" r="1.4"/><circle cx="26.5" cy="46" r="1.4"/>',
  roof: '<path d="M6 30 L32 10 L58 30 Z"/><rect x="14" y="30" width="36" height="22"/><rect x="28" y="40" width="8" height="12"/>',
  flower:
    '<rect x="10" y="42" width="44" height="10" rx="2"/><line x1="20" y1="42" x2="20" y2="29"/><line x1="32" y1="42" x2="32" y2="23"/><line x1="44" y1="42" x2="44" y2="31"/><circle cx="20" cy="25" r="4"/><circle cx="32" cy="19" r="4"/><circle cx="44" cy="27" r="4"/>',
}

/** 文字列を HTML に安全に埋め込む */
export function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)
}
