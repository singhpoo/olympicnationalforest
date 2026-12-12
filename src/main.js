import { flightFrame, leafAt, forks, clamp, gateOffset } from './journey.js'
import { newGame, tick, saveBest, collectTreasure, secrets, treasureInView, unlocked } from './game.js'
import { createHUD } from './hud.js'
import { createAudio } from './audio.js'
import { icon } from './symbols.js'

const $ = (id) => document.getElementById(id)
const canvas = document.querySelector('canvas')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const audio = createAudio()
const hud = createHUD()
const keys = new Set()
// Preserve taps shorter than one rendered frame, including on slower devices.
const taps = new Map()
const tap = (key) => taps.set(key, 0.07)
const fingers = new Map()
const pointer = { x: 0, y: 0 }
const directions = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']
let game = newGame(),
  scene,
  sound = false,
  wheel = 0,
  tapItem = -1
let mx = 0,
  my = 0,
  bank = 0,
  last = 0,
  dirty = true

function clearInput() {
  keys.clear()
  taps.clear()
  fingers.clear()
  document.querySelectorAll('[data-key]').forEach((b) => b.classList.remove('active'))
  wheel = 0
  tapItem = -1
}
function play() {
  if (!scene) return
  game.phase = 'playing'
  audio.play('start')
  dirty = true
  hud(game)
}
function pause() {
  if (!scene) return
  if (game.phase === 'paused') {
    game.phase = game.beforePause
    if (sound) audio.enable()
  } else if (game.phase === 'playing' || game.phase === 'intro') {
    game.beforePause = game.phase
    game.phase = 'paused'
    if (sound) audio.disable()
  }
  clearInput()
  dirty = true
  hud(game)
}
function reset() {
  clearInput()
  game = newGame()
  audio.setChapter(0)
  if (sound) audio.enable()
  bank = 0
  hud(game)
  play()
}
$('begin').onclick = play
$('guide').onclick = pause
$('resume').onclick = () => {
  pause()
  if (game.phase === 'intro') play()
}
$('restart').onclick = reset
$('replay').onclick = reset
$('sound').onclick = async () => {
  const button = $('sound')
  if (sound) {
    audio.disable()
    sound = false
  } else {
    sound = await audio.enable()
    if (sound) audio.play('start')
  }
  button.setAttribute('aria-pressed', String(sound))
  button.setAttribute('aria-label', sound ? 'Mute sound' : 'Enable sound')
  button.title = button.getAttribute('aria-label')
}

