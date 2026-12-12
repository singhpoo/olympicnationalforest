import assert from 'node:assert/strict'
import test from 'node:test'
import { AdditiveBlending, PerspectiveCamera, Vector3 } from 'three'
import { createFirefly } from '../src/firefly.js'
import { bestScore, leafCount, newGame, scores, secrets, tick, totalLeaves, unlocked } from '../src/game.js'
import {
  creek,
  channelHalf,
  gateOffset,
  finish,
  flightFrame,
  forks,
  islandWidth,
  leafAt,
  routeStart,
  shore,
  split,
  start,
} from '../src/journey.js'

// All travel and pickups use the same four digital directions as the arrow keys.
const steer = (s, x) => (Math.abs(x - s.x) < 0.067 ? 0 : Math.sign(x - s.x))
function arrows(s, wrongTurn = false) {
  const fork = forks[s.index]
  if (!fork || s.returning || s.branch) return { x: steer(s, 0), z: 1 }
  const secret = secrets[s.index]
  const i = s.leaves[s.index].indexOf(false)
  const leaf = i >= 0 ? leafAt(s.index, i, s.time) : null
  let target = fork.side * (wrongTurn && !s.lost ? -1 : 1)
  if (leaf) target = leaf.x
  if (!s.treasures[s.index] && secret.d < (leaf?.d ?? Infinity)) target = secret.side * 1.35
  return { x: steer(s, target), z: 1 }
}

function cameraCheck(aspect, pointer, dt) {
  const camera = new PerspectiveCamera(55, aspect, 0.04, 44)
  const point = new Vector3()
  let previous
  return (s) => {
    const frame = flightFrame(s, aspect, pointer, 1, s.time)
    const { d, cx, cy, yaw, pitch, fov, fx, fy, fz } = frame
    camera.position.set(cx, cy, -d)
    camera.rotation.set(pitch, -yaw, 0, 'YXZ')
    camera.fov = fov
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    point.set(fx, fy, fz).project(camera)
    const where = `aspect=${aspect}, p=${s.p}`
    assert.ok(Math.abs(point.x) < 0.98 && Math.abs(point.y) < 0.98 && Math.abs(point.z) < 1, where)
    assert.ok(fx > shore(-fz, -1) && fx < shore(-fz, 1) && fy > 0, where)
    assert.ok(Math.abs(fx - creek(-fz)) >= islandWidth(-fz), where)
    // Leave headroom for the faster automatic flight back from a wrong turn.
    if (previous) {
      assert.ok(Math.hypot(cx - previous.cx, cy - previous.cy, d - previous.d) < 6 * dt, where)
      assert.ok(Math.abs(yaw - previous.yaw) < 2 * dt, where)
    }
    previous = frame
  }
}

for (const hz of [30, 60]) {
  for (const wrong of [false, true]) {
    test(`${hz} Hz complete flight ${wrong ? 'with a wrong turn and recovery' : 'without a wrong turn'}`, () => {
      const s = newGame()
      const dt = 1 / hz
      const desktop = cameraCheck(16 / 9, wrong ? -1 : 1, dt)
      const phone = cameraCheck(390 / 844, wrong ? 1 : -1, dt)
      const events = []
      for (let i = 0; i < hz * 300 && s.phase !== 'won'; i++) {
        tick(s, arrows(s, wrong), dt)
        for (const { type } of s.events) {
          events.push(type)
          if (type === 'retry') {
            assert.equal(s.index, 0)
            assert.equal(s.branch, 0)
            assert.ok(s.p < forks[0].d + split)
            assert.equal(s.points, 3 * scores.leaf + scores.treasure)
          }
        }
        desktop(s)
        phone(s)
      }
      assert.equal(s.phase, 'won')
      assert.equal(s.p, finish)
      assert.ok(unlocked(s))
      assert.equal(s.lost, Number(wrong))
      assert.equal(totalLeaves(s), 18)
      assert.equal(s.treasures.filter(Boolean).length, 6)
      const count = (name) => events.filter((event) => event === name).length
      assert.equal(count('lost'), s.lost)
      assert.equal(count('retry'), s.lost)
      assert.equal(count('leaf'), 18)
      assert.equal(count('treasure'), 6)
      assert.equal(count('fork'), 6)
      assert.equal(count('home'), 1)
      assert.equal(s.points, bestScore)
      assert.equal(s.points, 18 * 10 + 6 * 100 + 6 * 50 + 500)
      tick(s, { x: 1, z: -1 }, dt)
      assert.equal(s.points, bestScore)
      assert.equal(s.p, finish)
      assert.deepEqual(s.events, [])
    })
  }
}

function until(s, stop, input) {
  for (let i = 0; i < 60 * 45 && !stop(); i++) tick(s, input(), 1 / 60)
  assert.ok(stop(), `Timed out at ${s.p} m in ${s.phase}`)
}

