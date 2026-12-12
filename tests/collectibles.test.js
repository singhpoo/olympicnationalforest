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
} from '../src/game.js'
import { forks, split } from '../src/journey.js'

const dt = 1 / 60

for (const reduced of [false, true]) {
  test(`one key at a time can reach home without treasures (${reduced ? 'reduced' : 'normal'} motion)`, () => {
    const s = newGame()
    // Stay in the middle until a fork asks for a direction.
    const choices = new Set()
    for (let frame = 0; frame < 300 / dt && s.phase !== 'won'; frame++) {
      let x = Math.abs(s.x) > 0.1 ? -Math.sign(s.x) : 0
      if (s.waiting) {
        assert.equal(s.waiting.kind, 'fork')
        assert.equal(s.p, forks[s.index].d + split)
        assert.equal(s.points, s.index * scores.fork)
        choices.add(s.index)
        x = forks[s.index].side
      }
      tick(s, { x, z: x === 0 ? 1 : 0 }, dt, reduced)
    }
    assert.equal(s.phase, 'won')
    assert.equal(s.index, forks.length)
    assert.equal(choices.size, 6)
    assert.equal(s.treasures.some(Boolean), false)
    assert.equal(s.points, 800)
    assert.ok(s.elapsed > 0)
    if (reduced) assert.equal(s.time, 0)
  })
}

test('treasure adds 100 points without changing speed, steering or travel distance', () => {
  const plain = newGame()
  const collected = newGame()
  const motion = ({ p, x, speed, vx, elapsed }) => [p, x, speed, vx, elapsed]
  for (let i = 0; i < 900; i++) {
    const input = { x: i < 20 ? 1 : 0, z: 1 }
    tick(plain, input, dt)
    tick(collected, input, dt)
    if (i === 10) assert.equal(collectTreasure(collected, 0), true)
    assert.deepEqual(motion(collected), motion(plain))
  }
  assert.equal(plain.points, 0)
  assert.equal(collected.points, 100)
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
  assert.equal(saveBest(1000, store), 1000)
  assert.equal(saveBest(800, store), 1000)
  assert.equal(saveBest(1400, store), 1400)
  assert.equal(store.record, '1400')
  assert.equal(
    saveBest(1100, {
      getItem() {
        throw new Error('Storage blocked')
      },
    }),
    null,
  )
})
