// =====================================================================
// 購入内容を送信して、完了の返事を受け取る部分（遷移図の点線：購入内容を送信／完了の返事）
//
// 送り先は3通り。上から順に試します。
//   1. HOLO HOUSE の API（既定）
//      POST /api/sessions → POST /api/purchases
//      purchases テーブルに残るので、/history の購入履歴とランキングに反映されます。
//      デモの見せ場がここなので、通常はこの経路を使ってください。
//   2. Stripe のテスト決済（VITE_STRIPE_API_URL を設定したときだけ）
//      決済ページへ飛ぶため、インターネットと Cloudflare Worker が必要です。
//      支払いを確認できたら、1 と同じ API にも記録します（recordStripePurchase）。
//      展示では使わない想定です。
//   3. 仮の成功（API にも繋がらないとき）
//      0.9 秒待って成功を返すだけ。体験を止めないための退避です。
// =====================================================================

import { createPurchase, createSession, hasPurchase } from './holoApi'

export type OrderLine = { id: string; name: string; price: number; count: number }
export type PurchaseResult =
  | { ok: true; orderId: string; total: number; sessionId?: number }
  | { ok: false; message: string }
  | { ok: 'redirecting' } // Stripe の決済ページへ移動中

const API_URL = (import.meta.env.VITE_STRIPE_API_URL as string | undefined)?.replace(/\/$/, '')

/** 「商品と個数」を、API に送る item_id の並びにする。退避データの商品（id が tansu など）は DB に無いので例外になる。 */
function toItemIds(lines: { id: string; count: number }[]): number[] {
  return lines.flatMap(({ id, count }) => {
    const itemId = Number(id)
    if (!Number.isInteger(itemId)) throw new Error('商品IDが本データのものではありません')
    return Array<number>(count).fill(itemId)
  })
}

export async function submitPurchase(lines: OrderLine[]): Promise<PurchaseResult> {
  // ---- 1. HOLO HOUSE の API に記録する（既定の経路） ----
  if (!API_URL) {
    try {
      const sessionId = await createSession()
      // count 個ぶん item_id を並べて送る。金額は送らない（サーバが items.price を複製する）
      const { total } = await createPurchase(sessionId, toItemIds(lines))
      return { ok: true, orderId: `HH-${String(sessionId).padStart(4, '0')}`, total, sessionId }
    } catch (err) {
      console.warn('[holo] API への記録に失敗しました。仮の購入で続行します', err)
      // 下の「仮の実装」へ落ちる
    }
  }

  // ---- 2. Stripe のテスト決済（VITE_STRIPE_API_URL を設定したときだけ） ----
  if (API_URL) {
    try {
      const returnUrl = `${window.location.origin}${window.location.pathname}?screen=H07`
      const response = await fetch(`${API_URL}/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lines: lines.map(({ id, count, price }) => ({ id, count, price })), returnUrl }),
      })
      const data = await response.json()
      if (!response.ok || !data.url) return { ok: false, message: data.message ?? '送信に失敗しました。' }
      window.location.href = data.url // Stripe の決済ページへ
      return { ok: 'redirecting' }
    } catch {
      return { ok: false, message: '通信に失敗しました。' }
    }
  }

  // ---- 仮の実装（サーバーなし） ----
  await new Promise((resolve) => window.setTimeout(resolve, 900))
  const total = lines.reduce((sum, line) => sum + line.price * line.count, 0)
  const orderId = `HH-${Date.now().toString(36).toUpperCase().slice(-6)}`
  return { ok: true, orderId, total }
}

/**
 * Stripe で支払い済みの購入を DB に記録して、体験の session_id を返す。
 * 支払いはもう済んでいるので、記録に失敗しても購入は完了として扱う（undefined を返す）。
 * 戻ってきた画面を読み込み直しても二重に記録しないよう、使った session_id を端末に覚えておく。
 */
async function recordStripePurchase(checkoutId: string, items: { id: string; count: number }[]): Promise<number | undefined> {
  const key = `holoHouseStripe:${checkoutId}`
  try {
    const itemIds = toItemIds(items)
    if (itemIds.length === 0) throw new Error('決済サーバーから買った品が返ってきませんでした')
    const saved = Number(localStorage.getItem(key))
    if (saved && (await hasPurchase(saved))) return saved
    const sessionId = saved || (await createSession())
    localStorage.setItem(key, String(sessionId))
    await createPurchase(sessionId, itemIds)
    return sessionId
  } catch (err) {
    console.warn('[holo] Stripe の支払いは完了しましたが、DB に記録できませんでした', err)
    return undefined
  }
}

/** Stripe の支払いを終えて戻ってきたところか */
export const isStripeReturn = () => Boolean(API_URL && new URLSearchParams(window.location.search).get('session_id'))

/** Stripe から戻ってきたとき：null＝戻りではない / 結果＝完了 or 失敗 */
export async function checkReturnFromStripe(): Promise<PurchaseResult | null> {
  const params = new URLSearchParams(window.location.search)
  if (params.get('canceled')) return { ok: false, message: '決済がキャンセルされました。' }
  const sessionId = params.get('session_id')
  if (!sessionId || !API_URL) return null
  try {
    const response = await fetch(`${API_URL}/status?session_id=${encodeURIComponent(sessionId)}`)
    const data = await response.json()
    if (response.ok && data.paid) {
      const recorded = await recordStripePurchase(sessionId, data.items ?? [])
      return { ok: true, orderId: data.orderId, total: data.total, sessionId: recorded }
    }
    return { ok: false, message: data.message ?? '支払いが確認できませんでした。' }
  } catch {
    return { ok: false, message: '支払いの確認に失敗しました。' }
  }
}