addEventListener('keydown', (e) => {
  if (e.metaKey || e.altKey || e.ctrlKey) return
  if (e.key === 'Escape' && !e.repeat) {
    pause()
    return
  }
  if (e.key === 'Enter' && !e.repeat && !e.target.closest('button')) {
    if (game.phase === 'intro') play()
    else if (game.phase === 'won') reset()
    else if (game.phase === 'paused') pause()
  }
  if (!directions.includes(e.key)) return
  e.preventDefault()
  if (!scene || !['playing', 'intro'].includes(game.phase)) return
  if (!e.repeat) tap(e.key)
  keys.add(e.key)
  wheel = 0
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
    tap(button.dataset.key)
    button.classList.add('active')
    wheel = 0
  })
  button.addEventListener('lostpointercapture', (e) => {
    fingers.delete(e.pointerId)
    button.classList.remove('active')
  })
  button.oncontextmenu = (e) => e.preventDefault()
}
function held(key) {
  if (keys.has(key) || taps.has(key)) return 1
  for (const value of fingers.values()) if (value === key) return 1
  return 0
}
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return
  pointer.x = (e.clientX / innerWidth) * 2 - 1
  pointer.y = 1 - (e.clientY / innerHeight) * 2
})
document.addEventListener('pointerleave', () => {
  pointer.x = pointer.y = 0
})
// Trackpads can still advance or retreat. Wheel input goes through the same
// collision checks and acceleration as the keys, including at each fork.
addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey || !scene || !['intro', 'playing'].includes(game.phase)) return
    const amount = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1)
    wheel = Math.max(-1, Math.min(1, wheel + amount * 0.006))
  },
  { passive: true },
)
addEventListener('click', (e) => {
  if (!scene || e.target.closest('button') || game.phase !== 'playing') return
  const x = (e.clientX / innerWidth) * 2 - 1,
    y = 1 - (e.clientY / innerHeight) * 2
  const hit = scene.pick(x, y)
  if (hit >= 0) tapItem = hit
  else {
    if (!reduced.matches) scene.ripple?.(x, y)
    audio.play('ripple')
  }
})
function draw(now) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
  last = now
  requestAnimationFrame(draw)
  const quiet = reduced.matches
  const input = {
    x: held('ArrowRight') - held('ArrowLeft'),
    z: held('ArrowUp') - held('ArrowDown') || wheel,
  }
  for (const [key, left] of taps) {
    if (left <= dt) taps.delete(key)
    else taps.set(key, left - dt)
  }
  wheel *= Math.exp(-dt * 2.35)
  if (Math.abs(wheel) < 0.04) wheel = 0
  const idle =
    game.phase === 'paused' ||
    (quiet &&
      !input.x &&
      !input.z &&
      Math.abs(game.vx) + Math.abs(game.speed) < 0.001 &&
      !game.returning &&
      game.phase !== 'landing')
  if (!dirty && idle && tapItem < 0) return
  dirty = false
  const landing = game.phase === 'landing'
  tick(game, input, dt, quiet)
  if (landing && game.phase === 'won') game.best = saveBest(game.points)
  if (tapItem >= 0) {
    collectTreasure(game, tapItem)
    tapItem = -1
  }
  const damp = 1 - Math.exp(-dt * 5)
  mx += (pointer.x - mx) * damp
  my += (pointer.y - my) * damp
  bank += (Math.tanh(game.vx * 0.5) - bank) * damp * 1.72
  const frame = flightFrame(game, innerWidth / innerHeight, quiet ? 0 : mx, quiet ? 0 : my, game.time)
  for (const event of game.events) audio.play(event.type)
  if (game.events.length) audio.setChapter(game.index)
  scene.render(frame, game.time, quiet ? 0 : bank, game)
  hud(game)
}
function resize() {
  scene?.resize?.(innerWidth, innerHeight)
  dirty = true
}
async function init() {
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false })
  if (context) {
    try {
      const { createForest } = await import('./forest.js')
      scene = await createForest(canvas, context)
    } catch (error) {
      console.error('Using the illustrated trail.', error)
    }
  }
  if (!scene) scene = illustrated()
  $('forest').className = scene.resize ? 'live' : 'still'
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    scene = illustrated()
    $('forest').className = 'still'
    dirty = true
  })
  canvas.addEventListener('webglcontextrestored', () => location.reload())
  $('begin').disabled = false
  $('begin').textContent = 'Begin flight'
  hud(game)
  resize()
  addEventListener('resize', resize)
  requestAnimationFrame(draw)
}

// Keep every choice playable on browsers without a WebGL 2 context.
function illustrated() {
  const world = $('still-world')
  const nodes = {}
  function place(key, html, x, y, scale = 1) {
    let el = nodes[key]
    if (!el) {
      el = document.createElement('div')
      nodes[key] = el
      world.append(el)
    }
    if (el.innerHTML !== html) el.innerHTML = html
    el.className = 'token ' + key
    el.hidden = false
    el.style.left = x + '%'
    el.style.top = y + '%'
    el.style.transform = 'translate(-50%,-50%) scale(' + scale + ')'
  }
  let hit = -1
  return {
    pick(x, y) {
      if (hit < 0) return -1
      const b = nodes.gem.getBoundingClientRect()
      return Math.hypot(
        ((1 + x) * innerWidth) / 2 - b.left - b.width / 2,
        ((1 - y) * innerHeight) / 2 - b.top - b.height / 2,
      ) < 40
        ? hit
        : -1
    },
    render(frame, t, bank, s) {
      for (const el of Object.values(nodes)) el.hidden = true
      const f = forks[s.index]
      const x = 50 + s.x * 19
      $('vista').style.objectPosition = 52 + 12 * Math.sin(0.21 * s.p) + '% center'
      hit = -1
      if (unlocked(s))
        place('maple', '<img src="/forest/elder.webp" alt="">', 50, 41, 0.6 + frame.landing * 0.37)
      if (f && s.phase !== 'intro') {
        for (let i = 0; i < 3; i++) {
          const leaf = leafAt(s.index, i, t)
          const gap = leaf.d - s.p
          if (!s.leaves[s.index][i] && gap >= -0.4 && gap < 11)
            place('leaf' + i, icon('Leaf'), 50 + 19 * leaf.x, 62 - gap * 3.2, clamp(1 - gap / 14))
        }
        const gap = f.d + gateOffset - s.p
        if (gap < 13 && gap > -2)
          for (const side of [-1, 1])
            place('sign' + side, icon(side === f.side ? f.sign : f.other), 50 + side * 31, 35)
        const secret = secrets[s.index],
          away = secret.d - s.p
        if (treasureInView(s, s.index)) {
          hit = s.index
          place('gem', icon('Gem'), 50 + secret.side * 31, 62 - away * 3)
        }
      }
      place('lantern', '', x + (50 - x) * frame.landing, 62 - frame.landing * 16 + Math.sin(t * 2))
    },
  }
}
init()
