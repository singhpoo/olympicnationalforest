// Dashes and bars trace the roots and fallen trunks that border each path.
// S is the entrance, H is home, and # marks a dense stand of trees.
const plan = [
  '+-+-+-+-+-+-+-+-+-+ +-+-+-+-+-+-+-+-+-+',
  '| |               |H|                 |',
  '+ + +-+ + +-+-+-+ + + +-+-+-+ +-+-+-+ +',
  '|   |#| | |       | |     |#|         |',
  '+-+-+-+-+ + +-+-+-+ +-+-+ +-+ +-+-+-+ +',
  '|       | | |#|   | |       | |     | |',
  '+ +-+-+ + +-+-+ + + + + +-+ + + +-+-+ +',
  '| |     |     | | | | |   | |   |#|   |',
  '+ +-+-+ +-+ + + + + + +-+ + +-+-+-+ +-+',
  '|     | |#| |   |   | |#| |         | |',
  '+-+ + + +-+-+-+-+ + + +-+ +-+-+ + + + +',
  '| | | |           | | |       | | | | |',
  '+ +-+ +-+-+-+-+-+-+ + + +-+ +-+ + +-+ +',
  '| |#| |       |#| | | | |   |#| |     |',
  '+ +-+ + +-+-+-+-+ + + + +-+-+-+ +-+-+ +',
  '| |   | |           |         |   |#| |',
  '+ + +-+ + +-+ +-+-+-+-+-+-+-+ +-+ +-+ +',
  '| | |     |#|       |#|         |     |',
  '+ + +-+-+-+-+-+-+-+-+-+ +-+-+-+-+ + + +',
  '| |             |#|     | |#|   | | | |',
  '+ +-+-+-+-+-+-+ +-+ +-+-+ +-+ + + + + +',
  '|         |   |   |   |     | | | | | |',
  '+ +-+-+-+ +-+ +-+ +-+ +-+ + + + +-+ + +',
  '| | |#| |                 | | | |#| | |',
  '+ + +-+ +-+-+-+ +-+-+-+ +-+-+ + +-+-+ +',
  '| |         |#|   |   | |#|   |     | |',
  '+ + +-+-+-+-+-+-+-+ + +-+-+ +-+ +-+ + +',
  '| |   |       |     |   | | | | | |   |',
  '+ +-+ + +-+-+ +-+-+-+-+ + + + + + +-+ +',
  '|     | |#| |     |#|       |     |#| |',
  '+-+ + + +-+ +-+-+ +-+ + +-+-+-+-+-+-+ +',
  '|   | | |     |   |   | |   |#|     | |',
  '+ +-+ + + +-+ + +-+ + + + + +-+ +-+ + +',
  '| |#| | | | | | |   | | | |       |   |',
  '+ +-+ + + + +-+ + + + + +-+ +-+-+-+-+-+',
  '|     | | | |#|   | | | |#|     |#|   |',
  '+ +-+-+ + + +-+-+-+ +-+ +-+-+-+ +-+-+ +',
  '|     |   |        S      |           |',
  '+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+',
]

export const cellSize = 3.6
export const wallWidth = 0.94
export const columns = (plan[0].length - 1) / 2
export const rows = (plan.length - 1) / 2
export const walls = []
export const groves = []
const markers = {}

for (const [row, line] of plan.entries()) {
  for (let col = 0; col < line.length; col++) {
    const token = line[col]
    if (token === '+' || token === ' ') continue
    const x = Math.floor(col / 2)
    const z = Math.floor(row / 2)
    if (token === '-' || token === '|') {
      walls.push({
        x1: x * cellSize,
        z1: z * cellSize,
        x2: (x + Number(token === '-')) * cellSize,
        z2: (z + Number(token === '|')) * cellSize,
      })
    } else {
      const center = { x: (x + 0.5) * cellSize, z: (z + 0.5) * cellSize }
      if (token === '#') groves.push(center)
      else markers[token] = center
    }
  }
}

export const start = markers.S
export const home = markers.H
