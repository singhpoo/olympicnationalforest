import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bridge, bridgeOffset, shore, extent, clearingAt, creek } from './journey.js'
import { hazeGLSL } from './riverbed.js'

export function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function valley(scene, globals) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(41, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: globals,
      side: THREE.BackSide,
      vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition,1.);
      }`,
      fragmentShader: `
      ${hazeGLSL}
      varying vec3 ray;
      void main(){
        gl_FragColor = vec4(fogColor(normalize(ray),length(ray)),1.);
      }`,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = 1000
  scene.add(sky)
}

const leafVertex = `
  attribute vec3 tint;
  #if defined(BANK) || defined(FERN)
    attribute float trailOffset;
    varying float trail;
  #endif
  varying vec3 shade, world;
  varying vec2 tc;
  void main(){
    tc = uv;
    shade = tint;
    #if defined(BANK) || defined(FERN)
      trail = trailOffset;
    #endif
    world = (modelMatrix * vec4(position,1.)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
  }`
const leafFragment = `
  ${hazeGLSL}
  uniform sampler2D art;
  uniform float pulse;
  uniform vec3 fly;
  #if defined(BANK) || defined(FERN)
    varying float trail;
  #endif
  varying vec3 shade, world;
  varying vec2 tc;
  void main(){
    if(world.y<0.) discard;
    vec2 sampleUV = tc;
    #ifdef SPRUCE
      if(tc.y>.87) sampleUV.y=.87-abs(mod(tc.y-.87+.22,.44)-.22);
    #endif
    vec4 texel = texture2D(art,sampleUV);
    float alpha = texel.a;
    #ifdef BANK
      // Taper the silhouette without pulling whole fronds down into the water.
      float edge = min(tc.x,1.-tc.x);
      float tips = .016*sin(52.*tc.y)+.009*sin(131.*tc.y);
      alpha *= smoothstep(.005,.085,edge-(.14+tips)*tc.y);
    #endif
    #if defined(BANK) || defined(FERN)
      // Clear the path at the two bridge landings.
      float verge = abs(trail)-${(bridge.width / 2).toFixed(3)};
      alpha *= smoothstep(-.12,.20,verge-.14*tc.y+.04*sin(tc.x*78.));
    #endif
    #ifdef FERN
      alpha *= smoothstep(0.,.12,tc.y);
    #endif
    #ifdef MAPLE
      alpha *= smoothstep(0.,.14,1.-tc.x) * smoothstep(0.,.06,tc.x);
      alpha *= smoothstep(0.,.07,1.-tc.y+sin(76.*tc.x)*.009);
    #endif
    #ifdef BOUGH
      // Break up the straight crop across the uppermost fern tips.
      float rim = .013*sin(93.*tc.x)+.009*sin(222.*tc.x)+.005*cos(537.*tc.x);
      alpha *= smoothstep(.028,.081,1.-tc.y+rim);
      alpha *= smoothstep(0.,.023,tc.x);
    #endif
    // The reflection is single-sample. In the main view let fine fern tips
    // partially cover a pixel as they move across it.
    float aa = clamp(.55*fwidth(alpha),.08,.32);
    float coverage = cameraPosition.y < 0. ? step(.32,alpha) : smoothstep(.32-aa,.32+aa,alpha);
    if(coverage < .01) discard;
    texel.rgb /= max(texel.a,.01);
    vec3 offset = world-cameraPosition;
    float depth = length(offset);
    vec3 ray = offset/depth;
    vec3 c = texel.rgb * shade;
    // Cool, dappled light under the canopy. Keep the warm edges on the moss.
    vec2 ground = world.xz + vec2(.66,-.16)*world.y;
    float cloud = texture2D(noiseMap, ground*vec2(.006,repeatRate(.006)) + vec2(.00045*time,0.)).r;
    float moon = smoothstep(.32,.74,cloud);
    float light = max(0., c.r-.52*c.b);
    vec3 warm = vec3(1.,.67,.255);
    c = c*vec3(.38,.69,1.03) + vec3(.0,.009,.022);
    c *= .72+.39*moon;
    c += vec3(.34,.56,.74)*light*(.18+.44*moon);
    c += warm*smoothstep(.38,.78,light)*(.09+.17*moon);
    #ifdef MYCENA
      c = texel.rgb*vec3(.48,.9,1.06)+vec3(.015,.105,.12)*texel.b;
    #endif
    float contact = smoothstep(.0,.17,world.y);
    c *= .55 + .45*contact;
    vec3 local = fly-world;
    c += pulse * warm * (.32*c.g+.074) / (.4+dot(local,local)*1.4);
    float fog = fogAmount(world,depth);
    c = mix(c,fogColor(ray,depth),fog);
    gl_FragColor = vec4(c,coverage);
  }`

// Sample the centre of the actual spruce mesh at this height. Its rows
// include the lean, bark curvature, rotation and stretched upper trunk.
function barkAt(trunk, y) {
  const { widthSegments, heightSegments } = trunk.parameters
  const stride = widthSegments + 1
  const pos = trunk.attributes.position
  const middle = (row) => {
    const left = row * stride + Math.floor(widthSegments / 2)
    return new THREE.Vector3()
      .fromBufferAttribute(pos, left)
      .lerp(new THREE.Vector3().fromBufferAttribute(pos, left + 1), (widthSegments % 2) / 2)
  }
  let row = 0
  while (row < heightSegments - 1 && pos.getY((row + 1) * stride) > y) row++
  const top = middle(row)
  const bottom = middle(row + 1)
  return top.lerp(bottom, (top.y - y) / (top.y - bottom.y))
}

// The cut end of the artwork is always u=1, including on mirrored trees.
// Tuck that edge behind the bark and ease the correction out toward the tip
// so the original canopy silhouette and moss over the creek stay in place.
function attachBough(trunk, branch) {
  const { widthSegments, heightSegments } = branch.parameters
  const { position, uv } = branch.attributes
  for (let row = 0; row <= heightSegments; row++) {
    const first = row * (widthSegments + 1)
    const root = first + widthSegments
    const bark = barkAt(trunk, position.getY(root))
    const dx = bark.x - position.getX(root)
    const dz = bark.z - 0.09 - position.getZ(root)
    for (let i = first; i <= root; i++) {
      const t = THREE.MathUtils.smoothstep(uv.getX(i), 0, 1)
      position.setX(i, position.getX(i) + dx * t)
      position.setZ(i, position.getZ(i) + dz * t)
    }
  }
}

export function grove(scene, textures, globals) {
  valley(scene, globals)
  const rand = seeded(2103)
  const range = (a, b) => a + (b - a) * rand()
  const groups = new Map()
  // Curved bark, sloping roots and arched branches share a small set of
  // matte textures. Build them in world space and batch by species and reach.
  function grow(kind, x, base, d, w, h, brightness, flip = false, angle = 0, lean = 0) {
    const large = kind === 'maple' || kind === 'spruce'
    const waterside = kind === 'bank' && base < 0
    const side = waterside ? Math.sign(x - creek(d)) : 0
    const inset = waterside ? (x - shore(d, side)) * side : 0
    const segments = large ? 17 : kind === 'bank' ? 16 : 8
    const geo = new THREE.PlaneGeometry(1, 1, segments, large ? 18 : 5)
    const { uv, position } = geo.attributes
    const tint = []
    const trail = []
    const pivot = kind === 'maple' ? 0.22 : 0.5
    const warm = range(0.84, 1.05)
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i)
      const across = (u - pivot) * (flip ? -1 : 1)
      let dx = across * w,
        y = base + v * h,
        dz = 0
      if (large) {
        const bark = Math.exp(-34 * across * across)
        const flare = Math.exp(-v * 16)
        dz += (0.065 * bark + 0.07 * flare) * w
        dx += lean * v
        if (kind === 'spruce' && v > 0.88) {
          y += (v - 0.88) * 125
          uv.setY(i, (y - base) / h)
        }
        if (kind === 'maple') {
          // Tuck the broad outer roots down into the bank.
          const bottom = 1 - THREE.MathUtils.smoothstep(v, 0.15, 0.51)
          dx -= bottom * 0.43 * across * w
          y -= bottom * (0.15 + Math.abs(across) * 0.92)
        }
      } else if (kind === 'bank') {
        y += h * (0.04 * Math.sin(d + u * 11) - 0.24 * (2 * across) ** 2)
        if (!waterside) dz += w * (0.07 * Math.cos(u * 6.28 - 3.14) - v * 0.13)
      } else if (kind === 'bough') {
        dz += 0.4 * Math.sin(u * 6 + d)
        y += lean * across
      } else {
        dz += w * 0.095 * (1 - 4 * across * across)
        y += v * lean * across
      }
      const wz = -d + dz * Math.cos(angle) - dx * Math.sin(angle)
      let wx = x + dx * Math.cos(angle) + dz * Math.sin(angle)
      if (waterside) {
        // Follow the creek and roll the top and ends into the slope, keeping
        // each column of the fern texture the same height.
        const setback = inset + 1.06 * (2 * across) ** 2 + 0.88 * v ** 2 + 0.075 * Math.sin(d + u * 9)
        wx = shore(-wz, side) + side * setback
      }
      if (kind === 'bank' || kind === 'sword') {
        trail.push(bridgeOffset(wx, -wz))
      }
      position.setXYZ(i, wx, y, wz)
      tint.push(brightness * warm, brightness, brightness * (2 - warm))
    }
    geo.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3))
    if (trail.length) geo.setAttribute('trailOffset', new THREE.Float32BufferAttribute(trail, 1))
    const key = kind + '_' + Math.floor(d / 11)
    if (!groups.has(key)) groups.set(key, { kind, geos: [] })
    groups.get(key).geos.push(geo)
    return geo
  }

  for (const side of [-1, 1]) {
    // Irregular overlapping banks. The clumps at the waterline are separate
    // from the higher terraces, leaving room for the roots of the old giants.
    for (let d = -1; d < extent; d += range(1.15, 1.9)) {
      const bank = shore(d, side)
      grow(
        'bank',
        bank - side * 0.24,
        -0.22,
        d,
        range(4.1, 5.6),
        range(0.87, 1.28),
        range(0.49, 0.88),
        rand() < 0.5,
        -side * range(0.72, 1.08),
      )
      grow(
        'bank',
        bank + side * 3.48,
        0.03,
        d + 0.37,
        range(4.8, 6.7),
        range(1.16, 2.28),
        range(0.36, 0.69),
        rand() < 0.5,
        -side * range(0.15, 0.81),
      )
      const size = range(0.62, 1.48)
      grow(
        'sword',
        bank + side * range(0.24, 1.44),
        range(0.14, 0.5),
        d + 0.19,
        size,
        size * range(0.62, 1.16),
        range(0.51, 1.07),
        side > 0,
        -side * range(0.25, 0.88),
        range(-0.2, 0.18),
      )
    }
    for (let d = 1.6; d < extent; d += range(1.32, 3.34)) {
      const w = range(0.59, 2.27)
      grow(
        'islet',
        shore(d, side) - side * range(0.19, 0.68),
        -w * 0.045,
        d,
        w,
        w * range(0.2, 0.39),
        range(0.66, 1.04),
        rand() < 0.5,
        -side * range(-0.29, 0.22),
      )
    }
    for (let d = 1; d < extent; d += range(1.83, 3.86)) {
      const x = shore(d, side) + side * range(4.9, 10.8)
      const w = range(2.6, 6.4)
      const trunk = grow(
        'spruce',
        x,
        0,
        d,
        w,
        range(10, 17),
        range(0.34, 0.66),
        rand() < 0.5,
        0,
        range(-2, 2),
      )
      const branch = grow(
        'bough',
        x - side * 2,
        range(3.9, 7.5),
        d - 0.3,
        range(6.1, 11),
        range(2.5, 4.9),
        range(0.33, 0.62),
        side < 0,
        0,
        range(-2, 2),
      )
      attachBough(trunk, branch)
    }
  }

  // Low tunnels of moss open into wider pools between stands of spruce.
  for (const side of [-1, 1]) {
    for (let d = side === 1 ? 3.3 : 5.4; d < extent; d += range(4.8, 7.8)) {
      const clearing = clearingAt(d)
      const open = clearing && Math.abs(clearing - d) < 12
      const x = shore(d, side) + side * (open ? 2.62 : range(1.5, 2.6))
      const lean = range(-1.52, 1.52)
      const bright = range(0.54, 0.96)
      const w = range(3.68, 5.44)
      const trunk = grow('spruce', x, -0.19, d, w, range(9, 14), bright, side < 0, -side * 0.15, lean)
      if (!open && (d < 6 || rand() < 0.59)) {
        grow(
          'maple',
          x,
          -0.05,
          d - 0.27,
          range(6.35, 7.58),
          range(6.6, 8.32),
          bright,
          side > 0,
          -side * 0.28,
          lean * 0.5,
        )
      }
      if (!open || rand() < 0.26) {
        const span = range(6.35, 8.9)
        const base = range(2.68, 4.15) + (open ? 2 : 0)
        const branch = grow(
          'bough',
          x - side * 2.3,
          base,
          d - 0.48,
          span,
          span * 0.34,
          bright,
          side < 0,
          -side * 0.2,
          range(-0.77, 0.74),
        )
        attachBough(trunk, branch)
      }
    }
    for (let d = 6; d < extent - 17; d += range(3.7, 9.5)) {
      const cluster = range(0.48, 1.02)
      if ((d > 38 && d < 73) || (d > 108 && d < 151) || (d > 186 && d < 228) || rand() < 0.21) {
        grow(
          'mycena',
          shore(d, side) - side * 0.15,
          -0.03,
          d,
          cluster,
          cluster * 0.65,
          1,
          side === 1,
          -side * 0.23,
        )
      }
    }
  }

  // Frame the approaches with sword ferns. Vary each side so the two
  // ends meet the sloping ground at their own height.
  for (const side of [-1, 1]) {
    for (const edge of [-1, 1]) {
      const along = side * (bridge.length / 2 + range(0.08, 0.38))
      const offset = edge * range(1.03, 1.35)
      const x = bridge.x + along * Math.cos(bridge.angle) - offset * Math.sin(bridge.angle)
      const d = bridge.d + along * Math.sin(bridge.angle) + offset * Math.cos(bridge.angle)
      const base = side === 1 && edge === 1 ? 0.32 : 0.56
      grow('sword', x, base, d, range(1.32, 1.78), range(0.85, 1.28), 0.91, side > 0, -side * 0.35)
    }
  }

  const materials = {}
  for (const { kind, geos } of groups.values()) {
    materials[kind] ??= new THREE.ShaderMaterial({
      uniforms: { ...globals, art: { value: textures[kind] } },
      defines: { [kind === 'sword' ? 'FERN' : kind.toUpperCase()]: 1 },
      alphaToCoverage: true,
      side: THREE.DoubleSide,
      vertexShader: leafVertex,
      fragmentShader: leafFragment,
    })
    const mesh = new THREE.Mesh(mergeGeometries(geos), materials[kind])
    mesh.geometry.computeBoundingBox()
    mesh.renderOrder = -100 - Math.round(mesh.geometry.boundingBox.max.z)
    scene.add(mesh)
    for (const geo of geos) geo.dispose()
  }
}
