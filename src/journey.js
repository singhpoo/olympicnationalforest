// World space is in metres. The creek flows toward +Z and the flight heads upstream.
export const length = 32
const { sin, cos, exp, min, max } = Math

export const clamp = (x) => max(0, min(1, x))
export const ease = (x) => x * x * (3 - 2 * x)
export const creek = (d) => 1.55 * sin(d * 0.257 - 0.8) + 0.5 * sin(d * 0.43 + 1.2)
export const width = (d) => 2.45 + 0.38 * sin(0.48 * d - 2.1) + 0.35 * cos(0.22 * d)
export const shore = (d, side) => creek(d) + side * (width(d) + 0.19 * sin(1.5 * d + side * 2))
export const elderX = creek(42) + 1.3

// Exact critically damped spring over one frame. Follow large jumps with a
// short moving target so a trackpad flick never launches the camera forward.
export function createGlide(position) {
  let velocity = 0
  return (target, dt, reduced = false) => {
    if (reduced || (Math.abs(position - target) < 0.000002 && Math.abs(velocity) < 0.00003)) {
      velocity = 0
      position = target
      return target
    }
    const omega = 8.2
    const gap = target - position
    const reach = 0.061 + 0.105 * Math.abs(gap)
    const error = -reach * Math.tanh(gap / reach)
    const decay = exp(-omega * dt)
    const impulse = (velocity + omega * error) * dt
    position = clamp(position + error * (decay - 1) + impulse * decay)
    velocity = (velocity - omega * impulse) * decay
    return position
  }
}

export function journey(progress, aspect, x, y, time) {
  const d = progress * length
  const narrow = clamp((1.4 - aspect) / 0.95)
  const end = ease(clamp((progress - 0.73) / 0.27))
  const dip = exp(-(((d - 14) / 3.6) ** 2))
  const cx =
    0.25 * creek(d - 2) + 0.5 * creek(d) + 0.25 * creek(d + 2) + 0.18 * x + 0.015 * sin(time * 0.41)
  const cy = 1.46 - 0.45 * dip + 0.085 * sin(d * 0.42) + 0.08 * y + 0.01 * cos(time * 0.68)
  const aim = creek(d + 6) * (1 - end) + (elderX - 1.35 * (1 - narrow)) * end
  const yaw = Math.atan2(aim - cx, 12.9 - 3.2 * end) + 0.053 * x
  const pitch = 0.029 - 0.104 * dip + 0.066 * end + 0.03 * y
  const fov = 55 + narrow * 19 - 6 * clamp(aspect - 2)
  const halfHeight = Math.tan((fov * Math.PI) / 360)

  // Keep the flight in the open channel on both wide displays and phones.
  const sway = sin(0.59 * d + 0.93) * 0.65 + 0.18 * cos(1.22 * d - 0.2)
  const flutter = 0.035 * sin(1.57 * time) + 0.061 * sin(0.71 * time)
  const u = (0.4 * sway + 0.105 * x + flutter) * min(1, 1.8 / aspect)
  const v =
    -0.155 + 0.215 * sin(0.84 * d - 0.5) + 0.11 * y + 0.044 * sin(time * 1.94) + 0.023 * cos(time * 3.5)
  const distance = 3.2 + 0.58 * sin(0.66 * d + 0.4) + 0.16 * cos(time * 0.99)
  const flight = (sin(yaw) + u * halfHeight * aspect * cos(yaw)) * distance + cx
  const fy = max(0.18, cy + (Math.tan(pitch) + v * halfHeight) * distance)
  const fz = (u * halfHeight * aspect * sin(yaw) - cos(yaw)) * distance - d
  const left = shore(-fz, -1) + 0.52
  const right = shore(-fz, 1) - 0.52
  const middle = (left + right) / 2
  const radius = (right - left) / 2
  const fx = middle + radius * Math.tanh((flight - middle) / radius)
  return { d, cx, cy, yaw, pitch, fov, fx, fy, fz, u, v, end }
}
