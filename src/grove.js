import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { creek, elderX, shore } from './journey.js'
import { hazeGLSL } from './riverbed.js'

export function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const sunbeamsGLSL = `
  uniform sampler2D noiseMap;
  uniform float time;
  vec3 sunbeams(vec3 ray, float depth) {
    // Sample slanting pools of light where the view ray crosses a thin veil of mist.
    float lightZ = 4.4 + 2.*sin(cameraPosition.z*.35);
    float plane = lightZ / max(.1,-ray.z);
    vec3 point = cameraPosition+ray*plane;
    float axis = point.x+.76*point.y+.09*point.z;
    float haze = exp(-.24*pow(abs(axis-.8),2.));
    float bands = texture2D(noiseMap,vec2(axis*.011+.0003*time,.3)).g;
    bands += .25*texture2D(noiseMap,vec2(axis*.056-.0001*time,.34)).g;
    float glow = smoothstep(plane-1.,plane+5.,depth) * smoothstep(.2,4.,point.y);
    return vec3(.346,.258,.135)*bands*glow*haze;
  }`

// Distant detail sits beyond the navigable grove. Project angular coordinates
// into the painted valley so the horizon stays put when the camera dips.
function valley(scene, texture, globals) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(85, 48, 32),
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
  ${sunbeamsGLSL}
      varying vec3 ray;
      uniform sampler2D forest;
      void main(){
        vec3 dir = normalize(ray);
        vec2 uv = vec2(.54 + atan(dir.x,-dir.z)*.425 + .009*cameraPosition.x,
                       .35 + asin(dir.y)*.96+cameraPosition.y*.012);
        vec3 c = texture2D(forest,uv).rgb;
        float reveal = smoothstep(18.,32.,-cameraPosition.z);
        float trees = mix(.055,.62,reveal)*smoothstep(.02,.34,dir.y);
        c = mix(fogColor(dir),c,trees)+sunbeams(dir,85.);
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
  ${sunbeamsGLSL}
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
    if(alpha<.32) discard;
    vec3 offset = world-cameraPosition;
    float depth = length(offset);
    vec3 ray = offset/depth;
    vec3 c = texel.rgb * shade;
    // Light arriving through gaps in the canopy.
    vec2 ground = world.xz + vec2(.66,-.16)*world.y;
    float cloud = texture2D(noiseMap, ground*.006 + vec2(.00045*time,0.)).r;
    float sun = smoothstep(.32,.74,cloud);
    float light = max(0., c.r-.52*c.b);
    vec3 warm = vec3(1.,.67,.255);
    c = c*vec3(.49,.84,1.02) + vec3(.0,.009,.016);
    c *= .68+.46*sun;
    c += warm*(light*.54 + smoothstep(.32,.7,light)*.31)*(.29+1.24*sun);
    #ifdef ELDER
      c = texel.rgb*vec3(.61,.70,.6);
      c += vec3(.4,.218,.046)*smoothstep(.64,1.,texel.r);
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
    c += sunbeams(ray,depth);
    gl_FragColor = vec4(c,1.);
  }`

export function grove(scene, textures, globals) {
  valley(scene, textures.vista, globals)
  const rand = seeded(2103)
  const range = (a, b) => a + (b - a) * rand()
  const groups = new Map()
  // Curved bark, sloping roots and arched branches share a small set of
  // matte textures. Build them in world space and batch by species and reach.
  function grow(kind, x, base, d, w, h, brightness, flip = false, angle = 0, lean = 0) {
    const large = ['maple', 'spruce', 'elder'].includes(kind)
    const segments = large ? 22 : 9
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
  }

  for (const side of [-1, 1]) {
    // Irregular overlapping banks. The clumps at the waterline are separate
    // from the higher terraces, leaving room for the roots of the old giants.
    for (let d = -1; d < 57; d += range(1.15, 1.9)) {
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
    for (let d = 1.6; d < 51; d += range(1.32, 3.34)) {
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
    for (let d = 1; d < 55; d += range(1.83, 3.86)) {
      const x = shore(d, side) + side * range(4.9, 10.8)
      const w = range(2.6, 6.4)
      grow('spruce', x, 0, d, w, range(10, 17), range(0.34, 0.66), rand() < 0.5, 0, range(-2, 2))
      grow(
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
    }
  }

  // Alternating silhouettes keep clear space along the flight path.
  const trunks = [
    // distance, side, setback from water, width, height, brightness, lean
    [3.3, 1, 1.55, 4.64, 10, 0.59, 0.52],
    [7.7, 1, 1.29, 4.8, 11, 0.92, -0.78],
    [9.1, -1, 3.9, 3.75, 10, 0.66, -0.26],
    [12.8, -1, 2.55, 4.4, 10, 0.73, -1.6],
    [15.7, 1, 1.12, 5.2, 11, 0.58, 0.44],
    [18.8, -1, 1.9, 4.3, 10, 0.88, -0.51],
    [21.3, 1, 1.76, 4.3, 10, 0.99, -1.21],
    [24.4, 1, 0.96, 4.9, 9, 0.63, 1.3],
    [26.8, -1, 0.84, 4.4, 10, 0.72, 0.74],
    [31, 1, 1.49, 3.95, 11, 0.86, 0.35],
    [34.1, -1, 1.72, 5.37, 12, 0.68, -0.17],
    [38.2, 1, 1.56, 4.3, 10, 0.78, 0.82],
    [41.2, -1, 1.72, 4.1, 11, 0.59, -0.6],
    [45.5, 1, 2.35, 4.4, 11, 0.72, 0.84],
  ]
  for (const [d, s, k, w, h, b, lean] of trunks) {
    grow('spruce', shore(d, s) + s * k, -0.19, d, w, h, b, s < 0, -s * 0.15, lean)
  }
  for (const [d, s, k, w, h, b, lean] of [
    [5.4, -1, 1.42, 7.25, 6.85, 0.94, -0.84],
    [11.7, 1, 2.02, 8.1, 8.56, 0.74, 1.36],
    [17, -1, 2.28, 7.52, 6.9, 0.58, 0.12],
    [22.9, -1, 1.67, 7.8, 9.09, 0.85, -1.03],
    [28.6, 1, 1.82, 7.2, 6.95, 0.75, 0.92],
    [32.4, -1, 1.74, 7.4, 8.06, 0.54, 0.3],
    [36.4, 1, 1.61, 6.9, 7.62, 0.66, 1.07],
    [39, -1, 2.31, 7.15, 7.6, 0.64, -1.4],
  ]) {
    const x = shore(d, s) + s * k
    grow('spruce', x + lean, 0.02, d + 0.74, w * 0.56, h * 1.86, b * 0.72, s < 0, 0, lean * 0.3)
    grow('maple', x, -0.05, d, w, h, b, s > 0, -s * 0.3, lean)
  }

  for (const [d, s, x, h, w, t, light] of [
    [4.4, 1, 2.48, 2.48, 7.36, 0.83, 0.65],
    [7.35, -1, 1.5, 3.28, 7.7, -0.4, 0.8],
    [11.18, 1, 2.52, 2.8, 7.29, 0.2, 0.55],
    [15.35, -1, 1.46, 1.68, 7.82, 0.86, 0.76],
    [18.3, 1, 1.95, 2.73, 8.95, -0.91, 0.58],
    [24.4, -1, 2.4, 4.36, 9.04, -1.1, 0.65],
    [28.2, 1, 1.83, 2.71, 8.3, 1.4, 0.63],
    [31.2, -1, 1.21, 2.37, 8.18, 0.25, 0.6],
    [35.65, 1, 1.78, 3.25, 7.94, 0.37, 0.64],
    [38.1, -1, 2.59, 4.32, 7.2, -0.95, 0.83],
  ])
    grow('bough', creek(d) + s * x, h, d, w, w * 0.33, light, s < 0, -s * 0.2, t)

  // A low islet beyond the last pool carries the illuminated maple.
  grow('elder', elderX, -0.17, 42, 7.6, 7.46, 1)
  grow('bank', elderX, -0.17, 41.2, 7.7, 1.17, 0.9, true)
  grow('islet', elderX - 0.8, -0.14, 40.16, 3.73, 0.76, 0.79)
  grow('islet', elderX + 1, -0.06, 39.62, 1.97, 0.47, 0.71, true)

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
