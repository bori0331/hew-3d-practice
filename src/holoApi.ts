// =====================================================================
// HOLO HOUSE の本データ（FastAPI + SQLite）とやり取りする部分。
//   契約は docs/07_API 契約.md。
//
//   商品カタログ : GET  /api/items        → shopData.ts の CATALOG に入る
//   体験の開始   : POST /api/sessions     → session_id が発行される
//   購入の記録   : POST /api/purchases    → purchases テーブルに残り、集計に反映される
//
// API が落ちていても体験が止まらないように、失敗したら呼び出し側で
// 固定データに退避します（展示では通信断が必ず起きるため）。
// =====================================================================

// VITE_HOLO_API_URL があればそれを使う。
// 無ければ、開発中（npm run dev）は同じアドレスの /api（vite.config.ts の proxy が 8000 へ中継）、
// ビルド後は http://localhost:8000 を直接呼ぶ。
const BASE = (
  (import.meta.env.VITE_HOLO_API_URL as string | undefined) ||
  (import.meta.env.DEV ? '' : 'http://localhost:8000')
).replace(/\/$/, '')

export type ApiItem = {
  item_id: number
  name: string
  price: number
  item_type: 'furniture' | 'wallpaper' | 'floor'
  category_id: number | null
  genre_id: number | null
  model_url: string
  license: string
  description: string
  grid_w: number
  grid_h: number
}

export type ApiCategory = { category_id: number; name: string }

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`)
  if (!res.ok) throw new Error(`${res.status} ${path}`)
  return (await res.json()) as T
}

/** 商品一覧。is_active が false のものは返ってこない。 */
export async function fetchItems(): Promise<ApiItem[]> {
  const data = await getJson<{ items: ApiItem[] }>('/api/items')
  return data.items
}

/** 家具カテゴリ（椅子・テーブル・照明・収納・装飾）。アイコンの振り分けに使う。 */
export async function fetchCategories(): Promise<ApiCategory[]> {
  const data = await getJson<{ categories: ApiCategory[] }>('/api/categories')
  return data.categories
}

/**
 * 体験を開始してセッションを発行する。
 * 購入はこの session_id に紐づくので、集計で「1回の体験で何点買われたか」が出せる。
 */
export async function createSession(): Promise<number> {
  const res = await fetch(`${BASE}/api/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'app', genre_id: 1, room_id: 1 }),
  })
  if (!res.ok) throw new Error(`${res.status} /api/sessions`)
  return (await res.json()).session_id as number
}

/**
 * 購入を記録する。
 * 金額は送らない。サーバが items.price を読み直して unit_price に複製する。
 * （あとから値段を変えても過去の履歴が書き換わらないようにするため）
 */
export async function createPurchase(
  sessionId: number,
  itemIds: number[],
): Promise<{ purchase_ids: number[]; total: number }> {
  const res = await fetch(`${BASE}/api/purchases`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId, items: itemIds.map((item_id) => ({ item_id })) }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail ?? `${res.status} /api/purchases`)
  return data
}

/** このセッションの購入が、もう記録されているか。 */
export async function hasPurchase(sessionId: number): Promise<boolean> {
  const data = await getJson<{ purchases: unknown[] }>(`/api/purchases?session_id=${sessionId}&limit=1`)
  return data.purchases.length > 0
}

/** 体験の終了を記録する。失敗しても体験は止めない。 */
export async function endSession(sessionId: number, operationCount = 0): Promise<void> {
  try {
    await fetch(`${BASE}/api/sessions/${sessionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ended: true, operation_count: operationCount }),
    })
  } catch {
    /* 記録できなくても画面は進める */
  }
}

/** 完成状態（H-08 の「あなたの家」）を体験の記録に残し、体験を終える。失敗しても画面は進める。 */
export async function saveSnapshot(sessionId: number, snapshot: string): Promise<boolean> {
  try {
    const response = await fetch(`${BASE}/api/sessions/${sessionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ snapshot, ended: true }),
    })
    return response.ok
  } catch {
    return false
  }
}
