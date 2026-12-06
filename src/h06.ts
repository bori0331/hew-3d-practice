// =====================================================================
// H-06：購入選択
//   H-05 で配置した品の中から、気に入ったものを選んで H-07（購入確認）へ進む画面。
//   ・カテゴリ（床 / 壁紙 / 家具 / 外装 / 庭）で絞り込める（H-05 と同じ並び）
//   ・カードをタップすると、選択 / 解除
//   ・「決定」または NEXT → H-07 へ（選んだ品を保存して渡す）
//   ・PREV → H-05 へ（H-05 は未作成なので、今は「準備中」と表示）
//   ・30 秒間操作がなければ H-01 へ戻る
// =====================================================================
import './shop.css'
import { CATEGORIES, escapeHtml, formatYen, loadPlacedItems, loadSelection, saveSelection, thumbnailHtml } from './shopData'
import type { CategoryId } from './shopData'
import { goToScreen } from './navigation'
import { startIdleReturn } from './idleReturn'

// ---------------------------------------------------------------
// 1. データ
// ---------------------------------------------------------------
const { entries, isSample } = loadPlacedItems() // 配置した品（H-05 のデータが無いときはサンプル）
const selected = new Set<string>(loadSelection().filter((id) => entries.some((entry) => entry.item.id === id))) // H-07 から戻ってきたとき、選択を引き継ぐ
let activeCategory: CategoryId | 'all' = 'all'

// ---------------------------------------------------------------
// 2. 画面（HTML）
// ---------------------------------------------------------------
document.title = 'HOLO HOUSE | 購入選択 H-06'
const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <main class="shop-screen">
    <header class="shop-header">
      <div class="shop-logo"><span>HOLO HOUSE</span></div>
      <div class="shop-heading">
        <h1>購入選択</h1>
        <p>配置した品から、気に入ったものを選んでください</p>
      </div>
      <span class="screen-code">H-06 / PURCHASE SELECT</span>
    </header>

    <section class="shop-panel shop-panel--select" aria-label="購入する品を選ぶ">
      <nav class="category-list" id="category-list" aria-label="カテゴリ"></nav>

      <div class="select-main">
        <div class="select-toolbar">
          <span class="sample-note" id="sample-note"></span>
          <button class="link-button" id="toggle-all" type="button"></button>
        </div>
        <ul class="item-grid" id="item-grid"></ul>
      </div>

      <aside class="summary-box" aria-label="選んだ内容">
        <div>
          <p class="summary-label">選んだ商品</p>
          <p class="summary-count" id="summary-count">0 点</p>
        </div>
        <div>
          <p class="summary-label">小計</p>
          <p class="summary-total" id="summary-total">¥0</p>
        </div>
        <span class="summary-spacer"></span>
        <button class="action-button is-primary" id="decide-button" type="button" disabled>決定</button>
      </aside>
    </section>

    <nav class="shop-nav" aria-label="画面移動">
      <button class="nav-arrow nav-prev" id="prev-button" type="button"><span>PREV</span></button>
      <button class="nav-arrow nav-next" id="next-button" type="button" disabled><span>NEXT</span></button>
    </nav>
    <p class="idle-notice" id="idle-notice" hidden></p>
    <p class="screen-message" id="screen-message" aria-live="polite"></p>
  </main>
