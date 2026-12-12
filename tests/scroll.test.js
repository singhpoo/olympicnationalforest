import assert from 'node:assert/strict'
import test from 'node:test'
import { pixelsPerMetre } from '../src/journey.js'
import { createScrollMotion, createWheelFilter } from '../src/scroll.js'

for (const hz of [30, 60, 120]) {
  test(`spaced wheel clicks keep moving evenly at ${hz} Hz`, () => {
    for (const spacing of [0.1, 0.15, 0.183]) {
      const motion = createScrollMotion()
      const interval = Math.round(spacing * hz)
      const speeds = []
      for (let frame = 0; frame < 12 * interval; frame++) {
        if (frame % interval === 0) motion.add(100)
        const speed = (motion.step(1 / hz) * hz) / pixelsPerMetre
        if (frame >= 6 * interval) speeds.push(speed)
      }
      const peak = Math.max(...speeds)
      assert.ok(peak > 1 && Math.min(...speeds) > 0.8 * peak)
      motion.step(0.21)
      assert.equal(motion.step(1 / hz), 0)
    }
  })

  test(`a scroll accelerates from rest and finishes gently at ${hz} Hz`, () => {
    const motion = createScrollMotion()
    motion.add(95)
    const frames = Array.from({ length: Math.ceil(0.21 * hz) }, () => motion.step(1 / hz))
    const top = Math.max(...frames)
    assert.ok(frames[0] > 0 && frames[0] < top * 0.4)
    assert.ok(frames.at(-1) < top * 0.05)
    assert.ok(Math.abs(frames.reduce((sum, value) => sum + value) - 95) < 1e-9)
    assert.equal(motion.step(1 / hz), 0)
  })

  test(`repeated flicks slow to a hover within 210 ms at ${hz} Hz`, () => {
    const motion = createScrollMotion()
    const filter = createWheelFilter()
    const dt = 1 / hz
    for (let i = 0; i < hz; i++) {
      motion.add(filter({ deltaY: 180, momentum: false }))
      assert.ok(motion.step(dt) > 0)
    }
    let coast = 0
    let last = Infinity
    for (let i = 0; i < hz * 2; i++) {
      // The OS continues sending wheel events even after the fingers lift.
      motion.add(filter({ deltaY: 160 * Math.exp(-i * dt * 3), momentum: true }))
      const step = motion.step(dt)
      assert.ok(step >= 0 && step <= last)
      if (i * dt >= 0.21) assert.equal(step, 0)
      coast += step
      last = step
    }
    assert.ok(coast > 0 && coast <= 0.4 * pixelsPerMetre)
  })
}

test('a steady series of spaced scroll events produces even motion between events', () => {
  const motion = createScrollMotion()
  const steps = []
  for (let frame = 0; frame < 60; frame++) {
    if (frame % 3 === 0) motion.add(21)
    const step = motion.step(1 / 60)
    if (frame > 15) steps.push(step)
  }
  for (const step of steps) assert.ok(Math.abs(step - 7) < 0.25)
})

test('a light, sustained drag never stalls when a browser omits momentum flags', () => {
  for (const pattern of [
    [2.2, 2.1, 2, 1.8],
    [8.9, 8.3, 7.8, 7.2, 7.5, 8],
  ]) {
    const filter = createWheelFilter()
    const motion = createScrollMotion()
    for (let i = 0; i < 600; i++) {
      const deltaY = pattern[i % pattern.length]
      const pixels = filter({ deltaY, timeStamp: (i * 1000) / 120 })
      assert.equal(pixels, deltaY)
      motion.add(pixels)
      assert.ok(motion.step(1 / 120) > 0)
    }
  }
})

test('minor input fluctuations during a continuous drag keep the camera speed steady', () => {
  const motion = createScrollMotion()
  const deltas = [16, 17, 16, 15, 14, 15, 16]
  const speeds = []
  for (let i = 0; i < 360; i++) {
    if (i % 4 === 0) motion.add(deltas[(i / 4) % deltas.length])
    const speed = (motion.step(1 / 120) * 120) / pixelsPerMetre
    if (i >= 30) speeds.push(speed)
  }
  assert.ok(Math.min(...speeds) > 0.91 * Math.max(...speeds))
})

