// =====================================================================
// H-07：購入確認
//   H-06 で選んだ品と合計金額を表示する画面。
//   ・「確定」→ 購入内容を送信して、完了の返事を受け取る（purchaseApi.ts）→ 完了表示
//   ・「戻る」または PREV → H-06 へ（選んだ内容はそのまま残る）
//   ・完了後は「最初の画面へ」または NEXT → H-01 へ
//   ・30 秒間操作がなければ H-01 へ戻る
// =====================================================================
import './shop.css'
import { categoryLabel, clearSelection, escapeHtml, formatYen, loadPlacedItems, loadSelection, thumbnailHtml } from './shopData'
import { goToScreen } from './navigation'
import { startIdleReturn } from './idleReturn'
import { checkReturnFromStripe, isStripeReturn, submitPurchase, type PurchaseResult } from './purchaseApi'
import { clearExperience, saveOrder } from './design'
import { sfx } from './sound'

// ---------------------------------------------------------------
// 1. データ：H-06 で選んだ品（配置した品の中から、選ばれた id だけ）
// ---------------------------------------------------------------
const { entries } = loadPlacedItems()
const selectedIds = loadSelection()
const chosen = entries.filter((entry) => selectedIds.includes(entry.item.id))
const totalPieces = chosen.reduce((sum, e) => sum + e.count, 0)
const totalPrice = chosen.reduce((sum, e) => sum + e.item.price * e.count, 0)

type State = 'confirm' | 'sending' | 'done'
let state: State = 'confirm'

// ---------------------------------------------------------------
// 2. 画面（HTML）
// ---------------------------------------------------------------
document.title = 'HOLO HOUSE | 購入確認 H-07'
const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <main class="shop-screen">
    <header class="shop-header">
      <div class="shop-logo"><span>HOLO HOUSE</span></div>
      <div class="shop-heading">
        <h1>購入確認</h1>
        <p>内容をご確認のうえ、「確定」を押してください</p>
      </div>
      <span class="screen-code">H-07 / PURCHASE CONFIRM</span>
    </header>

    <section class="shop-panel shop-panel--confirm" aria-label="購入内容の確認">
      <div class="confirm-list-box">
        <p class="box-title">購入する商品</p>
        <ul class="confirm-list" id="confirm-list"></ul>
      </div>

      <aside class="confirm-side">
        <div>
          <p class="summary-label" id="total-label">合計</p>
          <p class="summary-total is-big" id="total-price">¥0</p>
        </div>
        <span class="summary-spacer"></span>
        <p class="error-text" id="error-text" hidden></p>
        <div class="action-column">
          <button class="action-button is-primary" id="confirm-button" type="button">確定</button>
          <button class="action-button" id="back-button" type="button">戻る</button>
        </div>
      </aside>

      <div class="complete-overlay" id="complete-overlay" hidden>
        <span class="complete-icon" aria-hidden="true">✓</span>
        <h2>購入が完了しました</h2>
        <p id="complete-detail"></p>
        <button class="action-button is-primary" id="home-button" type="button">完成した家を見る</button>
      </div>
    </section>

    <nav class="shop-nav" aria-label="画面移動">
      <button class="nav-arrow nav-prev" id="prev-button" type="button"><span>戻る</span></button>
      <button class="nav-arrow nav-next" id="next-button" type="button" disabled><span>次へ</span></button>
    </nav>
    <p class="idle-notice" id="idle-notice" hidden></p>
    <p class="screen-message" id="screen-message" aria-live="polite"></p>
  </main>
