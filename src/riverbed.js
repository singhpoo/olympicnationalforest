import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { alongCreek, bridge, bridgeOffset, shore, extent, smooth, wrap } from './journey.js'

// Match water and land batches so the camera can cull entire reaches upstream.
const reachLength = 13
export const reaches = Array.from({ length: Math.ceil(extent / reachLength) }, (_, i) => ({
  from: i * reachLength,
  to: Math.min(extent, (i + 1) * reachLength),
}))
export const shoalBounds = new THREE.Vector4(-10, 0, 20, extent)

// The sky, foliage, rocks and water share the same distant canopy. Let every
// surface disappear into it before the renderer drops a reach at 38 m.
export const hazeGLSL = `
  uniform sampler2D noiseMap, vista;
  uniform float time;
  // Use whole numbers of texture repeats and waves around the creek.
  const float lap = ${extent.toFixed(1)};
  const float tau = 6.28318530718;
  float repeatRate(float rate){ return floor(rate*lap+.5)/lap; }
  float waveRate(float rate){ return tau*repeatRate(rate/tau); }
  float nearestReach(float z){ return z-lap*floor(z/lap+.5); }
  float farFade(float depth){
    return smoothstep(24.,36.,depth);
  }
  vec3 fogColor(vec3 ray, float depth){
    float clearing=ray.x+.17+ray.y*.62;
    vec3 mist=vec3(.036,.138,.187)+vec3(.087,.155,.176)*exp(-7.*clearing*clearing);
    // Only the farthest layers pick up the soft silhouettes in the valley.
    if(depth<=12.) return mist;
    vec2 uv=vec2(.54+atan(ray.x,-ray.z)*.425+.009*cameraPosition.x,
                 .35+asin(clamp(ray.y,-1.,1.))*.96+abs(cameraPosition.y)*.012);
    vec3 trees=textureLod(vista,uv,.5).rgb*vec3(.23,.48,.65);
    float canopy=.38*smoothstep(-.14,.28,ray.y)*smoothstep(12.,34.,depth);
    return mix(mist,trees,canopy);
  }
  float fogAmount(vec3 point, float depth){
    // Sample broad, slowly drifting pockets halfway along the sightline.
    vec2 midway=(cameraPosition.xz+point.xz)*.5;
    float angle=midway.y*tau/lap;
    vec2 valley=vec2(midway.x*.00045,0.)+.019*vec2(cos(angle)-1.,sin(angle));
    float drift=texture2D(noiseMap,valley+time*vec2(.000024,.000009)).r;
    float low=1.-smoothstep(.15,4.,point.y);
    float density=.0025+.00065*low*(.65+.7*drift);
    float path=max(0.,depth-1.15);
    return mix(1.-exp(-density*path*path),1.,farFade(depth));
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
      const relief = alongCreek(
        d,
        (s) =>
          0.062 * Math.sin(7 * s + 2 * x) +
          0.043 * Math.cos(s * 4.3 + x * 8.55) +
          0.018 * Math.cos(s * 24 + x * 9),
      )
      let h = 0.36 * Math.atan(1.5 * offset) + 0.11 * offset + relief - 0.06
      // Raise a short landing on either bank, level with the last planks.
      const across =
        side * ((x - bridge.x) * Math.cos(bridge.angle) + (d - bridge.d) * Math.sin(bridge.angle))
      const path =
        smooth(1.38, 0.45, Math.abs(bridgeOffset(x, d))) *
        smooth(bridge.length / 2 - 0.95, bridge.length / 2 + 0.18, across)
      h += path * Math.max(0, bridge.deck + relief * 0.3 - h)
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

// Build banks and half-submerged stones in the same coordinates as the current.
// Store the shape of the shoals once, so the shader can wrap the ripples
// around them without iterating over every individual stone on every frame.
export function riverbed(scene, textures, globals, random) {
  const terrain = reaches.map(({ from, to }) => [slope(-1, from, to), slope(1, from, to)])
  for (let i = 0; i < terrain.length; i++) {
    joinSlopes(terrain.at(i - 1)[0], terrain[i][0])
    joinSlopes(terrain.at(i - 1)[1], terrain[i][1])
  }
  const batch = (d) => terrain[Math.floor(d / reachLength)]
  const density = Math.min(16, Math.floor(4096 / shoalBounds.w))
  const width = density * shoalBounds.z
  const height = Math.ceil(density * shoalBounds.w)
  const shoreMap = new Uint8Array(width * height)
  function shoal(x, d, rx, rz) {
    const cx = (x - shoalBounds.x) * density - 0.5
    const cy = (d - shoalBounds.y) * density - 0.5
    const sx = rx * density
    const sy = rz * density
    for (let j = Math.floor(cy - sy * 2.2); j < cy + sy * 2.2; j++) {
      for (let i = Math.max(0, Math.floor(cx - sx * 2.2)); i < Math.min(width, cx + sx * 2.2); i++) {
        const radius = Math.hypot((i - cx) / sx, (j - cy) / sy)
        const index = wrap(j, height) * width + i
        shoreMap[index] = Math.max(shoreMap[index], Math.max(0, 255 - radius * 118))
      }
    }
  }
  // Only the upper caps break the water. Reuse their topology along the creek.
  const pebble = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, 1.7)
  const boulder = new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, 1.7)
  function rock(x, d, r) {
    const geo = new THREE.BufferGeometry().copy(r < 0.26 ? pebble : boulder)
    const pos = geo.attributes.position
    const dz = r * (0.48 + 0.42 * random())
    const h = r * (0.34 + 0.29 * random())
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
  for (let d = 3.6; d < extent - 1; d += 1.8 + random() * 2.9) {
    const side = random() < 0.5 ? -1 : 1
    const offset = 0.64 + random() * 0.57
    const r = 0.24 + random() * 0.27
    const x = shore(d, side) - side * offset
    rock(x, d, r)
    rock(x - side * r, d + 0.14, r * 0.48)
    rock(x + side * r, d - 0.34, r * 0.36)
  }
  const material = new THREE.ShaderMaterial({
    uniforms: { ...globals, bed: { value: textures.bed } },
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 point,normalW;
      void main(){
        point=(modelMatrix*vec4(position,1.)).xyz;
        normalW=normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader: `
      varying vec3 point,normalW;
      uniform sampler2D bed;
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
        // Sample the top and sides independently so detail doesn't smear
        // down steep rock faces. The z scale repeats at the loop seam.
        vec3 weight = N*N;
        vec3 p = point*vec3(.62,.62,repeatRate(.62));
        vec3 tex = texture2D(bed,p.yz).rgb*weight.x
                 + texture2D(bed,p.xz).rgb*weight.y
                 + texture2D(bed,p.xy).rgb*weight.z;
        vec2 uv = point.xz+vec2(.35,.72)*point.y;
        vec3 grit = texture2D(noiseMap,uv*vec2(.57,repeatRate(.57))).rgb;
        float clump = texture2D(noiseMap,uv*vec2(.056,repeatRate(.056))).g;
        vec3 n = normalize(N + .32*(grit-.5));
        float moon = max(0.,dot(n,vec3(-.56,.71,-.43)));
        float rim = pow(1.-clamp(dot(-ray,n),0.,1.),3.);
        float wet = pow(max(reflect(ray,n).y,0.),5.);
        vec3 slate = vec3(.012,.026,.051)+tex*vec3(.15,.26,.42);
        slate += vec3(.065,.17,.24)*(wet*.68+rim*.42)*(.24+grit.r);
        float cover = n.y + .39*(clump-.5) + .18*(grit.r-.5);
        float moss = smoothstep(.57,.79,cover)*smoothstep(.015,.08,point.y);
        vec3 green = vec3(.019,.053,.042)+vec3(.084,.18,.106)*(moon+.43*rim);
        green *= .42 + .52*grit.g + 1.24*tex.g;
        vec3 c = mix(slate,green,moss);
        c *= .48+.52*smoothstep(.0,.064,point.y);
        vec3 lamp=fly-point;
        c+=pulse*vec3(.11,.069,.02)/(.36+2.*dot(lamp,lamp));
        gl_FragColor=vec4(mix(c,fogColor(ray,depth),fogAmount(point,depth)),1.);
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
  map.wrapT = THREE.RepeatWrapping
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}
