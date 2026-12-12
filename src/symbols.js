// Emblems have identical strokes on the root gates and in the player's compass.
export const marks = {
  Moon: 'M37 7 A26 26 0 1 0 57 40 A21 21 0 0 1 37 7Z M47 11L47 25M40 18H54',
  Sun: 'M32 17a15 15 0 1 0 .01 0 M32 4V11M32 53V60M4 32H11M53 32H60M12 12L17 17M47 47L52 52M12 52L17 47M47 17L52 12',
  Star: 'M32 3 39 23 60 24 43 37 49 58 32 45 15 58 21 37 4 24 25 23Z',
  Pine: 'M32 5 15 28 24 27 9 45 32 40 55 45 40 27 49 28Z M32 39V59M24 59H40',
  Bloom:
    'M32 21C15 1 49 1 32 21C52 1 71 32 43 32C69 42 44 66 35 43C32 69 3 57 22 37C-5 40 0 10 25 26Z M32 28a5 5 0 1 0 .01 0',
  Drop: 'M32 4C26 15 12 27 12 39A20 20 0 0 0 52 39C52 27 38 15 32 4Z M21 39Q21 47 30 50',
  Leaf: 'M7 57Q10 24 54 8C55 39 45 59 10 54ZM6 59 42 24 M21 44H37M30 34V25',
  Gem: 'M5 22 17 8H47L59 22 32 56Z M5 22H59 M32 56 21 22 32 8 43 22 32 56Z',
}
export function icon(name) {
  return '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="' + marks[name] + '"/></svg>'
}
