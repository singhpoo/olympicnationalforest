// Emblems have identical strokes on the root gates and in the player's compass.
export const marks = {
  Moon: 'M37 7 A26 26 0 1 0 57 40 A21 21 0 0 1 37 7Z M47 11L47 25M40 18H54',
  Feather: 'M7 58 43 22 M15 50Q9 36 23 21Q35 7 57 6Q57 18 51 28L39 32 47 34Q36 49 15 50Z M24 41 22 31',
  Star: 'M32 3 39 23 60 24 43 37 49 58 32 45 15 58 21 37 4 24 25 23Z',
  Pine: 'M32 5 15 28 24 27 9 45 32 40 55 45 40 27 49 28Z M32 39V59M24 59H40',
  Bloom:
    'M32 21C15 1 49 1 32 21C52 1 71 32 43 32C69 42 44 66 35 43C32 69 3 57 22 37C-5 40 0 10 25 26Z M32 28a5 5 0 1 0 .01 0',
  Drop: 'M32 4C26 15 12 27 12 39A20 20 0 0 0 52 39C52 27 38 15 32 4Z M21 39Q21 47 30 50',
  Gem: 'M5 22 17 8H47L59 22 32 56Z M5 22H59 M32 56 21 22 32 8 43 22 32 56Z',
}
export function icon(name) {
  return '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="' + marks[name] + '"/></svg>'
}
