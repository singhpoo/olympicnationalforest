import assert from 'node:assert/strict'
import test from 'node:test'
import {
  collectTreasure,
  newGame,
  scores,
  secrets,
  saveBest,
  treasureInView,
  tick,
  totalLeaves,
} from '../src/game.js'
import { forks, leafAt } from '../src/journey.js'

const dt = 1 / 60

for (const reduced of [false, true]) {
  test(`one key at a time can reach home without treasures (${reduced ? 'reduced' : 'normal'} motion)`, () => {
    const s = newGame()
    // Fly down the middle and only turn when a pickup or fork requests it.
    for (let frame = 0; frame < 300 / dt && s.phase !== 'won'; frame++) {
      let x = Math.abs(s.x) > 0.1 ? -Math.sign(s.x) : 0
      if (s.waiting?.kind === 'leaf') x = s.waiting.to
      if (s.waiting?.kind === 'fork') x = forks[s.index].side
      tick(s, { x, z: x === 0 ? 1 : 0 }, dt, reduced)
    }
    assert.equal(s.phase, 'won')
    assert.equal(s.index, forks.length)
    assert.equal(s.treasures.some(Boolean), false)
    assert.equal(totalLeaves(s), 2 * forks.length)
    assert.equal(s.points, forks.length * (scores.fork + 2 * scores.leaf) + scores.home)
    assert.ok(s.elapsed > 0)
    if (reduced) assert.equal(s.time, 0)
  })
}

test('after missing the first leaves, backing up and trying again releases the stop', () => {
  const s = newGame()
  const second = leafAt(0, 1, 0)
  for (let i = 0; i < 20; i++) tick(s, { x: -1, z: 0 }, dt)
  for (let i = 0; i < 600; i++) tick(s, { x: 0, z: 1 }, dt)
  assert.equal(totalLeaves(s), 0)
  assert.equal(s.p, second.d)
  assert.equal(s.waiting.kind, 'leaf')
  for (let i = 0; i < 60; i++) tick(s, { x: 0, z: -1 }, dt)
  assert.ok(s.p < second.d - 1)
  assert.equal(s.waiting, null)
  for (let i = 0; i < 45; i++) tick(s, { x: 1, z: 0 }, dt)
  for (let i = 0; i < 180; i++) tick(s, { x: 0, z: 1 }, dt)
  assert.ok(s.p > second.d)
  assert.equal(s.leaves[0][1], true)
})

test('repeated taps and flying through the same treasure award one bonus', () => {
  const s = newGame()
  assert.equal(collectTreasure(s, 0), false)
  for (let i = 0; i < 300 && s.p < secrets[0].d - 2; i++) tick(s, { x: 0, z: 1 }, dt)
  assert.equal(collectTreasure(s, 1), false)
  const before = s.points
  assert.equal(collectTreasure(s, 0), true)
  assert.equal(collectTreasure(s, 0), false)
  assert.equal(s.events.filter((event) => event.type === 'treasure').length, 1)
  for (let i = 0; i < 150; i++) tick(s, { x: secrets[0].side, z: 1 }, dt)
  assert.ok(s.p > secrets[0].d)
  assert.equal(collectTreasure(s, 0), false)
  assert.equal(s.points, before + scores.treasure)
})

test('a distant, visible treasure accepts a tap as soon as the flight begins', () => {
  const s = newGame()
  tick(s, { x: 0, z: 1 }, dt)
  assert.ok(secrets[0].d - s.p > 6.5)
  assert.equal(treasureInView(s, 0), true)
  assert.equal(collectTreasure(s, 0), true)
  assert.equal(treasureInView(s, 0), false)
  assert.equal(s.points, scores.treasure)
})

test('the local record survives replays and blocked storage does not break finishing', () => {
  const store = {
    record: null,
    getItem() {
      return this.record
    },
    setItem(key, value) {
      this.record = value
    },
  }
  assert.equal(saveBest(1050, store), 1050)
  assert.equal(saveBest(920, store), 1050)
  assert.equal(saveBest(1580, store), 1580)
  assert.equal(store.record, '1580')
  assert.equal(
    saveBest(1020, {
      getItem() {
        throw new Error('Storage blocked')
      },
    }),
    null,
  )
})
