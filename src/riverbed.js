import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { shore, creek, forks, islandWidth, home, elderX, extent } from './journey.js'

// Match water and land batches so the camera can cull entire reaches upstream.
const start = -2
const reachLength = 12
export const reaches = Array.from({ length: Math.ceil((extent - start) / reachLength) }, (_, i) => ({
  from: start + i * reachLength,
  to: Math.min(extent, start + (i + 1) * reachLength),
}))
export const shoalBounds = new THREE.Vector4(-10, start, 20, extent - start)

// Also used by the water. The same air lies between the eye and the base of
// each tree, its reflection, and the rocks, even at a long grazing angle.
export const hazeGLSL = `
  vec3 fogColor(vec3 ray){
    float clearing=ray.x+.17+ray.y*.62;
    return vec3(.036,.138,.187)+vec3(.094,.168,.189)*exp(-8.*clearing*clearing);
  }
  float fogAmount(float depth){
    return 1. - exp(-.0036*depth*depth);
  }`

function slope(side, from, to) {
  const rows = Math.ceil((to - from) * 9)
  const surface = new THREE.PlaneGeometry(1, 1, 22, rows)
  const { position } = surface.attributes
  for (let row = 0; row <= rows; row++) {
    const d = to - (row / rows) * (to - from)
    const bank = shore(d, side)
    for (let col = 0; col <= 22; col++) {
      const s = col / 22
      const offset = 1.2 * s + 12 * s * s - 0.35
      const x = bank + side * offset
      const relief =
        0.062 * Math.sin(7 * d + 2 * x) +
        0.043 * Math.cos(d * 4.3 + x * 8.55) +
        0.018 * Math.cos(d * 24 + x * 9)
      const h = 0.36 * Math.atan(1.5 * offset) + 0.11 * offset + relief - 0.06
      position.setXYZ(row * 23 + col, x, h, -d)
    }
  }
  surface.computeVertexNormals()
  return surface
}

// Adjacent reaches share a row of vertices. Give them identical lighting too.
function joinSlopes(near, far) {
  const count = near.parameters.widthSegments + 1
  const a = near.attributes.normal
  const b = far.attributes.normal
  const n = new THREE.Vector3()
  const m = new THREE.Vector3()
  for (let i = 0; i < count; i++) {
    const j = b.count - count + i
    n.fromBufferAttribute(a, i).add(m.fromBufferAttribute(b, j)).normalize()
    a.setXYZ(i, n.x, n.y, n.z)
    b.setXYZ(j, n.x, n.y, n.z)
  }
}

// The middle 24 strips rise to a mossy spine. The last strip on each side
// skirts below water so the banks meet both channels even at grazing angles.
function island(center) {
  const ridge = new THREE.PlaneGeometry(1, 1, 26, 140)
  const pos = ridge.attributes.position
  for (let row = 0; row <= 140; row++) {
    const d = center + 7 - row / 10
    const half = islandWidth(d)
    const mid = creek(d)
    for (let col = 0; col <= 26; col++) {
      const u = (col - 13) / 12
      const skirt = Math.abs(u) > 1
      const x = mid + (skirt ? Math.sign(u) * (half + 0.14) : u * half)
      const relief =
        0.064 * Math.sin(2.4 * d + 3 * x) +
        0.036 * Math.cos(6 * d - x * 7.6) +
        0.015 * Math.sin(18 * d + x * 11)
      const h = (0.65 + relief) * Math.min(1, half) * (1 - u * u)
      pos.setXYZ(row * 27 + col, x, skirt ? -0.15 : h, -d)
    }
  }
  ridge.computeVertexNormals()
  return ridge
}

