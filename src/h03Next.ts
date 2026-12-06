// H-03 → H-04 への接続だけを担当するファイルです。
// H-04 を作るときは、このファイルだけを書き換えれば OK（h03.ts は触らなくて済みます）。

/** H-04 がまだ無い間は false。H-04 を作ったら true にします。 */
export const H04_READY = false

/** H-03 の演出が終わったあとに呼ばれます。 */
export function goToH04() {
  if (!H04_READY) return false // まだ H-04 が無いので何もしない

  // H-04 ができたら、H-02 → H-03 と同じ書き方で移動できます。
  // 例：main.ts に ?screen=H04 の分岐を足したうえで、下の行を使う。
  window.location.href = `${window.location.pathname}?screen=H04`
  return true
}
