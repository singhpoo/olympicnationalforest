import * as THREE from 'three'
import { creek, forks, gateOffset, channelHalf, leafAt, smooth } from './journey.js'
import { marks } from './symbols.js'
import { makeTreasure } from './treasures.js'
import { secrets, treasureInView, treasureRange } from './game.js'

function paint(draw) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 384
  const g = canvas.getContext('2d')
  g.scale(6, 6)
  g.lineCap = g.lineJoin = 'round'
  draw(g)
  const texture = new THREE.CanvasTexture(canvas)
  // Leave texels in the same display space as the foliage.
  return texture
}
function medallion(name) {
  return paint((g) => {
    const circle = (r) => {
      g.beginPath()
      g.arc(32, 32, r, 0, Math.PI * 2)
    }
    g.fillStyle = 'rgba(3,28,34,.81)'
    circle(24)
    g.fill()
    g.shadowColor = '#96fffa'
    g.shadowBlur = 15
    g.lineWidth = 0.72
    g.strokeStyle = '#c6fcef'
    g.stroke()
    circle(27)
    g.lineWidth = 0.28
    g.stroke()
    g.fillStyle = '#effffc'
    for (let i = 0; i < 4; i++) {
      g.beginPath()
      g.moveTo(32, 0.7)
      g.lineTo(34, 5)
      g.lineTo(32, 9)
      g.lineTo(30, 5)
      g.fill()
      g.translate(32, 32)
      g.rotate(Math.PI / 2)
      g.translate(-32, -32)
    }
    g.translate(12, 12)
    g.scale(0.625, 0.625)
    g.strokeStyle = '#f3ffef'
    g.lineWidth = 4
    g.stroke(new Path2D(marks[name]))
  })
}

function mapleLeaf() {
  return paint((g) => {
    const halo = g.createRadialGradient(32, 32, 3, 32, 32, 32)
    halo.addColorStop(0, '#ffb92a99')
    halo.addColorStop(0.62, '#ffb42239')
    halo.addColorStop(1, '#ff991100')
    g.fillStyle = halo
    g.fillRect(0, 0, 64, 64)
    g.translate(32, 32)
    g.rotate(0.48)
    const path = new Path2D(
      'M0 -22 4 -13 8 -15 6 -3 12 -9 13 -5 20 -7 18 0 21 2 9 10 10 14 1 12 0 20 -1 12 -10 14 -9 10 -21 2 -18 0 -20 -7 -13 -5 -12 -9 -6 -3 -8 -15 -4 -13Z',
    )
    const c = g.createLinearGradient(4, -17, -3, 15)
    c.addColorStop(0, '#ffffc6')
    c.addColorStop(0.48, '#ffcd4c')
    c.addColorStop(1, '#ed8224')
    g.fillStyle = c
    g.shadowColor = '#ffaf19'
    g.shadowBlur = 21
    g.fill(path)
    g.strokeStyle = '#fff4b3'
    g.lineWidth = 0.85
    g.stroke(path)
    g.shadowBlur = 0
    g.stroke(new Path2D('M0 -20V21M0 9L18 -5M0 9L-18 -5M0 1L6 -11M0 1L-6 -11'))
  })
}

function sprite(map, size) {
  const mat = new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })
  const item = new THREE.Sprite(mat)
  item.scale.set(size, size, 1)
  return item
}

