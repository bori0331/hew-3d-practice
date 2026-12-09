// =====================================================================
// H-02 → H-03 → H-04 を「ひとつの画面」で、映像のようにつなげて見せる部分。
//
//   ・ページを読み込み直さずに、同じ画面の中で場面（シーン）を切り替える
//   ・切り替えのときは、直前の映像を止め絵にして、ゆっくりズーム＋ぼかしで消しながら
//     次の場面をふわっと出す（映画のディゾルブのような見せ方）
//   ・上下に黒い帯（レターボックス）とチャプター表示を出して、映像っぽさを出す
//   ・画面上部のチャプターバーで、いまどの場面かが常に分かる
//
// 各画面（h02.ts / h03.ts / h04.ts）は mount(app, flow) を持っていて、
// 呼ぶと画面を作り、戻り値の dispose() で後片付けをします。
// 画面から次へ進むときは flow.go('H03') のように呼びます。
// =====================================================================
import './flow.css'
import * as THREE from 'three'
import { setAmbience, sfx } from './sound'
import { selectedStyle } from './genre'
import { createIdleNotice, startIdleReturn } from './idleReturn'

export type FlowScreen = 'H02' | 'H03' | 'H04'

export type FlowApi = {
  /** 次の場面へ（映像のようなトランジション付き） */
  go(screen: FlowScreen): void
  /** フローの外（H-05 など）へ移動する */
  leave(screen: 'H05'): void
  /** 今の場面の進み具合（0〜1）を上の進行バーに出す */
  progress(value: number): void
}

export type Mounted = {
  dispose(): void
  /** 今の 3D 画面を 1 枚の画像にする（トランジションの止め絵に使う） */
  snapshot(): string | null
}

type MountFn = (app: HTMLElement, flow: FlowApi) => Mounted

const CHAPTERS: Record<FlowScreen, { no: string; title: string; en: string }> = {
  H02: { no: '01', title: 'ジャンルを選ぶ', en: 'GENRE' },
  H03: { no: '02', title: '部屋の構造', en: 'STRUCTURE' },
  H04: { no: '03', title: '壁と床を選ぶ', en: 'INTERIOR' },
}
const ORDER: FlowScreen[] = ['H02', 'H03', 'H04']

const loaders: Record<FlowScreen, () => Promise<{ mount: MountFn }>> = {
  H02: () => import('./h02'),
  H03: () => import('./h03'),
  H04: () => import('./h04'),
}

/** シーンの中身（形・素材・テクスチャ）をまとめて解放する。各画面の dispose から使う。 */
export function disposeScene(scene: THREE.Object3D) {
  const done = new Set<{ dispose(): void }>()
  const release = (item: { dispose(): void } | null | undefined) => {
    if (!item || done.has(item)) return
    done.add(item)
    item.dispose()
  }
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (mesh.geometry) release(mesh.geometry)
    const materials = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : []
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) release(value)
      }
      release(material)
    }
  })
}

