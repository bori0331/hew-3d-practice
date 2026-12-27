// =====================================================================
// Stripe 用の小さなサーバー（Cloudflare Worker）
//   秘密鍵（sk_test_...）はブラウザに置けないので、ここだけで使います。
//   POST /checkout        … 購入内容から Stripe Checkout の決済ページを作り、その URL を返す
//   GET  /status?session_id=… … 決済が済んだか確認して、注文番号・合計・買った品を返す
//   金額はブラウザから送られた値を使わず、catalog.ts の価格で計算し直します（改ざん防止）。
// =====================================================================
import { STRIPE_ITEMS } from './catalog'

type Env = {
  STRIPE_SECRET_KEY: string // wrangler secret put STRIPE_SECRET_KEY
  ALLOWED_ORIGIN: string // 例：https://<ユーザー名>.github.io
}

// ALLOWED_ORIGIN に加えて、手元の確認用に localhost / 127.0.0.1 はポート番号に関係なく許可する
let requestOrigin = ''
const isAllowed = (origin: string, env: Env) =>
  origin === env.ALLOWED_ORIGIN || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)

const json = (body: unknown, env: Env, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': isAllowed(requestOrigin, env) ? requestOrigin : env.ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  })

async function stripe(env: Env, path: string, init: { method: 'GET' | 'POST'; form?: URLSearchParams }) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: init.form,
  })
  const data = (await response.json()) as any
  if (!response.ok) throw new Error(data?.error?.message ?? 'Stripe error')
  return data
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    requestOrigin = request.headers.get('Origin') ?? ''
    if (request.method === 'OPTIONS') return json(null, env, 204)

    try {
      // ---- 決済ページを作る ----
      if (request.method === 'POST' && url.pathname === '/checkout') {
        const { lines, returnUrl } = (await request.json()) as { lines: { id: string; count: number; price?: number }[]; returnUrl: string }
        if (!isAllowed(new URL(returnUrl).origin, env)) return json({ message: '戻り先が不正です' }, env, 400)

        const form = new URLSearchParams()
        form.set('mode', 'payment')
        form.set('locale', 'ja')
        const bought: string[] = []
        let i = 0
        for (const line of lines) {
          const item = STRIPE_ITEMS.get(line.id)
          const count = Math.floor(Number(line.count))
          if (!item || !(count >= 1 && count <= 99)) return json({ message: `不明な商品：${line.id}` }, env, 400)
          // 画面で見た値段と請求額が食い違わないようにする
          if (line.price !== undefined && line.price !== item.price)
            return json({ message: `「${item.name}」の値段が決済サーバーと違います。` }, env, 409)
          bought.push(`${line.id}:${count}`)
          form.set(`line_items[${i}][quantity]`, String(count))
          form.set(`line_items[${i}][price_data][currency]`, 'jpy')
          form.set(`line_items[${i}][price_data][unit_amount]`, String(item.price)) // 円はそのままの数（小数なし）
          form.set(`line_items[${i}][price_data][product_data][name]`, item.name)
          i++
        }
        if (i === 0) return json({ message: '商品がありません' }, env, 400)

        // 何を買ったかを Stripe 側に覚えておいてもらい、支払い後に /status で返す（DB に記録するため）
        const itemsText = bought.join(',')
        if (itemsText.length > 500) return json({ message: '商品の種類が多すぎます' }, env, 400) // Stripe の上限
        form.set('metadata[items]', itemsText)

        const back = new URL(returnUrl)
        back.searchParams.set('screen', 'H07')
        form.set('success_url', `${back}&session_id={CHECKOUT_SESSION_ID}`)
        form.set('cancel_url', `${back}&canceled=1`)

        const session = await stripe(env, 'checkout/sessions', { method: 'POST', form })
        return json({ url: session.url }, env)
      }

      // ---- 決済が済んだか確認 ----
      if (request.method === 'GET' && url.pathname === '/status') {
        const id = url.searchParams.get('session_id') ?? ''
        if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return json({ message: 'session_id が不正です' }, env, 400)
        const session = await stripe(env, `checkout/sessions/${id}`, { method: 'GET' })
        const itemsText: string = session.metadata?.items ?? ''
        const items = itemsText.split(',').filter(Boolean).map((text) => {
          const [itemId, count] = text.split(':')
          return { id: itemId, count: Number(count) }
        })
        return json({ paid: session.payment_status === 'paid', orderId: `HH-${id.slice(-6).toUpperCase()}`, total: session.amount_total, items }, env)
      }

      return json({ message: 'Not found' }, env, 404)
    } catch (error) {
      return json({ message: error instanceof Error ? error.message : 'サーバーエラー' }, env, 500)
    }
  },
}
