import { defineConfig } from 'vite'

export default defineConfig({
  base: '/hew-3d-practice/',
  server: {
    // 開発中は /api を HOLO HOUSE の API（localhost:8000）へ中継する。
    // ブラウザから見ると同じアドレスへの通信になるので、ポート違いで弾かれなくなる。
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
})
