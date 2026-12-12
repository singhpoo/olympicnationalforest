import { forks, start, gateOffset } from './journey.js'
import { scores, secrets } from './game.js'
import { icon } from './symbols.js'
import { treasureNames } from './treasures.js'
const $ = (id) => document.getElementById(id)
const approachingFork = (s) => forks[s.index]?.d - s.p <= 19

function instruction(s) {
  const f = forks[s.index]
  const age = s.elapsed - (s.last?.at ?? 0)
  if (!f) return s.phase === 'landing' ? '' : 'The maple is calling. Fly into its light.'
  if (s.returning) return 'Briars bar the way. Returning to the fork…'
  if (s.branch) {
    if (s.branch !== f.side) return 'The light is fading. Fly back with ↓ or explore ahead.'
    if (s.p < f.d + gateOffset) return icon(f.sign) + 'Fly through the arch with ↑'
    return s.speed < 0.2 ? 'Hold ↑ to follow the stream.' : ''
  }
  if (s.p < start + 0.8) return 'Hold ↑ to fly upstream. Use ← and → to steer.'
  if (s.index === 0 && s.p > secrets[0].d - 3 && s.p < secrets[0].d - 0.35 && !s.treasures[0])
    return icon('Gem') + 'A treasure on the left. Fly close or tap it.'
  if (s.last?.type === 'fork' && age < 3) return 'A new stretch of river awaits.'
  if (!approachingFork(s)) return ''
  const retry = s.last?.type === 'retry' && age < 4
  const clue = retry
    ? 'Try the other arch'
    : f.d - s.p < 14
      ? 'Steer toward the ' + f.sign.toLowerCase() + ' arch'
      : 'Follow the ' + f.sign.toLowerCase() + ' at the fork'
  return icon(f.sign) + clue + ' &nbsp; ← &nbsp; →'
}

export function scorecard(s) {
  const found = s.treasures.filter(Boolean).length
  const time = Math.round(s.elapsed)
  $('flight-summary').textContent =
    Math.floor(time / 60) +
    'm ' +
    (time % 60) +
    's  ·  ' +
    (s.lost ? s.lost + ' detour' + (s.lost === 1 ? '' : 's') : 'No wrong turns')
  $('scorecard').innerHTML = [
    [s.index + ' trails', s.index * scores.fork],
    [found + ' of 6 treasures', found * scores.treasure],
    ['Homecoming', '+' + scores.home],
    ['Total', s.points.toLocaleString('en-US')],
  ]
    .map(([k, v]) => '<p><span>' + k + '</span><span>' + v + '</span></p>')
    .join('')
  if (s.best) $('flight-summary').textContent += '  ·  Best ' + s.best.toLocaleString('en-US')
  const missed = treasureNames.filter((_, i) => !s.treasures[i])
  $('collection').textContent = missed.length
    ? 'Still in the forest · ' + missed.join(', ')
    : 'You found all six forest treasures.'
}

export function createHUD() {
  let lastPhase,
    trail,
    points = -1,
    advice
  $('trail-icon').innerHTML = icon('Moon')
  $('gem-icon').innerHTML = icon('Gem')
  return function update(s) {
    if (lastPhase !== s.phase) {
      const phase = s.phase
      document.body.dataset.phase = phase
      for (const id of ['intro', 'hud', 'pause', 'win', 'controls']) {
        const visible = {
          intro: phase === 'intro',
          hud: phase === 'playing' || phase === 'landing',
          pause: phase === 'paused',
          win: phase === 'won',
          controls: phase === 'playing',
        }
        $(id).inert = !visible[id]
      }
      $('pause-title').textContent = s.beforePause === 'intro' ? 'How to play' : 'Flight paused'
      $('resume').textContent = s.beforePause === 'intro' ? 'Begin flight' : 'Resume flight'
      $('restart').hidden = s.beforePause === 'intro'
      const label = phase === 'intro' ? 'How to play' : phase === 'paused' ? 'Close' : 'Pause'
      $('guide').setAttribute('aria-label', label)
      $('guide').title = label
      if (phase === 'won') scorecard(s)
      if (phase === 'intro' || s.points === 0) $('earned').textContent = ''
      lastPhase = phase
    }
    if (s.phase !== 'playing' && s.phase !== 'landing') return
    const near = approachingFork(s)
    const trailKey = s.index + '-' + near
    if (trailKey !== trail) {
      $('marks').innerHTML = forks
        .map((f, i) => {
          const lit = i < s.index || (i === s.index && near)
          return (
            '<i class="' +
            (lit ? 'complete' : i === s.index ? 'current' : '') +
            '">' +
            (lit ? icon(f.sign) : '') +
            '</i>'
          )
        })
        .join('')
      $('marks').setAttribute('aria-label', s.index + ' of 6 trails complete')
      $('place').textContent = forks[s.index]?.name ?? 'The golden maple'
      trail = trailKey
    }
    if (points !== s.points) {
      $('points').textContent = s.points.toLocaleString('en-US')
      $('treasure-count').innerHTML = icon('Gem') + s.treasures.filter(Boolean).length + ' / 6'
      points = s.points
    }
    const hint = instruction(s)
    if (advice !== hint) {
      advice = hint
      $('advice').innerHTML = hint
    }
    for (const { type, which } of s.events) {
      const text = {
        treasure: treasureNames[which],
        fork: 'Trail found',
        home: 'Homecoming',
      }[type]
      if (!text) continue
      const el = $('earned')
      el.textContent = text + '  +' + scores[type]
      el.classList.remove('play')
      void el.offsetWidth
      el.classList.add('play')
    }
  }
}
