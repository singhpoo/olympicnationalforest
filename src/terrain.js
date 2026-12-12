// Bend the passages laterally, then longitudinally. Each shear is reversible
// and continuous through every junction. Positions use metres, +z points south.
import { start } from './maze.js'
const across = (z) =>
  1.14 * Math.sin(0.295 * (z - start.z) + 1.22) + 0.235 * Math.sin(0.713 * (z - start.z) - 1.3)
const along = (x) =>
  1.17 * Math.sin(0.268 * (x - start.x) + 0.91) + 0.32 * Math.sin(0.684 * (x - start.x) - 2.02)
export function bend(x, z) {
  x += across(z)
  return { x, z: z + along(x) }
}
export function unbend(x, z) {
  z -= along(x)
  return { x: x - across(z), z }
}
