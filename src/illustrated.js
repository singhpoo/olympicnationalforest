import { cellSize, columns, rows, walls, start, home, wallWidth, groves } from './maze.js'

const across = columns * cellSize
const down = rows * cellSize
const tau = Math.PI * 2
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))

function ellipse(ctx, color, x, y, w, h, angle = 0) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(x, y, w, h, angle, 0, tau)
  ctx.fill()
}

function glow(ctx, x, y, radius, color) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius)
  light.addColorStop(0, color)
  light.addColorStop(1, 'transparent')
  ctx.fillStyle = light
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}

// Cache a few different stretches of fallen trunk. The rounded silhouette
// keeps crossings solid while textures are still loading.
function bankTile({ spruce, bank, islet, sword, moss }, random) {
  const tile = document.createElement('canvas')
  const w = cellSize + wallWidth + 0.8
  const h = wallWidth + 1.3
  tile.width = Math.round(w * 112)
  tile.height = Math.round(h * 112)
  const ctx = tile.getContext('2d')
  ctx.scale(tile.width / w, tile.height / h)
  ctx.translate(w / 2, h / 2)
  ctx.scale(random() > 0.5 ? 1 : -1, 1)
  ctx.beginPath()
  ctx.moveTo(-cellSize / 2, 0)
  ctx.lineTo(cellSize / 2, 0)
  ctx.lineWidth = wallWidth
  ctx.lineCap = 'round'
  ctx.strokeStyle = spruce || bank ? '#0a1d19' : '#375437'
  ctx.shadowColor = '#000b10'
  ctx.shadowBlur = 24
  ctx.shadowOffsetY = 9
  ctx.stroke()
  ctx.shadowColor = 'transparent'
  if (spruce) {
    ctx.save()
    ctx.rotate(-Math.PI / 2)
    const sw = spruce.width
    const sh = spruce.height
    ctx.drawImage(spruce, sw * 0.22, random() * 0.09 * sh, sw * 0.56, sh * 0.57, -0.56, -1.88, 1.12, 3.76)
    ctx.restore()
  }
  if (moss) {
    ctx.save()
    ctx.beginPath()
    for (const side of [1, -1]) {
      for (let i = -15; i <= 15; i++) {
        ctx.lineTo((i / 30) * cellSize * side, side * (0.25 + 0.31 * random()))
      }
    }
    ctx.clip()
    ctx.globalAlpha = 0.57 + 0.35 * random()
    ctx.drawImage(moss, -1.92, -0.6 - random() * 2.4, 3.84, 3.84)
    ctx.restore()
  }
  if (bank && random() < 0.47) {
    ctx.drawImage(bank, -2.04, -0.73, 4.08, 1.36)
  }
  if (islet) {
    for (const x of [-cellSize / 2, cellSize / 2]) {
      ctx.save()
      ctx.translate(x, 0)
      ctx.scale(x > 0 ? -1 : 1, 1)
      ctx.rotate((random() - 0.5) * 0.25)
      const size = 1.48 + random() * 0.79
      ctx.drawImage(islet, -0.54, -0.55, size, 1.1)
      ctx.restore()
    }
  }
  for (let j = 0; j < 12; j++) {
    const x = (random() - 0.5) * (cellSize + 0.36)
    const y = (random() - 0.5) * wallWidth
    for (let n = 0; n < 28; n++) {
      const color = ['#102b22', '#215234', '#486d31', '#92aa49'][Math.floor(n / 7)]
      const size = (32 - n) * 0.003
      ellipse(ctx, color, x + random() * 0.36 - 0.18, y + random() * 0.16 - 0.08, size, size * 0.69)
    }
    if (sword && random() > 0.87) {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(random() * tau)
      ctx.drawImage(sword, -0.34, -0.57, 0.96, 0.96)
      ctx.restore()
    }
  }
  return { tile, w, h }
}

function buildBanks(assets) {
  let seed = 7822
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const variants = Array.from({ length: 13 }, () => bankTile(assets, random))
  return walls.map(({ x1, z1, x2, z2 }) => ({
    x: (x1 + x2) / 2,
    z: (z1 + z2) / 2,
    vertical: x1 === x2,
    ...variants[Math.floor(random() * variants.length)],
    mushrooms: random() < 0.052,
  }))
}

function fernTile(sword) {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 512
  const ctx = tile.getContext('2d')
  ctx.translate(256, 256)
  ctx.scale(352, 352)
  glow(ctx, 0, 0, 0.72, '#010c0e')
  for (let i = 0; i < 5; i++) {
    ctx.rotate(2.42)
    ctx.drawImage(sword, -0.2, -0.48, 0.6, 0.6)
  }
  return tile
}