export async function startFlow(first: FlowScreen) {
  document.body.classList.add('is-flow')
  const root = document.querySelector<HTMLDivElement>('#app')!
  root.innerHTML = `
    <div class="flow-shell">
      <div class="flow-scene" id="flow-scene"></div>
      <div class="flow-freeze" id="flow-freeze" aria-hidden="true"></div>
      <div class="flow-bars" id="flow-bars" aria-hidden="true"><i></i><i></i></div>
      <div class="flow-card" id="flow-card" aria-hidden="true">
        <span class="flow-card-no" id="flow-card-no"></span>
        <span class="flow-card-line"></span>
        <span class="flow-card-title" id="flow-card-title"></span>
        <span class="flow-card-en" id="flow-card-en"></span>
      </div>
      <nav class="flow-rail" id="flow-rail" aria-label="進行状況">
        ${ORDER.map((id) => `
<span class="flow-step" data-step="${id}" title="${CHAPTERS[id].no} ${CHAPTERS[id].en}"></span>`).join('')}
      </nav>
    </div>
  `
  const sceneHost = root.querySelector<HTMLDivElement>('#flow-scene')!
  const freeze = root.querySelector<HTMLDivElement>('#flow-freeze')!
  const bars = root.querySelector<HTMLDivElement>('#flow-bars')!
  const card = root.querySelector<HTMLDivElement>('#flow-card')!
  const cardNo = root.querySelector<HTMLSpanElement>('#flow-card-no')!
  const cardTitle = root.querySelector<HTMLSpanElement>('#flow-card-title')!
  const cardEn = root.querySelector<HTMLSpanElement>('#flow-card-en')!
  const steps = [...root.querySelectorAll<HTMLSpanElement>('.flow-step')]

  let current: { id: FlowScreen; mounted: Mounted; host: HTMLDivElement } | null = null
  let busy = false
  const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

  function setRail(id: FlowScreen) {
    const index = ORDER.indexOf(id)
    steps.forEach((step, i) => {
      step.classList.toggle('is-done', i < index)
      step.classList.toggle('is-current', i === index)
    })
  }

  function showCard(id: FlowScreen) {
    cardNo.textContent = CHAPTERS[id].no
    cardTitle.textContent = CHAPTERS[id].title
    cardEn.textContent = CHAPTERS[id].en
    card.classList.remove('is-visible')
    void card.offsetWidth // アニメーションを最初から再生し直す
    card.classList.add('is-visible')
  }

  async function mountScreen(id: FlowScreen) {
    const { mount } = await loaders[id]()
    const host = document.createElement('div')
    host.className = 'flow-layer is-entering'
    sceneHost.appendChild(host)
    const mounted = mount(host, api)
    const url = new URL(window.location.href)
    url.searchParams.set('screen', id)
    history.replaceState(null, '', url) // 再読み込みしても同じ場面から始まるように
    setRail(id)
    return { id, mounted, host }
  }

  async function go(id: FlowScreen) {
    if (busy || current?.id === id) return
    busy = true
    const previous = current
    if (previous) sfx.whoosh() // 場面が切り替わる風の音
    // H-02 は画面の中でジャンルごとに環境音を変える。H-03 / H-04 は選んだジャンルの環境音
    if (id !== 'H02') setAmbience(selectedStyle())

    // 1. 直前の映像を止め絵にして、上に重ねる
    const still = previous?.mounted.snapshot() ?? null
    const canvasRect = previous?.host.querySelector('canvas')?.getBoundingClientRect()
    if (still && canvasRect && canvasRect.width > 0) {
      freeze.style.backgroundImage = `url(${still})`
      freeze.style.left = `${canvasRect.left}px`
      freeze.style.top = `${canvasRect.top}px`
      freeze.style.width = `${canvasRect.width}px`
      freeze.style.height = `${canvasRect.height}px`
      freeze.classList.remove('is-leaving')
      freeze.classList.add('is-visible')
    }
    bars.classList.add('is-on')
    if (previous) previous.host.classList.add('is-leaving')
    showCard(id)
    await wait(previous ? 380 : 0)

    // 2. 古い画面を片付けて、新しい画面を下に作る
    if (previous) {
      previous.mounted.dispose()
      previous.host.remove()
    }
    current = await mountScreen(id)

    // 3. 止め絵をズーム＋ぼかしで消しながら、新しい画面をふわっと出す
    requestAnimationFrame(() => {
      freeze.classList.add('is-leaving')
      current?.host.classList.remove('is-entering')
    })
    await wait(1100)
    freeze.classList.remove('is-visible', 'is-leaving')
    freeze.style.backgroundImage = ''
    bars.classList.remove('is-on')
    await wait(500)
    busy = false
  }

  const api: FlowApi = {
    go: (id) => { void go(id) },
    progress: (value) => {
      const step = current && steps[ORDER.indexOf(current.id)]
      if (step) step.style.setProperty('--flow-progress', String(Math.min(1, Math.max(0.04, value))))
    },
    leave: (id) => {
      bars.classList.add('is-on')
      current?.host.classList.add('is-leaving')
      window.setTimeout(() => {
        const url = new URL(window.location.href)
        url.searchParams.set('screen', id)
        url.searchParams.delete('category')
        window.location.assign(url)
      }, 420)
    },
  }

  // 遷移図：H-02〜H-04 は、30 秒操作がなければ H-01 へ（H-03 の演出中も数える）
  startIdleReturn(createIdleNotice())
  window.addEventListener('pagehide', () => current?.mounted.dispose(), { once: true })
  await go(first)
}
