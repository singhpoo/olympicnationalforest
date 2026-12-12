import assert from 'node:assert/strict'
import test from 'node:test'
import { cellSize, columns, rows } from '../src/maze.js'
import { bend, unbend } from '../src/terrain.js'

// Include the centers, edges and intermediate points of every cell.
function sampleGrid(check) {
  for (let row = 0; row <= 4 * rows; row++) {
    for (let col = 0; col <= 4 * columns; col++) {
      check((col * cellSize) / 4, (row * cellSize) / 4)
    }
  }
}

test('maze and rendered coordinates round-trip in both directions', () => {
  sampleGrid((x, z) => {
    const world = bend(x, z)
    const maze = unbend(x, z)
    for (const p of [unbend(world.x, world.z), bend(maze.x, maze.z)]) {
      assert.ok(Math.hypot(p.x - x, p.z - z) < 1e-9, `Round trip at ${x}, ${z}`)
    }
  })
})

test('each arrow moves farther in the intended direction than sideways on every bend', () => {
  const arrows = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }
  sampleGrid((x, z) => {
    const from = bend(x, z)
    for (const [name, [dx, dz]] of Object.entries(arrows)) {
      const to = bend(x + dx * 0.1, z + dz * 0.1)
      const forward = dx * (to.x - from.x) + dz * (to.z - from.z)
      const sideways = dz * (to.x - from.x) - dx * (to.z - from.z)
      assert.ok(forward > Math.abs(sideways), `${name} at ${x}, ${z}`)
    }
  })
})
