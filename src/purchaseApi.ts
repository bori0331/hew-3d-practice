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
//      この経路では DB に記録されません。展示では使わない想定です。
//   3. 仮の成功（API にも繋がらないとき）
//      0.9 秒待って成功を返します。体験を止めないための退避です。
//      DB の商品なら、端末にためておき、つながったら 1 の API へ送ります（purchaseQueue.ts）。
// =====================================================================

import { MathUtils } from 'three'
import { checkApi, createPurchase, createSession } from './holoApi'
import { queuePurchase, type PendingPurchase } from './purchaseQueue'

export type OrderLine = { id: string; name: string; price: number; count: number }
export type PurchaseResult =
  | { ok: true; orderId: string; total: number; sessionId?: number }
  | { ok: false; message: string }
  | { ok: 'redirecting' } // Stripe の決済ページへ移動中

const API_URL = (import.meta.env.VITE_STRIPE_API_URL as string | undefined)?.replace(/\/$/, '')

export async function submitPurchase(lines: OrderLine[]): Promise<PurchaseResult> {
  // ---- 1. HOLO HOUSE の API に記録する（既定の経路） ----
  if (!API_URL) {
    // count 個ぶん item_id を並べて送る。金額は送らない（サーバが items.price を複製する）
    const itemIds = lines.flatMap((line) => Array<number>(line.count).fill(Number(line.id)))
    const itemsFromDb = itemIds.every(Number.isInteger) // 退避データの商品（id が tansu など）は DB に無い
    // crypto.randomUUID() は localhost か https でしか使えないので、three.js のものを使う
    const purchase: PendingPurchase = { requestId: MathUtils.generateUUID(), itemIds, confirmedAt: Date.now() }
    try {
      if (!itemsFromDb) throw new Error('商品IDが本データのものではありません')
      await checkApi()
      const sessionId = await createSession()
      purchase.sessionId = sessionId
      const { total } = await createPurchase(sessionId, itemIds, purchase.requestId)
      return { ok: true, orderId: `HH-${String(sessionId).padStart(4, '0')}`, total, sessionId }
    } catch (err) {
      console.warn('[holo] API への記録に失敗しました。仮の購入で続行します', err)
      if (itemsFromDb) queuePurchase(purchase)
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
        body: JSON.stringify({ lines: lines.map(({ id, count }) => ({ id, count })), returnUrl }),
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

/** Stripe から戻ってきたとき：null＝戻りではない / 結果＝完了 or 失敗 */
export async function checkReturnFromStripe(): Promise<PurchaseResult | null> {
  const params = new URLSearchParams(window.location.search)
  if (params.get('canceled')) return { ok: false, message: '決済がキャンセルされました。' }
  const sessionId = params.get('session_id')
  if (!sessionId || !API_URL) return null
  try {
    const response = await fetch(`${API_URL}/status?session_id=${encodeURIComponent(sessionId)}`)
    const data = await response.json()
    if (response.ok && data.paid) return { ok: true, orderId: data.orderId, total: data.total }
    return { ok: false, message: data.message ?? '支払いが確認できませんでした。' }
  } catch {
    return { ok: false, message: '支払いの確認に失敗しました。' }
  }
}
