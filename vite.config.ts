import { defineConfig } from 'vite'

export default defineConfig({
  base: '/hew-3d-practice/',
  server: {
    // 商品のキャッシュとためた購入（localStorage）は、ポートが変わると見えなくなる。
    // 5173 が使用中のときは、別の番号で動き出さずに、エラーで止める
    port: 5173,
    strictPort: true,
    // 開発中は /api を HOLO HOUSE の API（localhost:8000）へ中継する。
    // ブラウザから見ると同じアドレスへの通信になるので、ポート違いで弾かれなくなる。
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
})
