import assert from 'node:assert/strict'
import test from 'node:test'
import { AdditiveBlending, PerspectiveCamera, Vector3 } from 'three'
import { createFirefly } from '../src/firefly.js'
import { createGlide, creek, finish, flightFrame, shore, start } from '../src/journey.js'

for (const hz of [30, 60, 120]) {
  test(`short nudges and full-length travel settle in either direction at ${hz} Hz`, () => {
    const dt = 1 / hz
    const glide = createGlide(start)
    let p = start
    for (const target of [start + 0.08, finish, finish - 0.12, start]) {
      const direction = Math.sign(target - p)
      for (let i = 0; i < 120 * hz && Math.abs(p - target) > 1e-5; i++) {
        const next = glide(target, dt)
        const step = direction * (next - p)
        assert.ok(step > 0 && step <= 5.6 * dt + 1e-9, `Step of ${step} m at ${p}`)
        assert.ok(direction * (target - next) >= -1e-9, `Overshot ${target} m`)
        p = next
      }
      assert.ok(Math.abs(p - target) < 1e-5, `Stopped at ${p} m before reaching ${target} m`)
    }
  })
}

test('reversing mid-glide stays in bounds and reduced motion clears any momentum', () => {
  const glide = createGlide(start)
  const dt = 1 / 60
  let p = start
  for (let i = 0; i < 120; i++) p = glide(finish, dt)
  const turn = p
  for (let i = 0; i < 60; i++) {
    const next = glide(start, dt)
    assert.ok(next >= start && next <= finish && Math.abs(next - p) <= 5.6 * dt + 1e-9)
    p = next
  }
  assert.ok(p < turn)
  assert.equal(glide(finish, dt, true), finish)
  assert.equal(glide(finish, dt), finish)
  assert.equal(glide(start, dt, true), start)
})

test('shortening a moving glide brakes at the new target in either direction', () => {
  const dt = 1 / 60
  for (const direction of [-1, 1]) {
    const glide = createGlide((start + finish) / 2)
    let p
    for (let i = 0; i < 60; i++) p = glide(direction > 0 ? finish : start, dt)
    const target = p + direction * 0.05
    for (let i = 0; i < 120; i++) {
      p = glide(target, dt)
      assert.ok(direction * (target - p) >= -1e-9, `Crossed ${target} m at ${p} m`)
    }
    assert.ok(Math.abs(p - target) < 1e-5)
  }
})

for (const aspect of [390 / 844, 1, 16 / 9]) {
  test(`the camera follows the creek continuously with the firefly visible at aspect ${aspect}`, () => {
    const camera = new PerspectiveCamera(55, aspect, 0.04, 44)
    const point = new Vector3()
    const steps = Math.ceil((finish - start) * 8)
    for (const x of [-1.62, 0, 1.62]) {
      for (const pointer of [-1, 0, 1]) {
        let previous
        for (let i = 0; i <= steps; i++) {
          const p = start + (finish - start) * (i / steps)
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
