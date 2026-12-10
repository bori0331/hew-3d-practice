// =====================================================================
// H-08：完成・スナップショット（遷移図 #12）
//   完成した「自分だけの家」を保存して見せる。数秒後に H-01 へ戻る。
//   ・選んだジャンルの家（庭付き）を、壁の色・庭の季節・時間帯も再現して、カメラがゆっくり一周
//   ・左に「あなたの家」のまとめ、右下に H-05 で上から見た配置の写真
//   ・完成状態を運用 API（sessions.snapshot）に保存する
// =====================================================================
import './h08.css'
import * as THREE from 'three'
import { createHouseModel } from './houseModel'
import { selectedGenre, selectedStyle } from './genre'
import { createTimeOfDay, savedTimeOfDay } from './timeOfDay'
import { SEASONS, applyDesign, buildSnapshot, clearExperience, readDesign, readLayout, readFurniture, readOrder, readPlanImage } from './design'
import { saveSnapshot } from './holoApi'
import { goToScreen } from './navigation'
import { setAmbience, sfx } from './sound'
import { escapeHtml, formatYen } from './shopData'

/** H-01 に戻るまでの秒数（遷移図：数秒後に H-01 へ） */
const RETURN_SECONDS = 15
const STYLE_NAME = { modern: 'モダン', natural: 'ナチュラル', japanese: '和風' } as const
const TIME_NAME = { morning: '朝', day: '昼', evening: '夕方', night: '夜' } as const

document.title = 'HOLO HOUSE | 完成 H-08'
const style = selectedStyle()
const genre = selectedGenre()
const design = readDesign()
const furniture = readFurniture()
const order = readOrder()
const planImage = readPlanImage()
const today = new Date()
const dateText = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`
const plain = (name?: string) => (name ?? '—').replace(/^H-\d+\s*/, '') // 「H-01 チャコール」→「チャコール」

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <main class="h08-screen" data-genre="${style}">
    <div class="h08-stage" id="h08-stage" aria-label="完成した家の 3D 表示"></div>
    <header class="h08-header"><div class="shop-logo">HOLO HOUSE</div></header>
    <div class="h08-intro" aria-hidden="true"><span>完成</span></div>

    <section class="h08-card" aria-label="あなたの家">
      <p class="h08-eyebrow">あなたの家 ・ ${dateText}</p>
      <h1 class="h08-title">${escapeHtml(genre?.name ?? STYLE_NAME[style])}の家</h1>
      <dl class="h08-specs">
        <div><dt>スタイル</dt><dd>${STYLE_NAME[style]}</dd></div>
        <div><dt>壁</dt><dd>${escapeHtml(plain(design.wall?.name))}</dd></div>
        <div><dt>床</dt><dd>${escapeHtml(plain(design.floor?.name))}</dd></div>
        <div><dt>庭</dt><dd>${escapeHtml(design.garden?.name ?? '—')}</dd></div>
        <div><dt>時間帯</dt><dd>${TIME_NAME[savedTimeOfDay()]}</dd></div>
      </dl>
      <div class="h08-section">
        <p class="h08-label">置いた家具</p>
        <p class="h08-furniture">${furniture.length ? furniture.map((f) => `${escapeHtml(f.name)}${f.count > 1 ? ` ×${f.count}` : ''}`).join('　') : '—'}</p>
      </div>
      ${order ? `
      <div class="h08-section h08-order">
        <p class="h08-label">ご注文</p>
        <p><span>${escapeHtml(order.orderId)}</span><strong>${formatYen(order.total)}</strong></p>
      </div>` : ''}
    </section>

    ${planImage ? `
    <figure class="h08-photo">
      <img src="${planImage}" alt="上から見た家具の配置" />
      <figcaption>上から見た間取り</figcaption>
    </figure>` : ''}

    <footer class="h08-footer">
      <p class="h08-status" id="h08-status" aria-live="polite">この家を保存しています…</p>
      <div class="h08-return">
        <span class="h08-countdown"><i id="h08-progress"></i></span>
        <span id="h08-seconds">${RETURN_SECONDS} 秒後に最初の画面へ</span>
      </div>
      <button type="button" class="hh-button is-primary" id="h08-restart">もう一度はじめる</button>
    </footer>
  </main>
`

// ---------------------------------------------------------------
// 1. 3D：完成した家をゆっくり一周して見せる
// ---------------------------------------------------------------
const stage = app.querySelector<HTMLDivElement>('#h08-stage')!
const scene = new THREE.Scene()
const season = SEASONS[design.garden?.index ?? 0] ?? SEASONS[0]
const seasonSky = new THREE.Color(season.sky)
scene.background = seasonSky.clone()
scene.fog = new THREE.Fog(seasonSky.clone(), 28, 70) // 遠くの地面を空の色になじませる
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 160)
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.12
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
stage.appendChild(renderer.domElement)

const hemi = new THREE.HemisphereLight(0xe8f6ff, 0x59634c, 2.15)
scene.add(hemi)
const sun = new THREE.DirectionalLight(0xffedcf, 3)
sun.position.set(-5, 9, 7)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14 })
scene.add(sun)