// Build banks and half-submerged stones in the same coordinates as the current.
// Store the shape of the shoals once, so the shader can wrap the ripples
// around them without iterating over every individual stone on every frame.
export function riverbed(scene, textures, globals, random) {
  const terrain = reaches.map(({ from, to }) => [slope(-1, from, to), slope(1, from, to)])
  for (let i = 1; i < terrain.length; i++) {
    joinSlopes(terrain[i - 1][0], terrain[i][0])
    joinSlopes(terrain[i - 1][1], terrain[i][1])
  }
  const batch = (d) => terrain[Math.floor((d - start) / reachLength)]
  const density = Math.min(16, Math.floor(4096 / shoalBounds.w))
  const width = density * shoalBounds.z
  const height = Math.ceil(density * shoalBounds.w)
  const shoreMap = new Uint8Array(width * height)
  function shoal(x, d, rx, rz) {
    const cx = (x - shoalBounds.x) * density - 0.5
    const cy = (d - shoalBounds.y) * density - 0.5
    const sx = rx * density
    const sy = rz * density
    for (let j = Math.max(0, Math.floor(cy - sy * 2.2)); j < Math.min(height, cy + sy * 2.2); j++) {
      for (let i = Math.max(0, Math.floor(cx - sx * 2.2)); i < Math.min(width, cx + sx * 2.2); i++) {
        const radius = Math.hypot((i - cx) / sx, (j - cy) / sy)
        const index = j * width + i
        shoreMap[index] = Math.max(shoreMap[index], Math.max(0, 255 - radius * 118))
      }
    }
  }
  // Only the upper caps break the water. Reuse their topology across the level.
  const pebble = new THREE.SphereGeometry(1, 9, 4, 0, Math.PI * 2, 1.7)
  const boulder = new THREE.SphereGeometry(1, 16, 7, 0, Math.PI * 2, 1.7)
  function rock(x, d, r) {
    const geo = new THREE.BufferGeometry().copy(r < 0.26 ? pebble : boulder)
    const pos = geo.attributes.position
    const dz = r * (0.48 + 0.42 * random())
    const h = r * (0.37 + 0.36 * random())
    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i),
        ny = pos.getY(i),
        nz = pos.getZ(i)
      const bulge =
        0.097 * Math.sin(5 * nx + d) * Math.cos(4 * nz + x) + 0.081 * Math.sin(ny * 4 - nz * 3 + d * 0.9)
      pos.setXYZ(i, x + nx * r * (1 + bulge), h * (ny - 0.17 + bulge), -d + nz * dz * (1 + bulge))
    }
    geo.computeVertexNormals()
    batch(d).push(geo)
    shoal(x, d, r, dz)
  }
  for (const s of [-1, 1]) {
    for (let d = 1; d < extent - 1; d += 0.28 + random() * 0.52) {
      const r = 0.065 + 0.32 * random() ** 2
      rock(shore(d, s) - s * (random() ** 2 * 0.72), d, r)
    }
  }
  for (let d = 3.6; d < home - 2; d += 1.8 + random() * 2.9) {
    const side = random() < 0.5 ? -1 : 1
    const offset = 0.64 + random() * 0.57
    const r = 0.24 + random() * 0.27
    const x = shore(d, side) - side * offset
    rock(x, d, r)
    rock(x - side * r, d + 0.14, r * 0.48)
    rock(x + side * r, d - 0.34, r * 0.36)
  }
  for (const fork of forks) {
    batch(fork.d).push(island(fork.d))
    for (const side of [-1, 1]) {
      for (let d = fork.d - 6.7; d < fork.d + 6.7; d += 0.39 + random() * 0.62) {
        const x = creek(d) + side * (islandWidth(d) + random() * 0.23)
        rock(x, d, 0.08 + 0.34 * random() ** 2)
      }
    }
  }
  // Fill the base of the final island.
  rock(elderX, home, 1.65)
  const material = new THREE.ShaderMaterial({
    uniforms: { ...globals, bed: { value: textures.bed } },
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 point,normalW;
      void main(){
        point=position;
        normalW=normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 point,normalW;
      uniform sampler2D bed, noiseMap;
      uniform vec3 fly;
      uniform float pulse;
      ${hazeGLSL}
      void main(){
        if(point.y<0.) discard;
        vec3 look=point-cameraPosition;
        float depth=length(look);
        vec3 ray=look/depth;
        vec3 N=normalize(normalW);
        if (dot(N,ray)>0.) N=-N;
        vec2 p=point.xz+vec2(.65,1.2)*point.y;
        vec3 tex=texture2D(bed,p*.46).rgb;
        float grit=texture2D(noiseMap,p*.55).r;
        float moon=max(0.,dot(N,vec3(-.65,.62,-.43)));
        float moss=smoothstep(.53,.78,N.y+tex.g*.37+grit*.11-.19*cos(point.x*8.));
        vec3 c=vec3(.009,.023,.027)+tex*.19;
        vec3 sky=reflect(ray,N);
        float wet=pow(max(sky.y,0.),4.)*(.22+tex.g)*(.21+.79*grit);
        c+=vec3(.28,.61,.69)*wet;
        vec3 green=vec3(.024,.082,.056)+vec3(.091,.18,.129)*moon*moon;
        green*=.23+.61*grit+tex.g*1.38;
        c=mix(c,green,moss);
        c*=.55+.45*smoothstep(.0,.055,point.y);
        vec3 lamp=fly-point;
        c+=pulse*vec3(.11,.069,.02)/(.36+2.*dot(lamp,lamp));
        gl_FragColor=vec4(mix(c,fogColor(ray),min(.98,fogAmount(depth))),1.);
      }`,
  })
  for (const group of terrain) {
    for (const geo of group) geo.deleteAttribute('uv')
    const geometry = mergeGeometries(group)
    geometry.computeBoundingBox()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.renderOrder = -101
    scene.add(mesh)
    for (const geo of group) geo.dispose()
  }
  const map = new THREE.DataTexture(shoreMap, width, height, THREE.RedFormat)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}
