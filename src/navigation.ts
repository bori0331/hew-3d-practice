// =====================================================================
// 画面の移動をまとめたファイル（H-06・H-07 用）
//   goToScreen('H07') のように呼ぶだけで、その画面に移動できます。
//   まだ作られていない画面（H-04 / H-05）は false を返すので、呼び出し側で「準備中」と表示できます。
//   H-05 を作ったら、下の AVAILABLE の H05 を true にするだけで H-06 の PREV がつながります。
// =====================================================================

export type ScreenId = 'H01' | 'H02' | 'H03' | 'H04' | 'H05' | 'H06' | 'H07'

/** 画面ができているかどうか */
const AVAILABLE: Record<ScreenId, boolean> = {
  H01: true,
  H02: true,
  H03: true,
  H04: false, // 未作成
  H05: false, // 未作成（できたら true）
  H06: true,
  H07: true,
}

/** 指定した画面へ移動する。画面がまだ無いときは移動せず false を返す。 */
export function goToScreen(id: ScreenId): boolean {
  if (!AVAILABLE[id]) return false
  // H-01 は main.ts の「screen 指定なし」の画面。それ以外は ?screen=H0x
  window.location.href = id === 'H01' ? window.location.pathname : `${window.location.pathname}?screen=${id}`
  return true
}
