// =====================================================================
// 時間帯（朝・昼・夕方・夜）の切り替え。H-04 と H-05 で共通に使う。
//   ・太陽の色・強さ・向き、空の色、全体の明るさを、時間帯に合わせてなめらかに変える
//   ・夕方と夜は、部屋の中に暖かい明かりがともり、和風の庭なら石灯籠も灯る
//   ・選んだ時間帯は画面をまたいで覚えておく（H-04 で夜にしたら、H-05 も夜）
// 使い方：
//   const time = createTimeOfDay({ scene, renderer, sun, hemi, house, lantern })
//   mountTimeControl(置き場所の要素, time)
//   描画ループの中で time.update()、空の色は time.sky(季節の空の色) で求める
// =====================================================================
import * as THREE from 'three'

export type TimeOfDay = 'morning' | 'day' | 'evening' | 'night'

type Preset = {
  label: string
  sun: number; sunIntensity: number; sunPosition: [number, number, number]
  sky: number; hemiIntensity: number; skyTint: number; skyNight: number
  exposure: number; interior: number; lantern: number
}

const PRESETS: Record<TimeOfDay, Preset> = {
  // 朝：低い東の光。少し黄色く、やわらかい
  morning: { label: '朝', sun: 0xffd7a6, sunIntensity: 2.4, sunPosition: [-9, 5, 6], sky: 0xfff0dd, hemiIntensity: 1.7, skyTint: 0xffeedd, skyNight: 0, exposure: 1.1, interior: 0, lantern: 0 },
  // 昼：これまでの見た目
  day: { label: '昼', sun: 0xffedcf, sunIntensity: 3, sunPosition: [-5, 9, 7], sky: 0xe8f6ff, hemiIntensity: 2.15, skyTint: 0xffffff, skyNight: 0, exposure: 1.12, interior: 0, lantern: 0 },
  // 夕方：西からの赤い光。部屋に明かりがつき始める
  evening: { label: '夕方', sun: 0xff9a5c, sunIntensity: 2.0, sunPosition: [9, 3.5, 4], sky: 0xffc9a0, hemiIntensity: 1.05, skyTint: 0xf3b38c, skyNight: 0.15, exposure: 1.05, interior: 0.8, lantern: 0.7 },
  // 夜：青い月明かり。部屋の明かりと石灯籠が主役になる
  night: { label: '夜', sun: 0x9fb4e0, sunIntensity: 0.55, sunPosition: [4, 10, -3], sky: 0x5d6d8f, hemiIntensity: 0.38, skyTint: 0xffffff, skyNight: 0.88, exposure: 1.0, interior: 1.7, lantern: 1 },
}
const ORDER: TimeOfDay[] = ['morning', 'day', 'evening', 'night']
const STORAGE_KEY = 'holoHouseTimeOfDay'
const NIGHT_SKY = new THREE.Color(0x111a2e)

export function savedTimeOfDay(): TimeOfDay {
  const value = sessionStorage.getItem(STORAGE_KEY)
  return ORDER.includes(value as TimeOfDay) ? (value as TimeOfDay) : 'day'
}

export type TimeOfDayController = {
  current: TimeOfDay
  set(time: TimeOfDay): void
  /** 毎フレーム呼ぶ（なめらかに目標の明るさへ近づける） */
  update(): void
  /** 季節の空の色に、時間帯の色味をかけた色 */
  sky(base: THREE.Color): THREE.Color
  onChange(callback: (time: TimeOfDay) => void): void
  dispose(): void
}

