import assert from 'node:assert/strict'
import test from 'node:test'
import { Raycaster, Scene, Vector3 } from 'three'
import { grove } from '../src/grove.js'

const scene = new Scene()
grove(scene, {}, {})
const species = (kind) => scene.children.filter((node) => node.material.defines?.[kind])

test('fern textures follow a gentle slope across each bank, including the outermost strips', () => {
  let checked = 0
  for (const mesh of species('BANK')) {
    const { position, uv } = mesh.geometry.attributes
    for (let i = 1; i < position.count; i++) {
      // Each row starts at u=0, including where separate patches were batched.
      if (uv.getX(i) === 0) continue
      const run = Math.hypot(
        position.getX(i) - position.getX(i - 1),
        position.getZ(i) - position.getZ(i - 1),
      )
      const rise = Math.abs(position.getY(i) - position.getY(i - 1))
      assert.ok(rise < run, 'Stretched bank at ' + position.getZ(i))
      checked++
    }
  }
  assert.ok(checked > 0)
})

test('the cut end of every bough sits behind solid bark, including on mirrored and leaning trees', () => {
  const trunks = species('SPRUCE')
  const ray = new Raycaster()
  ray.far = 0.25
  let checked = 0
  for (const mesh of species('BOUGH')) {
    const { position, uv } = mesh.geometry.attributes
    for (let i = 0; i < uv.count; i++) {
      // The wood at the thick end occupies the upper quarter of the texture.
      if (uv.getX(i) !== 1 || uv.getY(i) < 0.75) continue
      const root = new Vector3().fromBufferAttribute(position, i)
      const nearby = trunks.filter((tree) => tree.geometry.boundingBox.distanceToPoint(root) < ray.far)
      for (const side of [-1, 0, 1]) {
        ray.set(root, new Vector3(side, -0.45, 1).normalize())
        const hits = ray.intersectObjects(nearby, false)
        // Only the centre of the spruce texture is solid at all heights.
        assert.ok(
          hits.some(({ uv }) => uv.x > 0.34 && uv.x < 0.66),
          'Exposed bough at ' + root.toArray(),
        )
      }
      checked++
    }
  }
  assert.ok(checked > 0)
})
