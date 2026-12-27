// =====================================================================
// Stripe サーバーが知っている商品と値段
//   Cloudflare 上のサーバーからは、展示用 PC の中の DB を読めないので、写しを持ちます。
//   DB の商品や値段を変えたら、ここも直して npx wrangler deploy し直してください。
//   値段がずれているときは、決済ページを開かずに止まります（worker.ts）。
//
//   src/shopData.ts は import しないこと。ブラウザ用の設定（import.meta.env）を読むので、
//   Cloudflare 上では起動した瞬間にエラーになります。
// =====================================================================
export type StripeItem = { name: string; price: number }

/** DB の商品。キーは items.item_id */
const DB_ITEMS: Record<string, StripeItem> = {
  '1': { name: '木製ダイニングチェア', price: 12800 },
  '2': { name: 'ファブリックソファ', price: 58000 },
  '3': { name: 'オーク材ダイニングテーブル', price: 42000 },
  '4': { name: 'ガラスのローテーブル', price: 18500 },
  '5': { name: 'フロアランプ', price: 9800 },
  '6': { name: 'ペンダントライト', price: 7400 },
  '7': { name: '木製本棚', price: 24000 },
  '8': { name: '観葉植物（モンステラ）', price: 4800 },
  '9': { name: '白の漆喰壁', price: 6000 },
  '10': { name: 'グレーのコンクリート', price: 7200 },
  '11': { name: '木目の板張り', price: 9500 },
  '12': { name: '深い青の塗り壁', price: 6800 },
  '13': { name: 'オークのフローリング', price: 11000 },
  '14': { name: 'ウォルナットの床', price: 13500 },
  '15': { name: 'グレーのタイル', price: 8800 },
  '16': { name: 'ベージュのカーペット', price: 7600 },
}

/** DB につながらないときの退避データ（src/shopData.ts の CATALOG と同じ id と値段） */
const FALLBACK_ITEMS: Record<string, StripeItem> = {
  'floor-oak': { name: 'オーク調フローリング', price: 24800 },
  'wall-white': { name: 'ホワイト塗り壁紙', price: 9800 },
  tansu: { name: 'タンス', price: 42800 },
  bed: { name: 'ベッド', price: 68000 },
  sofa: { name: '2人掛けソファ', price: 54800 },
  'floor-lamp': { name: 'フロアライト', price: 12800 },
}

export const STRIPE_ITEMS = new Map(Object.entries({ ...DB_ITEMS, ...FALLBACK_ITEMS }))
