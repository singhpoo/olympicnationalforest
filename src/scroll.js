import { pixelsPerMetre } from './journey.js'

// At most 0.4 m of travel can remain after a flick. Each new sample starts
// from the unspent distance, so a long gesture never builds a bigger queue.
const maxPending = 0.4 * pixelsPerMetre
const duration = 0.21

export function createScrollMotion() {
  let pending = 0
  let remaining = 0
  return {
    add(pixels) {
      if (!pixels) return
      if (pending * pixels < 0) pending = 0
      pending = Math.max(-maxPending, Math.min(maxPending, pending + pixels))
      remaining = duration
    },
    step(seconds) {
      if (!remaining) return 0
      // Spend the remaining distance along a cubic ease-out, ending at rest.
      const next = Math.max(0, remaining - seconds)
      const rest = pending * (next / remaining) ** 3
      const move = pending - rest
      pending = rest
      remaining = next
      return move
    },
    stop() {
      pending = remaining = 0
    },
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
  let coasting = false
  return ({ deltaY, timeStamp, momentum }) => {
    if (typeof momentum === 'boolean') return momentum ? 0 : deltaY
    if (!deltaY) return 0
    const gap = timeStamp - lastTime
    const size = Math.abs(deltaY)
    const last = Math.abs(previous)
    // A slow new stroke may grow by only one pixel per sample.
    increases = size > last ? increases + 1 : 0
    const renewed = coasting && (size > last * 1.3 + 1 || increases >= 2)
    if (gap >= 80 || previous * deltaY < 0 || renewed) {
      coasting = false
      increases = decreases = fastIntervals = 0
    } else if (!coasting) {
      // Older trackpads can change cadence from ~8 ms to display frames
      // at release. Otherwise look for a sustained fall in the deltas.
      const cadenceChange = fastIntervals >= 4 && gap >= 20 && gap <= 32 && size > last * 1.4 && last >= 6
      fastIntervals = gap <= 10 ? fastIntervals + 1 : 0
      if (gap > 35 || size > last) decreases = 0
      else if (size < last) decreases++
      coasting = cadenceChange || decreases >= 3
    }
    previous = deltaY
    lastTime = timeStamp
    return coasting ? 0 : deltaY
  }
}
