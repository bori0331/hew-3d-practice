// =====================================================================
// 購入内容を送信して、完了の返事を受け取る部分（遷移図の点線：購入内容を送信／完了の返事）
//   VITE_STRIPE_API_URL が設定されていれば Stripe（テスト決済）を使います。
//     確定 → Stripe の決済ページへ移動 → 支払い後に ?screen=H07&session_id=… で戻る
//     → checkReturnFromStripe() で支払い済みか確認して完了表示
//   設定されていなければ、今まで通り「0.9 秒待って成功」の仮の実装で動きます。
// =====================================================================

export type OrderLine = { id: string; name: string; price: number; count: number }
export type PurchaseResult =
  | { ok: true; orderId: string; total: number }
  | { ok: false; message: string }
  | { ok: 'redirecting' } // Stripe の決済ページへ移動中

const API_URL = (import.meta.env.VITE_STRIPE_API_URL as string | undefined)?.replace(/\/$/, '')

export async function submitPurchase(lines: OrderLine[]): Promise<PurchaseResult> {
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
