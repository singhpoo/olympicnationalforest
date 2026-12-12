import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const treasureNames = [
  'Opal Acorn',
  'Rose Crystal',
  'Moon Dew',
  'Jade Bell',
  'Dusk Blossom',
  'Tide Pearl',
]

// The surface shader works in the same display space as the painted grove.
// Each treasure is a single mesh with separate tints on its carved parts.
const tints = [
  [0.12, 0.92, 0.89],
  [1, 0.36, 0.64],
  [0.52, 0.72, 1],
  [0.26, 0.92, 0.58],
  [0.76, 0.49, 1],
  [1, 0.61, 0.47],
]
const gold = [1, 0.63, 0.18]
const pearl = [0.96, 0.94, 0.83]
const tau = 2 * Math.PI

function turned(profile, sides = 32) {
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    sides,
  )
}

function bead(radius, x, y, z) {
  return new THREE.SphereGeometry(radius, 16, 10).translate(x, y, z)
}

function band(radius, wire, y) {
  return new THREE.TorusGeometry(radius, wire, 7, 36).rotateX(Math.PI / 2).translate(0, y, 0)
}

function wire(points, radius) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)))
  return new THREE.TubeGeometry(curve, 18, radius, 6, false)
}

function acorn(add) {
  add(
    turned([
      [0, -1],
      [0.13, -0.85],
      [0.43, -0.64],
      [0.58, -0.33],
      [0.61, 0.26],
      [0, 0.35],
    ]),
  )
  const cap = turned(
    [
      [0, 0.19],
      [0.66, 0.2],
      [0.65, 0.38],
      [0.53, 0.58],
      [0.27, 0.73],
      [0, 0.74],
    ],
    48,
  )
  const pos = cap.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const u = cap.attributes.uv.getX(i)
    const r = 1 + 0.065 * Math.sin(12 * tau * u)
    pos.setXYZ(i, pos.getX(i) * r, pos.getY(i), pos.getZ(i) * r)
  }
  cap.computeVertexNormals()
  add(cap, gold)
  add(band(0.638, 0.048, 0.21), pearl)
  add(
    wire(
      [
        [0, 0.64, 0],
        [-0.02, 0.87, 0],
        [0.14, 1.05, 0],
      ],
      0.08,
    ),
    gold,
  )
}

function crystal(add) {
  const facet = () => {
    const jewel = turned(
      [
        [0, -1],
        [0.48, -0.36],
        [0.44, 0.4],
        [0, 1],
      ],
      6,
    ).toNonIndexed()
    jewel.computeVertexNormals()
    return jewel
  }
  add(facet())
  for (const side of [-1, 1]) {
    add(
      facet()
        .scale(0.52, 0.56, 0.52)
        .rotateZ(-side * 0.56)
        .translate(side * 0.48, -0.18, 0.08),
      [0.93, 0.48, 0.85],
    )
  }
  add(band(0.54, 0.034, -0.2).rotateZ(0.28), gold)
}

function moon(add) {
  const shape = new THREE.Shape()
  shape.moveTo(0.48, 0.88)
  shape.bezierCurveTo(-1.39, 1.16, -1.39, -1.16, 0.48, -0.88)
  shape.bezierCurveTo(-0.51, -0.58, -0.51, 0.58, 0.48, 0.88)
  add(
    new THREE.ExtrudeGeometry(shape, {
      depth: 0.13,
      bevelSize: 0.044,
      bevelThickness: 0.07,
      bevelSegments: 3,
      curveSegments: 24,
    }).translate(0, 0, -0.065),
  )
  add(
    wire(
      [
        [0.38, 0.89, 0],
        [0.38, 0.53, 0],
        [0.38, 0.22, 0],
      ],
      0.021,
    ),
    gold,
  )
  add(
    turned(
      [
        [0, -0.37],
        [0.15, -0.3],
        [0.22, -0.16],
        [0.18, 0.02],
        [0, 0.38],
      ],
      10,
    ).translate(0.38, -0.1, 0),
    [0.26, 0.97, 1],
  )
  add(bead(0.065, 0.38, 0.24, 0), gold)
}

function bell(add) {
  add(
    turned([
      [0, -0.52],
      [0.8, -0.52],
      [0.6, -0.23],
      [0.54, 0.22],
      [0.45, 0.44],
      [0.26, 0.58],
      [0, 0.61],
    ]),
  )
  add(new THREE.TorusGeometry(0.17, 0.065, 10, 26).translate(0, 0.75, 0), gold)
  add(band(0.75, 0.087, -0.49), gold)
  add(band(0.41, 0.052, 0.48), gold)
  add(band(0.58, 0.024, -0.17), pearl)
  add(bead(0.21, 0, -0.63, 0), gold)
  for (let i = 0; i < 8; i++)
    add(
      new THREE.OctahedronGeometry(0.105)
        .scale(1, 1.47, 0.5)
        .translate(0, 0.09, 0.543)
        .rotateY((tau * i) / 8),
      gold,
    )
}

