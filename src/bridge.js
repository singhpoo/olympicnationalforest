import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bridge } from './journey.js'
import { seeded } from './grove.js'
import { hazeGLSL } from './riverbed.js'

// The cut coordinates stay attached to each timber. Follow its grain around
// the eased edges, even where the decking runs across the supporting beams.
const vertexShader = `
  attribute vec3 span;
  attribute vec4 cut;
  varying vec3 world, n, local;
  varying vec4 timber;
  void main() {
    local = span;
    timber = cut;
    n = normal;
    world = (modelMatrix * vec4(position,1.)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
  }`

const fragmentShader = `
  ${hazeGLSL}
  uniform vec3 fly;
  uniform float pulse, halfLength, curb;
  varying vec3 world, n, local;
  varying vec4 timber;

  // Coordinates in metres, with X along the saw cut. Bend the annual rings
  // and fine fibres around occasional knots. Mipmaps soften distant grain.
  vec3 cedar() {
    float seed = timber.w;
    vec2 p = timber.xz;
    vec2 offset = vec2(seed, seed*.47);
    vec3 grain = texture2D(noiseMap, p*vec2(.016,.19)+offset).rgb-.5;
    vec2 eye = vec2((mod(p.x+seed*3.,2.7)-1.35)*.61,p.y+.13*(seed-.5));
    float knot = length(eye);
    float bend = .026*exp(-520.*knot*knot);
    p.y += .013*grain.x + bend*(2.*smoothstep(-.01,.01,eye.y)-1.);
    float radius = length(vec2(p.y+.17*seed-.085,timber.y+.058));
    float phase = radius*790.+grain.y*2.2+bend*310.;
    float rings = (.5+.5*sin(phase))*(1.-smoothstep(.7,3.,fwidth(phase)));
    vec2 fibre = texture2D(noiseMap,p*vec2(.043,1.35)+offset).rg-.5;
    float value = .93 + .19*grain.y + .23*grain.z + .42*fibre.x + .15*fibre.y - .19*rings;
    value *= .53+.47*smoothstep(.007,.024,knot);
    vec3 wood = mix(vec3(.265,.177,.112),vec3(.362,.29,.215),seed);
    return wood * value;
  }

  void main() {
    if(world.y<0.) discard;
    vec3 ray = world-cameraPosition;
    float depth = length(ray);
    ray /= depth;
    vec3 normalW = normalize(n);
    vec3 light = normalize(vec3(-.39,.86,.31));
    float moon = max(0.,dot(normalW,light));
    vec2 uv = local.xz + vec2(.34,.83)*local.y;
    float dapple = texture2D(noiseMap,uv*.006 + vec2(.00045*time,0.)).r;
    float sky = .80+.58*smoothstep(.26,.81,dapple);
    float top = max(0.,normalW.y);
    float end = smoothstep(halfLength-2.1,halfLength,abs(local.x));
    float edge = abs(local.z)-curb;
    float damp = smoothstep(-.21,0.,edge);
    float shadow = 1.-.44*exp(-90.*edge*edge)*(1.-smoothstep(.0,.065,local.y));
    shadow *= .62+.38*smoothstep(-.49,-.016,local.y);
    shadow *= 1.-.34*end;
    vec3 wood = cedar();
    // Fine lichen toward the banks and a darker green fringe in the wet
    // recesses along the two low kerbs. Keep the foot-worn centre clear.
    float patches = texture2D(noiseMap,uv*.035).r*.53+texture2D(noiseMap,uv*.18).g*.47;
    float moss = smoothstep(.77,1.02,patches+.47*end+.18*damp);
    wood = mix(wood,vec3(.064,.161,.066)*(.64+patches),moss);
    vec3 color = wood*vec3(.52,.6,.73) + vec3(.009,.018,.03);
    color += (wood*vec3(.43,.56,.67)+vec3(.026,.049,.072))*moon*sky;
    // Cool light bounces off the stream onto the damp beams.
    color += vec3(.021,.076,.088) * (.3+patches) * smoothstep(.07,.36,-local.y);
    // The blackened washers catch a little silver along their rims.
    float glint = max(0.,dot(reflect(ray,normalW),light));
    if(timber.w<0.) {
      color = vec3(.049,.064,.076)+vec3(.18,.21,.24)*moon*moon;
      color += vec3(.31,.36,.39)*pow(glint,18.);
    } else {
      color += vec3(.044,.076,.099)*pow(glint,7.)*top*(1.-moss);
    }
    vec3 lamp = fly-world;
    float bounce = max(0.,dot(normalW,normalize(lamp)));
    color += pulse*vec3(.22,.126,.036)*(.24+.76*bounce)/(.47+1.95*dot(lamp,lamp));
    color *= shadow;
    gl_FragColor = vec4(mix(color,fogColor(ray,depth),fogAmount(world,depth)),1.);
  }`

