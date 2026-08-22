import { ReliefExperience } from './ReliefExperience'
import { callAigramAPI, type AigramResponse } from './bridge'
import { waitForAigramIdentity } from './identity-ready'
import './style.css'

type Profile = { name?: string; user_name?: string }
type Locale = 'zh' | 'en'

const locale: Locale = alteruLocalStorage.getItem('game_locale') === 'en'
  ? 'en'
  : alteruLocalStorage.getItem('game_locale') === 'zh' || navigator.language.toLowerCase().startsWith('zh')
    ? 'zh'
    : 'en'
const text = {
  zh: {
    fallback: '你的名字',
    hidden: '双指按住，再松开',
    loading: '正在展开字面',
    error: '这张纸暂时无法获得体积',
    aria: '触摸名字，让字面隆起',
  },
  en: {
    fallback: 'YOUR NAME',
    hidden: 'Hold with two fingers, then release',
    loading: 'Unfolding the surface',
    error: 'This page cannot gain volume here',
    aria: 'Touch your name to lift the letters',
  },
}[locale]

const baseline = new URLSearchParams(location.search).get('baseline') === '1'
const app = document.querySelector<HTMLElement>('#app')!
app.innerHTML = `
  <section class="nr ${baseline ? 'nr--baseline' : ''}" aria-label="${text.aria}">
    <div class="nr__canvas"></div>
    <header class="nr__title-lockup">
      <span>04·01 / PERSONAL RELIEF</span>
      <h1><b>NAME</b><b>RELIEF</b></h1>
    </header>
    <div class="nr__loading" role="status"><span></span><p>${text.loading}</p></div>
    <div class="nr__ghost" aria-hidden="true">
      <svg viewBox="0 0 24 24"><path d="M9 11.24V7.5C9 6.12 10.12 5 11.5 5S14 6.12 14 7.5v3.74c1.21-.81 2-2.18 2-3.74C16 5.01 13.99 3 11.5 3S7 5.01 7 7.5c0 1.56.79 2.93 2 3.74zm9.84 4.63-4.54-2.26c-.17-.07-.35-.11-.54-.11H13v-6c0-.83-.67-1.5-1.5-1.5S10 6.67 10 7.5v10.74l-3.43-.72c-.08-.01-.15-.03-.24-.03-.31 0-.59.13-.79.33l-.79.8 4.94 4.94c.27.27.65.44 1.06.44h6.79c.75 0 1.33-.55 1.44-1.28l.75-5.27c.01-.07.02-.14.02-.2 0-.62-.38-1.16-.92-1.38z"/></svg>
    </div>
    <p class="nr__hint">${text.hidden}</p>
    <div class="nr__progress" aria-hidden="true">${Array.from({ length: 12 }, (_, index) => `<i data-zone="${index}"></i>`).join('')}</div>
    <p class="nr__error" role="alert">${text.error}</p>
  </section>
`

const root = app.querySelector<HTMLElement>('.nr')!
const canvasHost = app.querySelector<HTMLElement>('.nr__canvas')!
const ghost = app.querySelector<HTMLElement>('.nr__ghost')!
const hint = app.querySelector<HTMLElement>('.nr__hint')!
const zones = [...app.querySelectorAll<HTMLElement>('[data-zone]')]
const touched = new Set<number>()
let experience: ReliefExperience | null = null
let name = text.fallback
let started = false
let completed = false
let ghostTimer = 0
let ghostHideTimer = 0
let audio: AudioContext | null = null
let lastToneAt = 0

function cleanName(value?: string) {
  const cleaned = Array.from((value || '').trim()).slice(0, 18).join('')
  return cleaned || text.fallback
}

function tone(zone: number) {
  const now = performance.now()
  if (now - lastToneAt < 90) return
  lastToneAt = now
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    const start = audio.currentTime
    oscillator.type = 'sine'
    oscillator.frequency.value = 220 + zone * 12
    gain.gain.setValueAtTime(.0001, start)
    gain.gain.exponentialRampToValueAtTime(.008, start + .008)
    gain.gain.exponentialRampToValueAtTime(.0001, start + .045)
    oscillator.connect(gain).connect(audio.destination)
    oscillator.start(start)
    oscillator.stop(start + .055)
  } catch { /* optional audio */ }
}

