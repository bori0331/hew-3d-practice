// =====================================================================
// 音（環境音と操作音）。音声ファイルは使わず、ブラウザの音声合成（Web Audio）で作る。
//   環境音 … モダン：遠くの街のかすかなざわめき / ナチュラル：鳥のさえずりとそよ風 / 和風：風鈴と水の音
//   操作音 … tap（ボタン）/ confirm（決定）/ whoosh（場面の切り替え）
// ブラウザは「画面を一度触るまで音を出せない」ので、最初の操作で鳴り始める。
// 右上の「音」ボタンでオン／オフ（ブラウザに保存）。
// =====================================================================
import type { HouseStyle } from './houseModel'

const STORAGE_KEY = 'holoHouseSound'
let context: AudioContext | null = null
let master: GainNode | null = null
let enabled = (() => { try { return localStorage.getItem(STORAGE_KEY) !== 'off' } catch { return true } })()
let wantedAmbience: HouseStyle | 'idle' | null = null
let ambience: { stop(): void } | null = null

/** 白いノイズ（風・水・ざわめきのもと）を 2 秒分作って使い回す */
let noiseBuffer: AudioBuffer | null = null
function noise(ctx: AudioContext) {
  if (noiseBuffer) return noiseBuffer
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const data = noiseBuffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return noiseBuffer
}

function ensureContext() {
  if (context) return context
  const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  if (!AudioContextClass) return null
  context = new AudioContextClass()
  master = context.createGain()
  master.gain.value = enabled ? 0.9 : 0
  master.connect(context.destination)
  return context
}

// ---------------------------------------------------------------------
// 環境音
// ---------------------------------------------------------------------
/** ゆっくり揺れる風・ざわめき（ノイズを帯域で絞って、音量をゆらす） */
function wind(ctx: AudioContext, out: AudioNode, frequency: number, q: number, volume: number, swayHz: number) {
  const source = ctx.createBufferSource()
  source.buffer = noise(ctx)
  source.loop = true
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = frequency
  filter.Q.value = q
  const gain = ctx.createGain()
  gain.gain.value = volume
  const lfo = ctx.createOscillator()
  lfo.frequency.value = swayHz
  const lfoGain = ctx.createGain()
  lfoGain.gain.value = volume * 0.6
  lfo.connect(lfoGain).connect(gain.gain)
  source.connect(filter).connect(gain).connect(out)
  source.start()
  lfo.start()
  return () => { source.stop(); lfo.stop() }
}

/** 鳥のさえずり（高い音を素早く上下させる短い鳴き声） */
function chirp(ctx: AudioContext, out: AudioNode) {
  const t = ctx.currentTime
  const base = 2600 + Math.random() * 1600
  const notes = 2 + Math.floor(Math.random() * 3)
  for (let i = 0; i < notes; i++) {
    const start = t + i * (0.09 + Math.random() * 0.05)
    const oscillator = ctx.createOscillator()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(base, start)
    oscillator.frequency.exponentialRampToValueAtTime(base * (1.3 + Math.random() * 0.4), start + 0.05)
    oscillator.frequency.exponentialRampToValueAtTime(base * 0.9, start + 0.08)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(0.025, start + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.09)
    oscillator.connect(gain).connect(out)
    oscillator.start(start)
    oscillator.stop(start + 0.1)
  }
}

/** 風鈴（澄んだ金属の音。整数倍ではない倍音を重ねて、長く余韻を残す） */
function windChime(ctx: AudioContext, out: AudioNode) {
  const t = ctx.currentTime
  const base = [1568, 1760, 2093, 2349][Math.floor(Math.random() * 4)]
  for (const [ratio, level, decay] of [[1, 0.035, 2.4], [2.76, 0.012, 1.4], [5.4, 0.006, 0.8]] as const) {
    const oscillator = ctx.createOscillator()
    oscillator.type = 'sine'
    oscillator.frequency.value = base * ratio
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(level, t + 0.005)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + decay)
    oscillator.connect(gain).connect(out)
    oscillator.start(t)
    oscillator.stop(t + decay)
  }
}

/** たまに鳴る音を、ランダムな間隔で繰り返す */
function every(minMs: number, maxMs: number, play: () => void) {
  let timer = 0
  const next = () => {
    timer = window.setTimeout(() => { play(); next() }, minMs + Math.random() * (maxMs - minMs))
  }
  next()
  return () => window.clearTimeout(timer)
}

