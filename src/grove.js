import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { elderX, shore, home, extent, clearingAt } from './journey.js'
import { hazeGLSL } from './riverbed.js'

export function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// Distant detail sits beyond the navigable grove. Project angular coordinates
// into the painted valley so the horizon stays put when the camera dips.
function valley(scene, texture, globals) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(41, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: { ...globals, forest: { value: texture } },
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
      uniform sampler2D forest;
      void main(){
        vec3 dir = normalize(ray);
        vec2 uv = vec2(.54 + atan(dir.x,-dir.z)*.425 + .009*cameraPosition.x,
                       .35 + asin(dir.y)*.96+cameraPosition.y*.012);
        vec3 c = texture2D(forest,uv).rgb;
        float reveal = smoothstep(18.,32.,-cameraPosition.z) * .34 + .66 * smoothstep(214.,234.,-cameraPosition.z);
        float trees = mix(.055,.62,reveal)*smoothstep(.02,.34,dir.y);
        c = mix(fogColor(dir),c*vec3(.23,.48,.65),trees);
        gl_FragColor = vec4(c,1.);
      }`,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = 4
  scene.add(sky)
}

const leafVertex = `
  attribute vec3 tint;
  varying vec3 shade, world;
  varying vec2 tc;
  void main(){
    tc = uv;
    shade = tint;
    world = position;
    gl_Position = projectionMatrix * viewMatrix * vec4(position,1.);
  }`
const leafFragment = `
  ${hazeGLSL}
  uniform sampler2D noiseMap;
  uniform float time;
  uniform sampler2D art;
  uniform float pulse;
  uniform vec3 fly;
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
      alpha *= smoothstep(0.,.055,min(tc.x,1.-tc.x));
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
    if(alpha<.32) discard;
    vec3 offset = world-cameraPosition;
    float depth = length(offset);
    vec3 ray = offset/depth;
    vec3 c = texel.rgb * shade;
    // Cool, dappled light under the canopy. Keep the warm edges on the moss.
    vec2 ground = world.xz + vec2(.66,-.16)*world.y;
    float cloud = texture2D(noiseMap, ground*.006 + vec2(.00045*time,0.)).r;
    float moon = smoothstep(.32,.74,cloud);
    float light = max(0., c.r-.52*c.b);
    vec3 warm = vec3(1.,.67,.255);
    c = c*vec3(.38,.69,1.03) + vec3(.0,.009,.022);
    c *= .72+.39*moon;
    c += vec3(.34,.56,.74)*light*(.18+.44*moon);
    c += warm*smoothstep(.38,.78,light)*(.09+.17*moon);
    #ifdef ELDER
      c = texel.rgb*vec3(.61,.70,.6);
      c += vec3(.4,.218,.046)*smoothstep(.64,1.,texel.r);
    #endif
    #ifdef MYCENA
      c = texel.rgb*vec3(.48,.9,1.06)+vec3(.015,.105,.12)*texel.b;
    #endif
    float contact = smoothstep(.0,.17,world.y);
    c *= .55 + .45*contact;
    vec3 local = fly-world;
    c += pulse * warm * (.32*c.g+.074) / (.4+dot(local,local)*1.4);
    float fog = fogAmount(depth);
    vec3 mist = fogColor(ray);
    float drift = texture2D(noiseMap, world.xz*.012+vec2(.001*time,0.)).r;
    float low = (1.-smoothstep(.18,2.1,world.y))*drift;
    fog += low*.18*smoothstep(5.,15.,depth);
    #ifdef ELDER
      fog *= 1.-.52*smoothstep(.12,2.4,world.y)*(1.-smoothstep(11.,24.,depth));
    #endif
    c = mix(c,mist,min(1.,fog));
    gl_FragColor = vec4(c,1.);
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
  valley(scene, textures.vista, globals)
  const rand = seeded(2103)
  const range = (a, b) => a + (b - a) * rand()
  const groups = new Map()
  // Curved bark, sloping roots and arched branches share a small set of
  // matte textures. Build them in world space and batch by species and reach.
  function grow(kind, x, base, d, w, h, brightness, flip = false, angle = 0, lean = 0) {
    const large = ['maple', 'spruce', 'elder'].includes(kind)
    const segments = large ? 17 : 8
    const geo = new THREE.PlaneGeometry(1, 1, segments, large ? 18 : 5)
    const { uv, position } = geo.attributes
    const tint = []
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
        dz += w * (0.07 * Math.cos(u * 6.28 - 3.14) - v * 0.13)
        y += h * (0.06 * Math.sin(d + u * 11) - Math.pow(2 * across, 6) * 1.49)
      } else if (kind === 'bough') {
        dz += 0.4 * Math.sin(u * 6 + d)
        y += lean * across
      } else {
        dz += w * 0.095 * (1 - 4 * across * across)
        y += v * lean * across
      }
      position.setXYZ(
        i,
        x + dx * Math.cos(angle) + dz * Math.sin(angle),
        y,
        -d + dz * Math.cos(angle) - dx * Math.sin(angle),
      )
      tint.push(brightness * warm, brightness, brightness * (2 - warm))
    }
    geo.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3))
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
        bank + side * 0.64,
        -0.22,
        d,
        range(4.1, 5.6),
        range(0.89, 1.36),
        range(0.49, 0.88),
        rand() < 0.5,
        -side * range(0.72, 1.08),
      )
      grow(
        'bank',
        bank + side * 3,
        0.03,
        d + 0.37,
        range(5.2, 7.9),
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
    for (let d = 6; d < home; d += range(3.7, 9.5)) {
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

  grow('elder', elderX, -0.17, home, 7.6, 7.46, 1)
  grow('bank', elderX, -0.17, home - 0.8, 7.7, 1.17, 0.9, true)
  grow('islet', elderX - 0.8, -0.14, home - 1.84, 3.73, 0.76, 0.79)
  grow('islet', elderX + 1, -0.06, home - 2.38, 1.97, 0.47, 0.71, true)

  const materials = {}
  for (const { kind, geos } of groups.values()) {
    materials[kind] ??= new THREE.ShaderMaterial({
      uniforms: { ...globals, art: { value: textures[kind] } },
      defines: { [kind === 'sword' ? 'FERN' : kind.toUpperCase()]: 1 },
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
