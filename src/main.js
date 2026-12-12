import { start, finish, flightFrame, createGlide } from './journey.js'
import { createAudio } from './audio.js'

const root = document.querySelector('#forest')
const canvas = root.querySelector('canvas')
const sound = document.querySelector('#sound')
const hint = document.querySelector('#wander')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const audio = createAudio()
const keys = new Set()
const taps = new Map()
const held = (key) => Number(keys.has(key) || taps.has(key))
const pointer = { x: 0, y: 0 }
const limit = (value, lo, hi) => Math.max(lo, Math.min(hi, value))

// Native scrolling also supports touch momentum, trackpads and Page Up/Down.
// A fixed distance per metre keeps your place through viewport changes.
const pixelsPerMetre = 208
const travel = (finish - start) * pixelsPerMetre
document.querySelector('main').style.setProperty('--travel', travel + 'px')
const position = () => start + limit(scrollY, 0, travel) / pixelsPerMetre
const glide = createGlide(position())
const flight = { p: position(), x: 0 }
let scene, raf, touch
let last = 0,
  time = 0,
  bank = 0,
  mx = 0,
  my = 0
let steering = 0
let keyboardPosition = null
let soundOn = false

function wake() {
  if (scene && !raf && !document.hidden) raf = requestAnimationFrame(draw)
}

function draw(now) {
  raf = 0
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
  last = now
  const quiet = reduced.matches
  const lateral = held('ArrowRight') - held('ArrowLeft')
  const forward = held('ArrowUp') - held('ArrowDown')
  for (const [key, remaining] of taps) {
    if (remaining <= dt) taps.delete(key)
    else taps.set(key, remaining - dt)
  }
  if (forward) {
    keyboardPosition = limit(
      (keyboardPosition ?? scrollY) + forward * 2.15 * dt * pixelsPerMetre,
      0,
      travel,
    )
    scrollTo(0, keyboardPosition)
  } else keyboardPosition = null
  steering = limit(steering + lateral * dt * 2.36, -1.62, 1.62)
  const oldX = flight.x
  flight.x += (steering - flight.x) * (quiet ? 1 : 1 - Math.exp(-dt * 13))
  const target = position()
  flight.p = glide(target, dt, quiet)
  if (!quiet) {
    time += dt
    const damp = 1 - Math.exp(-dt * 5)
    mx += (pointer.x - mx) * damp
    my += (pointer.y - my) * damp
    bank += (Math.tanh(((flight.x - oldX) / Math.max(0.001, dt)) * 0.5) - bank) * damp * 1.72
  }
  const frame = flightFrame(flight, innerWidth / innerHeight, quiet ? 0 : mx, quiet ? 0 : my, time)
  scene.render(frame, time, quiet ? 0 : bank)
  const away = target > start + 0.08 || Math.abs(steering) > 0.08
  if (hint.inert !== away) {
    hint.inert = away
    hint.setAttribute('aria-hidden', String(away))
  }
  if (!quiet || keys.size || taps.size) wake()
}

addEventListener('scroll', wake, { passive: true })
hint.onclick = () => scrollBy({ top: innerHeight * 0.62, behavior: 'instant' })
addEventListener('keydown', (e) => {
  if (e.metaKey || e.altKey || e.ctrlKey || !scene) return
  if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    release()
    scrollTo(0, e.key === 'Home' ? 0 : travel)
    flight.p = glide(position(), 0, true)
    wake()
    return
  }
  if (!e.key.startsWith('Arrow')) return
  e.preventDefault()
  // Preserve even taps that start and finish between two frames.
  if (!e.repeat) {
    for (const key of taps.keys()) {
      if (key !== e.key && !keys.has(key)) taps.delete(key)
    }
    taps.set(e.key, 0.06)
  }
  keys.add(e.key)
  wake()
})
addEventListener('keyup', (e) => keys.delete(e.key))
function release() {
  keys.clear()
  taps.clear()
  keyboardPosition = null
  touch = null
}
addEventListener('blur', release)
addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'touch' && event.isPrimary && !event.target.closest('button'))
    touch = { left: event.clientX, top: event.clientY, origin: steering }
})
addEventListener('pointermove', (event) => {
  if (event.pointerType === 'touch') {
    if (!touch || !event.isPrimary) return
    const dx = event.clientX - touch.left
    if (Math.abs(dx) > Math.max(5, Math.abs(event.clientY - touch.top))) {
      steering = limit(touch.origin + (dx * 4) / innerWidth, -1.62, 1.62)
      wake()
    }
  } else {
    pointer.x = (event.clientX / innerWidth) * 2 - 1
    pointer.y = 1 - (event.clientY / innerHeight) * 2
  }
})
addEventListener('pointerup', () => {
  touch = null
})
addEventListener('pointercancel', () => {
  touch = null
})
document.addEventListener('pointerleave', () => {
  pointer.x = pointer.y = 0
})
addEventListener('click', (event) => {
  if (!scene || reduced.matches || event.target.closest('button')) return
  scene.ripple?.((event.clientX * 2) / innerWidth - 1, 1 - (event.clientY * 2) / innerHeight)
  audio.ripple()
})
sound.onclick = async () => {
  if (soundOn) {
    audio.disable()
    soundOn = false
  } else soundOn = await audio.enable()
  sound.setAttribute('aria-pressed', String(soundOn))
  sound.title = soundOn ? 'Mute sound' : 'Enable sound'
  sound.setAttribute('aria-label', sound.title)
}
document.addEventListener('visibilitychange', () => {
  release()
  if (document.hidden) {
    cancelAnimationFrame(raf)
    raf = 0
    if (soundOn) audio.disable()
  } else {
    if (soundOn) audio.enable()
    wake()
  }
})

// Keep the illustration and the firefly responsive without WebGL.
function illustrated() {
  const light = document.querySelector('#lantern')
  const vista = document.querySelector('#vista')
  root.className = 'still'
  return {
    render({ fy }, t) {
      const progress = (flight.p - start) / (finish - start)
      light.style.left = 50 + 18 * flight.x + 2 * Math.sin(t * 1.4) + '%'
      light.style.top = 65 - 9 * (fy - 1) + '%'
      vista.style.objectPosition = 52 + 12 * Math.sin(0.21 * flight.p) + '% center'
      vista.style.transform = 'scale(' + (1 + progress * 0.32) + ')'
    },
  }
}

function resize() {
  scene.resize?.(innerWidth, innerHeight)
  wake()
}
async function init() {
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false })
  if (context) {
    try {
      const { createForest } = await import('./forest.js')
      scene = await createForest(canvas, context)
      root.className = 'live'
    } catch (error) {
      console.error('Using the illustrated forest.', error)
    }
  }
  scene ??= illustrated()
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    scene = illustrated()
    wake()
  })
  canvas.addEventListener('webglcontextrestored', () => location.reload())
  hint.hidden = false
  flight.p = glide(position(), 0, true)
  addEventListener('resize', resize)
  reduced.addEventListener('change', wake)
  resize()
}
init()
