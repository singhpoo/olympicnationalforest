import { newGame, tick } from './game.js'
import { createAudio } from './audio.js'
import { illustrated } from './illustrated.js'

const $ = (id) => document.getElementById(id)
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const audio = createAudio()
const keys = new Set()
const fingers = new Map()
const taps = new Map()
const arrows = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']
let canvas = document.querySelector('canvas')
let scene,
  sound = false,
  last = 0,
  dirty = true
let game = newGame()
const wheel = { x: 0, z: 0 }

function clearInput() {
  keys.clear()
  fingers.clear()
  taps.clear()
  wheel.x = wheel.z = 0
  document.querySelectorAll('[data-key]').forEach((button) => button.classList.remove('active'))
}

function updateUI() {
  const phase = game.phase
  document.body.dataset.phase = phase
  for (const [id, when] of Object.entries({
    intro: 'intro',
    pause: 'paused',
    controls: 'playing',
    win: 'won',
  })) {
    $(id).inert = when !== phase
  }
  const instructions = game.beforePause === 'intro'
  $('pause-title').textContent = instructions ? 'How to play' : 'Flight paused'
  $('restart').hidden = instructions
  $('resume').textContent = instructions ? 'Enter the forest' : 'Resume flight'
  const label = phase === 'paused' ? 'Close' : phase === 'intro' ? 'How to play' : 'Pause'
  $('guide').setAttribute('aria-label', label)
  $('guide').title = label
  if (phase === 'won') {
    const seconds = Math.round(game.elapsed)
    $('flight-summary').textContent =
      '+' + game.points + ' points  ·  ' + Math.floor(seconds / 60) + 'm ' + (seconds % 60) + 's'
  }
  dirty = true
}

function start() {
  if (!scene) return
  game.phase = 'playing'
  audio.play('start')
  updateUI()
}
function reset() {
  clearInput()
  game = newGame()
  if (sound) audio.enable()
  start()
}
function pause() {
  if (!scene) return
  if (game.phase === 'paused') {
    game.phase = game.beforePause
    if (sound) audio.enable()
  } else if (game.phase === 'intro' || game.phase === 'playing') {
    game.beforePause = game.phase
    game.phase = 'paused'
    if (sound) audio.disable()
  }
  clearInput()
  updateUI()
}

$('begin').onclick = start
$('guide').onclick = pause
$('resume').onclick = () => {
  pause()
  if (game.phase === 'intro') start()
}
$('restart').onclick = reset
$('replay').onclick = reset
$('sound').onclick = async () => {
  if (sound) {
    audio.disable()
    sound = false
  } else {
    sound = await audio.enable()
    if (sound) audio.play('start')
  }
  const button = $('sound')
  button.title = sound ? 'Mute sound' : 'Enable sound'
  button.setAttribute('aria-label', button.title)
  button.setAttribute('aria-pressed', String(sound))
}

// A very short tap might fall entirely between rendered frames. Keep only
// the newest tap on that axis so an immediate reversal is always read.
function press(key) {
  taps.delete(arrows[arrows.indexOf(key) ^ 1])
  taps.set(key, 0.068)
  wheel.x = wheel.z = 0
}
function held(key) {
  if (keys.has(key) || taps.has(key)) return 1
  for (const value of fingers.values()) if (value === key) return 1
  return 0
}
addEventListener('keydown', (e) => {
  if (e.metaKey || e.altKey || e.ctrlKey) return
  if (e.key === 'Escape' && !e.repeat) {
    pause()
    return
  }
  if (e.key === 'Enter' && !e.repeat && !e.target.closest('button')) {
    if (game.phase === 'intro') start()
    else if (game.phase === 'won') reset()
    else if (game.phase === 'paused') pause()
  }
  if (!arrows.includes(e.key)) return
  e.preventDefault()
  if (!scene || !['playing', 'intro'].includes(game.phase)) return
  if (!e.repeat) press(e.key)
  keys.add(e.key)
})
addEventListener('keyup', (e) => keys.delete(e.key))
addEventListener('blur', clearInput)
document.addEventListener('visibilitychange', () => {
  clearInput()
  if (document.hidden && game.phase === 'playing') pause()
})
for (const button of document.querySelectorAll('[data-key]')) {
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    button.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, button.dataset.key)
    press(button.dataset.key)
    button.classList.add('active')
  })
  button.addEventListener('lostpointercapture', (e) => {
    fingers.delete(e.pointerId)
    button.classList.remove('active')
  })
  button.oncontextmenu = (e) => e.preventDefault()
}
addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey || !scene || !['playing', 'intro'].includes(game.phase) || keys.size || fingers.size)
      return
    const amount = e.deltaMode === 1 ? 0.095 : e.deltaMode === 2 ? 1 : 0.009
    const clamp = (n) => Math.max(-1, Math.min(1, n))
    wheel.x = clamp(wheel.x + amount * e.deltaX)
    wheel.z = clamp(wheel.z - amount * e.deltaY)
  },
  { passive: true },
)
addEventListener('click', (e) => {
  if (!scene || game.phase !== 'playing' || e.target.closest('button') || reduced.matches) return
  if (scene.ripple((2 * e.clientX) / innerWidth - 1, 1 - (2 * e.clientY) / innerHeight) !== false)
    audio.play('ripple')
})

function draw(now) {
  const dt = Math.max(0, Math.min(0.08, (now - last) / 1000))
  last = now
  requestAnimationFrame(draw)
  const quiet = reduced.matches
  const input = {
    x: held('ArrowRight') - held('ArrowLeft') || wheel.x,
    z: held('ArrowDown') - held('ArrowUp') || wheel.z,
  }
  for (const [key, left] of taps) {
    if (left <= dt) taps.delete(key)
    else taps.set(key, left - dt)
  }
  for (const axis of ['x', 'z']) {
    wheel[axis] *= Math.exp(-dt * 5)
    if (Math.abs(wheel[axis]) < 0.035) wheel[axis] = 0
  }
  if (!dirty && game.phase === 'paused') return
  const previous = game.phase
  tick(game, input, dt, quiet)
  if (previous !== game.phase) {
    if (game.phase === 'playing') audio.play('start')
    if (game.phase === 'landing') clearInput()
    updateUI()
  }
  if (!dirty && quiet && !input.x && !input.z && game.phase !== 'landing') return
  for (const event of game.events) audio.play(event.type)
  scene.render(game, dt, quiet)
  dirty = false
}
function resize() {
  scene.resize(innerWidth, innerHeight)
  dirty = true
}
function fallback() {
  const fresh = canvas.cloneNode(false)
  canvas.replaceWith(fresh)
  canvas = fresh
  scene = illustrated(canvas)
  resize()
}
async function init() {
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false })
  if (context) {
    try {
      const { createForest } = await import('./forest.js')
      scene = await createForest(canvas, context)
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault()
        fallback()
      })
    } catch (error) {
      console.error('Using the illustrated forest', error)
    }
  }
  if (!scene) fallback()
  $('forest').className = 'live'
  $('begin').disabled = false
  $('begin').textContent = 'Enter the forest'
  updateUI()
  resize()
  addEventListener('resize', resize)
  reduced.addEventListener('change', () => {
    dirty = true
  })
  requestAnimationFrame(draw)
}
init()
