import * as THREE from 'three'
import { walls, groves, columns, rows, cellSize, home, start } from './maze.js'
import { bend } from './terrain.js'
import { seeded, moonlight } from './lighting.js'

const vertex = `
  attribute vec3 tint;
  varying vec3 world,shade;
  varying vec2 tc;
  void main() {
    world=position;
    tc=uv;
    shade=tint;
    gl_Position=projectionMatrix * viewMatrix * vec4(position,1.);
  }`
const fragment = `
  ${moonlight}
  uniform float homeReveal;
  uniform sampler2D art;
  varying vec3 world,shade;
  varying vec2 tc;
  void main() {
    vec2 st=tc;
    #ifdef SPRUCE
      if(tc.y>.87) st.y=.87-abs(mod(tc.y-.87+.22,.44)-.22);
    #endif
    vec4 raw=texture2D(art,st);
    if(raw.a<.36||world.y<.012) discard;
    float fade=1.;
    #ifdef BANK
      if(tc.x<.02||tc.x>.98)discard;
    #endif
    #if defined(MAPLE) || defined(SPRUCE) || defined(BOUGH)
      // Near-side trunks dissolve above their roots as the camera crosses
      // them. The player can always see the channel immediately below.
      float side=smoothstep(.6,3.7,abs(world.x-fly.x));
      float behind=smoothstep(-1.05,.8,world.z-fly.z);
      float over=smoothstep(1.25,2.95,world.y);
      fade-=over*behind*(1.-.81*side);
      fade*=1.-smoothstep(1.2,3.6,world.z-fly.z)*over;
      #ifdef MAPLE
        fade*=1.-smoothstep(.89,1.,tc.x);
        fade*=smoothstep(.0,.06,tc.x);
      #endif
      #ifdef SPRUCE
        fade*=smoothstep(0.,.12,min(tc.x,1.-tc.x));
      #endif
      #ifdef BOUGH
        fade*=smoothstep(0.,.21,min(tc.x,1.-tc.x));
      #endif
      fade*=smoothstep(-.01,.14,world.y);
      if(fade<.05)discard;
    #endif
    float warmth=dot(raw.rgb,vec3(.43,.43,.14));
    vec3 green=mix(vec3(warmth),raw.rgb,.6);
    vec3 c=green*vec3(.34,.77,1.03)+vec3(.015,.054,.089)*warmth;
    c+=vec3(.072,.16,.22)*smoothstep(.42,.93,warmth);
    c*=shade*canopy(world);
    c+=(.079+.52*raw.g)*lamp(world);
    #ifdef MYCENA
      float groveHue=smoothstep(-.8,.8,sin(.263*world.x+.153*world.z));
      vec3 luminous=mix(vec3(.84,.51,.99),vec3(.35,.96,.65),groveHue);
      c+=raw.rgb*luminous*(.8+.12*sin(time*1.15+world.x));
    #endif
    c*=.45+.55*smoothstep(.02,.25,world.y);
    c=mist(c,world);
    #ifdef ELDER
      fade=homeReveal;
      c=mix(c,raw.rgb*vec3(.77,.68,.56)+vec3(.41,.232,.055)*smoothstep(.6,1.,raw.r),homeReveal);
    #endif
    gl_FragColor=vec4(c,fade);
  }`