function completionTone() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    const start = audio.currentTime
    const low = audio.createOscillator()
    const high = audio.createOscillator()
    const lowGain = audio.createGain()
    const highGain = audio.createGain()
    low.type = 'triangle'
    low.frequency.setValueAtTime(110, start)
    low.frequency.exponentialRampToValueAtTime(330, start + .42)
    high.type = 'sine'
    high.frequency.value = 660
    lowGain.gain.setValueAtTime(.0001, start)
    lowGain.gain.exponentialRampToValueAtTime(.018, start + .05)
    lowGain.gain.exponentialRampToValueAtTime(.0001, start + .42)
    highGain.gain.setValueAtTime(.0001, start + .16)
    highGain.gain.exponentialRampToValueAtTime(.006, start + .2)
    highGain.gain.exponentialRampToValueAtTime(.0001, start + .34)
    low.connect(lowGain).connect(audio.destination)
    high.connect(highGain).connect(audio.destination)
    low.start(start); low.stop(start + .45)
    high.start(start + .16); high.stop(start + .36)
  } catch { /* optional audio */ }
}

function complete() {
  if (completed || baseline) return
  completed = true
  experience?.triggerPulse()
  root.classList.add('nr--complete')
  zones.forEach(zone => zone.classList.add('is-active'))
  completionTone()
  window.setTimeout(() => root.classList.remove('nr--complete'), 2500)
  window.setTimeout(() => {
    completed = false
    touched.clear()
    zones.forEach(zone => zone.classList.remove('is-active'))
  }, 8000)
}

function onZone(zone: number) {
  hideGhost()
  if (baseline || touched.has(zone)) return
  touched.add(zone)
  zones[zone]?.classList.add('is-active')
  tone(zone)
  if (touched.size >= 7) complete()
}

function hideGhost() {
  window.clearTimeout(ghostTimer)
  window.clearTimeout(ghostHideTimer)
  ghost.classList.remove('is-visible')
  experience?.stopGhost()
}

async function resolveName() {
  if (baseline) return
  const telegramId = await waitForAigramIdentity()
  if (!telegramId) return
  try {
    const response = await callAigramAPI<AigramResponse<Profile>>(
      `/note/telegram/user/get/info/by/telegram_id?telegram_id=${encodeURIComponent(telegramId)}`,
    )
    name = cleanName(response?.data?.name || response?.data?.user_name)
  } catch { /* local fallback is intentional */ }
}

async function start() {
  if (started) return
  started = true
  await resolveName()
  try {
    experience = new ReliefExperience(canvasHost, {
      baseline,
      name: baseline ? 'HAPPY DAYS' : name,
      onZone,
      onHiddenGesture: () => {
        hint.classList.remove('is-visible')
        complete()
      },
    })
    await experience.initialize()
    root.classList.add('nr--ready')
    if (!baseline && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      hint.classList.add('is-visible')
      window.setTimeout(() => hint.classList.remove('is-visible'), 7200)
      ghostTimer = window.setTimeout(() => {
        ghost.classList.add('is-visible')
        experience?.startGhost()
        ghostHideTimer = window.setTimeout(() => ghost.classList.remove('is-visible'), 2800)
      }, 3200)
    }
  } catch (error) {
    console.error('[NameRelief] initialization failed', error)
    root.classList.add('nr--error')
  }
}

const observer = new IntersectionObserver(entries => {
  const visible = entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= .08)
  if (visible) void start()
  experience?.setVisible(visible)
}, { threshold: [0, .08, .25] })
observer.observe(root)

root.addEventListener('pointerdown', hideGhost, { passive: true })
window.addEventListener('keydown', event => {
  if (event.code === 'Space') {
    event.preventDefault()
    complete()
  }
})
window.addEventListener('pagehide', () => {
  observer.disconnect()
  experience?.dispose()
}, { once: true })
