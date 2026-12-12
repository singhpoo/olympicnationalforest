import * as THREE from 'three'
import { columns, rows, cellSize, wallWidth, walls } from './maze.js'
import { moonlight, seeded } from './lighting.js'
import { bend, unbend } from './terrain.js'

const width = columns * cellSize
const length = rows * cellSize
const radius = wallWidth / 2
const reach = cellSize * 0.55
const { smoothstep } = THREE.MathUtils

// Keep a second coordinate pair for sampling the baked shoreline. Lighting,
// normals, ripples and reflections all use the winding passage in world space.
function curve(geometry) {
  const { position } = geometry.attributes
  const original = new THREE.BufferAttribute(new Float32Array(position.count * 2), 2)
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i)
    const v = position.getZ(i)
    original.setXY(i, u, v)
    const { x, z } = bend(u, v)
    position.setXYZ(i, x, position.getY(i), z)
  }
  geometry.setAttribute('mapXZ', original)
}

// Stamp the maze into a small, linear-filtered field. R is clearance from the
// nearest root, G is the bed elevation, BA are horizontal/vertical bank proximity.
// Keep one cell of open water around the maze so clamped sampling stays seamless.
function shoreline() {
  const resolution = 48
  const step = cellSize / resolution
  const w = (columns + 2) * resolution + 1
  const h = (rows + 2) * resolution + 1
  const data = new Uint8Array(w * h * 4)
  const axis = (x) => Math.round((x + cellSize) / step)
  const index = (x, z) => (axis(x) + axis(z) * w) * 4
  for (let i = 0; i < data.length; i += 4) data[i] = 255
  const pad = radius + reach
  for (const { x1, x2, z1, z2 } of walls) {
    const left = Math.min(x1, x2),
      right = Math.max(x1, x2)
    const near = Math.min(z1, z2),
      far = Math.max(z1, z2)
    const channel = z1 === z2 ? 2 : 3
    for (let j = axis(near - pad); j <= axis(far + pad); j++) {
      const z = j * step - cellSize
      const dz = Math.max(near - z, z - far, 0)
      for (let i = axis(left - pad); i <= axis(right + pad); i++) {
        const x = i * step - cellSize
        const dx = Math.max(left - x, x - right, 0)
        const distance = Math.max(0, Math.sqrt(dx * dx + dz * dz) - radius)
        if (distance >= reach) continue
        const k = (j * w + i) * 4
        const level = Math.round((255 * distance) / reach)
        data[k] = Math.min(data[k], level)
        data[k + channel] = Math.max(data[k + channel], 255 - level)
      }
    }
  }
  // Vary the shoulders, preserving an unbroken strip of open water around turns.
  for (let j = 0; j < h; j++) {
    const z = j * step - cellSize
    for (let i = 0; i < w; i++) {
      const k = (j * w + i) * 4
      if (data[k] === 255) continue
      const x = i * step - cellSize
      const d = (data[k] * reach) / 255
      const relief =
        0.055 * Math.sin(x * 4.3 + z * 3.7) +
        0.042 * Math.sin(z * 7.5 - x * 9.7) +
        0.025 * Math.cos(x * 22 + z * 14)
      const y =
        0.136 + relief * (1 - smoothstep(d, 0.12, 0.65)) * 0.56 - 0.36 * smoothstep(d - relief, -0.07, 0.82)
      data[k + 1] = Math.round((y + 0.24) * 510)
    }
  }
  const map = new THREE.DataTexture(data, w, h)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  const height = (x, z) => {
    if (x < -cellSize || z < -cellSize || x > width + cellSize || z > length + cellSize) return -0.24
    return data[index(x, z) + 1] / 510 - 0.24
  }
  const transform = new THREE.Vector4(
    1 / (w * step),
    1 / (h * step),
    (resolution + 0.5) / w,
    (resolution + 0.5) / h,
  )
  return { map, height, transform, step }
}

const lighting = `
  ${moonlight}
  uniform sampler2D bed, shore;
  uniform vec4 shoreUV;
  varying vec3 point;
  varying vec2 grid;
  vec4 field(vec2 p) { return texture2D(shore, p * shoreUV.xy + shoreUV.zw); }
`

