import { pixelsPerMetre } from './journey.js'

// At most 0.4 m of travel can remain after a flick.
const maxPending = 0.4 * pixelsPerMetre
const duration = 0.21

// Fraction left on an asymmetric S-curve. Speed and acceleration are zero
// at both ends, with peak speed a third of the way through the movement.
function unspent(t) {
  return (1 - t) ** 5 * (1 + 5 * t + 15 * t * t)
}

export function createScrollMotion() {
  // Blend each frame's input with the strokes already in motion. A new
  // sample never changes the speed or finish time of an existing stroke.
  const strokes = []
  let pending = 0
  function stop() {
    strokes.length = 0
    pending = 0
  }
  return {
    add(pixels) {
      if (!pixels) return
      if (pending * pixels < 0) stop()
      const next = Math.max(-maxPending, Math.min(maxPending, pending + pixels))
      const distance = next - pending
      if (!distance) return
      const latest = strokes.at(-1)
      if (latest?.age === 0) latest.distance += distance
      else strokes.push({ age: 0, distance })
      pending = next
    },
    step(seconds) {
      if (!strokes.length || seconds <= 0) return 0
      const before = pending
      pending = 0
      let active = 0
      for (const stroke of strokes) {
        stroke.age += seconds
        if (stroke.age >= duration) continue
        pending += stroke.distance * unspent(stroke.age / duration)
        strokes[active++] = stroke
      }
      strokes.length = active
      return before - pending
    },
    stop,
  }
}

// Pixel wheels can keep reporting deltas long after fingers leave a trackpad.
// Prefer the browser's explicit phase whenever available, including false.
export function createWheelFilter() {
  let previous = 0
  let lastTime = -Infinity
  let fastIntervals = 0
  let decreases = 0
  let increases = 0
  let peak = 0
  let steady = 0
  let coasting = false
  return ({ deltaY, timeStamp, momentum }) => {
    if (typeof momentum === 'boolean') return momentum ? 0 : deltaY
    if (!deltaY) return 0
    const gap = timeStamp - lastTime
    const size = Math.abs(deltaY)
    const last = Math.abs(previous)
    // Resume on a gentle new stroke or sustained input. Momentum tails
    // often repeat the same small, rounded deltas several times.
    increases = size > last ? increases + 1 : 0
    steady = size >= 6 && Math.abs(size - last) < 0.5 ? steady + 1 : 0
    const renewed = coasting && (size > last * 1.3 + 1 || increases >= 2 || steady >= 3)
    if (gap >= 80 || previous * deltaY < 0 || renewed) {
      coasting = false
      peak = size
      steady = increases = decreases = fastIntervals = 0
    } else if (!coasting) {
      // Older trackpads can change cadence from ~8 ms to display frames
      // at release. Otherwise look for a sustained fall in the deltas.
      const cadenceChange = fastIntervals >= 4 && gap >= 20 && gap <= 32 && size > last * 1.4 && last >= 6
      fastIntervals = gap <= 10 ? fastIntervals + 1 : 0
      if (gap > 35 || size > last || steady >= 2) {
        decreases = 0
        peak = size
      } else if (size < last) decreases++
      coasting = cadenceChange || (decreases >= 3 && size <= peak * 0.86)
    }
    previous = deltaY
    lastTime = timeStamp
    return coasting ? 0 : deltaY
  }
}
