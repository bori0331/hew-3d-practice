// =====================================================================
// 「操作がないまま 30 秒たったら H-01 に戻る」ための仕組み（遷移図の赤い 30秒で H-01へ）
//   使い方：startIdleReturn(noticeElement)
//   タッチ・マウス・キー操作があるたびにカウントをやり直します。
//   残り 10 秒になったら、noticeElement に案内を表示します。
//   戻り値の関数を呼ぶと、タイマーを止めます。
// =====================================================================
import { goToScreen } from './navigation'
import { clearExperience } from './design'

/** 案内を出す場所がない画面のために、画面下の中央に案内の行を作る */
export function createIdleNotice(): HTMLElement {
  const notice = document.createElement('p')
  notice.className = 'hh-idle-notice'
  notice.hidden = true
  notice.setAttribute('aria-live', 'polite')
  document.body.appendChild(notice)
  return notice
}

export function startIdleReturn(notice: HTMLElement, seconds = 30, noticeFromSeconds = 10): () => void {
  let lastActiveTime = Date.now()
  const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const

  const onActivity = () => {
    lastActiveTime = Date.now()
    notice.hidden = true
  }
  for (const name of events) window.addEventListener(name, onActivity, { passive: true })

  const timerId = window.setInterval(() => {
    const remaining = Math.ceil(seconds - (Date.now() - lastActiveTime) / 1000)
    if (remaining <= 0) {
      stop()
      clearExperience() // 次の人のために、途中まで選んだものを消す
      goToScreen('H01')
      return
    }
    if (remaining <= noticeFromSeconds) {
      notice.hidden = false
      notice.textContent = `操作がないため、あと ${remaining} 秒で最初の画面に戻ります`
    }
  }, 250)

  function stop() {
    window.clearInterval(timerId)
    for (const name of events) window.removeEventListener(name, onActivity)
    window.removeEventListener('pagehide', stop)
  }
  window.addEventListener('pagehide', stop)
  return stop
}
