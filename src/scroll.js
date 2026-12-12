import { pixelsPerMetre } from './journey.js'

// At most 0.4 m of travel can remain after a flick.
const maxPending = 0.4 * pixelsPerMetre
const duration = 0.21

// Frequent samples overlap naturally. With slower wheel clicks, match the
// acceleration and braking time to the overlap between successive clicks.
function rampFraction(previous) {
  if (!previous || previous.age < 0.084) return 0.06 / duration
  return Math.max(0.03 / duration, Math.min(0.5, 1 - previous.age / duration))
}

function unspent(t, ramp) {
  // Integrate a smoothstep speed ramp at either end of a constant-speed glide.
  const edge = Math.min(t, 1 - t)
  const u = Math.min(1, edge / ramp)
  const distance = (edge - ramp * u + ramp * u ** 3 * (1 - u / 2)) / (1 - ramp)
  return t <= 0.5 ? 1 - distance : distance
}

export function createScrollMotion() {
  // Blend each frame's input with the strokes already in motion. A new
  // sample never changes the speed or finish time of an existing stroke.
  const strokes = []
  let pending = 0
  let reversal = 0
  function stop() {
    strokes.length = 0
    pending = 0
    reversal = 0
  }
  return {
    add(pixels) {
      if (!pixels) return
      if (pending * pixels < 0) {
        // A stray pixel in a fast swipe shouldn't cancel the entire glide.
        // A second small delta confirms the turn. Larger turns act immediately.
        if (!reversal && Math.abs(pixels) <= 1 && Math.abs(pending) > 20) {
          reversal = pixels
          return
        }
        pixels += reversal
        stop()
      } else reversal = 0
      const next = Math.max(-maxPending, Math.min(maxPending, pending + pixels))
      const distance = next - pending
      if (!distance) return
      const latest = strokes.at(-1)
      if (latest?.age === 0) latest.distance += distance
      else strokes.push({ age: 0, distance, ramp: rampFraction(latest) })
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
        pending += stroke.distance * unspent(stroke.age / duration, stroke.ramp)
        strokes[active++] = stroke
      }
      strokes.length = active
      if (!active) reversal = 0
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
    const afterPause = gap >= 45 && size >= 2 && size >= last
    const renewed =
      coasting && (afterPause || size > last + Math.max(1, last * 0.09) || increases >= 2 || steady >= 3)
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
      // Light drags naturally fluctuate. Require a significant peak and
      // decline over several frames before ignoring any movement.
      const sustained = decreases >= (fastIntervals >= 3 ? 5 : 3)
      coasting = cadenceChange || (peak >= 6 && sustained && size <= peak * 0.75)
    }
    previous = deltaY
    lastTime = timeStamp
    return coasting ? 0 : deltaY
  }
}
