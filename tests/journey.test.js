import assert from 'node:assert/strict'
import test from 'node:test'
import { AdditiveBlending, PerspectiveCamera, Vector3 } from 'three'
import { createFirefly } from '../src/firefly.js'
import {
  creek,
  extent,
  flightFrame,
  positionAtScroll,
  recenter,
  shore,
  start,
  travel,
} from '../src/journey.js'

test('scroll distance maps directly to the creek in either direction, including after large flicks', () => {
  for (const pixels of [0, 26, 5200, 260, 39000, 129.5, 0]) {
    assert.equal(positionAtScroll(pixels), start + pixels / 260)
  }
})

test('forward and reverse scroll positions stay equivalent across laps and native page resets', () => {
  for (const lap of [-500, -2, -1, 0, 1, 2, 500]) {
    for (const pixels of [0, 12.5, 27500.75, travel - 2500]) {
      const offset = pixels + lap * travel
      const page = recenter(offset)
      assert.ok(page >= travel * 0.5 && page < travel * 2.5)
      for (const p of [offset, page])
        assert.ok(Math.abs(positionAtScroll(p) - positionAtScroll(pixels)) < 1e-8)
    }
  }
})

test('the camera, firefly and both banks cross the join continuously in either direction', () => {
  const epsilon = 0.0001
  for (const x of [-1.62, 0, 1.62]) {
    const view = (p) => flightFrame({ p, x }, 1, 0.3, 0.6, 71)
    const before = view(extent - epsilon)
    const after = view(epsilon)
    for (const key of ['cx', 'cy', 'yaw', 'pitch', 'fx', 'fy']) {
      assert.ok(Math.abs(before[key] - after[key]) < 2 * epsilon, key)
    }
    assert.ok(Math.abs(after.d - before.d + extent - 2 * epsilon) < 1e-10)
    for (const side of [-1, 1]) {
      const incoming = (shore(0, side) - shore(extent - epsilon, side)) / epsilon
      const outgoing = (shore(epsilon, side) - shore(0, side)) / epsilon
      assert.ok(Math.abs(incoming - outgoing) < 0.001)
    }
  }
})

for (const hz of [30, 60, 120]) {
  test(`hovering holds the firefly and camera at a fixed point along the creek at ${hz} Hz`, () => {
    for (const pixels of [0, 5200, 1300, travel, travel - 260]) {
      const p = positionAtScroll(pixels)
      const stopped = flightFrame({ p, x: 0 }, 16 / 9, 0, 0, 0)
      for (let i = 1; i <= hz * 3; i++) {
        const flight = { p: positionAtScroll(pixels), x: 0 }
        const frame = flightFrame(flight, 16 / 9, 0, 0, i / hz)
        assert.equal(frame.fz, -p)
        assert.equal(frame.d, stopped.d)
      }
    }
  })
}

for (const aspect of [390 / 844, 1, 16 / 9]) {
  test(`the camera follows the creek continuously with the firefly visible at aspect ${aspect}`, () => {
    const camera = new PerspectiveCamera(55, aspect, 0.04, 44)
    const point = new Vector3()
    const steps = Math.ceil(extent * 8)
    for (const x of [-1.62, 0, 1.62]) {
      for (const pointer of [-1, 0, 1]) {
        let previous
        for (let i = 0; i <= steps; i++) {
          const p = extent * (i / steps)
          const frame = flightFrame({ p, x }, aspect, pointer, pointer, i / 60)
          const { d, cx, cy, pitch, yaw, fov, fx, fy, fz } = frame
          const where = `p=${p}, x=${x}, pointer=${pointer}`
          assert.ok(shore(p, -1) < creek(p) && creek(p) < shore(p, 1), where)
          assert.ok(shore(d, -1) < cx && cx < shore(d, 1), where)
          assert.ok(shore(-fz, -1) < fx && fx < shore(-fz, 1) && fy > 0, where)
          assert.ok(cy > 0 && d < -fz, where)
          assert.ok(cx > shore(d, -1) + 0.54 && cx < shore(d, 1) - 0.54, where)
          if (previous) {
            assert.ok(d > previous.d && d - previous.d < 0.3, where)
            assert.ok(Math.abs(cx - previous.cx) < 0.3 && Math.abs(yaw - previous.yaw) < 0.1, where)
          }
          previous = frame
          camera.position.set(cx, cy, -d)
          camera.rotation.set(pitch, -yaw, 0, 'YXZ')
          camera.fov = fov
          camera.updateProjectionMatrix()
          camera.updateMatrixWorld()
          point.set(fx, fy, fz).project(camera)
          assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && Math.abs(point.z) < 1, where)
        }
      }
    }
  })
}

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