function drawFirefly(ctx, x, z, angle, t, size, landed) {
  ctx.save()
  ctx.translate(x, z)
  ctx.rotate(angle)
  ctx.scale(size, size)
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, 0, 0.1, 3.2, '#ff9b203d')
  glow(ctx, 0, 0.1, 1.18 + 0.08 * Math.sin(4.6 * t), '#ffb11eab')
  ctx.globalCompositeOperation = 'source-over'
  ellipse(ctx, '#3a261a', 0, -0.07, 0.132, 0.235)
  ellipse(ctx, '#201b17', 0, -0.3, 0.106, 0.102)
  for (const sign of [-1, 1]) {
    ctx.save()
    ctx.scale(sign, 1)
    ctx.strokeStyle = '#ffeec3'
    ctx.lineWidth = 0.012
    ctx.beginPath()
    ctx.moveTo(0.05, -0.32)
    ctx.quadraticCurveTo(0.12, -0.51, 0.19, -0.48)
    ctx.stroke()
    ctx.translate(0.08, -0.14)
    ctx.rotate(0.33 + 0.52 * Math.sin(51 * t) * (1 - landed) + 0.93 * landed)
    ellipse(ctx, '#dbf8ff92', 0.26, 0, 0.29, 0.094)
    ctx.stroke()
    ellipse(ctx, '#ffeec567', 0.2, 0.106, 0.22, 0.065, 0.38)
    ctx.stroke()
    ctx.restore()
  }
  ellipse(ctx, '#ffae17', 0, 0.145, 0.144, 0.214)
  ellipse(ctx, '#ffffe0', 0, 0.145, 0.11, 0.18)
  glow(ctx, 0, 0.15, 0.48, '#fffdbbee')
  ctx.restore()
}

