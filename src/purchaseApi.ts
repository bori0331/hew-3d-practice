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
//      API に繋がらなければ、3 と同じように端末にためて、あとで送ります。
//      退避データの商品（id が tansu など）は DB に無いので、支払えても記録されません。
//      展示では使わない想定です。
//   3. 仮の成功（API にも繋がらないとき）
//      0.9 秒待って成功を返します。体験を止めないための退避です。
//      DB の商品なら、端末にためておき、つながったら 1 の API へ送ります（purchaseQueue.ts）。
// =====================================================================

import { MathUtils } from 'three'
import { checkApi, createPurchase, createSession } from './holoApi'
import { queuePurchase, removePurchase, type PendingPurchase } from './purchaseQueue'

export type OrderLine = { id: string; name: string; price: number; count: number }
export type PurchaseResult =
  | { ok: true; orderId: string; total: number; sessionId?: number }
  | { ok: false; message: string }
  | { ok: 'redirecting' } // Stripe の決済ページへ移動中

const API_URL = (import.meta.env.VITE_STRIPE_API_URL as string | undefined)?.replace(/\/$/, '')

/** 「商品と個数」から、API に記録する購入を作る。退避データの商品（id が tansu など）は DB に無いので null を返す。 */
function newPurchase(lines: { id: string; count: number }[]): PendingPurchase | null {
  // count 個ぶん item_id を並べて送る。金額は送らない（サーバが items.price を複製する）
  const itemIds = lines.flatMap((line) => Array<number>(line.count).fill(Number(line.id)))
  if (itemIds.length === 0 || !itemIds.every(Number.isInteger)) return null
  // crypto.randomUUID() は localhost か https でしか使えないので、three.js のものを使う
  return { requestId: MathUtils.generateUUID(), itemIds, confirmedAt: Date.now() }
}

export async function submitPurchase(lines: OrderLine[]): Promise<PurchaseResult> {
  // ---- 1. HOLO HOUSE の API に記録する（既定の経路） ----
  if (!API_URL) {
    const purchase = newPurchase(lines)
    try {
      if (!purchase) throw new Error('商品IDが本データのものではありません')
      await checkApi()
      const sessionId = await createSession()
      purchase.sessionId = sessionId
      const { total } = await createPurchase(sessionId, purchase.itemIds, purchase.requestId)
      return { ok: true, orderId: `HH-${String(sessionId).padStart(4, '0')}`, total, sessionId }
    } catch (err) {
      console.warn('[holo] API への記録に失敗しました。仮の購入で続行します', err)
      if (purchase) queuePurchase(purchase)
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
 * 先に端末にためてから送るので、API が止まっていても、途中で画面を閉じても、あとで送られる（purchaseQueue.ts）。
 * 戻ってきた画面を読み込み直しても二重に記録しないよう、決済ごとに購入の番号を端末に覚えておく。
 */
async function recordStripePurchase(checkoutId: string, items: { id: string; count: number }[]): Promise<number | undefined> {
  const key = `holoHouseStripePurchase:${checkoutId}`
  try {
    const purchase = loadStripePurchase(key) ?? newPurchase(items)
    if (!purchase) throw new Error('DB に記録できる商品がありません')
    const remember = () => {
      try {
        localStorage.setItem(key, JSON.stringify(purchase))
      } catch {
        /* 覚えられなくても、記録は続ける */
      }
    }
    remember()
    queuePurchase(purchase)
    await checkApi()
    purchase.sessionId ??= await createSession()
    remember()
    await createPurchase(purchase.sessionId, purchase.itemIds, purchase.requestId)
    removePurchase(purchase)
    return purchase.sessionId
  } catch (err) {
    console.warn('[holo] Stripe の支払いは完了しましたが、まだ DB に記録できていません', err)
    return undefined
  }
}

function loadStripePurchase(key: string): PendingPurchase | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as PendingPurchase | null
  } catch {
    return null
  }
}

/** Stripe の支払いを終えて戻ってきたところか */
export const isStripeReturn = () => Boolean(API_URL && new URLSearchParams(window.location.search).get('session_id'))

/** 支払いは済んでいるはずだが、まだ確かめられない。もう一度支払わせずに、確認だけをやり直す */
type Unconfirmed = { ok: 'unconfirmed' }

/** Stripe から戻ってきたとき：null＝戻りではない / 結果＝完了・キャンセル・まだ確かめられない */
export async function checkReturnFromStripe(): Promise<PurchaseResult | Unconfirmed | null> {
  const params = new URLSearchParams(window.location.search)
  if (params.get('canceled')) return { ok: false, message: '決済がキャンセルされました。' }
  const sessionId = params.get('session_id')
  if (!sessionId || !API_URL) return null
  // session_id 付きで戻るのは、Stripe で支払いを終えたときだけ。
  // だから、ここから先で確認できなくても「失敗」とは言わない（言うと、もう一度支払ってしまう）
  try {
    const response = await fetch(`${API_URL}/status?session_id=${encodeURIComponent(sessionId)}`, { signal: AbortSignal.timeout(10_000) })
    const data = await response.json()
    if (!response.ok || !data.paid) throw new Error(data.message ?? '支払い済みになっていません')
    const recorded = await recordStripePurchase(sessionId, data.items ?? [])
    return { ok: true, orderId: data.orderId, total: data.total, sessionId: recorded }
  } catch (err) {
    console.warn('[holo] Stripe の支払いをまだ確認できません', err)
    return { ok: 'unconfirmed' }
  }
}
