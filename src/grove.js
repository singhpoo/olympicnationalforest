import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { creek, elderX, shore, forks, home, extent, nearFork, gateOffset, channelHalf } from './journey.js'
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
  ${sunbeamsGLSL}
      varying vec3 ray;
      uniform sampler2D forest;
      void main(){
        vec3 dir = normalize(ray);
        vec2 uv = vec2(.54 + atan(dir.x,-dir.z)*.425 + .009*cameraPosition.x,
                       .35 + asin(dir.y)*.96+cameraPosition.y*.012);
        vec3 c = texture2D(forest,uv).rgb;
        float reveal = smoothstep(18.,32.,-cameraPosition.z) * .34 + .66 * smoothstep(214.,234.,-cameraPosition.z);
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
  uniform float pulse, homeReveal;
  uniform vec3 fly, archLight;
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
    #ifdef ARCH
      // An answering light travels up the moss on the chosen arch.
      vec2 gate=world.xz-archLight.xy;
      float rim=(1.-smoothstep(1.6,3.2,abs(gate.x))) * (1.-smoothstep(1.,2.,abs(gate.y)));
      float climb=smoothstep(0.,1.8,7.5*archLight.z-world.y);
      c+=warm*rim*climb*(.13+.58*light);
    #endif
    #ifdef MYCENA
      c = texel.rgb*vec3(.48,.9,1.06)+vec3(.015,.105,.12)*texel.b;
    #endif
    #ifdef BRIAR
      if(depth>12.) discard;
      c = texel.rgb * vec3(1.2,.62,.8) + vec3(.15,.012,.02)*texel.r;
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
    #ifdef ELDER
      fog = mix(1.,fog,homeReveal);
    #endif
    #ifdef BRIAR
      fog = mix(fog,1.,smoothstep(7.,12.,depth));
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

  // Leave a broad sightline into each fork. The groves between them range
  // from low tunnels of moss to open water and tall stands of spruce.
  for (const side of [-1, 1]) {
    for (let d = side === 1 ? 3.3 : 5.4; d < extent; d += range(4.8, 7.8)) {
      const f = nearFork(d)
      const open = f && Math.abs(f.d - d) < 12
      // Keep the inside of tight bends low, so an approaching player can
      // see the far arch between roots even in a tall, narrow view.
      const inset = f && d < f.d ? Math.max(0, side * (creek(f.d) - creek(d)) - 0.6) : 0
      const x = shore(d, side) + side * ((open ? 2.62 : range(1.5, 2.6)) + inset)
      const lean = range(-1.52, 1.52)
      const bright = range(0.54, 0.96)
      const w = range(3.68, 5.44)
      grow('spruce', x, -0.19, d, w, range(9, 14), bright, side < 0, -side * 0.15, lean)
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
        grow(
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

  for (const [i, f] of forks.entries()) {
    const c = creek(f.d)
    grow('spruce', c, 0.32, f.d + 1.75, 4.78, range(11, 16), 0.7, i % 2 === 0, 0, range(-0.74, 0.74))
    grow('islet', c, -0.08, f.d - 5.8, 2.25, 0.82, 0.8)
    grow('bank', c, 0.14, f.d - 4.65, 3.35, 1.33, 0.96, i % 2 === 1)
    grow('bank', c, 0.37, f.d - 2.25, 4.26, 1.35, 0.83, i % 2 === 0)
    for (const side of [-1, 1]) {
      for (let z = -3.65; z < 6; z += 1.8) {
        const x = creek(f.d + z) + side * 1.1
        grow('bank', x, -0.08, f.d + z, 3.26, 1.33, 0.81, rand() < 0.5, side * 1.32)
        grow('sword', x, 0.18, f.d + z + 0.83, 1.04, 0.94, 0.93, side < 0)
      }
      const x = c + side * channelHalf
      // Both passages are real openings. The wrong route narrows into briars.
      grow('arch', x, -0.12, f.d + gateOffset, 6.8, 5.78, 0.77, side === 1)
      if (side !== f.side) grow('briar', x, -0.18, f.d + 2.15, 5.06, 2.78, 0.84, side < 0)
      grow('mycena', x - side * 1.4, 0.04, f.d - 4.59, 0.75, 0.49, 1, side < 0)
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
    if (kind === 'elder') mesh.name = 'home'
    mesh.renderOrder = -100 - Math.round(mesh.geometry.boundingBox.max.z)
    scene.add(mesh)
    for (const geo of geos) geo.dispose()
  }
}
