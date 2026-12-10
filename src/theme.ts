// =====================================================================
// 明るいテーマ / 黒いテーマ の切り替え
//   ・<html data-theme="dark"> を付け外しするだけ。色の中身は theme.css にある
//   ・選んだテーマはブラウザに保存して、次に開いたときも同じ見た目で始める
//   ・3D の背景色も合わせたい画面は onThemeChange で変更を受け取る
// =====================================================================
import * as THREE from 'three'

export type Theme = 'light' | 'dark'
const STORAGE_KEY = 'holoHouseTheme'
const EVENT_NAME = 'hh-themechange'

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

export function setTheme(theme: Theme) {
  if (theme === 'dark') document.documentElement.dataset.theme = 'dark'
  else delete document.documentElement.dataset.theme
  try { localStorage.setItem(STORAGE_KEY, theme) } catch { /* 保存できなくても切り替えはできる */ }
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: theme }))
}

/** 保存されているテーマを読み込んで反映する（画面を描く前に 1 回呼ぶ） */
export function initTheme() {
  let saved: string | null = null
  try { saved = localStorage.getItem(STORAGE_KEY) } catch { /* 読めないときは明るいテーマ */ }
  if (saved === 'dark') document.documentElement.dataset.theme = 'dark'
}

/** テーマが変わったら呼ばれる。戻り値の関数で登録を外す */
export function onThemeChange(callback: (theme: Theme) => void): () => void {
  const listener = (event: Event) => callback((event as CustomEvent<Theme>).detail)
  window.addEventListener(EVENT_NAME, listener)
  return () => window.removeEventListener(EVENT_NAME, listener)
}

/** theme.css の色の変数を、3D で使える色にする */
function themeColor(name: string, fallback: string): THREE.Color {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return new THREE.Color(value || fallback)
}
/** 3D の背景に使う色（--scene-bg） */
export const sceneBackground = () => themeColor('--scene-bg', '#f3f0ea')
/** 3D の地面に使う色（--scene-ground） */
export const sceneGround = () => themeColor('--scene-ground', '#e9e4da')

/** 右上の切り替えボタンを置く（全画面共通） */
export function mountThemeToggle() {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'hh-theme-toggle'
  const render = () => {
    const dark = getTheme() === 'dark'
    button.innerHTML = `<i aria-hidden="true"></i><span>${dark ? '明るい表示へ' : '黒い表示へ'}</span>`
    button.setAttribute('aria-label', dark ? '明るいデザインに切り替える' : '黒いデザインに切り替える')
  }
  button.addEventListener('click', () => {
    setTheme(getTheme() === 'dark' ? 'light' : 'dark')
    render()
  })
  render()
  document.body.appendChild(button)
}
