import * as THREE from 'three'
import { grove } from './grove.js'
import { stream } from './stream.js'
import { createFirefly } from './firefly.js'
import { roots } from './roots.js'
import { seeded } from './lighting.js'
import { bend } from './terrain.js'
import { home, start } from './maze.js'

const { sin, cos, exp } = Math
const { lerp, smoothstep } = THREE.MathUtils

async function loadTextures() {
  const loader = new THREE.TextureLoader()
  const names = [
    'vista',
    'maple',
    'elder',
    'spruce',
    'sword',
    'bank',
    'bough',
    'islet',
    'bed',
    'mycena',
    'moss',
  ]
  const textures = {}
  await Promise.all(
    names.map(async (key) => {
      const art = await loader.loadAsync('/forest/' + key + '.webp')
      art.anisotropy = key === 'bed' || key === 'moss' ? 4 : 1
      textures[key] = art
    }),
  )
  textures.bed.wrapS = textures.bed.wrapT = THREE.RepeatWrapping
  textures.moss.wrapS = textures.moss.wrapT = THREE.MirroredRepeatWrapping
  return textures
}

function noiseTexture() {
  const rng = seeded(504)
  const data = new Uint8Array(256 * 256 * 4)
  for (let i = 0; i < data.length; i++) data[i] = rng() * 256
  const map = new THREE.DataTexture(data, 256, 256)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipMapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

const quadVertex = `
  varying vec2 tc;
  void main() {
    tc=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }`

function pass(fragmentShader, uniforms) {
  const plane = new THREE.PlaneGeometry(2, 2)
  const mesh = new THREE.Mesh(
    plane,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: quadVertex,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    }),
  )
  mesh.frustumCulled = false
  return mesh
}

// Diffuse soft, blue-green highlights through the low night mist.
function atmosphere(view, glow) {
  const high = pass(
    `
    varying vec2 tc;
    uniform sampler2D base;
    void main(){
      vec3 c=texture2D(base,tc).rgb;
      gl_FragColor=vec4(c*smoothstep(.24,.86,max(max(c.r,c.g),c.b)),1.);
    }
  `,
    { base: { value: view.texture } },
  )
  const finish = pass(
    `
    varying vec2 tc;
    uniform sampler2D base,light;
    void main(){
      vec3 c=texture2D(base,tc).rgb;
      vec3 halo=textureLod(light,tc,1.5).rgb;
      vec3 haze=textureLod(light,tc,4.).rgb;
      c+=.17*halo+.44*haze;
      c=mix(vec3(dot(c,vec3(.23,.58,.19))),c,1.09);
      c=c/(1.+max(c-.79,0.)*.79);
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
      gl_FragColor=vec4(c+(grain-.5)*.008,1.);
    }
  `,
    { base: { value: view.texture }, light: { value: glow.texture } },
  )
  return { high, finish }
}