const bankShader = `
  ${lighting}
  varying vec3 up;
  varying vec2 detail;
  void main() {
    if (point.y < 0.) discard;
    vec2 p = point.xz + vec2(.32,.72) * point.y;
    vec3 n = normalize(up);
    vec3 eye = normalize(cameraPosition - point);
    float gap = field(grid).r;
    float ao = .2 + .8*smoothstep(.0,.15,gap);
    vec3 pebble = texture2D(bed,p*.44).rgb;
    vec2 grit = texture2D(noiseMap,p*.27).rg;
    float fleck = .42*grit.x + .6*grit.y;
    float moon = max(0.,dot(n,vec3(-.51,.76,-.4)));
    vec3 stone = (.045 + pebble*.52) * vec3(.53,.88,1.22);
    float sheen = pow(max(0.,reflect(-eye,n).y), 4.);
    stone += vec3(.27,.51,.63)*sheen*(.25+.75*fleck);
    vec3 moss = vec3(.067,.255,.175)*(.46 + fleck*.61 + 1.6*pebble.g);
    float covered = smoothstep(.28,.67,n.y + 1.3*(pebble.g-pebble.b) + .35*fleck - .27*detail.x);
    vec3 c = mix(stone, moss, covered) * (.48 + .78*moon);
    c *= .62 + .38*smoothstep(.0,.066,point.y);
    if (detail.x > 1.5) {
      vec3 tip = mix(vec3(.10,.46,.32),vec3(.39,.61,.27),detail.x-2.);
      c = mix(vec3(.008,.057,.049),tip,detail.y*detail.y)*(.56+.44*moon);
      ao = mix(ao,1.,.7*detail.y);
    }
    c = c * canopy(point) + .145*lamp(point);
    gl_FragColor = vec4(mist(c * ao,point),1.);
  }`

