import { start, finish, forks, routeStart, leafAt, clamp, split, clear } from './journey.js'

export const scores = { leaf: 10, fork: 50, treasure: 100, home: 500 }
export const findLimit = 1.62
export const treasureRange = 9
const { abs, sign, max, min, exp } = Math
// Off the usual line through the leaves, close to the ferns on either side.
// The position and pickup footprint belong to the game, even without WebGL.
export const secrets = forks.map((f, i) => ({
  d: f.d - [19.2, 23.7, 19.3, 26, 19.4, 14.5][i],
  side: [-1, 1, 1, -1, -1, 1][i],
}))

export function newGame() {
  return {
    p: start,
    x: 0,
    vx: 0,
    speed: 0,
    time: 0,
    elapsed: 0,
    landing: 0,
    phase: 'intro',
    index: 0,
    branch: 0,
    lost: 0,
    waiting: null,
    returning: false,
    leaves: Array.from(forks, () => [false, false, false]),
    treasures: forks.map(() => false),
    points: 0,
    fault: 0,
    events: [],
    last: null,
    pickup: null,
  }
}

export function emit(s, type, which = 0) {
  const event = { type, which, time: s.time, at: s.elapsed, chapter: s.index }
  s.events.push(event)
  s.last = event
  if (type === 'leaf' || type === 'treasure') s.pickup = event
  s.points += scores[type] ?? 0
}

export function treasureInView(s, i) {
  if (s.phase !== 'playing' || i !== s.index || !secrets[i] || s.treasures[i]) return false
  const ahead = secrets[i].d - s.p
  return ahead > -1.85 && ahead < treasureRange
}

export function collectTreasure(s, i) {
  if (!treasureInView(s, i)) return false
  s.treasures[i] = true
  emit(s, 'treasure', i)
  return true
}
export const leafCount = (s, i = s.index) => s.leaves[i]?.filter(Boolean).length ?? 0
export const totalLeaves = (s) => s.leaves.flat().filter(Boolean).length
export const unlocked = (s) => s.index === forks.length
export const bestScore = forks.length * (scores.fork + 3 * scores.leaf + scores.treasure) + scores.home

// Keep the record on this browser. Scoring also works if storage is disabled.
export function saveBest(points, storage) {
  const key = 'pooja.way-home.best'
  try {
    const store = storage ?? globalThis.localStorage
    const saved = Number(store.getItem(key))
    if (Number.isInteger(saved) && saved >= points && saved <= bestScore) return saved
    store.setItem(key, String(points))
    return points
  } catch {
    return null
  }
}

function gather(s, next) {
  const found = s.leaves[s.index]
  for (let i = 0; i < found.length; i++) {
    if (found[i]) continue
    const leaf = leafAt(s.index, i, s.time)
    if (Math.abs(leaf.d - next) < 0.55 && abs(s.x - leaf.x) < 0.47) {
      found[i] = true
      emit(s, 'leaf', i)
    } else if (leaf.d <= next && s.p <= leaf.d && leafCount(s) + (2 - i) < 2) {
      // Never strand the player for missing a pickup. The last leaf they
      // need waits for them, and they can still steer or retreat.
      s.waiting = { kind: 'leaf', to: sign(leaf.x - s.x), i }
      s.speed = 0
      return leaf.d
    }
  }
  return next
}

function move(s, input, dt) {
  const f = forks[s.index]
  const limit = routeStart(s.index)
  let vx = input.x * 2.36
  let speed = input.z * (input.z < 0 ? 1.98 : 1.11)
  if (s.returning) {
    speed = s.fault > 0 ? 0 : -3.35
    vx = -s.x * 4
  }
  s.vx += (vx - s.vx) * (1 - exp(-dt * 13))
  s.x = min(findLimit, max(-findLimit, s.x + s.vx * dt))
  if (abs(s.x) >= findLimit) s.vx = 0
  s.speed += (speed - s.speed) * (1 - exp(-dt * 8.4))
  let next = min(finish, max(limit, s.p + s.speed * dt))
  s.waiting = null
  if (f) {
    if (s.returning) {
      if (next <= f.d + split - 1.45) {
        s.returning = false
        s.branch = 0
        s.speed = 0
        s.vx = 0
        s.x = 0
        emit(s, 'retry')
      }
    } else {
      const secret = secrets[s.index]
      if (abs(secret.d - next) < 0.97 && s.x * secret.side > 1.13) collectTreasure(s, s.index)
      next = gather(s, next)
      const choicePoint = f.d + split
      if (next < choicePoint && s.branch) s.branch = 0
      if (next >= choicePoint && !s.branch) {
        if (abs(s.x) < 0.58) {
          next = choicePoint
          s.waiting = { kind: 'fork' }
          s.speed = 0
        } else {
          s.branch = sign(s.x)
          emit(s, 'choose')
        }
      }
      if (s.branch && s.branch !== f.side && next >= f.d - 0.25) {
        s.returning = true
        s.fault = 0.96
        s.speed = 0
        s.lost++
        emit(s, 'lost')
      }
      if (s.branch === f.side && next >= f.d + clear) {
        emit(s, 'fork', s.index)
        s.index++
        s.branch = 0
      }
    }
  }
  s.p = next
  if (s.p <= limit) s.speed = max(0, s.speed)
  if (unlocked(s) && s.p >= finish) {
    s.phase = 'landing'
    s.speed = 0
    emit(s, 'home')
  }
}

// No wall-clock dependencies. Replays at different refresh rates use the
// same pickup windows. Each update emits one-shot effects for the view.
export function tick(s, input, dt, still = false) {
  s.events.length = 0
  if (s.phase === 'paused') return
  if (s.phase === 'intro' && (input.z || input.x)) {
    s.phase = 'playing'
    emit(s, 'start')
  }
  if (!still) s.time += dt
  if (s.phase === 'landing') {
    s.landing += still ? 4 : dt
    if (s.landing >= 3.5) s.phase = 'won'
  }
  if (s.phase !== 'playing') return
  s.elapsed += dt
  s.fault = clamp(s.fault - dt)
  move(s, input, dt)
}