export function illustrated(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const assets = {}
  const ripples = []
  let banks = buildBanks(assets)
  let w,
    h,
    pixels,
    cx = start.x,
    cz = start.z,
    t = 0,
    heading = 0
  let last
  const textures = ['bed', 'sword', 'mycena', 'elder', 'islet', 'spruce', 'bank', 'moss']
  let loading = textures.length
  function loaded() {
    if (--loading === 0) {
      banks = buildBanks(assets)
      for (const name of ['sword', 'islet', 'spruce', 'bank', 'moss']) delete assets[name]
      if (last) render(last)
    }
  }
  for (const name of textures) {
    const asset = new Image()
    asset.onload = () => {
      assets[name] = asset
      if (name === 'sword') assets.ferns = fernTile(asset)
      loaded()
    }
    asset.onerror = loaded
    asset.src = '/forest/' + name + '.webp'
  }

  function resize(width, height) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2000000 / (width * height)))
    canvas.width = Math.max(1, Math.round(width * dpr))
    canvas.height = Math.max(1, Math.round(height * dpr))
    pixels = Math.max(canvas.height / 6.3, Math.min(canvas.height / 5.2, canvas.width / 3)) / cellSize
    w = canvas.width / pixels
    h = canvas.height / pixels
  }

  function visible(x, z, extra) {
    return Math.abs(x - cx) < w / 2 + extra && Math.abs(z - cz) < h / 2 + extra
  }

  function ripple(x, y) {
    if (ripples.length >= 6) ripples.shift()
    ripples.push({ x: cx + (x * w) / 2, z: cz - (y * h) / 2, time: t })
  }

  function water(left, top) {
    ctx.fillStyle = '#0d4d62'
    ctx.fillRect(left, top, w, h)
    const tile = cellSize * 3
    if (assets.bed) {
      ctx.globalAlpha = 0.53
      for (let i = Math.floor(left / tile); i * tile < left + w; i++) {
        for (let j = Math.floor(top / tile); j * tile < top + h; j++) {
          ctx.save()
          ctx.translate(i * tile, j * tile)
          ctx.scale(i % 2 ? -1 : 1, j % 2 ? -1 : 1)
          ctx.drawImage(assets.bed, i % 2 ? -tile : 0, j % 2 ? -tile : 0, tile, tile)
          ctx.restore()
        }
      }
      ctx.globalAlpha = 1
    }
    // Pools of cooler light catch different parts of the stream as the canopy moves.
    ctx.globalCompositeOperation = 'lighter'
    for (let i = Math.floor(left / 6); i <= Math.ceil((left + w) / 6); i++) {
      for (let j = Math.floor(top / 6); j <= Math.ceil((top + h) / 6); j++) {
        const phase = i * 33.1 + j * 18.3
        const x = i * 6 + Math.sin(phase + t * 0.14) * 1.7
        const z = j * 6 + Math.cos(phase + t * 0.21) * 1.7
        glow(ctx, x, z, 2.9 + Math.sin(phase), '#1f88bf39')
      }
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.lineWidth = 0.03
    ctx.strokeStyle = '#9bdff4'
    for (let i = Math.floor(left); i <= left + w; i++) {
      for (let j = Math.floor(top); j <= top + h; j++) {
        const phase = Math.sin(13 * i + j * 3) * 41
        const x = i + 0.45 * Math.cos(phase + t * 0.25)
        const y = j + 0.48 * Math.sin(phase + t * 0.24)
        ctx.globalAlpha = Math.max(0, Math.sin(phase + t) - 0.5) * 0.68
        if (!ctx.globalAlpha) continue
        ctx.beginPath()
        ctx.moveTo(x - 0.19, y)
        ctx.quadraticCurveTo(x, y + Math.sin(phase + t * 2) * 0.08, x + 0.15, y)
        ctx.moveTo(x - 0.03, y + 0.073)
        ctx.lineTo(x + 0.084, y + 0.073)
        ctx.stroke()
      }
    }
    for (const r of ripples) {
      const age = t - r.time
      if (age < 0 || age > 1.35) continue
      ctx.globalAlpha = 0.5 * (1 - age / 1.35)
      ctx.beginPath()
      ctx.ellipse(r.x, r.z, age * 1.6, age * 1.07, 0, 0, tau)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  function grove(x, z, size) {
    const radius = size * 0.73
    if (!assets.ferns || !visible(x, z, radius)) return
    ctx.save()
    ctx.translate(x, z)
    ctx.rotate(Math.sin(3.1 * x + 7.3 * z) * 4)
    ctx.drawImage(assets.ferns, -radius, -radius, 2 * radius, 2 * radius)
    ctx.restore()
  }

  function render(game) {
    if (!pixels) resize(canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height)
    last = game
    if (game.time < t || game.phase === 'intro') heading = 0
    if (game.time < t) ripples.length = 0
    t = game.time
    const reveal = game.reveal
    cx = clamp(game.x, w * 0.24, across - w * 0.24)
    cz = clamp(game.z - h * 0.065, h * 0.23, down - h * 0.26) - reveal * 0.19 * h
    const left = cx - w / 2
    const top = cz - h / 2
    ctx.setTransform(pixels, 0, 0, pixels, -left * pixels, -top * pixels)
    water(left, top)
    for (let x = -6; x <= across + 6; x += 6) {
      grove(x, -6, 9.1)
      grove(x, down + 6, 8.7)
    }
    for (let z = 0; z < down; z += 6) {
      grove(-6, z, 9)
      grove(across + 6, z, 9.1)
    }
    for (let x = -6; x <= across + 6; x += 3.3) {
      const size = 5.2 + Math.cos(x * 1.21)
      grove(x, -2 + Math.sin(x) * 0.37, size)
      grove(x, down + 2 + Math.cos(x) * 0.42, size)
    }
    for (let z = 0; z < down; z += 3.3) {
      const size = 5.2 + Math.sin(z * 1.6)
      grove(-2 + Math.sin(z) * 0.37, z, size)
      grove(across + 2 + Math.cos(z) * 0.38, z, size)
    }
    for (const { x, z } of groves) grove(x, z, cellSize)
    for (const b of banks) {
      if (!visible(b.x, b.z, b.w / 2)) continue
      ctx.save()
      ctx.translate(b.x, b.z)
      if (b.vertical) ctx.rotate(Math.PI / 2)
      ctx.drawImage(b.tile, -b.w / 2, -b.h / 2, b.w, b.h)
      ctx.restore()
      if (b.mushrooms && assets.mycena) {
        glow(ctx, b.x, b.z, 0.97, '#55ceff57')
        ctx.drawImage(assets.mycena, b.x - 0.42, b.z - 0.19, 0.84, 0.56)
      }
    }
    ctx.fillStyle = '#01213420'
    ctx.fillRect(left, top, w, h)
    const shade = ctx.createRadialGradient(cx, cz, 0, cx, cz, Math.hypot(w, h) / 2)
    shade.addColorStop(0.23, 'transparent')
    shade.addColorStop(1, '#000c17c4')
    ctx.fillStyle = shade
    ctx.fillRect(left, top, w, h)
    if (reveal > 0) {
      ctx.globalAlpha = reveal
      const size = 6.1 + 0.32 * game.landing
      glow(ctx, home.x, home.z - 1.6, size, '#ffbc3655')
      if (assets.elder) ctx.drawImage(assets.elder, home.x - size / 2, home.z - size * 0.86, size, size)
      glow(ctx, home.x, home.z - size * 0.54, 2.5, '#fff0a259')
      ctx.globalAlpha = 1
    }
    if (Math.hypot(game.vx, game.vz) > 0.06) heading = Math.atan2(game.vx, -game.vz)
    const landing = Math.min(1, game.landing / 2.75)
    const ease = landing * landing * (3 - 2 * landing)
    const x = game.x + (home.x - game.x) * ease
    const z = game.z + (home.z - 0.53 - game.z) * ease
    drawFirefly(ctx, x, z, heading * (1 - ease), t, Math.max(0.81, h * 0.033), ease)
  }
  return { resize, render, ripple }
}
