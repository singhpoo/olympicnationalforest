// Distances are in metres upstream. The camera, banks, light and firefly
// all follow the same winding creek, in either direction.
const { sin, cos, min, max, abs, PI } = Math
const clamp = (x) => max(0, min(1, x))
export function smooth(a, b, x) {
  const u = clamp((x - a) / (b - a))
  return u * u * (3 - 2 * u)
}
const mix = (a, b, t) => a + (b - a) * t

export const home = 243
export const extent = 260
export const finish = home - 6.8
export const start = 3.2
export const clearings = [29, 65, 102, 141, 180, 218]
export const clearingAt = (d) => clearings.find((c) => abs(c - d) < 15)

export function creek(d) {
  return 1.42 * sin(0.222 * d - 0.83) + 0.49 * sin(0.408 * d + 1.2) + 0.31 * sin(0.098 * d)
}
function width(d) {
  const pool = clearingAt(d)
  const w = 2.65 + 0.38 * sin(0.48 * d - 2.1) + 0.27 * cos(0.22 * d)
  return pool ? w + 1.05 * smooth(12, 1, abs(pool - d)) : w
}
export const shore = (d, side) => creek(d) + side * (width(d) + 0.16 * sin(1.5 * d + side * 2))
export const elderX = creek(home) + 0.66

// A critically damped spring with a bounded lead. A wheel notch, a long
// trackpad swipe and keyboard travel all ease into the same camera motion.
export function createGlide(position) {
  let velocity = 0
  return (target, dt, reduced = false) => {
    const gap = target - position
    if (reduced || gap === 0 || (abs(gap) < 0.0001 && abs(velocity) < 0.001)) {
      position = target
      velocity = 0
      return position
    }
    const omega = 12
    // A user can shorten a swipe while the camera is still catching up.
    // Limit forward momentum to what the remaining distance can absorb.
    if (velocity * gap > 0 && abs(velocity) > omega * abs(gap)) velocity = omega * gap
    // Limit long flicks to about 5.5 m/s while keeping short nudges responsive.
    const lead = 0.92
    const error = -lead * Math.tanh(gap / lead)
    const decay = Math.exp(-omega * dt)
    const impulse = (velocity + omega * error) * dt
    position += error * (decay - 1) + impulse * decay
    velocity = (velocity - omega * impulse) * decay
    return position
  }
}

export function flightFrame({ p, x }, aspect, mx, my, t) {
  const narrow = smooth(1.55, 0.43, aspect)
  const arrival = smooth(finish - 9, finish, p)
  const distance = 3.2 + narrow * 1.42 + 0.42 * arrival
  const d = p - distance
  const corridor = creek(p)
  const flutter = 0.055 * sin(t * 1.41) + 0.027 * sin(t * 2.09)
  const fx = corridor + x + flutter
  const fy =
    0.96 +
    0.15 * sin(0.61 * p) +
    0.07 * cos(0.9 * p) +
    0.24 * arrival +
    0.055 * sin(t * 2.2 + p) +
    0.026 * sin(t * 3.8)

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
  const cy = 1.61 + 0.17 * sin(d * 0.36) + 0.045 * my + 0.01 * cos(t * 0.68)
  const aim = mix(creek(p + 2.4), elderX - 0.42 * (1 - narrow), arrival)
  const look = mix(aim, focus, 0.36 + 0.28 * narrow + 0.21 * offAxis)
  const fov = 55 + 22 * narrow
  const forward = Math.atan2(look - cx, distance + 1.8) + mx * 0.028
  const half = Math.atan(Math.tan((fov * PI) / 360) * aspect)
  const focusAngle = Math.atan2(corridor + x - cx, distance)
  const margin = half * 0.69
  const yaw = max(focusAngle - margin, min(focusAngle + margin, forward))
  const pitch = -0.043 + 0.019 * sin(d * 0.23) + my * 0.018 + 0.148 * arrival
  return { d, cx, cy, pitch, yaw, fov, fx, fy, fz: -p }
}
