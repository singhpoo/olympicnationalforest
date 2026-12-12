import * as THREE from 'three'
import { walls, groves, wallWidth, cellSize, columns, rows } from './maze.js'
import { bend } from './terrain.js'
import { seeded, moonlight } from './lighting.js'

const bark = `
  ${moonlight}
  uniform sampler2D surface;
  varying vec2 st;
  varying vec3 p, n;
  void main(){
    vec3 dir=normalize(n);
    vec3 texel=texture2D(surface,st).rgb;
    float luma=dot(texel,vec3(.32,.58,.1));
    float cool=.36+.92*max(0.,dot(dir,normalize(vec3(-.43,.95,-.38))));
    vec3 cedar=mix(vec3(luma),texel,.44)*vec3(.43,.81,.91);
    cedar+=vec3(.015,.085,.115)*texel.g;
    vec3 shaded=cedar*cool*canopy(p)*(.38+.62*smoothstep(.02,.63,p.y));
    shaded+=vec3(.078,.164,.207)*smoothstep(.65,.97,dir.y)*texel.g;
    shaded+=(.12+.71*texel.g)*lamp(p);
    gl_FragColor=vec4(mist(shaded,p),1.);
  }
`

// Build each rise from overlapping lobes of soil and twisting root strands.
// All of them follow the same bend as the water and the player's footprint.
export function roots(world, textures, globals) {
  const rng = seeded(46)
  const rand = (a, b) => a + (b - a) * rng()
  const { sin, cos, PI } = Math
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...globals, surface: { value: textures.moss } },
    vertexShader: `
      varying vec2 st;
      varying vec3 p,n;
      void main(){
        st=uv; p=position; n=normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: bark,
  })
  const stride = cellSize * 3
  const clumps = new Map()
  function cluster(x, z) {
    const key = Math.floor(x / stride) + ':' + Math.floor(z / stride)
    if (!clumps.has(key)) clumps.set(key, { positions: [], uvs: [], indices: [] })
    return clumps.get(key)
  }
  function mound(x, z, dx, dz, width, h, variant, offset = 0) {
    const { positions, uvs, indices } = cluster(x, z)
    const count = variant === 1 ? 15 : 10
    const slices = variant === 2 ? 7 : 11
    const len = Math.hypot(dx, dz)
    const wx = dz / len,
      wz = -dx / len
    const phi = rand(-4, 5),
      slope = rand(3, 6)
    const mark = positions.length / 3
    for (let i = 0; i <= count; i++) {
      const t = i / count
      const u = t * PI
      const end = Math.sin(u) ** (variant === 1 ? 0.38 : 0.57)
      const wriggle = sin(t * slope + phi)
      const crown = 0.92 + 0.16 * sin(9 * t + phi) + 0.12 * sin(14 * t - phi)
      const shape = variant === 1 ? 0.89 + 0.18 * sin(6 * t + phi) : 1
      const reach = variant === 2 ? 0.14 : 0.075
      const side = offset + reach * wriggle
      const y = variant === 1 ? h * 0.24 * end : variant === 2 ? 0.33 + 0.14 * wriggle : 0
      for (let j = 0; j <= slices; j++) {
        const a = (2 * PI * j) / slices
        const ridges =
          1 +
          0.077 * sin(4 * a + t * 8 + phi) +
          0.053 * sin(a * 9 - t * 6 + phi) +
          0.072 * sin(t * 14 + phi)
        const lateral = side + width * end * shape * cos(a) * ridges
        const raised = y + sin(a) * end * h * crown * ridges
        const p = bend(x + t * dx + lateral * wx, z + t * dz + lateral * wz)
        positions.push(p.x, raised, p.z)
        uvs.push(t * len * 0.37 + phi, (j / slices) * width * 2.36 + phi + 0.06 * wriggle)
        if (i && j) {
          const b = mark + i * (slices + 1) + j
          indices.push(b - 1, b - slices - 2, b, b - slices - 2, b - slices - 1, b)
        }
      }
    }
  }
  for (const { x1, z1, x2, z2 } of walls) {
    const ax = (x2 - x1) / cellSize,
      az = (z2 - z1) / cellSize
    const h = rand(0.61, 0.89)
    const w = wallWidth * 0.54
    mound(x1 - ax * 0.43, z1 - az * 0.43, ax * (cellSize + 0.86), az * (cellSize + 0.86), w, h, 1)
    for (const side of [-1, 1]) {
      const r = rand(0.085, 0.18)
      const offset = rand(0.28, 0.39) * side
      mound(x1, z1, ax * cellSize, az * cellSize, r, r * 1.43, 2, offset)
    }
    for (let i = 0; i < 2; i++) {
      const d = rand(-0.43, cellSize - 0.74)
      const span = rand(0.82, 1.47)
      const off = rand(-0.31, 0.31)
      mound(x1 + ax * d, z1 + az * d, ax * span, az * span, rand(0.29, 0.48), rand(0.45, 1.06), 0, off)
    }
  }
  for (const { x, z } of groves) mound(x - cellSize * 0.64, z, cellSize * 1.28, 0, 2.27, 1.1, 0)
  // The outer edge of the forest is dry land, far beyond the last turns.
  for (let i = -1; i <= columns; i++)
    for (const z of [-2.2, rows * cellSize + 2.2]) {
      mound(cellSize * (i - 0.35), z, cellSize * 1.9, 0, 2.9, 1.39, 0)
    }
  for (let j = 0; j < rows; j++)
    for (const x of [-2, columns * cellSize + 2]) {
      mound(x, cellSize * (j - 0.4), 0, cellSize * 1.85, 2.8, 1.53, 0)
    }
  for (const { positions, uvs, indices } of clumps.values()) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    g.setIndex(indices)
    g.computeVertexNormals()
    world.add(new THREE.Mesh(g, material))
  }
}