function flower(add) {
  for (let i = 0; i < 6; i++) {
    const angle = (i * tau) / 6
    const petal = turned(
      [
        [0, 0],
        [0.19, 0.23],
        [0.24, 0.56],
        [0.16, 0.75],
        [0, 1],
      ],
      12,
    ).scale(1, 1, 0.38)
    add(petal.rotateX(0.18).rotateZ(angle))
    add(
      petal
        .clone()
        .scale(0.68, 0.68, 0.68)
        .rotateZ(tau / 12)
        .translate(0, 0, 0.13),
      [0.98, 0.69, 0.91],
    )
  }
  add(bead(0.18, 0, 0, 0.31), gold)
  add(bead(0.092, 0, 0, 0.433), pearl)
}

function shell(add) {
  // A folded fan of ridges sharing a hinge, with a pearl in the hollow.
  for (let i = -4; i <= 4; i++) {
    const lobe = new THREE.SphereGeometry(1, 12, 10)
    const h = 0.83 - 0.007 * i * i
    lobe
      .scale(0.221, h, 0.13)
      .translate(0, h, 0)
      .rotateZ(i * 0.173)
      .translate(0, -0.81, 0.008 * i * i)
    add(lobe, i % 2 ? [0.98, 0.76, 0.6] : undefined)
  }
  add(new THREE.TorusGeometry(0.34, 0.043, 8, 32).translate(0, -0.28, 0.2), gold)
  add(bead(0.31, 0, -0.28, 0.2), [0.73, 0.94, 1])
}

const sculpt = [acorn, crystal, moon, bell, flower, shell]

function carve(index) {
  const pieces = []
  sculpt[index]((geometry, tint = tints[index]) => {
    const part = geometry.index ? geometry.toNonIndexed() : geometry
    part.deleteAttribute('uv')
    const colors = new Float32Array(part.attributes.position.count * 3)
    for (let j = 0; j < colors.length; j += 3) colors.set(tint, j)
    part.setAttribute('tint', new THREE.BufferAttribute(colors, 3))
    pieces.push(part)
  })
  const shape = mergeGeometries(pieces)
  shape.center()
  const size = shape.boundingBox.getSize(new THREE.Vector3())
  const scale = 0.43 / size.y
  return shape.scale(scale, scale, scale)
}

const enamel = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: `
    attribute vec3 tint;
    varying vec3 shade, normalV, eye;
    void main() {
      shade=tint;
      normalV=normalMatrix*normal;
      vec4 p=modelViewMatrix*vec4(position,1.);
      eye=-p.xyz;
      gl_Position=projectionMatrix*p;
    }`,
  fragmentShader: `
    varying vec3 shade, normalV, eye;
    void main() {
      vec3 n=normalize(normalV)*(gl_FrontFacing?1.:-1.);
      vec3 v=normalize(eye);
      float sky=dot(n,normalize(vec3(-.4,.8,.35)));
      float rim=pow(1.-clamp(dot(v,n),0.,1.),2.);
      float sheen=pow(max(0.,dot(n,normalize(v+vec3(-.42,.63,.46)))),33.);
      vec3 c=shade*(.69+.33*sky)+vec3(.47,.68,.87)*rim*.54;
      c+=vec3(.87,.86,.72)*sheen;
      gl_FragColor=vec4(c,1.);
    }`,
})

function aura(tint) {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Vector3(...tint) }, pulse: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
      varying vec2 offset;
      void main(){
        offset=position.xy;
        vec4 p=modelViewMatrix[3];
        p.xy+=offset*length(modelViewMatrix[0].xyz);
        gl_Position=projectionMatrix*p;
      }`,
      fragmentShader: `
      varying vec2 offset;
      uniform vec3 tint;
      uniform float pulse;
      void main(){
        float r2=dot(offset,offset);
        float halo=exp(-20.*r2)*(1.-smoothstep(.12,.25,r2));
        gl_FragColor=vec4(tint,halo*.36*pulse);
      }`,
    }),
  )
}

export function makeTreasure(i) {
  const object = new THREE.Group()
  object.name = treasureNames[i]
  const item = new THREE.Mesh(carve(i), enamel)
  const glow = aura(tints[i])
  object.add(item, glow)
  function update(t) {
    const phase = t * 1.6 + i * 2.1
    item.rotation.set(0.11 * Math.cos(phase), 0.38 * Math.sin(phase * 0.6), 0.095 * Math.cos(phase * 0.78))
    item.position.y = 0.024 * Math.sin(phase)
    glow.position.y = item.position.y
    glow.material.uniforms.pulse.value = 1 + 0.24 * Math.sin(phase * 1.6)
  }
  update(0)
  return { object, update }
}