function startAmbience(kind: HouseStyle | 'idle') {
  const ctx = ensureContext()
  if (!ctx || !master) return null
  const bus = ctx.createGain()
  bus.gain.setValueAtTime(0, ctx.currentTime)
  bus.gain.linearRampToValueAtTime(1, ctx.currentTime + 2) // ふわっと始める
  bus.connect(master)
  const stops: Array<() => void> = []
  if (kind === 'modern') {
    stops.push(wind(ctx, bus, 220, 0.6, 0.018, 0.05)) // 遠くの街のざわめき
    stops.push(wind(ctx, bus, 900, 1.2, 0.006, 0.11))
  } else if (kind === 'natural') {
    stops.push(wind(ctx, bus, 700, 0.5, 0.012, 0.08)) // そよ風
    stops.push(every(1800, 6000, () => chirp(ctx, bus)))
  } else if (kind === 'japanese') {
    stops.push(wind(ctx, bus, 1600, 2.5, 0.01, 0.6)) // 水のさらさらした音
    stops.push(wind(ctx, bus, 500, 0.6, 0.008, 0.07)) // 風
    stops.push(every(3500, 9000, () => windChime(ctx, bus)))
  } else {
    stops.push(wind(ctx, bus, 400, 0.7, 0.008, 0.06)) // 待機中は、ごく静かな空気の音だけ
  }
  return {
    stop() {
      const now = ctx.currentTime
      bus.gain.cancelScheduledValues(now)
      bus.gain.setValueAtTime(bus.gain.value, now)
      bus.gain.linearRampToValueAtTime(0, now + 1.2) // ふわっと消す
      window.setTimeout(() => { stops.forEach((stop) => stop()); bus.disconnect() }, 1400)
    },
  }
}

/** 今の場面の環境音を決める（null で止める）。同じ種類なら何もしない */
export function setAmbience(kind: HouseStyle | 'idle' | null) {
  if (kind === wantedAmbience) return
  wantedAmbience = kind
  ambience?.stop()
  ambience = null
  if (kind && context && context.state === 'running') ambience = startAmbience(kind)
}

// ---------------------------------------------------------------------
// 操作音
// ---------------------------------------------------------------------
function blip(frequency: number, duration: number, level: number, delay = 0, type: OscillatorType = 'sine') {
  const ctx = context
  if (!ctx || !master || ctx.state !== 'running') return
  const t = ctx.currentTime + delay
  const oscillator = ctx.createOscillator()
  oscillator.type = type
  oscillator.frequency.value = frequency
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(level, t + 0.006)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
  oscillator.connect(gain).connect(master)
  oscillator.start(t)
  oscillator.stop(t + duration + 0.02)
}

export const sfx = {
  /** ボタンを押した小さな音 */
  tap: () => blip(880, 0.07, 0.05, 0, 'triangle'),
  /** 決定（2 音のやわらかいチャイム） */
  confirm: () => { blip(784, 0.5, 0.07); blip(1175, 0.8, 0.06, 0.12) },
  /** 場面の切り替え（ふわっと通り抜ける風の音） */
  whoosh: () => {
    const ctx = context
    if (!ctx || !master || ctx.state !== 'running') return
    const t = ctx.currentTime
    const source = ctx.createBufferSource()
    source.buffer = noise(ctx)
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 0.8
    filter.frequency.setValueAtTime(300, t)
    filter.frequency.exponentialRampToValueAtTime(2400, t + 0.5)
    filter.frequency.exponentialRampToValueAtTime(600, t + 1.1)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(0.09, t + 0.35)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.2)
    source.connect(filter).connect(gain).connect(master)
    source.start(t)
    source.stop(t + 1.25)
  },
}

// ---------------------------------------------------------------------
// 起動と、オン／オフのボタン
// ---------------------------------------------------------------------
export function initSound() {
  // 最初の操作で音を出せるようにする（ブラウザの決まり）
  const unlock = () => {
    const ctx = ensureContext()
    if (!ctx) return
    void ctx.resume().then(() => {
      if (wantedAmbience && !ambience) ambience = startAmbience(wantedAmbience)
    })
  }
  window.addEventListener('pointerdown', unlock, { capture: true })
  window.addEventListener('keydown', unlock, { capture: true })
  // ボタンを押したら小さな音（どの画面のボタンでも）
  window.addEventListener('click', (event) => {
    if ((event.target as HTMLElement | null)?.closest('button')) sfx.tap()
  }, { capture: true })

  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'hh-sound-toggle'
  const render = () => {
    button.innerHTML = `<i aria-hidden="true" class="${enabled ? 'is-on' : ''}"></i><span>${enabled ? '音あり' : '音なし'}</span>`
    button.setAttribute('aria-label', enabled ? '音を消す' : '音を出す')
    button.setAttribute('aria-pressed', String(enabled))
  }
  button.addEventListener('click', () => {
    enabled = !enabled
    try { localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off') } catch { /* 保存できなくても切り替えはできる */ }
    if (master && context) master.gain.setTargetAtTime(enabled ? 0.9 : 0, context.currentTime, 0.1)
    render()
  })
  render()
  document.body.appendChild(button)
}
