import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Work in millimetres, with the light organ at the origin. Baking the rim light
// into the shell keeps its silhouette readable even in the darkest part of the creek.
function shell() {
  const parts = []
  const shade = new THREE.Color(0x1c140f)
  const amber = new THREE.Color(0xda8735)
  const ellipsoid = (x, y, z, rx, ry, rz, angle = 0) => {
    const part = new THREE.SphereGeometry(1, 20, 14)
    const normals = part.attributes.normal
    const rgb = []
    for (let i = 0; i < normals.count; i++) {
      const edge = (1 - Math.abs(normals.getZ(i))) ** 3
      const bounce = Math.max(0, -normals.getY(i)) ** 5
      shade
        .clone()
        .lerp(amber, 0.55 * edge + 0.4 * bounce)
        .toArray(rgb, i * 3)
    }
    part.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
    parts.push(part.scale(rx, ry, rz).rotateZ(angle).translate(x, y, z))
  }
  ellipsoid(0, 15, 0, 9, 12, 7) // upper abdomen
  ellipsoid(0, 29, 0, 11, 11, 8)
  ellipsoid(0, 42, 0, 7, 7, 6)
  for (const side of [-1, 1]) {
    ellipsoid(side * 6, 43, 3, 3, 4, 3)
    ellipsoid(side * 16, 17, 6, 5, 17, 3.5, side * 0.76) // open elytra
    const antenna = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(side * 3, 46, 0),
      new THREE.Vector3(side * 7, 58, 4),
      new THREE.Vector3(side * 16, 59, 2),
    )
    const tube = new THREE.TubeGeometry(antenna, 8, 0.85, 5, false)
    const colors = new Float32Array(tube.attributes.position.count * 3).fill(0.045)
    tube.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    parts.push(tube)
  }
  return new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ vertexColors: true }))
}

// A curved, tapered membrane. UVs follow the leading edge and branching veins.
function wing() {
  const geometry = new THREE.PlaneGeometry(1, 1, 32, 6)
  const { position, uv } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i)
    const v = uv.getY(i) - 0.5
    const width = 23 * Math.sqrt(Math.sin(Math.PI * u)) * (0.45 + u)
    position.setXYZ(i, 62 * u, 14 * u * u + width * v, 9 * u * (1 - u) - width * v * v)
  }
  return new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      forceSinglePass: true,
      transparent: true,
      depthWrite: false,
      vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
      fragmentShader: `
      varying vec2 vUv;
      void main() {
        float edge = abs(vUv.y - 0.5) * 2.;
        float vein = abs(vUv.y - 0.58 + 0.21 * vUv.x * vUv.x);
        float alpha = 0.23 + 0.38 * pow(edge, 3.) + 0.25 * exp(-12. * vein);
        vec3 tint = mix(vec3(1., 0.55, 0.14), vec3(1., 0.97, 0.8), vUv.x);
        gl_FragColor = vec4(tint, alpha);
        #include <colorspace_fragment>
      }
    `,
    }),
  )
}

function halo(pulse) {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(700, 700),
    new THREE.ShaderMaterial({
      uniforms: { pulse },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
      varying vec2 offset;
      void main() {
        offset = position.xy;
        vec4 center = modelViewMatrix[3];
        center.xy += offset * length(modelViewMatrix[0].xyz);
        gl_Position = projectionMatrix * center;
      }
    `,
      fragmentShader: `
      varying vec2 offset;
      uniform float pulse;
      void main() {
        float r2 = dot(offset, offset) / pulse;
        vec3 light = vec3(1., .86, .48) * exp(-r2 / 340.)
                   + vec3(.61, .39, .09) * exp(-r2 / 2300.)
                   + vec3(.22, .12, .025) * exp(-r2 / 11700.)
                   + vec3(.06, .032, .008) * exp(-r2 / 49000.);
        light *= pulse * (1. - smoothstep(62500., 122500., r2));
        gl_FragColor = sRGBTransferEOTF(vec4(light, 1.));
        #include <colorspace_fragment>
      }
    `,
    }),
  )
}

export function createFirefly() {
  const object = new THREE.Group()
  const body = new THREE.Group()
  body.scale.setScalar(0.001)
  object.add(body)
  const pulse = { value: 1 }
  const light = new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xfffbd9 }),
  )
  light.scale.set(10, 15, 9)
  const right = wing()
  const left = right.clone()
  right.position.set(7, 28, 3)
  left.position.set(-7, 28, 3)
  left.scale.x = -1
  const glow = halo(pulse)
  left.renderOrder = right.renderOrder = 1
  body.add(shell(), light, glow, left, right)

  function update(t, bank = 0, boost = 0) {
    const phase = 61 * t + 0.85 * Math.sin(t * 3.1)
    const stroke = 0.87 * Math.sin(phase)
    const sweep = 0.14 + 0.24 * Math.cos(phase)
    right.rotation.set(0, stroke, sweep, 'ZXY')
    left.rotation.set(0, -stroke, -sweep, 'ZXY')
    body.rotation.set(
      -0.49 + 0.12 * Math.sin(t * 2.7),
      bank * 0.32,
      -0.18 - bank * 0.94 + 0.19 * Math.sin(t * 1.9),
      'ZXY',
    )
    pulse.value = 1 + 0.16 * Math.sin(t * 3.6 + 0.72 * Math.sin(t * 1.7)) + 0.04 * Math.sin(t * 7.2)
    pulse.value += boost
    light.material.color.g = 0.93 + (pulse.value - 1) * 0.3
    light.material.color.b = 0.64 + (pulse.value - 1) * 0.85
    return pulse.value
  }
  update(0)
  return { object, update }
}