const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshStandardMaterial({ color: 0xe9e6de, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
ground.position.y = -0.03
ground.receiveShadow = true
scene.add(ground)

const model = createHouseModel(true, style) // 屋根と手前の壁を外して、部屋の中まで見せる
scene.add(model.house)
applyDesign(model, design) // H-04 で選んだ壁・床・庭（季節）
// 家具は H-05 で置いたものだけを、同じ場所・同じ向きで出す
model.furniture.visible = false
const loader = new THREE.ObjectLoader()
for (const json of readLayout()) {
  try { model.room.add(loader.parse(json)) } catch (error) { console.warn("[holo] 家具を読めませんでした", error) }
}
model.house.traverse((object) => {
  if (!(object instanceof THREE.Mesh)) return
  const materials = Array.isArray(object.material) ? object.material : [object.material]
  const transparent = materials.some((material) => material.transparent)
  object.castShadow = object !== model.seasons.grassBlades && !transparent
  object.receiveShadow = object !== model.seasons.grassBlades && !transparent
})
// 時間帯（H-04 / H-05 で選んだもの）
const time = createTimeOfDay({ scene, renderer, sun, hemi, house: model.house, interiorPosition: [0, 1.2, 0], lantern: model.gardenLantern })

const center = new THREE.Vector3(0.3, 0.6, 0.4) // 部屋の真ん中
function resize() {
  const { width, height } = stage.getBoundingClientRect()
  if (!width || !height) return
  camera.aspect = width / height
  camera.setViewOffset(width, height, -width * 0.13, 0, width, height) // 左のカードにかからないよう、家を少し右へ寄せて映す
  camera.updateProjectionMatrix()
  renderer.setSize(width, height, false)
}
const resizeObserver = new ResizeObserver(resize)
resizeObserver.observe(stage)
resize()

const startTime = performance.now()
let frameId = 0
function animate(now: number) {
  frameId = requestAnimationFrame(animate)
  const t = (now - startTime) / 1000
  // 壁を外した側（南東）から、部屋の中をのぞき込むようにゆっくり左右に動く。最初は寄りから引く
  const angle = 0.78 + Math.sin(t * 0.16) * 0.62
  const pull = Math.min(1, t / 2.4)
  const eased = 1 - Math.pow(1 - pull, 3)
  const radius = THREE.MathUtils.lerp(9, 13.5, eased)
  camera.position.set(center.x + Math.sin(angle) * radius, THREE.MathUtils.lerp(4.5, 8.2, eased), center.z + Math.cos(angle) * radius)
  camera.lookAt(center)
  time.update()
  ;(scene.background as THREE.Color).copy(time.sky(seasonSky))
  scene.fog?.color.copy(scene.background as THREE.Color)
  renderer.render(scene, camera)
}
frameId = requestAnimationFrame(animate)

// ---------------------------------------------------------------
// 2. 完成状態を保存（運用 API の sessions.snapshot）
// ---------------------------------------------------------------
const statusText = app.querySelector<HTMLElement>('#h08-status')!
setAmbience(style)
sfx.confirm()
window.setTimeout(async () => {
  // 3D 画面から小さな縮小画像を作って、まとめと一緒に送る
  let thumbnail: string | null = null
  try {
    renderer.render(scene, camera)
    const small = document.createElement('canvas')
    small.width = 320
    small.height = Math.round((renderer.domElement.height / renderer.domElement.width) * 320)
    small.getContext('2d')!.drawImage(renderer.domElement, 0, 0, small.width, small.height)
    thumbnail = small.toDataURL('image/jpeg', 0.7)
  } catch { /* 画像なしで保存する */ }
  const saved = order?.sessionId !== undefined ? await saveSnapshot(order.sessionId, buildSnapshot(thumbnail)) : false
  statusText.textContent = saved ? 'この家を保存しました' : 'この家の記録は、この画面にだけ表示しています'
  statusText.classList.toggle('is-saved', saved)
}, 2600)

// ---------------------------------------------------------------
// 3. 数秒後に H-01 へ（ボタンですぐ戻ることもできる）
// ---------------------------------------------------------------
const secondsText = app.querySelector<HTMLElement>('#h08-seconds')!
const progressBar = app.querySelector<HTMLElement>('#h08-progress')!
const restartButton = app.querySelector<HTMLButtonElement>('#h08-restart')!
const returnStart = Date.now()
const countdown = window.setInterval(() => {
  const elapsed = (Date.now() - returnStart) / 1000
  const remaining = Math.max(0, Math.ceil(RETURN_SECONDS - elapsed))
  secondsText.textContent = `${remaining} 秒後に最初の画面へ`
  progressBar.style.transform = `scaleX(${Math.min(1, elapsed / RETURN_SECONDS)})`
  if (elapsed >= RETURN_SECONDS) backToStart()
}, 200)

function backToStart() {
  window.clearInterval(countdown)
  clearExperience() // 次の人のために、選んだものを消す
  goToScreen('H01')
}
restartButton.addEventListener('click', backToStart)

window.addEventListener('pagehide', () => {
  window.clearInterval(countdown)
  cancelAnimationFrame(frameId)
  resizeObserver.disconnect()
  time.dispose()
  renderer.dispose()
}, { once: true })
