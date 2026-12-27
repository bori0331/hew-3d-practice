// =====================================================================
// 通信が切れている間の購入を端末にためて、つながったらまとめて送る
//
//   H-07 で「確定」 → API に送る → 記録できた       → おわり
//                                → 記録できなかった → ここにためる（localStorage）
//                                                     → 10 秒ごとに送り直す → 記録できたら消す
//
//   API に断られた購入も消しません。DB を入れ直している間は、正しい購入でも断られるためです。
//   たまっている分は、開発者ツールの Application → Local Storage で見られます
//   （holoHousePurchase: で始まるキー）。ブラウザを閉じても残ります。
// =====================================================================

import { checkApi, createPurchase, createSession, hasPurchase } from './holoApi'

export type PendingPurchase = {
  /** 購入 1 回ごとの番号。送り直すときも同じ番号を送る（同じ購入だと API が見分けられるように） */
  requestId: string
  /** 商品番号。同じ商品を 2 点買ったら 2 回並べる */
  itemIds: number[]
  /** 「確定」を押した時刻。古い順に送るために使う */
  confirmedAt: number
  /** セッション番号（作れていたときだけ入る）。送り直す前に、もう記録されているかを確かめるのに使う */
  sessionId?: number
}

/** 1 件ずつ別のキーに入れる。1 つの配列にまとめると、窓を 2 つ開いているときに片方の保存がもう片方を消してしまう */
const KEY_PREFIX = 'holoHousePurchase:'
const RETRY_MS = 10_000

function save(purchase: PendingPurchase) {
  localStorage.setItem(KEY_PREFIX + purchase.requestId, JSON.stringify(purchase))
}

function loadAll(): PendingPurchase[] {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(KEY_PREFIX))
    .map((key) => JSON.parse(localStorage.getItem(key)!) as PendingPurchase)
    .sort((a, b) => a.confirmedAt - b.confirmedAt)
}

/** 送れなかった購入をためる（Stripe で支払い済みの購入は、送る前にもためる） */
export function queuePurchase(purchase: PendingPurchase) {
  try {
    save(purchase)
    console.warn('[holo] 購入を端末にためました。API に繋がったら送ります')
  } catch (err) {
    console.error('[holo] 購入を端末に保存できませんでした。この購入は記録されません', purchase, err)
  }
}

/** 送れた購入を消す */
export function removePurchase(purchase: PendingPurchase) {
  localStorage.removeItem(KEY_PREFIX + purchase.requestId)
}

async function sendAll() {
  for (const purchase of loadAll()) {
    await checkApi() // 繋がらなければ例外になって、ここで終わる。残りは次の回に送る
    try {
      // 記録はできていて、返事だけ届かなかったこともある。もう一度送ると二重になるので、先に確かめる
      const recorded = purchase.sessionId !== undefined && (await hasPurchase(purchase.sessionId))
      if (!recorded) {
        purchase.sessionId ??= await createSession()
        save(purchase) // ここで画面が変わっても、次の回に同じセッションで確かめられるようにする
        await createPurchase(purchase.sessionId, purchase.itemIds, purchase.requestId)
      }
      removePurchase(purchase)
      console.log('[holo] ためていた購入を送りました', purchase)
    } catch (err) {
      // DB をバックアップから戻すと、前に作ったセッションは無くなっている。次の回に作り直す
      if (/session_id \d+ は存在しません/.test(String(err))) {
        delete purchase.sessionId
        save(purchase)
      }
      console.warn('[holo] 送れなかった購入を端末に残しました', purchase, err)
    }
  }
}

/** たまっている購入を送る。画面を開いたときに 1 回と、そのあと 10 秒ごと（main.ts から呼ぶ） */
export function startPurchaseQueue() {
  const flush = () => {
    // 送るのは一度に 1 つだけにする。窓が 2 つあるときや、前の回が 10 秒で終わらないときに重なると、二重に記録される。
    // locks が使えるのは localhost か https だけ。使えないときは、送らずに端末に残しておく
    navigator.locks
      ?.request('holoHousePurchase', { ifAvailable: true }, (lock) => (lock ? sendAll() : undefined))
      .catch((err) => console.warn('[holo] API に繋がらないので、ためた購入はまだ送れません', err))
  }
  flush()
  window.setInterval(flush, RETRY_MS)
}