test('missing a leaf leaves two chances and a centered player waits at the fork', () => {
  const s = newGame()
  const center = () => ({ x: steer(s, 0), z: 1 })
  until(
    s,
    () => s.waiting,
    () => ({ x: 1, z: 1 }),
  )
  for (const i of [1, 2]) {
    assert.equal(s.waiting.kind, 'leaf')
    assert.equal(s.waiting.i, i)
    assert.equal(s.p, leafAt(0, i, s.time).d)
    assert.equal(s.speed, 0)
    until(
      s,
      () => leafCount(s) === i,
      () => ({ x: s.waiting.to, z: 1 }),
    )
    until(s, () => s.waiting, center)
  }
  assert.equal(s.waiting.kind, 'fork')
  assert.equal(s.p, forks[0].d + split)
  assert.equal(s.points, 2 * scores.leaf)
  until(
    s,
    () => s.index === 1,
    () => ({ x: steer(s, s.branch ? 0 : forks[0].side), z: 1 }),
  )
  until(
    s,
    () => s.p === routeStart(1),
    () => ({ x: 0, z: -1 }),
  )
  assert.equal(s.index, 1)
  assert.equal(s.points, 2 * scores.leaf + scores.fork)
})

test('reversing through a chosen branch and the pickups cannot farm points', () => {
  const s = newGame()
  const inside = () => s.p > forks[0].d - 3
  until(s, inside, () => arrows(s))
  const first = s.points
  assert.equal(first, 3 * scores.leaf + scores.treasure)
  until(
    s,
    () => s.p === start,
    () => ({ x: 0, z: -1 }),
  )
  assert.equal(s.branch, 0)
  assert.equal(s.points, first)
  until(s, inside, () => arrows(s))
  assert.equal(s.points, first)
})

test('pause freezes flight and timers, releasing the arrows brings motion to rest', () => {
  const s = newGame()
  const moving = { x: 1, z: 1 }
  const idle = { x: 0, z: 0 }
  tick(s, idle, 1 / 60)
  assert.equal(s.phase, 'intro')
  for (let i = 0; i < 20; i++) tick(s, moving, 1 / 60)
  assert.equal(s.phase, 'playing')
  s.phase = 'paused'
  const paused = structuredClone(s)
  for (let i = 0; i < 60; i++) tick(s, moving, 1 / 60)
  assert.deepEqual(s, paused)
  s.phase = 'playing'
  for (let i = 0; i < 180; i++) tick(s, idle, 1 / 60)
  const { p, x } = s
  assert.ok(p > paused.p && p - paused.p < 0.2)
  for (let i = 0; i < 180; i++) tick(s, idle, 1 / 60)
  assert.ok(Math.abs(s.p - p) < 1e-8 && Math.abs(s.x - x) < 1e-8)
  assert.equal(s.points, 0)
})

test('one glowing firefly animates without drifting from its flight path', () => {
  const { object, update } = createFirefly()
  const position = new Vector3(0.4, 1.2, -4)
  object.position.copy(position)
  const start = update(0, 0)
  for (let i = 1; i <= 180; i++) {
    const pulse = update(i / 60, Math.sin(i / 30))
    assert.ok(pulse >= 0.8 && pulse <= 1.2)
  }
  assert.notEqual(update(1, 1), start)
  assert.equal(update(0, 0), start)
  assert.deepEqual(object.position, position)
  let glows = 0
  object.traverse((node) => {
    if (node.material?.blending === AdditiveBlending) glows++
  })
  assert.equal(glows, 1)
})

test('both trail symbols fit before committing, even at the banks in portrait', () => {
  const point = new Vector3()
  for (const aspect of [390 / 844, 0.75, 1, 1.4, 16 / 9]) {
    const camera = new PerspectiveCamera(55, aspect, 0.04, 44)
    for (const [index, f] of forks.entries())
      for (const x of [-1.62, 0, 1.62])
        for (const mx of [-1, 1]) {
          for (const p of [f.d - 12, f.d - 11, f.d + split]) {
            const { cx, cy, d, pitch, yaw, fov } = flightFrame(
              { p, x, branch: 0, index, landing: 0 },
              aspect,
              mx,
              1,
              1,
            )
            camera.position.set(cx, cy, -d)
            camera.rotation.set(pitch, -yaw, 0, 'YXZ')
            camera.fov = fov
            camera.updateProjectionMatrix()
            camera.updateMatrixWorld()
            const gate = f.d + gateOffset
            for (const side of [-1, 1]) {
              point.set(creek(gate) + (channelHalf + 0.71) * side, 2.05, -gate).project(camera)
              assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1, f.name + ' at ' + aspect)
            }
          }
        }
  }
})
