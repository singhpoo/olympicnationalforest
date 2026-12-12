import { journey, clamp, createGlide } from './journey.js'

const root = document.querySelector('#forest')
const canvas = root.querySelector('canvas')
const hint = document.querySelector('#wander')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const mouse = { x: 0, y: 0 }
const target = { ...mouse }

function pagePosition() {
  return clamp(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight))
}

let goal = pagePosition()
function onScroll() {
  goal = pagePosition()
  const away = goal > 0.004
  if (hint.inert === away) return
  hint.inert = away
  hint.setAttribute('aria-hidden', String(away))
}
hint.onclick = () => scrollBy({ top: innerHeight * 0.62, behavior: reduced.matches ? 'instant' : 'smooth' })
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return
  target.x = (e.clientX / innerWidth) * 2 - 1
  target.y = 1 - (e.clientY / innerHeight) * 2
})
document.addEventListener('pointerleave', () => {
  target.x = target.y = 0
})

// Keep a usable journey on machines without hardware-accelerated WebGL.
function still() {
  const light = document.querySelector('#lantern')
  const vista = document.querySelector('#vista')
  root.className = 'still'
  return {
    render({ u, v, d }) {
      light.style.left = 50 + u * 50 + '%'
      light.style.top = 50 - v * 50 + '%'
      vista.style.objectPosition = 52 + 12 * Math.sin(0.28 * d) + '% center'
      vista.style.transform = 'scale(' + (1 + d / 145) + ')'
    },
  }
}

async function start() {
  let scene
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false })
  if (context) {
    try {
      const { createForest } = await import('./forest.js')
      scene = await createForest(canvas, context)
    } catch (error) {
      console.error('Could not load the forest. Using the illustrated view.', error)
    }
  }
  scene ??= still()
  const glide = createGlide(pagePosition())
  let last = performance.now()
  let time = 0
  let lastU = 0
  let bank = 0
  let raf
  function draw(now) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
    last = now
    const quiet = reduced.matches
    if (!quiet) time += dt
    const damp = 1 - Math.exp(-dt * 4.4)
    mouse.x += (target.x - mouse.x) * damp
    mouse.y += (target.y - mouse.y) * damp
    const progress = glide(goal, dt, quiet)
    const frame = journey(
      progress,
      innerWidth / innerHeight,
      quiet ? 0 : mouse.x,
      quiet ? 0 : mouse.y,
      time,
    )
    bank += (Math.tanh(((frame.u - lastU) / Math.max(dt, 0.001)) * 2.1) - bank) * damp * 1.6
    lastU = frame.u
    scene.render(frame, time, quiet ? 0 : bank)
    raf = quiet || document.hidden ? 0 : requestAnimationFrame(draw)
  }
  function wake() {
    if (!raf && !document.hidden) raf = requestAnimationFrame(draw)
  }
  function resize() {
    onScroll()
    scene.resize?.(innerWidth, innerHeight)
    wake()
  }
  addEventListener('resize', resize)
  addEventListener(
    'scroll',
    () => {
      onScroll()
      wake()
    },
    { passive: true },
  )
  reduced.addEventListener('change', wake)
  document.addEventListener('visibilitychange', wake)
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    root.className = 'still'
    cancelAnimationFrame(raf)
    raf = 0
    scene = still()
    wake()
  })
  canvas.addEventListener('webglcontextrestored', () => location.reload())
  addEventListener('click', (e) => {
    if (reduced.matches || hint.contains(e.target)) return
    scene.ripple?.((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2)
  })
  resize()
  hint.hidden = false
  if (scene.resize) root.className = 'live'
}
start()
