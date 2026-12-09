// H-02 で選んだジャンル（モダン / ナチュラル / 和風）を、後の画面で読み出す
import type { HouseStyle } from './houseModel'

export type SelectedGenre = { name: string; description: string; style: HouseStyle }

export function selectedGenre(): SelectedGenre | null {
  try {
    const value = JSON.parse(sessionStorage.getItem('holoHouseSelectedGenre') ?? 'null')
    if (value && (value.style === 'modern' || value.style === 'natural' || value.style === 'japanese')) return value
  } catch { /* 読めないときは未選択として扱う */ }
  return null
}

/** 選んだジャンルの家の形。まだ選んでいない（H-04 などを直接開いた）ときは ナチュラル */
export function selectedStyle(): HouseStyle {
  return selectedGenre()?.style ?? 'natural'
}
