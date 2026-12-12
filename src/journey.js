// All distances are metres upstream. One continuous channel splits around six
// islands. Keep the play area, shore meshes and camera on the same curves.
const { sin, cos, min, max, abs, PI } = Math
export const clamp = (x) => max(0, min(1, x))
export const ease = (x) => x * x * (3 - 2 * x)
export const smooth = (a, b, x) => ease(clamp((x - a) / (b - a)))
const mix = (a, b, t) => a + (b - a) * t

export const home = 243
export const extent = 260
export const finish = home - 6.8
export const start = 3.2
export const forks = [
  { d: 29, name: 'Fern Hollow', sign: 'Moon', other: 'Sun', side: -1, leaves: [0, 0.93, -0.94] },
  { d: 65, name: 'Bluebell Reach', sign: 'Star', other: 'Pine', side: 1, leaves: [-0.99, 0.19, 0.95] },
  { d: 102, name: 'Rainveil', sign: 'Drop', other: 'Moon', side: 1, leaves: [0.9, -0.95, 0.26] },
  { d: 141, name: 'The Quiet Wood', sign: 'Pine', other: 'Bloom', side: -1, leaves: [-0.89, 0.91, -0.15] },
  { d: 180, name: 'Foxglove Bend', sign: 'Bloom', other: 'Star', side: 1, leaves: [0.79, -0.91, 0.88] },
  { d: 218, name: 'The Last Crossing', sign: 'Sun', other: 'Drop', side: -1, leaves: [-0.89, 0.98, -0.84] },
]
export const channelHalf = 3.48
export const gateOffset = -3.8
export const split = -9.2
export const clear = 9
export const nearFork = (d) => forks.find((f) => abs(f.d - d) < 15)
export const islandWidth = (d) => {
  const fork = nearFork(d)
  return fork ? 1.65 * smooth(7, 2.7, abs(fork.d - d)) : 0
}
export function creek(d) {
  const m = nearFork(d)
  // Ease the bend at each fork for a clear view through both root arches.
  const path = (x) => 1.42 * sin(0.222 * x - 0.83) + 0.49 * sin(0.408 * x + 1.2) + 0.31 * sin(0.098 * x)
  return m ? mix(path(d), path(m.d), smooth(15, 4, abs(m.d - d))) : path(d)
}
export function width(d) {
  const fork = nearFork(d)
  const normal = 2.65 + 0.38 * sin(0.48 * d - 2.1) + 0.27 * cos(0.22 * d)
  return fork ? mix(normal, 5.68, smooth(15, 6, abs(fork.d - d))) : normal
}
export const shore = (d, side) => creek(d) + side * (width(d) + 0.16 * sin(1.5 * d + side * 2))
export const elderX = creek(home) + 0.66
export const forkBlend = (d, f) => (f ? smooth(9.2, 3.95, abs(d - f.d)) : 0)
export const hover = (d) => 0.96 + 0.15 * sin(0.61 * d) + 0.07 * cos(0.9 * d)
export const routeStart = (i) => (i === 0 ? start : forks[i - 1].d + clear)

// A carried leaf is never more than one stream-width away. Later leaves drift
// cross-current. The same time value drives hit testing and the rendered pose.
export function leafAt(index, i, t) {
  const f = forks[index]
  const d = f.d - [21.7, 16.85, 12.15][i]
  const sway = (0.026 + 0.075 * index) * sin(0.8 * t + d)
  return { d, x: f.leaves[i] + sway, y: hover(d) + 0.055 * sin(t * 2.2 + d) }
}

function lane(d, side, f) {
  return creek(d) + channelHalf * side * forkBlend(d, f)
}

export function flightFrame(state, aspect, mx, my, t) {
  const { p, x, branch, index } = state
  const f = forks[index]
  const narrow = smooth(1.55, 0.43, aspect)
  const atFork = f ? smooth(16, 11, f.d - p) * smooth(-7, -2, f.d - p) : 0
  const arrival = smooth(finish - 9, finish, p)
  const distance = 3.2 + narrow * (1.42 + 1.27 * atFork) + 0.42 * arrival
  const d = p - distance
  const path = forkBlend(p, f)
  const corridor = lane(p, branch, f)
  const lateral = x * (1 - 0.74 * path)
  const flutter = 0.055 * sin(t * 1.41) + 0.027 * sin(t * 2.09)
  let fx = corridor + lateral + flutter
  const fy = hover(p) + 0.24 * arrival + 0.055 * sin(t * 2.2 + p) + 0.026 * sin(t * 3.8)
  // The camera eases around the island behind the insect, then lines up
  // with the next bend. Keep the whole choice in frame at the approach.
  const previous = forks[index - 1]
  const track = lane(d, branch, f) + (previous ? previous.side * channelHalf * forkBlend(d, previous) : 0)
  const follow = 0.27 + 0.48 * narrow
  const focus = mix(corridor, corridor + lateral, follow)
  const offAxis = clamp((abs(track - corridor) - 0.48) / 1.9)
  const offsetCamera = mix(track, focus, 0.14 + 0.33 * offAxis) + lateral * follow * 0.35 + 0.11 * mx
  const gate = f ? smooth(16, 12, f.d - p) * smooth(5, 9.2, f.d - p) : 0
  const framing = gate * smooth(1.65, 1.24, aspect)
  const cx = mix(offsetCamera, mix(track, corridor, 0.87) + lateral * 0.42, framing * narrow)
  const cy = 1.61 + 0.17 * sin(d * 0.36) + 0.045 * my + 0.01 * cos(t * 0.68) + 0.19 * atFork
  const into = f ? smooth(split, split + 3.2, p - f.d) : 0
  const aim = mix(lane(p + 2.4, branch * into, f), elderX - 0.42 * (1 - narrow), arrival)
  const look = mix(aim, focus, 0.36 + 0.28 * narrow + 0.21 * offAxis)
  // Widen the shot as the stream divides. Turn towards the midpoint of both
  // arches before steering into either one, even on a portrait screen.
  const fov = 55 + 22 * narrow + 9 * atFork * narrow
  const forward = Math.atan2(look - cx, distance + 1.8) + mx * 0.028
  const entry = f ? Math.atan2(creek(f.d + gateOffset) - cx, f.d + gateOffset - d) : forward
  const target = mix(forward, entry, framing)
  // Leave headroom at the edges, even if the player hugs the outside of a bend.
  const half = Math.atan(Math.tan((fov * PI) / 360) * aspect)
  const focusAngle = Math.atan2(corridor + lateral - cx, distance)
  const margin = half * (0.69 + 0.16 * framing)
  const yaw = max(focusAngle - margin, min(focusAngle + margin, target))

  const pitch = -0.043 + 0.019 * sin(d * 0.23) + my * 0.018 - 0.052 * atFork + 0.148 * arrival
  const landing = smooth(0, 3.5, state.landing)
  fx = mix(fx, elderX + 0.18 + sin(t * 1.65) * 0.11, landing)
  return {
    d,
    cx,
    cy,
    pitch,
    yaw,
    fov,
    fx,
    fy: mix(fy, 2.4 + 0.064 * sin(t * 1.4), landing),
    fz: -mix(p, home - 1.08, landing),
    landing,
  }
}