`
const categoryList = document.querySelector<HTMLElement>('#category-list')!
const itemGrid = document.querySelector<HTMLUListElement>('#item-grid')!
const toggleAllButton = document.querySelector<HTMLButtonElement>('#toggle-all')!
const summaryCount = document.querySelector<HTMLElement>('#summary-count')!
const summaryTotal = document.querySelector<HTMLElement>('#summary-total')!
const decideButton = document.querySelector<HTMLButtonElement>('#decide-button')!
const prevButton = document.querySelector<HTMLButtonElement>('#prev-button')!
const nextButton = document.querySelector<HTMLButtonElement>('#next-button')!
const messageText = document.querySelector<HTMLElement>('#screen-message')!
document.querySelector<HTMLElement>('#sample-note')!.textContent = isSample ? '※ H-05 の配置データがまだ無いため、サンプルの商品を表示しています' : ''

// ---------------------------------------------------------------
// 3. 表示の更新
// ---------------------------------------------------------------
const visibleEntries = () => entries.filter((entry) => activeCategory === 'all' || entry.item.category === activeCategory)

function renderCategories() {
  const tabs = [{ id: 'all' as const, label: 'すべて' }, ...CATEGORIES.filter((c) => entries.some((e) => e.item.category === c.id))]
  categoryList.innerHTML = tabs
    .map((tab) => {
      const count = tab.id === 'all' ? entries.length : entries.filter((e) => e.item.category === tab.id).length
      return `<button class="category-button${tab.id === activeCategory ? ' is-active' : ''}" type="button" data-category="${tab.id}"><span>${tab.label}</span><span class="category-count">${count}</span></button>`
    })
    .join('')
}

function renderItems() {
  itemGrid.innerHTML = visibleEntries()
    .map(({ item, count }) => {
      const isSelected = selected.has(item.id)
      return `
        <li>
          <button class="item-card" type="button" data-id="${escapeHtml(item.id)}" aria-pressed="${isSelected}">
            <span class="check-mark" aria-hidden="true">✓</span>
            <span class="thumb">${thumbnailHtml(item)}</span>
            <span class="item-name">${escapeHtml(item.name)}</span>
            <span class="item-price">${formatYen(item.price)}${count > 1 ? `<span class="item-count">× ${count}</span>` : ''}</span>
          </button>
        </li>`
    })
    .join('')
  updateToggleAll()
}

function updateToggleAll() {
  const visible = visibleEntries()
  const allSelected = visible.length > 0 && visible.every((e) => selected.has(e.item.id))
  toggleAllButton.textContent = allSelected ? '選択をすべて解除' : 'すべて選択'
}

function updateSummary() {
  const chosen = entries.filter((e) => selected.has(e.item.id))
  const pieces = chosen.reduce((sum, e) => sum + e.count, 0)
  const total = chosen.reduce((sum, e) => sum + e.item.price * e.count, 0)
  summaryCount.textContent = `${chosen.length} 種類（${pieces} 点）`
  summaryTotal.textContent = formatYen(total)
  decideButton.disabled = chosen.length === 0
  nextButton.disabled = chosen.length === 0
}

// ---------------------------------------------------------------
// 4. 操作
// ---------------------------------------------------------------
const onCategoryClick = (event: Event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-category]')
  if (!button) return
  activeCategory = button.dataset.category as CategoryId | 'all'
  renderCategories()
  renderItems()
}

const onItemClick = (event: Event) => {
  const card = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-id]')
  if (!card) return
  const id = card.dataset.id!
  if (selected.has(id)) selected.delete(id)
  else selected.add(id)
  card.setAttribute('aria-pressed', String(selected.has(id))) // 全体を作り直さず、押したカードだけ更新
  updateToggleAll()
  updateSummary()
  messageText.textContent = ''
}

const onToggleAll = () => {
  const visible = visibleEntries()
  const allSelected = visible.length > 0 && visible.every((e) => selected.has(e.item.id))
  for (const e of visible) {
    if (allSelected) selected.delete(e.item.id)
    else selected.add(e.item.id)
  }
  renderItems()
  updateSummary()
}

/** 決定 / NEXT：選んだ品を保存して H-07 へ */
const onDecide = () => {
  if (selected.size === 0) return
  saveSelection([...selected])
  goToScreen('H07')
}

/** PREV：H-05 へ（まだ無いので案内だけ出す） */
const onPrev = () => {
  if (!goToScreen('H05')) messageText.textContent = '前の画面（H-05：家具配置）は準備中です。'
}

categoryList.addEventListener('click', onCategoryClick)
itemGrid.addEventListener('click', onItemClick)
toggleAllButton.addEventListener('click', onToggleAll)
decideButton.addEventListener('click', onDecide)
nextButton.addEventListener('click', onDecide)
prevButton.addEventListener('click', onPrev)

// 30 秒操作がなければ H-01 へ
const stopIdleReturn = startIdleReturn(document.querySelector<HTMLElement>('#idle-notice')!)

// 後片付け（ページを離れるとき）
function dispose() {
  stopIdleReturn()
  categoryList.removeEventListener('click', onCategoryClick)
  itemGrid.removeEventListener('click', onItemClick)
  toggleAllButton.removeEventListener('click', onToggleAll)
  decideButton.removeEventListener('click', onDecide)
  nextButton.removeEventListener('click', onDecide)
  prevButton.removeEventListener('click', onPrev)
  window.removeEventListener('pagehide', dispose)
}
window.addEventListener('pagehide', dispose)

renderCategories()
renderItems()
updateSummary()