test('a slow drag stays responsive through small fluctuations and a sustained plateau', () => {
  const filter = createWheelFilter()
  const deltas = [42, 41, 40, 39, 39, 39, 39, 39]
  deltas.forEach((deltaY, i) => assert.equal(filter({ deltaY, timeStamp: i * 16 }), deltaY))
  const plateau = [28, 21, 16, 16, 16, 16, 16]
  const result = plateau.map((deltaY, i) => filter({ deltaY, timeStamp: (i + deltas.length) * 16 }))
  assert.equal(result.at(-1), 16)
})

test('small movements keep their distance and reversing discards the previous direction', () => {
  const motion = createScrollMotion()
  motion.add(12)
  const first = motion.step(0.05)
  assert.ok(first > 0 && first < 12)
  assert.equal(first + motion.step(0.2), 12)
  motion.add(500)
  motion.step(0.016)
  motion.add(-3)
  assert.equal(motion.step(0.25), -3)
  motion.add(20)
  motion.stop()
  assert.equal(motion.step(0.016), 0)
})

test('one pixel of jitter does not stall a swipe, but a gentle reversal still works', () => {
  const motion = createScrollMotion()
  motion.add(95)
  const speed = motion.step(0.06)
  motion.add(-1)
  assert.ok(motion.step(0.06) >= speed)
  motion.add(30)
  motion.add(-1)
  motion.add(-1)
  assert.equal(motion.step(0.21), -2)
})

test('a light follow-up gesture works after a brief pause in unmarked momentum', () => {
  const filter = createWheelFilter()
  let timeStamp = 0
  for (const deltaY of [9, 13, 17, 14, 10, 7, 5, 4]) filter({ deltaY, timeStamp: (timeStamp += 12) })
  assert.equal(filter({ deltaY: 4, timeStamp: timeStamp + 16 }), 0)
  assert.equal(filter({ deltaY: 4, timeStamp: timeStamp + 71 }), 4)
  assert.equal(filter({ deltaY: 4, timeStamp: timeStamp + 87 }), 4)
})

test('explicit trackpad phases take priority over estimated momentum', () => {
  const filter = createWheelFilter()
  for (const deltaY of [40, 30, 20, 15, 10, 5, 1]) {
    assert.equal(filter({ deltaY, momentum: false }), deltaY)
  }
  assert.equal(filter({ deltaY: 70, momentum: true }), 0)
  assert.equal(filter({ deltaY: 1, momentum: false }), 1)
})

test('unmarked momentum is filtered and a new stroke or reversal works immediately', () => {
  const filter = createWheelFilter()
  let timeStamp = 0
  const send = (deltaY, ms = 16) => filter({ deltaY, timeStamp: (timeStamp += ms) })
  for (const value of [1, 1, 2, 2, 8, 24, 42, 42, 42]) assert.equal(send(value), value)
  for (const value of [38, 34, 29]) send(value)
  for (const value of [26, 24, 20, 15, 10, 8, 5, 4]) assert.equal(send(value), 0)
  assert.equal(send(12), 12)
  for (const value of [10, 8, 6, 4]) send(value)
  assert.equal(send(-2), -2)
  for (const value of [-30, -24, -20, -18, -15]) send(value)
  assert.equal(send(-3, 120), -3)
})

test('a fast trackpad gesture changing to slower momentum events ends on release', () => {
  const filter = createWheelFilter()
  const samples = [2, 7, 19, 26, 40, 48]
  samples.forEach((deltaY, i) => assert.equal(filter({ deltaY, timeStamp: i * 8 }), deltaY))
  assert.equal(filter({ deltaY: 90, timeStamp: 64 }), 0)
  assert.equal(filter({ deltaY: 88, timeStamp: 80 }), 0)
})

test('rounded momentum samples fade out and a gentle new swipe resumes travel', () => {
  const filter = createWheelFilter()
  const values = [8, 7, 7, 6, 6, 5, 5, 5, 4, 4, 4, 3, 3, 2, 2, 1, 1, 1, 2, 3, 4]
  const result = values.map((deltaY, i) => filter({ deltaY, timeStamp: i * 16 }))
  assert.ok(result.slice(5, -2).every((value) => value === 0))
  assert.deepEqual(result.slice(-2), [3, 4])
})
