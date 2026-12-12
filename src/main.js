import {
  start,
  bridge,
  extent,
  flightFrame,
  pixelsPerMetre,
  travel,
  positionAtScroll,
  recenter,
} from './journey.js'
import { createAudio } from './audio.js'
import { createScrollMotion, createWheelFilter, scrollGain } from './scroll.js'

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

document.querySelector('main').style.setProperty('--travel', 3 * travel + 'px')
const flight = { p: start, x: 0 }
const motion = createScrollMotion()
const wheelDelta = createWheelFilter()
let scene, raf, touch
let last = 0,
  time = 0,
  bank = 0,
  mx = 0,
  my = 0
let steering = 0
let scrollPosition = scrollY
let lastPagePosition = scrollY
let soundOn = false

function wake() {
  if (scene && !raf && !document.hidden) raf = requestAnimationFrame(draw)
}

function updateScroll(pixels) {
  // The browser rounds scrollTo to display pixels. Keep the exact position
  // for the camera, syncing back only when the page moved independently.
  if (scrollY !== lastPagePosition) {
    scrollPosition = lastPagePosition = scrollY
    // Let a native Page Up/Down animation finish before moving the scroll buffer.
    if (!pixels && scrollY > 0 && scrollY < 3 * travel) return
  }
  const next = recenter(scrollPosition + pixels)
  if (next !== scrollPosition) {
    scrollPosition = next
    scrollTo({ top: scrollPosition, behavior: 'instant' })
  }
  lastPagePosition = scrollY
}

function scrollInput(pixels) {
  if (!pixels) return
  if (reduced.matches) updateScroll(pixels * scrollGain)
  else motion.add(pixels)
  wake()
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
  if (quiet || forward) motion.stop()
  const pixels = forward ? forward * 2.15 * dt * pixelsPerMetre : motion.step(dt)
  updateScroll(pixels)
  steering = limit(steering + lateral * dt * 2.36, -1.62, 1.62)
  const oldX = flight.x
  flight.x += (steering - flight.x) * (quiet ? 1 : 1 - Math.exp(-dt * 13))
  flight.p = positionAtScroll(scrollPosition)
  if (!quiet) {
    time += dt
    const damp = 1 - Math.exp(-dt * 5)
    mx += (pointer.x - mx) * damp
    my += (pointer.y - my) * damp
    bank += (Math.tanh(((flight.x - oldX) / Math.max(0.001, dt)) * 0.5) - bank) * damp * 1.72
  }
  const frame = flightFrame(flight, innerWidth / innerHeight, quiet ? 0 : mx, quiet ? 0 : my, time)
  scene.render(frame, time, quiet ? 0 : bank)
  if (
    !hint.inert &&
    (Math.abs(scrollPosition - travel) > 0.08 * pixelsPerMetre || Math.abs(steering) > 0.08)
  ) {
    hint.inert = true
    hint.setAttribute('aria-hidden', 'true')
  }
  if (!quiet || keys.size || taps.size) wake()
}

addEventListener('scroll', wake, { passive: true })
addEventListener('scrollend', wake)
addEventListener(
  'wheel',
  (e) => {
    // Own pixel scrolling from its first sample so the browser can't add a
    // second fling. Keep native zoom, horizontal gestures and line/page wheels.
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.deltaMode !== 0 || !e.deltaY || !e.cancelable) return
    e.preventDefault()
    scrollInput(wheelDelta(e))
  },
  { passive: false },
)
hint.onclick = () => scrollBy({ top: innerHeight * 0.62, behavior: reduced.matches ? 'instant' : 'smooth' })

function jumpTo(target) {
  release()
  scrollTo(0, travel + (target - start) * pixelsPerMetre)
  wake()
}
const bridgeView = bridge.d - 0.55
addEventListener('hashchange', () => jumpTo(location.hash === '#bridge' ? bridgeView : start))
addEventListener('keydown', (e) => {
  if (e.metaKey || e.altKey || e.ctrlKey || !scene) return
  if (e.key === 'PageUp' || e.key === 'PageDown' || e.key === ' ') motion.stop()
  if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    // With no endpoint, End frames the bridge from the downstream bend.
    jumpTo(e.key === 'Home' ? start : bridgeView)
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
  motion.stop()
  touch = null
}
addEventListener('blur', release)
addEventListener('pointerdown', (event) => {
  if (event.pointerType !== 'touch') return
  motion.stop()
  if (!event.isPrimary || event.target.closest('button')) {
    touch = null
    return
  }
  touch = { left: event.clientX, top: event.clientY, lastY: event.clientY, origin: steering }
})
addEventListener('pointermove', (event) => {
  if (event.pointerType === 'touch') {
    if (!touch || !event.isPrimary) return
    const dx = event.clientX - touch.left
    const dy = event.clientY - touch.top
    if (!touch.axis && Math.max(Math.abs(dx), Math.abs(dy)) > 5)
      touch.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
    if (touch.axis === 'y') {
      scrollInput(touch.lastY - event.clientY)
      touch.lastY = event.clientY
    } else if (touch.axis === 'x') {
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
      const phase = (2 * Math.PI * (flight.p - start)) / extent
      light.style.left = 50 + 18 * flight.x + 2 * Math.sin(t * 1.4) + '%'
      light.style.top = 65 - 9 * (fy - 1) + '%'
      vista.style.objectPosition = 52 + 12 * Math.sin(9 * phase) + '% center'
      vista.style.transform = 'scale(' + (1.16 - Math.cos(phase) * 0.16) + ')'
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
  if (location.hash === '#bridge') jumpTo(bridgeView)
  addEventListener('resize', resize)
  reduced.addEventListener('change', wake)
  resize()
}
init()
