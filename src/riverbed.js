import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { shore, creek } from './journey.js'

// Also used by the water. The same air lies between the eye and the base of
// each tree, its reflection, and the rocks, even at a long grazing angle.
export const hazeGLSL = `
  vec3 fogColor(vec3 ray){
    float sun=ray.x+.17+ray.y*.62;
    return vec3(.054,.292,.32)+vec3(.38,.296,.14)*exp(-14.*sun*sun);
  }
  float fogAmount(float depth){
    return 1. - exp(-.0036*depth*depth);
  }`

function slope(side) {
  const surface = new THREE.PlaneGeometry(1, 1, 28, 600)
  const { uv, position } = surface.attributes
  for (let i = 0; i < position.count; i++) {
    const d = uv.getY(i) * 60 - 2
    const s = uv.getX(i)
    const bank = shore(d, side)
    const offset = 1.2 * s + 12 * s * s - 0.35
    const x = bank + side * offset
    const relief =
      0.062 * Math.sin(7 * d + 2 * x) +
      0.043 * Math.cos(d * 4.3 + x * 8.55) +
      0.018 * Math.cos(d * 24 + x * 9)
    position.setXYZ(i, x, 0.36 * Math.atan(1.5 * offset) + 0.11 * offset + relief - 0.06, -d)
  }
  surface.computeVertexNormals()
  return surface
}

// Build banks and half-submerged stones in the same coordinates as the current.
// Store the shape of the shoals once, so the shader can wrap the ripples
// around them without iterating over every individual stone on every frame.
export function riverbed(scene, textures, globals, random) {
  const terrain = [slope(-1), slope(1)]
  const shoreMap = new Uint8Array(512 * 2048)
  function shoal(x, d, rx, rz) {
    const cx = (x + 8) * 32,
      cy = (d + 2) * 32
    for (let j = Math.max(0, Math.floor(cy - rz * 75)); j < Math.min(2048, cy + rz * 75); j++) {
      for (let i = Math.max(0, Math.floor(cx - rx * 75)); i < Math.min(512, cx + rx * 75); i++) {
        const radius = Math.hypot((i - cx) / (32 * rx), (j - cy) / (32 * rz))
        const index = j * 512 + i
        shoreMap[index] = Math.max(shoreMap[index], Math.max(0, 255 - radius * 118))
      }
    }
  }
  function rock(x, d, r) {
    const geo = new THREE.SphereGeometry(1, 16, 10)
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
    terrain.push(geo)
    shoal(x, d, r, dz)
  }
  for (const s of [-1, 1]) {
    for (let d = 1; d < 45; d += 0.28 + random() * 0.52) {
      const r = 0.065 + 0.32 * random() ** 2
      rock(shore(d, s) - s * (random() ** 2 * 0.72), d, r)
    }
  }
  for (const [d, side, offset, r] of [
    [3.6, 1, 1.13, 0.42],
    [5.3, -1, 0.94, 0.24],
    [8.8, 1, 1.5, 0.4],
    [12, -1, 0.76, 0.26],
    [16.8, 1, 0.58, 0.27],
    [18, -1, 1.35, 0.42],
    [22, -1, 0.7, 0.26],
    [24.9, 1, 1.15, 0.26],
    [28.3, -1, 0.86, 0.32],
    [30.3, 1, 0.94, 0.43],
    [34, -1, 1.24, 0.54],
    [37.5, 1, 1.09, 0.35],
  ]) {
    const x = shore(d, side) - side * offset
    rock(x, d, r)
    rock(x - side * r, d + 0.14, r * 0.48)
    rock(x + side * r, d - 0.34, r * 0.36)
  }
  // Fill the base of the final island.
  rock(creek(42) + 1, 42, 1.65)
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
        float sun=max(0.,dot(N,vec3(-.65,.62,-.43)));
        float moss=smoothstep(.53,.78,N.y+tex.g*.37+grit*.11-.19*cos(point.x*8.));
        vec3 c=vec3(.009,.023,.027)+tex*.19;
        vec3 sky=reflect(ray,N);
        float wet=pow(max(sky.y,0.),4.)*(.22+tex.g)*(.21+.79*grit);
        c+=vec3(.28,.61,.69)*wet;
        vec3 green=vec3(.024,.082,.044)+vec3(.245,.24,.055)*sun*sun;
        green*=.23+.61*grit+tex.g*1.38;
        c=mix(c,green,moss);
        c*=.55+.45*smoothstep(.0,.055,point.y);
        vec3 lamp=fly-point;
        c+=pulse*vec3(.11,.069,.02)/(.36+2.*dot(lamp,lamp));
        gl_FragColor=vec4(mix(c,fogColor(ray),min(.98,fogAmount(depth))),1.);
      }`,
  })
  const mesh = new THREE.Mesh(mergeGeometries(terrain), material)
  mesh.renderOrder = -101
  scene.add(mesh)
  for (const geo of terrain) geo.dispose()
  const map = new THREE.DataTexture(shoreMap, 512, 2048, THREE.RedFormat)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}
