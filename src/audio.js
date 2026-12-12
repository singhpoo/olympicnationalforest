// Each chapter has a bass note and three notes for the hanging chimes, in MIDI.
const chords = [
  [50, 57, 62, 64],
  [47, 54, 62, 66],
  [43, 55, 59, 62],
  [45, 57, 62, 64],
  [47, 54, 59, 62],
  [43, 55, 62, 69],
  [50, 57, 66, 69],
]
const cues = {
  start: [57, 62, 64],
  leaf: [69, 74],
  fork: [62, 69],
  treasure: [74, 78, 81, 88],
  lost: [59, 54, 52],
  home: [50, 57, 62, 66, 69, 74],
}

export function createAudio() {
  let context, master, timer
  let enabled = false
  let chapter = 0
  const voices = new Set()

  // Two independent stereo noise beds. Slowly moving the bandpass lets the
  // current and the air swell at different rates without looping a recording.
  function noise(seconds, frequency, speed, level) {
    const buffer = context.createBuffer(2, seconds * context.sampleRate, context.sampleRate)
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const filter = context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    const drift = context.createOscillator()
    drift.frequency.value = speed
    const depth = context.createGain()
    depth.gain.value = frequency * 0.26
    drift.connect(depth).connect(filter.frequency)
    const gain = context.createGain()
    gain.gain.value = level
    source.connect(filter).connect(gain).connect(master)
    drift.start()
    source.start()
  }

  function note(pitch, delay, level, duration, attack = 0.025, bend = 1) {
    const t = context.currentTime + delay
    const hz = 440 * 2 ** ((pitch - 69) / 12)
    const voice = context.createOscillator()
    voice.frequency.setValueAtTime(hz * bend, t)
    voice.frequency.exponentialRampToValueAtTime(hz, t + 0.09)
    const envelope = context.createGain()
    envelope.gain.setValueAtTime(0, t)
    envelope.gain.linearRampToValueAtTime(level, t + attack)
    envelope.gain.exponentialRampToValueAtTime(0.00001, t + duration)
    voice.connect(envelope).connect(master)
    voices.add(voice)
    voice.onended = () => voices.delete(voice)
    voice.start(t)
    voice.stop(t + duration)
  }

  function phrase() {
    if (context.state === 'running') {
      const [bass, ...tones] = chords[chapter]
      note(bass, 0, 0.017, 10, 2)
      const tone = tones[Math.floor(Math.random() * tones.length)]
      note(tone, 0.8, 0.016, 4)
      // A short, slightly inharmonic overtone gives the strike a wooden sound.
      note(tone + 19.3, 0.8, 0.003, 0.35, 0.008)
      if (Math.random() < 0.6) note(tones[1] + 12, 1.3 + Math.random(), 0.009, 3)
    }
    timer = setTimeout(phrase, 9500 + Math.random() * 12500)
  }

  async function enable() {
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext
    if (!Audio) return false
    if (enabled && context.state === 'running') return true
    clearTimeout(timer)
    enabled = true
    try {
      if (!context) {
        context = new Audio()
        master = context.createGain()
        master.gain.value = 0
        master.connect(context.destination)
        noise(5, 260, 0.071, 0.045)
        noise(7, 1350, 0.23, 0.018)
      }
      await context.resume()
      if (!enabled) return false
      master.gain.setTargetAtTime(1, context.currentTime, 0.18)
      clearTimeout(timer)
      timer = setTimeout(phrase, 1200)
      return true
    } catch {
      disable()
      return false
    }
  }

  function disable() {
    if (!enabled) return
    enabled = false
    clearTimeout(timer)
    if (!master) return
    master.gain.setTargetAtTime(0, context.currentTime, 0.025)
    for (const voice of voices) voice.stop(context.currentTime + 0.16)
    timer = setTimeout(() => context.suspend().catch(() => {}), 220)
  }

  function setChapter(n) {
    if (chapter === n || !chords[n]) return
    chapter = n
    if (enabled) {
      clearTimeout(timer)
      timer = setTimeout(phrase, 1800)
    }
  }

  function play(event) {
    if (!enabled || context.state !== 'running' || voices.size >= 18) return
    if (event === 'ripple') return note(76, 0, 0.014, 0.5, 0.012, 0.53)
    if (!Object.hasOwn(cues, event)) return
    const home = event === 'home'
    cues[event].forEach((pitch, index) => {
      note(pitch, index * (home ? 0.23 : 0.14), home ? 0.031 : 0.036, home ? 4 : 1.6)
    })
  }

  return { enable, disable, setChapter, play }
}