// Each indexed tile carries the raised bed, stone caps and leaning blades.
// The first UV component identifies the surface, the second marks blade height.
function banks(world, uniforms, { step, height }) {
  const positions = [],
    details = [],
    indices = []
  function vertex(x, y, z, type, tip = 0) {
    positions.push(x, y, z)
    details.push(type, tip)
    return positions.length / 3 - 1
  }
  const random = seeded(216)
  const tau = Math.PI * 2
  function rock(x, z, r) {
    const y = height(x, z) - r * 0.19
    const h = r * (0.52 + 0.46 * random())
    const top = vertex(x, y + h, z, 1)
    for (let i = 0; i < 7; i++) {
      const a = (tau * i) / 7
      const dx = Math.cos(a) * r * (0.75 + 0.32 * random()),
        dz = Math.sin(a) * r * 0.81
      const k = vertex(x + dx * 0.69, y + h * (0.58 + 0.29 * random()), z + dz * 0.72, 1)
      vertex(x + dx, y - h * 0.68, z + dz, 1)
      const l = top + 1 + ((i + 1) % 7) * 2
      indices.push(top, l, k, k, l, l + 1, k, l + 1, k + 1)
    }
  }
  function grass(x, z) {
    const y = height(x, z) - 0.055
    const scale = 0.105 + 0.24 * random() ** 2
    for (let i = 0; i < 7; i++) {
      const a = (tau * (i + random())) / 7
      const h = scale * (0.46 + 0.64 * random())
      const spread = 0.035 + random() * h * 0.81
      const dx = Math.cos(a),
        dz = Math.sin(a)
      const w = 0.008 + 0.014 * random()
      const shade = 2 + random()
      const k = vertex(x + dz * w, y, z - dx * w, shade)
      vertex(x - dz * w, y, z + dx * w, shade)
      const mx = x + dx * spread * 0.36,
        mz = z + dz * spread * 0.36
      vertex(mx + dz * w, y + h * 0.76, mz - dx * w, shade, 0.59)
      vertex(mx - dz * w, y + h * 0.76, mz + dx * w, shade, 0.59)
      vertex(x + dx * spread, y + h, z + dz * spread, shade, 1)
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4)
    }
  }
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float time;
      attribute vec2 mapXZ;
      varying vec3 point, up;
      varying vec2 detail, grid;
      void main(){
        point = position;
        grid = mapXZ;
        detail = uv;
        up = normal;
        point.x += .024*uv.y*uv.y*sin(time*1.9 + dot(position.xz,vec2(3.2,1.3)));
        gl_Position = projectionMatrix * viewMatrix * vec4(point,1.);
      }`,
    fragmentShader: bankShader,
  })

  // Partition by four-cell blocks for frustum culling during play.
  const stride = step * 2
  const nx = Math.round((width + cellSize) / stride)
  const nz = Math.round((length + cellSize) / stride)
  const tile = Math.round((4 * cellSize) / stride)
  const ids = new Int32Array((tile + 1) * (tile + 1))
  const at = (i) => i * stride - cellSize / 2
  for (let z = 0; z < nz; z += tile) {
    for (let x = 0; x < nx; x += tile) {
      const endX = Math.min(x + tile, nx),
        endZ = Math.min(z + tile, nz)
      positions.length = details.length = indices.length = 0
      ids.fill(-1)
      function ground(i, j) {
        const k = (j - z) * (tile + 1) + i - x
        if (ids[k] === -1) ids[k] = vertex(at(i), height(at(i), at(j)), at(j), 0)
        return ids[k]
      }
      for (let j = z; j < endZ; j++) {
        for (let i = x; i < endX; i++) {
          if (height(at(i), at(j)) < -0.16) continue
          const a = ground(i, j),
            b = ground(i + 1, j),
            c = ground(i, j + 1),
            d = ground(i + 1, j + 1)
          indices.push(a, c, b, b, c, d)
        }
      }
      for (const { x1, z1, x2, z2 } of walls) {
        const x0 = (x1 + x2) * 0.5,
          z0 = (z1 + z2) * 0.5
        if (x0 < at(x) || x0 >= at(endX) || z0 < at(z) || z0 >= at(endZ)) continue
        for (const side of [-1, 1]) {
          for (let t = random() * 0.15; t < 1; t += 0.044 + random() * 0.089) {
            const offset = (side * (radius + 0.06 + random() * 0.33)) / cellSize
            const x = x1 + t * (x2 - x1) + offset * (z2 - z1)
            const z = z1 + t * (z2 - z1) - offset * (x2 - x1)
            const y = height(x, z)
            if (y > 0.05) grass(x, z)
            else if (y > -0.055) rock(x, z, 0.064 + 0.14 * random() ** 2)
          }
        }
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(details, 2))
      geometry.setIndex(indices)
      curve(geometry)
      geometry.computeVertexNormals()
      world.add(new THREE.Mesh(geometry, material))
    }
  }
}

const waterShader = `
  ${lighting}
  uniform sampler2D mirror;
  uniform vec3 drops[4];
  varying vec4 screen;
  float sq(float a){ return a*a; }

  void main() {
    vec2 p = point.xz;
    vec4 bank = field(grid);
    float depth = clamp(.24 - bank.g*.5, .0, .24);
    float openWater = smoothstep(.13,.56,bank.r);
    vec3 eye = normalize(cameraPosition-point);
    float nearFly = 1.-smoothstep(6.,19.,length(fly.xz-p));

    // Two crossing wave trains. Favour flow parallel to the closest bank.
    vec2 drift = texture2D(noiseMap, p*.008 - time*vec2(.00076,.0014)).rg-.5;
    vec2 flow = normalize(.14 + bank.ba*bank.ba);
    vec2 warped = p + drift*.117 + .085*sin(p.yx*2.3+time*.38);
    vec2 along = mat2(.974,.225,-.225,.974)*warped;
    vec2 across = mat2(.932,-.363,.363,.932)*warped;
    vec2 a = texture2D(noiseMap,along*vec2(.103,.021) - vec2(.029,.0019)*time).rg-.5;
    vec2 b = texture2D(noiseMap,across*vec2(.024,.125) - vec2(.0013,.035)*time).rg-.5;
    vec2 slope = (a*flow.x + b*flow.y)*.31 + drift*.16;
    float wake = sin(158.*bank.r - time*3.6 + drift.x*5.);
    slope += .053*wake*(1.-openWater)*flow.yx;
    float crest = 0.;
    for(int i=0; i<4; i++) {
      float age = time-drops[i].z;
      if (age >= 0. && age < 2.6) {
        vec2 delta = p - drops[i].xy;
        float r = length(delta);
        float front = r - .92*age;
        float wave = exp(-sq(front)*22.) * sin(front*49.) * (1.-smoothstep(.08,2.6,age));
        slope += .32 * wave * delta/max(r,.01);
        crest += max(0.,wave);
      }
    }
    slope *= (.43+.57*nearFly) * (.4+.6*smoothstep(.0,.09,depth));
    vec3 normalW = normalize(vec3(slope.x,1.,slope.y));
    vec2 uv = .5 + .5*screen.xy / screen.w;
    vec3 reflected = texture2D(mirror,vec2(uv.x,1.-uv.y)+slope*vec2(.095,.18)).rgb;
    vec3 ray = refract(-eye,normalW,.751);
    vec2 bottom = p - depth*ray.xz/min(-.2,ray.y);
    // Slowly shifting strands over fixed pebbles, with a fine caustic net.
    vec2 veil = texture2D(noiseMap,bottom*.0027).rg-.5;
    vec2 rockUV = (bottom + .25*veil) * vec2(.29,-.29);
    vec3 bedColor = texture2D(bed,rockUV).rgb;
    float moss = smoothstep(.005,.067,bedColor.g-bedColor.r);
    vec2 sway = vec2(.008*sin(bottom.y*5.8-time*1.8+veil.y*3.),.002*cos(time+bottom.x*5.));
    bedColor=mix(bedColor,texture2D(bed,rockUV+sway).rgb,moss);
    float lace = 1.-smoothstep(.0,.079, abs(drift.x + drift.y + slope.x*.44));
    vec3 pool = vec3(.003,.065,.114) + bedColor*vec3(.39,.63,.77);
    pool += vec3(.003,.072,.066)*lace*(.5+veil.x);
    float incidence = clamp(dot(eye,normalW),0.,1.);
    float fresnel = .285+.66*pow(1.-incidence,3.);
    vec3 water = mix(pool,reflected*vec3(.76,.96,1.22),fresnel);

    // Silver rims and broken patches of reflected sky illuminate the channel.
    float clearing = smoothstep(-.47,.43,veil.y + .37*drift.y);
    float sky = smoothstep(.055,.245,-slope.y+.45*slope.x);
    float rim = (1.-smoothstep(.00,.055,depth))*max(0.,wake+.3);
    float gleam = sky*(.17+.57*clearing) + .41*crest + .24*rim;
    water += vec3(.006,.088,.129)*(.21+.71*openWater)*(.68+.68*clearing);
    water += vec3(.41,.78,.96)*gleam;
    water *= .39+.61*smoothstep(.078,.32,bank.r);

    // The lantern's reflected image breaks into flecks on the wave normals.
    vec3 halfway = normalize(eye+normalize(fly-point));
    float spark = pow(max(0.,dot(halfway,normalW)), 150.);
    water += pulse*vec3(1.,.61,.205)*spark*.89 + .139*lamp(point);
    gl_FragColor = vec4(mist(water,point),1.);
  }`

export function stream(world, textures, globals, reflection) {
  const shape = shoreline()
  const common = {
    ...globals,
    bed: { value: textures.bed },
    shore: { value: shape.map },
    shoreUV: { value: shape.transform },
  }
  banks(world, common, shape)
  const drops = Array.from({ length: 4 }, () => new THREE.Vector3(0, 0, -10))
  const material = new THREE.ShaderMaterial({
    uniforms: { ...common, mirror: { value: reflection.texture }, drops: { value: drops } },
    vertexShader: `
      attribute vec2 mapXZ;
      varying vec2 grid;
      varying vec4 screen;
      varying vec3 point;
      void main(){
        point = position;
        grid = mapXZ;
        screen = projectionMatrix * viewMatrix * vec4(point,1.);
        gl_Position = screen;
      }`,
    fragmentShader: waterShader,
  })
  const spanX = width + 48
  const spanZ = length + 48
  const plane = new THREE.PlaneGeometry(spanX, spanZ, Math.ceil(spanX / 0.6), Math.ceil(spanZ / 0.6))
  plane.rotateX(-Math.PI / 2).translate(width / 2, 0, length / 2)
  curve(plane)
  const surface = new THREE.Mesh(plane, material)
  surface.layers.set(1)
  world.add(surface)

  const ray = new THREE.Raycaster()
  const water = new THREE.Plane(new THREE.Vector3(0, 1, 0))
  const hit = new THREE.Vector3()
  let next = 0
  return (camera, x, y) => {
    ray.setFromCamera({ x, y }, camera)
    if (!ray.ray.intersectPlane(water, hit)) return false
    const local = unbend(hit.x, hit.z)
    if (local.x < -24 || local.z < -24 || local.x > width + 24 || local.z > length + 24) return false
    if (shape.height(local.x, local.z) > 0) return false
    drops[next].set(hit.x, hit.z, globals.time.value)
    next = (next + 1) % drops.length
    return true
  }
}