`
const confirmList = document.querySelector<HTMLUListElement>('#confirm-list')!
const totalLabel = document.querySelector<HTMLElement>('#total-label')!
const totalPriceText = document.querySelector<HTMLElement>('#total-price')!
const errorText = document.querySelector<HTMLElement>('#error-text')!
const confirmButton = document.querySelector<HTMLButtonElement>('#confirm-button')!
const backButton = document.querySelector<HTMLButtonElement>('#back-button')!
const completeOverlay = document.querySelector<HTMLElement>('#complete-overlay')!
const completeDetail = document.querySelector<HTMLElement>('#complete-detail')!
const homeButton = document.querySelector<HTMLButtonElement>('#home-button')!
const prevButton = document.querySelector<HTMLButtonElement>('#prev-button')!
const nextButton = document.querySelector<HTMLButtonElement>('#next-button')!

// 一覧と合計を表示（スケッチの「画像 ～ 金額」の行）
if (chosen.length === 0) {
  confirmList.innerHTML = '<li class="empty-text">購入する商品が選ばれていません。<br />「戻る」を押して、商品を選んでください。</li>'
} else {
  confirmList.innerHTML = chosen
    .map(
      ({ item, count }) => `
        <li class="confirm-row">
          <span class="thumb">${thumbnailHtml(item)}</span>
          <div>
            <div class="confirm-name">${escapeHtml(item.name)}</div>
            <div class="confirm-sub"><span class="category-chip">${categoryLabel(item.category)}</span>${formatYen(item.price)} × ${count}</div>
          </div>
          <span class="confirm-price">${formatYen(item.price * count)}</span>
        </li>`,
    )
    .join('')
}
totalLabel.textContent = `合計（${chosen.length} 種類・${totalPieces} 点）`
totalPriceText.textContent = formatYen(totalPrice)
confirmButton.disabled = chosen.length === 0

// ---------------------------------------------------------------
// 3. 操作
// ---------------------------------------------------------------
/** 確定：購入内容を送信 → 完了の返事を受け取る */
const onConfirm = async () => {
  if (state !== 'confirm' || chosen.length === 0) return // 二重に押されても、1回だけ送る
  state = 'sending'
  errorText.hidden = true
  confirmButton.disabled = true
  backButton.disabled = true
  prevButton.disabled = true
  confirmButton.textContent = '送信中…'

  const result = await submitPurchase(chosen.map(({ item, count }) => ({ id: item.id, name: item.name, price: item.price, count })))
  showResult(result)
}

/** 送信の結果を画面に出す（Stripe から戻ってきたときもここを使う） */
function showResult(result: PurchaseResult) {
  if (result.ok === 'redirecting') {
    confirmButton.textContent = '決済ページへ移動中…'
    return
  }
  if (result.ok) {
    state = 'done'
    // H-08（完成・スナップショット）で見せるために、注文の中身を覚えておく
    saveOrder({ orderId: result.orderId, total: result.total, sessionId: result.sessionId, items: chosen.map(({ item, count }) => ({ name: item.name, count, price: item.price })) })
    clearSelection() // 購入が済んだので、選択はリセット
    sfx.confirm()
    completeDetail.innerHTML = `ご購入ありがとうございました。<br />注文番号：<strong>${escapeHtml(result.orderId)}</strong> ／ 合計 ${formatYen(result.total)}`
    completeOverlay.hidden = false
    confirmButton.disabled = true
    nextButton.disabled = false
    homeButton.focus()
    // 遷移図：「確定」で購入 → H-08。完了の表示を少し見せてから、自動で進む
    window.setTimeout(() => goToScreen('H08'), 2600)
  } else {
    // 失敗したら、もう一度「確定」を押せる状態に戻す
    state = 'confirm'
    errorText.textContent = `${result.message || '送信に失敗しました。'}もう一度お試しください。`
    errorText.hidden = false
    confirmButton.disabled = chosen.length === 0
    confirmButton.textContent = '確定'
    backButton.disabled = false
    prevButton.disabled = false
  }
}

// Stripe の決済ページから戻ってきたときは、支払い済みか確認して表示
if (isStripeReturn()) {
  // 確認が終わるまで「確定」を押せないようにする（二重に支払わないように）
  state = 'sending'
  confirmButton.disabled = true
  backButton.disabled = true
  prevButton.disabled = true
  confirmButton.textContent = '支払いを確認中…'
}
const STRIPE_WAIT_MS = 60_000
const returnedAt = Date.now()
async function confirmStripeReturn() {
  const result = await checkReturnFromStripe()
  if (!result) return
  if (result.ok === 'unconfirmed') {
    // 「確定」は押せないままにして、確認だけをやり直す。URL も残すので、読み込み直しても続きから確認できる
    if (Date.now() - returnedAt > STRIPE_WAIT_MS) {
      // いつまでも待たせない。確認と記録は裏で続ける（purchaseApi.ts の startStripeRecheck）
      clearExperience()
      clearSelection() // 選んだ品を残すと、同じ品をもう一度支払えてしまう
      goToScreen('H01')
      return
    }
    errorText.textContent = '支払いの結果をまだ確認できません。もう一度支払わずに、このままお待ちください。1分たっても確認できないときは最初の画面に戻り、確認できしだい自動で記録します。'
    errorText.hidden = false
    window.setTimeout(confirmStripeReturn, 3000)
    return
  }
  errorText.hidden = true
  history.replaceState(null, '', `${window.location.pathname}?screen=H07`) // 再読み込みで二重表示しないように
  showResult(result)
}
confirmStripeReturn()

/** 戻る / PREV：H-06 へ */
const onBack = () => {
  if (state === 'sending') return
  goToScreen('H06')
}

/** 完了後：完成・スナップショット（H-08）へ */
const onHome = () => {
  goToScreen('H08')
}

confirmButton.addEventListener('click', onConfirm)
backButton.addEventListener('click', onBack)
prevButton.addEventListener('click', onBack)
homeButton.addEventListener('click', onHome)
nextButton.addEventListener('click', onHome)

// 30 秒操作がなければ H-01 へ（支払いを確認している間は、上の confirmStripeReturn が戻すかどうかを決める）
const stopIdleReturn = isStripeReturn() ? () => {} : startIdleReturn(document.querySelector<HTMLElement>('#idle-notice')!)

// 後片付け（ページを離れるとき）
function dispose() {
  stopIdleReturn()
  confirmButton.removeEventListener('click', onConfirm)
  backButton.removeEventListener('click', onBack)
  prevButton.removeEventListener('click', onBack)
  homeButton.removeEventListener('click', onHome)
  nextButton.removeEventListener('click', onHome)
  window.removeEventListener('pagehide', dispose)
}
window.addEventListener('pagehide', dispose)
// ブラウザの「戻る」で、決済ページへ移る直前の画面がそのまま出てきたら、読み込み直して正しい状態にする
window.addEventListener('pageshow', (event) => {
  if (event.persisted) window.location.reload()
})