export async function createForest(canvas, context) {
  const textures = await loadTextures()
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: false })
  renderer.autoClear = false
  renderer.setClearColor(0x0c2335)
  const view = new THREE.WebGLRenderTarget(1, 1)
  const reflection = new THREE.WebGLRenderTarget(1, 1)
  const bloom = new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipMapLinearFilter,
  })
  const camera = new THREE.PerspectiveCamera(55, 1, 0.04, 44)
  camera.layers.enable(1)
  const virtual = new THREE.PerspectiveCamera()
  const world = new THREE.Scene()
  const spirit = createFirefly()
  const globals = {
    homeReveal: { value: 0 },
    time: { value: 0 },
    fly: { value: spirit.object.position },
    pulse: { value: 1 },
    noiseMap: { value: noiseTexture() },
  }
  // A cool, distant canopy stays behind every opening between the trunks.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(41, 36, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { woods: { value: textures.vista } },
      vertexShader: `varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
      }`,
      fragmentShader: `uniform sampler2D woods;
      varying vec3 ray;
      void main(){
        vec3 dir=normalize(ray);
        vec2 st=vec2(.52+.46*atan(dir.x,-dir.z),.33+asin(dir.y)*.86);
        vec3 trees=texture2D(woods,st).rgb;
        float grey=dot(trees,vec3(.28,.56,.16));
        vec3 veil=vec3(.046,.14,.205);
        gl_FragColor=vec4(mix(veil,grey*vec3(.19,.53,.72),smoothstep(-.05,.34,dir.y)),1.);
      }`,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = -100
  world.add(sky)
  roots(world, textures, globals)
  grove(world, textures, globals)
  const disturb = stream(world, textures, globals, reflection)
  const elder = world.getObjectByName('home')
  const { high, finish } = atmosphere(view, bloom)
  const target = bend(home.x, -1.72)
  let followed = bend(start.x, start.z),
    bank = 0,
    heading = 0
  let previous
  function resize(w, h) {
    const scale = Math.min(devicePixelRatio, 2, Math.sqrt(2073600 / (w * h)))
    camera.aspect = w / h
    const width = Math.round(w * scale),
      height = Math.round(h * scale)
    renderer.setSize(width, height, false)
    view.setSize(width, height)
    reflection.setSize(Math.ceil(width * 0.39), Math.ceil(height * 0.39))
    bloom.setSize(Math.ceil(width * 0.33), Math.ceil(height * 0.33))
  }

  function render(s, dt, still) {
    const player = bend(s.x, s.z)
    const t = s.time
    const landing = smoothstep(s.landing, 0, 3.5)
    const intro = 1 - smoothstep(s.elapsed, 0, still ? 0.01 : 1.55)
    const narrow = 1 - smoothstep(camera.aspect, 0.43, 1.38)
    const reveal = s.reveal
    const above = (1 - intro) * (1 - reveal)
    const follow = still ? 1 : 1 - exp(-dt * 5.3)
    if (s !== previous || intro === 1) {
      followed = player
      previous = s
      bank = heading = 0
    }
    // Keep the axes screen-aligned when reversing. The camera eases behind
    // the player without imposing any movement on the firefly itself.
    followed.x += follow * (player.x - followed.x)
    followed.z += follow * (player.z - followed.z)
    const rise = 1.04 + 0.066 * sin(2.37 * t) + 0.05 * cos(1.49 * t)
    const landingX = target.x + 0.1 * sin(t)
    const reach = lerp(3.82 + (2.15 + 0.75 * narrow) * reveal, 9.5 + 2.6 * narrow, above)
    const elevation = lerp(0.46 - 0.06 * reveal, 0.79 + 0.14 * narrow, above)
    const tilt = lerp(0.33 - 0.213 * reveal, 0.752 + 0.14 * narrow, above)
    // Keep the firefly in frame even on the outside of the last bend in portrait.
    const homeBlend = reveal * (0.71 - 0.29 * narrow * (1 - landing))
    const cx = lerp(followed.x, target.x - 0.55 * (1 - narrow), homeBlend)
    camera.position.set(cx, 0.92 + reach * sin(elevation), followed.z + reach * cos(elevation))
    camera.rotation.set(-tilt, 0, 0, 'YXZ')
    camera.fov = 51 + 13 * narrow
    camera.updateProjectionMatrix()
    const fx = lerp(player.x + 0.033 * sin(1.51 * t), landingX, landing)
    const fz = lerp(player.z + 0.018 * cos(t * 1.98), target.z + 1.15, landing)
    const fy = lerp(rise, 2.14 + 0.055 * sin(t * 1.44), landing)
    spirit.object.position.set(fx, fy, fz)
    spirit.object.scale.setScalar((1.4 + above * 1.63 + landing * 1.14) * (1 + narrow * 0.51))
    bank = lerp(bank, s.vx / 3.1, 1 - exp(-dt * 12))
    if (s.vx || s.vz) {
      const angle = Math.atan2(-s.vx, -s.vz)
      const diff = angle - heading
      heading += Math.atan2(Math.sin(diff), Math.cos(diff)) * (still ? 1 : 1 - exp(-dt * 18))
    }
    const facing = Math.atan2(sin(heading), cos(heading))
    spirit.object.rotation.set(-tilt, 0, facing * (1 - landing), 'XYZ')
    globals.time.value = t
    globals.homeReveal.value = reveal
    elder.visible = reveal > 0
    globals.pulse.value = spirit.update(t, bank * 0.26)
    // Render from below the creek with pitch inverted. The water is only
    // visible on camera layer 1, so this pass sees the banks and canopy alone.
    virtual.projectionMatrix.copy(camera.projectionMatrix)
    virtual.position.copy(camera.position)
    virtual.position.y *= -1
    virtual.rotation.set(tilt, 0, 0, 'YXZ')
    renderer.setRenderTarget(reflection)
    renderer.clear()
    renderer.render(world, virtual)
    renderer.setRenderTarget(view)
    renderer.clear()
    renderer.render(world, camera)
    renderer.setRenderTarget(bloom)
    renderer.render(high, camera)
    renderer.setRenderTarget(null)
    renderer.clear()
    renderer.render(finish, camera)
    renderer.render(spirit.object, camera)
  }
  return { resize, render, ripple: (x, y) => disturb(camera, x, y) }
}
