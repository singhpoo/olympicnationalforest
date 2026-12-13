import assert from 'node:assert/strict'
import test from 'node:test'
import { Raycaster, Scene, Vector3 } from 'three'
import { footbridge } from '../src/bridge.js'
import { positionReaches } from '../src/forest.js'
import { seeded } from '../src/grove.js'
import { bridge, bridgeOffset, extent, flightFrame, shore } from '../src/journey.js'
import { riverbed, shoalBounds } from '../src/riverbed.js'
import { stream } from '../src/stream.js'

const scene = new Scene()
const shoals = riverbed(scene, {}, {}, seeded(7243))
const banks = [...scene.children]
stream(scene, {}, {}, {}, shoals)
const water = scene.children.slice(banks.length)
const deck = footbridge(scene, {})

test('ripples in open water surround stones that break the surface', () => {
  const { data, width, height } = shoals.image
  const ray = new Raycaster()
  let checked = 0
  for (let i = 0; i < data.length; i++) {
    // Sample near the peaks of the wake map, beyond the sloping banks.
    if (data[i] < 245) continue
    const x = shoalBounds.x + (((i % width) + 0.5) / width) * shoalBounds.z
    const d = shoalBounds.y + ((Math.floor(i / width) + 0.5) / height) * shoalBounds.w
    if (Math.min(x - shore(d, -1), shore(d, 1) - x) < 0.75) continue
    ray.set(new Vector3(x, 1, -d), new Vector3(0, -1, 0))
    const [rock] = ray.intersectObjects(banks, false)
    assert.ok(rock && rock.point.y > 0, `Missing stone at ${x}, ${d}`)
    checked++
  }
  assert.ok(checked > 0)
})

test('the banks, normals and channel line up at the last and first sections', () => {
  function edge(mesh, d) {
    const { position, normal, uv } = mesh.geometry.attributes
    const points = []
    for (let i = 0; i < position.count; i++) {
      if (position.getZ(i) !== -d) continue
      const data = normal ? [normal.getX(i), normal.getY(i), normal.getZ(i)] : [uv.getX(i), uv.getY(i)]
      points.push([position.getX(i), position.getY(i), ...data])
    }
    return points
  }
  for (const meshes of [banks, water]) {
    const entrance = edge(meshes[0], 0)
    assert.ok(entrance.length > 0)
    assert.deepEqual(edge(meshes.at(-1), extent), entrance)
  }
})

test('the reflected scene and creek stay populated when the camera wraps', () => {
  const count = scene.children.length
  for (const d of [-4, 0, 24, 130, extent - 6]) {
    positionReaches(scene.children, d)
    const visible = scene.children.filter((mesh) => mesh.visible)
    const here = visible.map((mesh) => mesh.position.z + d)
    const reaches = water
      .filter((mesh) => mesh.visible)
      .map((mesh) => {
        const { min, max } = mesh.geometry.boundingBox
        return [-max.z - mesh.position.z, -min.z - mesh.position.z]
      })
    for (let p = d; p <= d + 36; p += 0.25) {
      assert.ok(reaches.some(([from, to]) => p >= from && p <= to))
    }
    positionReaches(scene.children, d + extent)
    assert.equal(scene.children.length, count)
    assert.deepEqual(
      scene.children.filter((mesh) => mesh.visible).map((mesh) => mesh.position.z + d + extent),
      here,
    )
  }
  positionReaches(scene.children, bridge.d - 5)
  assert.ok(deck.visible && deck.layers.isEnabled(0))
})

test('both ends of the footbridge rest on dry ground level with the planks', () => {
  const ray = new Raycaster()
  for (const side of [-1, 1]) {
    const span = side * (bridge.length / 2 + 0.1)
    const x = bridge.x + span * Math.cos(bridge.angle)
    const d = bridge.d + span * Math.sin(bridge.angle)
    assert.ok(side * (x - shore(d, side)) > 0)
    ray.set(new Vector3(x, 2, -d), new Vector3(0, -1, 0))
    const [ground] = ray.intersectObjects(banks, false)
    assert.ok(ground && Math.abs(ground.point.y - bridge.deck) < 0.12)
  }
})

test('the firefly clears the actual timber guards while following the stream across its full width', () => {
  const top = deck.geometry.boundingBox.max.y
  assert.ok(top > bridge.deck && top < bridge.deck + 0.25)
  for (const x of [-1.62, 0, 1.62]) {
    let crossed = false
    for (let p = bridge.d - 6; p < bridge.d + 6; p += 0.05) {
      for (let t = 0; t < 7; t += 0.25) {
        const { fx, fy, fz } = flightFrame({ p, x }, 1, 0, 0, t)
        if (Math.abs(bridgeOffset(fx, -fz)) > bridge.width / 2 + 0.1) continue
        crossed = true
        assert.ok(fy > top + 0.2)
        assert.ok(fx > shore(p, -1) && fx < shore(p, 1))
      }
    }
    assert.ok(crossed)
  }
})
