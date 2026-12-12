import { cellSize, home, start, walls, wallWidth } from './maze.js'

const speed = 3.1
const clearance = wallWidth / 2 + 0.15
const landingTime = 3.5

// Allow room for the firefly's wings beside the roots and fallen trees.
// Clip each axis separately so diagonal flight can slide along a trunk.
const barriers = walls.map(({ x1, x2, z1, z2 }) => ({
  left: x1 - clearance,
  right: x2 + clearance,
  top: z1 - clearance,
  bottom: z2 + clearance,
}))

export function newGame() {
  return {
    x: start.x,
    z: start.z,
    vx: 0,
    vz: 0,
    phase: 'intro',
    time: 0,
    elapsed: 0,
    landing: 0,
    reveal: 0,
    points: 0,
    events: [],
  }
}

function move(s, dx, dz, dt) {
  let x = s.x + dx
  let z = s.z + dz
  // The open intervals let a player turn while touching a fallen tree.
  if (dx) {
    for (const b of barriers) {
      if (s.z <= b.top || s.z >= b.bottom) continue
      if (s.x <= b.left && x > b.left) x = b.left
      if (s.x >= b.right && x < b.right) x = b.right
    }
  }
  if (dz) {
    for (const b of barriers) {
      if (x <= b.left || x >= b.right) continue
      if (s.z <= b.top && z > b.top) z = b.top
      if (s.z >= b.bottom && z < b.bottom) z = b.bottom
    }
  }
  s.vx = (x - s.x) / dt
  s.vz = (z - s.z) / dt
  s.x = x
  s.z = z

  // Roots enclose the final path on both sides. The glow recedes if the
  // player flies back out, and stays hidden on the adjoining paths.
  const distance = z - home.z
  const approach = Math.min(1, Math.max(0, (3.5 * cellSize - distance) / (2.3 * cellSize)))
  s.reveal = Math.abs(x - home.x) < cellSize / 2 ? approach * approach * (3 - 2 * approach) : 0
  if (Math.hypot(x - home.x, distance) <= 0.38 * cellSize) {
    s.phase = 'landing'
    s.vx = s.vz = 0
    s.points = 500
    s.events.push({ type: 'home' })
  }
}

export function tick(s, input, dt, still = false) {
  s.events.length = 0
  if (s.phase === 'paused' || !(dt > 0)) return
  if (!still) s.time += dt
  if (s.phase === 'intro' && (input.x || input.z)) s.phase = 'playing'
  if (s.phase === 'landing') {
    s.landing = still ? landingTime : Math.min(landingTime, s.landing + dt)
    if (s.landing >= landingTime) s.phase = 'won'
  }
  if (s.phase !== 'playing') return

  const scale = speed / Math.max(1, Math.hypot(input.x, input.z))
  // Subdivide long frames to keep corner collisions and the arrival radius
  // consistent even if the browser stalls while a key is held.
  const steps = Math.max(1, Math.ceil((speed * dt) / 0.2))
  const step = dt / steps
  for (let i = 0; i < steps && s.phase === 'playing'; i++) {
    s.elapsed += step
    move(s, input.x * scale * step, input.z * scale * step, step)
  }
}