// Cards bow into the scene at the roots. Large trunk cards share the same
// world space as the sculpted bank underneath, with no yawing billboards.
export function grove(world, textures, globals) {
  const random = seeded(4218)
  const range = (a, b) => a + random() * (b - a)
  const groups = new Map()
  function plant(kind, x, z, y, w, h, light = 1, flip = false, angle = 0, lean = 0) {
    const trunk = kind === 'spruce' || kind === 'maple' || kind === 'elder'
    const key = kind + Math.floor(x / 15) + ',' + Math.floor(z / (trunk || kind === 'bough' ? 3 : 15))
    if (!groups.has(key)) groups.set(key, { kind, pos: [], uv: [], tint: [], tri: [] })
    const { pos, uv, tint, tri } = groups.get(key)
    const base = pos.length / 3
    const cols = trunk ? 13 : 5,
      rows = trunk ? 14 : 4
    const shadow = range(0.9, 1.1) * light
    const pivot = kind === 'maple' ? 0.22 : 0.5
    const center = bend(x, z)
    // Keep the southern bank low in the entrance clearing.
    if (z > start.z + 1.18 && Math.abs(x - start.x) < 4) {
      if (kind === 'sword' || kind === 'bank' || kind === 'islet') {
        y *= 0.52
        h *= 0.62
      }
    }
    for (let j = 0; j <= rows; j++) {
      const v = j / rows
      for (let i = 0; i <= cols; i++) {
        const u = i / cols
        const offset = (u - pivot) * (flip ? -1 : 1)
        let across = offset * w,
          rise = v * h,
          depth = 0
        if (trunk) {
          depth += w * (0.077 * Math.exp(-33 * offset * offset) + 0.074 * Math.exp(-v * 17))
          across += lean * v
          if (kind === 'spruce') {
            const root = 1 - THREE.MathUtils.smoothstep(v, 0.06, 0.37)
            across *= 1 - root * 0.48
            rise -= root * (0.14 + Math.abs(offset) * 1.21)
            if (v > 0.86) rise += (v - 0.86) * 75
          }
          if (kind === 'maple') {
            const flare = 1 - THREE.MathUtils.smoothstep(v, 0.14, 0.5)
            across *= 1 - flare * 0.73
            rise -= flare * (0.15 + Math.abs(offset) * 0.93)
          }
        } else if (kind === 'bough') {
          depth = 0.45 * Math.sin(u * 6 + z)
          rise += lean * offset
        } else {
          depth = w * 0.1 * (1 - 4 * offset * offset) - v * h * 0.46
          rise += offset * v * lean
          if (kind === 'bank' || kind === 'islet') {
            rise -= h * Math.pow(2 * offset, 6) * 1.22 + 0.15 * (1 - v)
            depth -= w * 0.17 * offset * offset
          }
        }
        pos.push(
          center.x + across * Math.cos(angle) + depth * Math.sin(angle),
          y + rise,
          center.z + depth * Math.cos(angle) - across * Math.sin(angle),
        )
        tint.push(shadow, light, light * 1.09)
        uv.push(u, kind === 'spruce' && v > 0.86 ? rise / h : v)
        if (i && j) {
          const k = base + j * (cols + 1) + i
          tri.push(k - cols - 2, k - cols - 1, k - 1, k - 1, k - cols - 1, k)
        }
      }
    }
  }

  function giant(x, z, w, flip, high = false) {
    const lean = range(-1.3, 1.3)
    const hue = range(0.78, 1.1)
    plant('spruce', x, z, 0.0, w, w * range(2.28, 3.2), hue, flip, range(-0.31, 0.31), lean)
    if (high || random() < 0.47) {
      plant('maple', x, z, 0.06, w * 1.92, w * 2.04, hue, flip, range(-0.12, 0.12), lean)
    }
    const reach = w * range(1.8, 2.8)
    plant(
      'bough',
      x + (flip ? -1 : 1) * w * 0.6,
      z,
      range(3.2, 5.45),
      reach,
      reach * 0.34,
      hue,
      flip,
      0.06,
      lean,
    )
    plant('bank', x, z + 0.18, 0.08, w * 0.98, w * 0.45, 1.06, !flip, 0)
  }
  // The outer woods run in several overlapping bands. Leave the clearing
  // beyond the last narrows open for the golden maple.
  const width = columns * cellSize,
    depth = rows * cellSize
  for (const side of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const distance = 1.55 + i * 3.25
      for (let v = -4; v < depth + 4; v += range(2.55, 4.05)) {
        const d = distance + range(-0.52, 0.74)
        const x = side === -1 ? -d : width + d,
          z = side === -1 ? -d : depth + d
        giant(x, v, range(3.68, 6.19), side === 1)
        if (side === 1 || Math.abs(v - home.x) > 4 || i === 2) giant(v, z, range(3.84, 5.9), v > width / 2)
        plant('bank', x, v, 0.26, 7, 2.37, 1, true, 0.72 * side)
        plant('bank', v, z, 0.09, 6.1, 2.2)
      }
    }
  for (const [i, { x, z }] of groves.entries()) {
    giant(x, z - 0.24, range(3.65, 4.52), i % 2 === 0, true)
    plant('bank', x, z + 0.85, 0.39, 3.85, 1.38)
    if (i % 3 === 0) plant('mycena', x + 0.75, z + 1.81, 0.85, 1.08, 0.72)
  }
  const nodes = new Map()
  for (const { x1, z1, x2, z2 } of walls) {
    const dx = x2 - x1,
      dz = z2 - z1
    const point = (t, side = 0) => [
      x1 + dx * t + (dz / cellSize) * side,
      z1 + dz * t - (dx / cellSize) * side,
    ]
    for (const t of [0, 1]) {
      const [x, z] = point(t)
      const key = x.toFixed(1) + ',' + z.toFixed(1)
      const node = nodes.get(key) || { x, z, count: 0 }
      node.count++
      nodes.set(key, node)
    }
    for (let j = 0; j < 3; j++) {
      const size = range(0.71, 1.35)
      plant(
        'sword',
        ...point((j + random()) / 3, range(-0.34, 0.34)),
        range(0.35, 0.65),
        size,
        size * range(0.61, 0.94),
        range(0.73, 1.29),
        random() < 0.5,
        range(-0.82, 0.82),
        range(-0.17, 0.17),
      )
    }
    plant(
      'bank',
      ...point(range(0.31, 0.64)),
      0.24,
      range(2.04, 3.49),
      range(0.85, 1.22),
      range(0.85, 1.34),
      random() < 0.5,
      dz ? 1.21 : 0.24,
    )
    if (random() < 0.29)
      plant(
        'islet',
        ...point(random(), range(-0.48, 0.48)),
        0.08,
        range(1.68, 2.32),
        range(0.48, 0.83),
        1.07,
        random() < 0.5,
      )
    if (random() < 0.072) plant('mycena', ...point(random(), 0.43), 0.44, range(0.68, 0.93), 0.6)
  }
  for (const { x, z, count } of nodes.values()) {
    if (x < 1 || x > width - 1 || z < 1 || z > depth - 1) continue
    if (z < 14 && Math.abs(x - home.x) < 3) continue
    if (count > 1 && random() < 0.275) giant(x, z, range(1.91, 2.98), random() > 0.5)
    else if (count === 1 || random() < 0.34) {
      plant('islet', x, z, 0.18, range(1.52, 2.11), range(0.8, 1.2), 1.1, random() < 0.5)
      plant('sword', x, z, 0.68, 1.23, 0.97, 1.16, random() < 0.5, 0.3)
    }
  }
  for (const side of [-1, 1]) {
    const x = start.x + 1.95 * side
    giant(x, start.z - 2.25, 2.72, side > 0, true)
    plant('sword', x, start.z - 1.24, 0.36, 1.78, 1.24, 1.1, side < 0)
    plant('mycena', x - side * 0.46, start.z - 1.12, 0.31, 1.06, 0.72)
    giant(home.x + side * 3.67, -0.81, 3.2, side > 0)
  }
  plant('elder', home.x, -1.72, 0.16, 7.08, 6.79)
  const materials = {}
  for (const { kind, pos, uv, tint, tri } of groups.values()) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3))
    geo.setIndex(tri)
    const tall = ['spruce', 'maple', 'bough', 'elder'].includes(kind)
    materials[kind] ??= new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      forceSinglePass: true,
      transparent: tall,
      depthWrite: !tall,
      uniforms: { ...globals, art: { value: textures[kind] } },
      defines: { [kind.toUpperCase()]: 1 },
      vertexShader: vertex,
      fragmentShader: fragment,
    })
    const mesh = new THREE.Mesh(geo, materials[kind])
    if (kind === 'elder') mesh.name = 'home'
    mesh.renderOrder = Math.floor(pos[2])
    world.add(mesh)
  }
}
