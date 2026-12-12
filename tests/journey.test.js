import assert from 'node:assert/strict'
import test from 'node:test'
import { AdditiveBlending, PerspectiveCamera, Vector3 } from 'three'
import { createGlide, journey, length, shore } from '../src/journey.js'
import { createFirefly } from '../src/firefly.js'

test('wheel steps and large flicks coast to a stop without overshooting', () => {
  for (const fps of [30, 60, 120]) {
    for (const target of [0.012, 0.1, 1]) {
      const glide = createGlide(0)
      let previous = 0
      for (let i = 0; i < fps * 5; i++) {
        const p = glide(target, 1 / fps)
        assert.ok(p >= previous && p <= target)
        assert.ok((p - previous) * fps < 0.72)
        previous = p
      }
      assert.equal(previous, target)
    }
  }
})

test('reversing brakes gradually, reduced motion follows the requested point immediately', () => {
  const glide = createGlide(0.1)
  let peak
  for (let i = 0; i < 12; i++) peak = glide(0.85, 1 / 60)
  const braking = glide(0.02, 1 / 60)
  assert.ok(braking > peak && braking - peak < 0.012)
  for (let i = 0; i < 20; i++) glide(0.02, 1 / 60)
  assert.ok(glide(0.02, 1 / 60) < peak)
  assert.equal(glide(0.9, 1 / 60, true), 0.9)
  assert.equal(glide(0.9, 1 / 60), 0.9)
})

test('the camera travels continuously upstream between both banks', () => {
  let prev
  for (let i = 0; i <= 320; i++) {
    const { d, cx, cy } = journey(i / 320, 16 / 9, 0, 0, 0)
    const left = shore(d, -1)
    const right = shore(d, 1)
    assert.ok(left < cx && cx < right && cy > 0)
    if (prev) {
      assert.ok(d > prev.d && d - prev.d < 0.2)
      assert.ok(Math.hypot(cx - prev.cx, cy - prev.cy) < 0.2)
      assert.ok(Math.abs(left - prev.left) < 0.2 && Math.abs(right - prev.right) < 0.2)
    } else assert.equal(d, 0)
    prev = { d, cx, cy, left, right }
  }
  assert.equal(prev.d, length)
})

for (const aspect of [390 / 844, 16 / 9]) {
  test(`the firefly stays in frame on ${aspect < 1 ? 'mobile' : 'desktop'}`, () => {
    const camera = new PerspectiveCamera(55, aspect, 0.05, 100)
    const point = new Vector3()
    for (const [x, y] of [
      [0, 0],
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ]) {
      for (let i = 0; i <= 320; i++) {
        const { d, cx, cy, yaw, pitch, fov, fx, fy, fz } = journey(i / 320, aspect, x, y, i * 0.08)
        camera.position.set(cx, cy, -d)
        camera.rotation.set(pitch, -yaw, 0, 'YXZ')
        camera.fov = fov
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        point.set(fx, fy, fz).project(camera)
        assert.ok(fx > shore(-fz, -1) + 0.5 && fx < shore(-fz, 1) - 0.5)
        assert.ok(fy > 0 && point.z > -1 && point.z < 1)
        assert.ok(Math.abs(point.x) < 0.9 && Math.abs(point.y) < 0.9, `d=${d} pointer=${x},${y}`)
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
