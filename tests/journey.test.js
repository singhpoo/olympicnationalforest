import assert from 'node:assert/strict'
import test from 'node:test'
import { AdditiveBlending, Vector3 } from 'three'
import { createFirefly } from '../src/firefly.js'
import { newGame, tick } from '../src/game.js'
import { cellSize, columns, rows, groves, home, start, walls, wallWidth } from '../src/maze.js'

const idle = { x: 0, z: 0 }
const up = { x: 0, z: -1 }
const down = { x: 0, z: 1 }
const left = { x: -1, z: 0 }
const right = { x: 1, z: 0 }

// Derive a route from the forest layout independently of collision detection.
// Half-cell grid coordinates make the midpoints of the barriers integers.
const blocked = new Set(
  walls.map(
    ({ x1, x2, z1, z2 }) => Math.round((x1 + x2) / cellSize) + ',' + Math.round((z1 + z2) / cellSize),
  ),
)
const cell = (p) => Math.floor(p.z / cellSize) * columns + Math.floor(p.x / cellSize)
function exits(i) {
  const x = i % columns
  const z = Math.floor(i / columns)
  return [left, right, up, down].filter((dir) => {
    if (x + dir.x < 0 || x + dir.x >= columns || z + dir.z < 0 || z + dir.z >= rows) return false
    return !blocked.has(`${2 * x + 1 + dir.x},${2 * z + 1 + dir.z}`)
  })
}

const visited = new Map([[cell(start), []]])
for (const [i, path] of visited) {
  for (const dir of exits(i)) {
    const next = i + dir.x + dir.z * columns
    if (!visited.has(next)) visited.set(next, [...path, dir])
  }
}

test('all paths are accessible, only the forest stands are enclosed', () => {
  assert.equal(blocked.size, walls.length)
  assert.equal(visited.size, columns * rows - groves.length)
  assert.deepEqual(exits(cell(start)), [left, right, up])
  for (const grove of groves) assert.equal(exits(cell(grove)).length, 0)
  const lengths = [...visited].filter(([i]) => exits(i).length === 1).map(([, path]) => path.length)
  assert.ok(lengths.length > 10 && Math.max(...lengths) - Math.min(...lengths) > 20)
})

test('every dead end can be backed out of, and none reveals the golden maple', () => {
  let count = 0
  for (const i of visited.keys()) {
    const choices = exits(i)
    if (choices.length !== 1 || i === cell(home)) continue
    const [out] = choices
    const s = newGame()
    s.x = ((i % columns) + 0.5) * cellSize
    s.z = (Math.floor(i / columns) + 0.5) * cellSize
    tick(s, { x: -out.x, z: -out.z }, 1)
    assert.equal(cell(s), i)
    assert.equal(s.vx, 0)
    assert.equal(s.vz, 0)
    assert.equal(s.reveal, 0)
    tick(s, out, 1.5)
    assert.equal(cell(s), i + out.x + out.z * columns)
    assert.equal(s.phase, 'playing')
    assert.equal(s.points, 0)
    count++
  }
  assert.equal(count, 42)
})

test('approaching the maple on a parallel path gives no hint of its location', () => {
  for (const side of [-1, 1]) {
    const s = newGame()
    s.x = home.x + side * cellSize
    s.z = home.z
    tick(s, { x: -side, z: 0 }, 1)
    assert.equal(s.reveal, 0)
    assert.equal(s.phase, 'playing')
    assert.equal(s.points, 0)
  }
})

for (const hz of [30, 60]) {
  test(`fly the full maze by arrow keys at ${hz} Hz, revealing the tree only at the end`, () => {
    const s = newGame()
    const dt = 1 / hz
    const still = hz === 30
    const target = { ...start }
    const route = visited.get(cell(home))
    let revealed = false
    const events = []
    for (const dir of route) {
      target.x += dir.x * cellSize
      target.z += dir.z * cellSize
      const remaining = () => (target.x - s.x) * dir.x + (target.z - s.z) * dir.z
      for (let i = 0; i < 3 * hz && remaining() > 0.03 && s.phase !== 'landing'; i++) {
        tick(s, dir, dt, still)
        events.push(...s.events)
        if (s.reveal > 0) {
          assert.ok(Math.abs(s.x - home.x) < cellSize / 2 && s.z < home.z + 4 * cellSize)
          if (s.reveal < 1) revealed = true
        }
        if (s.phase !== 'landing') assert.equal(s.points, 0)
      }
      if (s.phase !== 'landing') assert.ok(remaining() <= 0.03, `Blocked at ${s.x}, ${s.z}`)
    }
    assert.equal(s.phase, 'landing')
    assert.equal(revealed, true)
    assert.equal(s.reveal, 1)
    assert.ok(Math.hypot(s.x - home.x, s.z - home.z) < cellSize / 2)
    assert.ok(s.elapsed > 100 && s.elapsed < 150)
    if (still) assert.equal(s.time, 0)
    const end = [s.x, s.z, s.elapsed]
    for (let i = 0; i < 5 * hz; i++) {
      tick(s, down, dt, still)
      events.push(...s.events)
    }
    assert.equal(s.phase, 'won')
    assert.equal(s.points, 500)
    assert.deepEqual(events, [{ type: 'home' }])
    assert.deepEqual([s.x, s.z, s.elapsed], end)
  })
}

test('dead ends stop movement but allow an immediate turn and a full retreat', () => {
  const s = newGame()
  tick(s, left, 6)
  const corner = s.x
  assert.ok(corner >= 5 * cellSize + wallWidth / 2 && corner < 5.5 * cellSize)
  assert.equal(s.vx, 0)
  tick(s, up, 1 / 60)
  assert.ok(s.z < start.z && s.vz < 0)
  tick(s, up, 4)
  assert.equal(s.vz, 0)
  const deadEnd = s.z
  assert.ok(deadEnd < start.z - 2 * cellSize)
  tick(s, idle, 3)
  assert.deepEqual([s.x, s.z], [corner, deadEnd])
  tick(s, down, 4)
  tick(s, right, 6)
  assert.ok(s.x > start.x && s.z > start.z)
  assert.equal(s.points, 0)
  assert.equal(s.reveal, 0)
})

test('diagonal flight has the same speed and slides along the roots at the forest edge', () => {
  const a = newGame()
  const b = newGame()
  const diagonal = { x: 1, z: 1 }
  tick(a, right, 0.1)
  tick(b, diagonal, 0.1)
  assert.ok(Math.abs(Math.hypot(b.vx, b.vz) - a.vx) < 1e-9)
  tick(b, diagonal, 1)
  assert.ok(b.z <= rows * cellSize - wallWidth / 2)
  assert.ok(b.vx > 0 && b.vz === 0)
  tick(b, idle, 1 / 60)
  assert.deepEqual([b.vx, b.vz], [0, 0])
})

test('waiting and pausing never move the firefly automatically', () => {
  const s = newGame()
  tick(s, idle, 1)
  assert.equal(s.phase, 'intro')
  assert.equal(s.elapsed, 0)
  tick(s, up, 1)
  assert.equal(s.phase, 'playing')
  tick(s, idle, 1)
  const stopped = [s.x, s.z]
  tick(s, idle, 5)
  assert.deepEqual([s.x, s.z], stopped)
  s.phase = 'paused'
  const paused = structuredClone(s)
  tick(s, right, 3)
  assert.deepEqual(s, paused)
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