export function createTimeOfDay(options: {
  scene: THREE.Scene
  renderer: THREE.WebGLRenderer
  sun: THREE.DirectionalLight
  hemi: THREE.HemisphereLight
  /** 部屋の明かりを置く家（家の中心の少し上に、暖色の明かりを足す） */
  house: THREE.Object3D
  /** 部屋の明かりの位置（家の中の座標） */
  interiorPosition?: [number, number, number]
  lantern?: { light: THREE.PointLight; glass: THREE.MeshStandardMaterial } | null
  /** 地面の目盛り線（光の影響を受けないので、暗い時間帯は薄くする） */
  grids?: THREE.Object3D[]
}): TimeOfDayController {
  const { renderer, sun, hemi, house, lantern } = options
  const gridMaterials = (options.grids ?? []).flatMap((grid) => {
    const material = (grid as THREE.LineSegments).material
    return (Array.isArray(material) ? material : [material]).map((m) => ({ material: m, opacity: m.opacity }))
  })
  const interior = new THREE.PointLight(0xffc27a, 0, 9, 1.6)
  interior.position.set(...(options.interiorPosition ?? [0, 1.25, 0]))
  house.add(interior)

  // 今の値（なめらかに動かす）
  const state = {
    sun: sun.color.clone(), sunIntensity: sun.intensity, sunPosition: sun.position.clone(),
    sky: hemi.color.clone(), hemiIntensity: hemi.intensity, skyTint: new THREE.Color(0xffffff), skyNight: 0,
    exposure: renderer.toneMappingExposure, interior: 0, lantern: 0,
  }
  const listeners: Array<(time: TimeOfDay) => void> = []
  let target = PRESETS[savedTimeOfDay()]
  const controller: TimeOfDayController = {
    current: savedTimeOfDay(),
    set(time) {
      controller.current = time
      target = PRESETS[time]
      sessionStorage.setItem(STORAGE_KEY, time)
      listeners.forEach((callback) => callback(time))
    },
    update() {
      const k = 0.06
      state.sun.lerp(new THREE.Color(target.sun), k)
      state.sunIntensity += (target.sunIntensity - state.sunIntensity) * k
      state.sunPosition.lerp(new THREE.Vector3(...target.sunPosition), k)
      state.sky.lerp(new THREE.Color(target.sky), k)
      state.hemiIntensity += (target.hemiIntensity - state.hemiIntensity) * k
      state.skyTint.lerp(new THREE.Color(target.skyTint), k)
      state.skyNight += (target.skyNight - state.skyNight) * k
      state.exposure += (target.exposure - state.exposure) * k
      state.interior += (target.interior - state.interior) * k
      state.lantern += (target.lantern - state.lantern) * k
      sun.color.copy(state.sun)
      sun.intensity = state.sunIntensity
      sun.position.copy(state.sunPosition)
      hemi.color.copy(state.sky)
      hemi.intensity = state.hemiIntensity
      renderer.toneMappingExposure = state.exposure
      interior.intensity = state.interior * 6
      for (const item of gridMaterials) item.material.opacity = item.opacity * (1 - state.skyNight * 0.85)
      if (lantern) {
        lantern.light.intensity = state.lantern * 2.5
        lantern.glass.emissiveIntensity = state.lantern * 1.6
      }
    },
    sky(base) {
      // 季節の空に時間帯の色味をかけるが、かけすぎないよう元の空の色を少し残す
      const tinted = base.clone().multiply(state.skyTint).lerp(base, 0.4)
      return tinted.lerp(NIGHT_SKY, state.skyNight)
    },
    onChange(callback) { listeners.push(callback) },
    dispose() { house.remove(interior); interior.dispose() },
  }
  // 最初から保存された時間帯の明るさで始める（ゆっくり変わっていくのを待たない）
  for (let i = 0; i < 120; i++) controller.update()
  return controller
}

/** 「朝・昼・夕方・夜」の切り替えボタンを置く */
export function mountTimeControl(container: HTMLElement, time: TimeOfDayController) {
  const nav = document.createElement('div')
  nav.className = 'hh-time'
  nav.setAttribute('role', 'group')
  nav.setAttribute('aria-label', '時間帯')
  nav.innerHTML = ORDER.map((id) => `<button type="button" data-time="${id}">${PRESETS[id].label}</button>`).join('')
  const buttons = [...nav.querySelectorAll<HTMLButtonElement>('button')]
  const render = () => buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.time === time.current)))
  buttons.forEach((button) => button.addEventListener('click', (event) => {
    event.stopPropagation()
    time.set(button.dataset.time as TimeOfDay)
  }))
  time.onChange(render)
  render()
  container.appendChild(nav)
  return nav
}