export function createObjects(world) {
  const texture = mapleLeaf()
  const leaves = Array.from({ length: 3 }, () => sprite(texture, 0.46))
  const emblems = Object.fromEntries(forks.map((f) => [f.sign, medallion(f.sign)]))
  const signs = [sprite(emblems.Moon, 1.58), sprite(emblems.Sun, 1.58)]
  const cache = secrets.map((s, i) => {
    const item = makeTreasure(i)
    item.anchor = new THREE.Vector3(creek(s.d) + s.side * 1.93, 0.78, -s.d)
    return item
  })
  world.add(...leaves, ...signs, ...cache.map((t) => t.object))

  function update(s, t, fly) {
    // A pickup curls into the player, then the abdomen and its reflection
    // briefly brighten together. Frozen scene time disables this animation.
    const pickup = s.pickup
    const age = pickup ? t - pickup.time : Infinity
    const duration = pickup?.type === 'treasure' ? 0.58 : 0.26
    const catching = (type, i) =>
      t > 0 &&
      age >= 0 &&
      age < duration &&
      pickup.chapter === s.index &&
      pickup.type === type &&
      pickup.which === i
    const progress = smooth(0, duration, age)
    const f = forks[s.index]
    const play = s.phase !== 'intro'
    for (const [i, item] of cache.entries()) {
      const ahead = secrets[i].d - s.p
      const caught = catching('treasure', i)
      const active = treasureInView(s, i) || caught
      item.object.visible = active
      if (!active) continue
      item.object.position.copy(item.anchor)
      if (caught) {
        item.object.position.lerp(fly, progress)
        item.object.position.y += 0.39 * Math.sin(Math.PI * progress)
      }
      const size = caught ? 1 - progress : smooth(treasureRange, 6.8, ahead) * smooth(-1.85, -0.88, ahead)
      item.object.scale.setScalar(size * 0.96)
      item.update(t)
    }
    for (const [i, leaf] of leaves.entries()) {
      const caught = catching('leaf', i)
      leaf.visible = play && f !== undefined && (!s.leaves[s.index][i] || caught)
      if (!leaf.visible) continue
      const anchor = leafAt(s.index, i, t)
      const ahead = anchor.d - s.p
      leaf.visible = ahead > -1.25 && ahead < 11
      if (!leaf.visible) continue
      leaf.position.set(creek(anchor.d) + anchor.x, anchor.y, -anchor.d)
      leaf.material.opacity = smooth(11, 7.1, ahead) * smooth(-1.25, -0.4, ahead)
      leaf.material.rotation = 0.28 * Math.sin(t * 1.8 + anchor.d)
      leaf.scale.setScalar(0.46)
      if (caught) {
        leaf.position.lerp(fly, progress)
        leaf.scale.setScalar(0.46 * (1 - progress))
        leaf.material.rotation += progress * 1.8
      }
    }
    for (const [i, sign] of signs.entries()) {
      const side = i === 0 ? -1 : 1
      sign.visible = !!f && play
      if (!sign.visible) continue
      const d = f.d + gateOffset
      const dist = d - s.p
      sign.visible = dist > -1.4 && dist < 16
      if (!sign.visible) continue
      sign.position.set(creek(d) + channelHalf * side, 2.05 + 0.04 * Math.sin(t * 1.7), -d)
      const name = f.side === side ? f.sign : f.other
      sign.material.map = emblems[name]
      sign.material.opacity = smooth(16, 10, dist) * smooth(-1.4, 0.51, dist)
      const active = (s.branch === side || (!s.branch && side * s.x > 0.58)) && dist < 8
      sign.material.color.setRGB(active ? 1.18 : 1, active ? 0.83 : 1, active ? 0.48 : 1)
    }
    const glow = age - duration
    if (glow < -0.14 || glow > 1.05) return 0
    return smooth(-0.14, 0.06, glow) * smooth(1.05, 0.06, glow) * (pickup.type === 'treasure' ? 1.35 : 0.84)
  }
  function pick(camera, x, y) {
    // Include the halo and leave a thumb-sized target for tiny, distant items.
    const point = new THREE.Vector3()
    return cache.findIndex(({ object }) => {
      if (!object.visible) return false
      point.copy(object.position).project(camera)
      const radius =
        (object.scale.x * 0.28 * innerHeight) /
        (2 * Math.tan((camera.fov * Math.PI) / 360) * (camera.position.z - object.position.z))
      return (
        Math.hypot(((point.x - x) * innerWidth) / 2, ((point.y - y) * innerHeight) / 2) <
        Math.max(22, radius)
      )
    })
  }
  return { update, pick }
}