export function footbridge(scene, globals) {
  const { length, width, angle, deck, x, d } = bridge
  const rand = seeded(8472)
  const parts = []
  const half = length / 2
  const curb = width / 2 - 0.089
  const thickness = 0.078
  const plankCount = Math.round(length / 0.16)
  const spacing = length / plankCount

  function place(geometry, px, py, pz, seed, across = false) {
    const pos = geometry.attributes.position
    const cut = new THREE.BufferAttribute(new Float32Array(pos.count * 4), 4)
    for (let i = 0; i < pos.count; i++) {
      const a = pos.getX(i)
      const b = pos.getZ(i)
      cut.setXYZW(i, across ? b : a, pos.getY(i), across ? a : b, seed)
    }
    geometry.setAttribute('cut', cut)
    geometry.deleteAttribute('uv')
    parts.push(geometry.translate(px, py, pz))
  }

  function timber(px, py, pz, w, h, depth, across = false) {
    place(new RoundedBoxGeometry(w, h, depth, 1, 0.006), px, py, pz, rand(), across)
  }
  function fastener(px, py, pz, radius, sides) {
    const head = new THREE.CylinderGeometry(radius * 0.88, radius, radius * 0.39, sides)
    place(head.toNonIndexed(), px, py, pz, -1)
    head.dispose()
  }

  // Closely spaced transverse planks with uneven ends and recessed nail heads.
  for (let i = 0; i < plankCount; i++) {
    const px = (i + 0.5) * spacing - half
    const py = (rand() - 0.5) * 0.004
    const plank = spacing - 0.005 - rand() * 0.004
    timber(px, py - thickness / 2, 0, plank, thickness, width + rand() * 0.011, true)
    for (const side of [-1, 1]) fastener(px + (rand() - 0.5) * 0.022, py, side * 0.422, 0.01, 8)
  }
  for (const pz of [-0.46, 0, 0.46]) {
    timber(0, -thickness - 0.154, pz, length - 0.12, 0.312, 0.173)
  }
  for (const side of [-1, 1]) {
    // Stacked bank sills carry the stringers, leaving the channel open.
    for (let row = 0; row < 3; row++) {
      timber(side * (half - 0.59), -thickness - 0.39 - 0.16 * row, 0, 0.72, 0.16, width + 0.24, true)
    }
    // Butt joints land on the same low spacers that hold the guards off
    // the walking surface. Each spacer has a washer and a hexagonal bolt.
    const pz = side * curb
    const bay = (length - 0.3) / 12
    for (let i = -6; i <= 6; i++) {
      const px = bay * i
      timber(px, 0.031, pz, 0.193, 0.066, 0.107)
      fastener(px, 0.173, pz, 0.022, 12)
      fastener(px, 0.179, pz, 0.013, 6)
    }
    for (const i of [-4, 0, 4]) timber(i * bay, 0.119, pz, 4 * bay - 0.006, 0.11, 0.119)
  }

  const geometry = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  geometry.setAttribute('span', geometry.attributes.position.clone())
  geometry.rotateY(angle).translate(x, deck, -d)
  geometry.computeBoundingBox()
  const material = new THREE.ShaderMaterial({
    uniforms: { ...globals, halfLength: { value: half }, curb: { value: curb } },
    vertexShader,
    fragmentShader,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Cedar footbridge'
  scene.add(mesh)
  return mesh
}
