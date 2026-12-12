// Distances are in metres upstream. The camera, banks, light and firefly
// all follow the same winding creek, in either direction.
const { sin, cos, min, max, abs, PI } = Math
const clamp = (x) => max(0, min(1, x))
export function smooth(a, b, x) {
  const u = clamp((x - a) / (b - a))
  return u * u * (3 - 2 * u)
}
const mix = (a, b, t) => a + (b - a) * t

export const extent = 260
export const start = 3.2
export const clearings = [29, 65, 102, 141, 180, 218]
export const clearingAt = (d) => clearings.find((c) => abs(c - d) < 15)

export const wrap = (value, length) => value - length * Math.floor(value / length)

// Preserve the original bends. Only the last stretch blends into the
// continuation of the first, matching the slope as well as the position.
export function alongCreek(d, sample) {
  const here = wrap(d, extent)
  const blend = smooth(extent - 24, extent, here)
  return blend === 0 ? sample(here) : mix(sample(here), sample(here - extent), blend)
}

export function creek(d) {
  return alongCreek(
    d,
    (s) => 1.42 * sin(0.222 * s - 0.83) + 0.49 * sin(0.408 * s + 1.2) + 0.31 * sin(0.098 * s),
  )
}
function width(d, side) {
  const pool = clearingAt(d)
  const w = 2.65 + 0.38 * sin(0.48 * d - 2.1) + 0.27 * cos(0.22 * d) + 0.16 * sin(1.5 * d + side * 2)
  return pool ? w + 1.05 * smooth(12, 1, abs(pool - d)) : w
}
export const shore = (d, side) => creek(d) + side * alongCreek(d, (s) => width(s, side))

// The bridge crosses the stream diagonally. Its height is measured from the water.
export const bridge = { d: 20.5, x: 0.12, angle: 0.85, length: 9.1, width: 1.28, deck: 0.78 }
export function bridgeOffset(x, d) {
  return (d - bridge.d) * cos(bridge.angle) - (x - bridge.x) * sin(bridge.angle)
}

// The input handler eases the page offset. The camera follows it directly.
export const pixelsPerMetre = 260
export const travel = extent * pixelsPerMetre
export function positionAtScroll(pixels) {
  return wrap(start + pixels / pixelsPerMetre, extent)
}

// Leave a native scroll buffer on either side. Move by whole laps only,
// so a key repeat, a small touch movement or a glide can cross either seam.
export function recenter(pixels) {
  if (pixels >= travel * 0.5 && pixels < travel * 2.5) return pixels
  return travel + wrap(pixels, travel)
}

export function flightFrame({ p, x }, aspect, mx, my, t) {
  const narrow = smooth(1.55, 0.43, aspect)
  const distance = 3.2 + narrow * 1.42
  const d = p - distance
  const corridor = creek(p)
  const flutter = 0.055 * sin(t * 1.41) + 0.027 * sin(t * 2.09)
  const fx = corridor + x + flutter
  // Float over the low timber guards, even when steering close to a bank.
  const crossing = smooth(5.6, 1.1, abs(bridgeOffset(corridor + x, p)))
  const bob = alongCreek(p, (s) => 0.15 * sin(0.61 * s) + 0.07 * cos(0.9 * s) + 0.055 * sin(t * 2.2 + s))
  const fy = 0.96 + bob + 0.026 * sin(t * 3.8) + 0.58 * crossing

  // Follow the bend from just behind the firefly. On narrower screens
  // the camera tracks a little farther sideways to keep the insect in view.
  const track = creek(d)
  const follow = 0.27 + 0.48 * narrow
  const focus = corridor + x * follow
  const offAxis = smooth(0.35, 2.7, abs(track - corridor))
  const offset = (focus - track) * (0.14 + 0.33 * offAxis) + x * follow * 0.35 + 0.11 * mx
  // Ease away from near-bank ferns when steering on a tight bend.
  const side = offset < 0 ? -1 : 1
  const room = abs(shore(d, side) - track) - 0.55
  const cx =
    track +
    (abs(offset) < room - 0.5
      ? offset
      : side * (room - 0.5 + 0.5 * Math.tanh(2 * (abs(offset) - room + 0.5))))
  const overlook = smooth(8.5, 1.4, abs(p - bridge.d - 0.6))
  const cy =
    1.61 + 0.17 * alongCreek(d, (s) => sin(s * 0.36)) + 0.045 * my + 0.01 * cos(t * 0.68) + 0.97 * overlook
  const aim = creek(p + 2.4)
  const look = mix(aim, focus, 0.36 + 0.28 * narrow + 0.21 * offAxis)
  const fov = 55 + 22 * narrow
  const forward = Math.atan2(look - cx, distance + 1.8) + mx * 0.028
  const half = Math.atan(Math.tan((fov * PI) / 360) * aspect)
  const focusAngle = Math.atan2(corridor + x - cx, distance)
  const margin = half * 0.69
  const yaw = max(focusAngle - margin, min(focusAngle + margin, forward))
  const pitch = -0.043 + 0.019 * alongCreek(d, (s) => sin(s * 0.23)) + my * 0.018 - 0.166 * overlook
  return { d, cx, cy, pitch, yaw, fov, fx, fy, fz: -p }
}
