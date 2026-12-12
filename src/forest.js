import * as THREE from 'three'
import { grove, seeded } from './grove.js'
import { stream } from './stream.js'
import { createFirefly } from './firefly.js'
import { riverbed } from './riverbed.js'
import { createObjects } from './objects.js'
import { smooth, forks, gateOffset, channelHalf, creek, clear } from './journey.js'
import { unlocked } from './game.js'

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
    'arch',
    'briar',
    'mycena',
  ]
  const textures = {}
  await Promise.all(
    names.map(async (key) => {
      const art = await loader.loadAsync('/forest/' + key + '.webp')
      art.anisotropy = key === 'bed' ? 4 : 1
      textures[key] = art
    }),
  )
  textures.bed.wrapS = textures.bed.wrapT = THREE.RepeatWrapping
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

// Diffuse the bright parts of the foliage at two scales. The forest shaders
// work directly in the artwork's display space, preserving its painted shadows.
function atmosphere(view, glow, soft, globals) {
  const highlight = pass(
    `
    uniform sampler2D base;
    varying vec2 tc;
    void main() {
      vec3 c = texture2D(base,tc).rgb;
      gl_FragColor = vec4(c*smoothstep(.34,.93,max(c.r,c.g)),1.);
    }`,
    { base: { value: view.texture } },
  )

  // Spread the glow of the lantern and the maple into the surrounding mist.
  const scatter = pass(
    `
    varying vec2 tc;
    uniform sampler2D light;
    void main() {
      vec3 glow=textureLod(light,tc,1.5).rgb;
      vec3 halo=textureLod(light,tc,3.7).rgb;
      gl_FragColor=vec4(glow*.23+halo*.42,1.);
    }`,
    { light: { value: glow.texture } },
  )
  const finish = pass(
    `
    varying vec2 tc;
    uniform sampler2D base, rays;
    uniform vec3 grade;
    uniform float danger;
    void main() {
      vec3 c=texture2D(base,tc).rgb+texture2D(rays,tc).rgb;
      float lum=dot(c,vec3(.28,.61,.11));
      c=mix(vec3(lum),c,1.10)*grade;
      c+=vec3(.32,.025,.06)*danger*smoothstep(.17,.69,length(tc-.5));
      c=1.04*c/(1.+max(c-.79,0.)*.79);
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
      gl_FragColor=vec4(c+(grain-.5)*.012,1.);
    }`,
    {
      base: { value: view.texture },
      rays: { value: soft.texture },
      grade: globals.grade,
      danger: globals.danger,
    },
  )
  return { highlight, scatter, finish }
}

export async function createForest(canvas, context) {
  const textures = await loadTextures()
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: false })
  renderer.autoClear = false
  renderer.setClearColor(0x0c2728)
  const view = new THREE.WebGLRenderTarget(1, 1)
  const reflection = new THREE.WebGLRenderTarget(1, 1)
  const soft = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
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
    archLight: { value: new THREE.Vector3() },
    grade: { value: new THREE.Vector3(1, 1, 1) },
    danger: { value: 0 },
    time: { value: 0 },
    fly: { value: spirit.object.position },
    pulse: { value: 1 },
    noiseMap: { value: noiseTexture() },
  }
  grove(world, textures, globals)
  const shoals = riverbed(world, textures, globals, seeded(7243))
  const disturb = stream(world, textures, reflection, globals, shoals)
  const reaches = world.children.filter((c) => c.geometry?.boundingBox)
  const props = createObjects(world)
  const colors = [
    [0.94, 0.98, 1.06],
    [0.82, 0.92, 1.19],
    [0.89, 1, 1.08],
    [0.83, 0.82, 1.16],
    [0.97, 0.87, 1.11],
    [0.84, 0.94, 1.12],
    [1.04, 1, 1],
  ].map((c) => new THREE.Vector3(...c))
  const { highlight, scatter, finish } = atmosphere(view, bloom, soft, globals)

  function resize(w, h) {
    const scale = Math.min(devicePixelRatio, 2, Math.sqrt(2073600 / (w * h)))
    camera.aspect = w / h
    const width = Math.round(w * scale),
      height = Math.round(h * scale)
    renderer.setSize(width, height, false)
    view.setSize(width, height)
    reflection.setSize(Math.ceil(width * 0.39), Math.ceil(height * 0.39))
    reflection.scissorTest = true
    reflection.scissor.set(0, Math.floor(reflection.height * 0.25), reflection.width, reflection.height)
    bloom.setSize(Math.ceil(width * 0.25), Math.ceil(height * 0.25))
    soft.setSize(bloom.width, bloom.height)
  }
  function render({ cx, cy, d, pitch, yaw, fov, fx, fy, fz, landing }, time, bank, state) {
    const reveal = unlocked(state)
    const finalFork = forks.at(-1).d + clear
    globals.homeReveal.value = reveal ? smooth(finalFork, finalFork + 5, state.p) : 0
    const fork = forks[state.index]
    if (fork && state.branch === fork.side) {
      const gate = fork.d + gateOffset
      const distance = gate - state.p
      globals.archLight.value.set(
        creek(gate) + fork.side * channelHalf,
        -gate,
        smooth(5.4, 1, distance) * smooth(-6, -2, distance),
      )
    } else globals.archLight.value.z = 0
    globals.danger.value = state.fault
    const chapter = state.index
    const last = forks[chapter - 1]
    globals.grade.value
      .copy(colors[Math.max(0, chapter - 1)])
      .lerp(colors[chapter], last ? smooth(9, 16, state.p - last.d) : 1)
    for (const mesh of reaches) {
      const box = mesh.geometry.boundingBox
      mesh.visible = (mesh.name !== 'home' || reveal) && -box.min.z > d - 1 && -box.max.z < d + 38
    }
    camera.fov = fov
    camera.updateProjectionMatrix()
    camera.position.set(cx, cy, -d)
    camera.rotation.set(pitch, -yaw, 0, 'YXZ')
    spirit.object.position.set(fx, fy, fz)
    spirit.object.scale.setScalar((camera.aspect < 0.85 ? 1.68 : 1.34) + landing * 0.4)
    globals.time.value = time
    props.update(state, time, spirit.object.position)
    globals.pulse.value = spirit.update(time, bank)

    // Render from below the creek with pitch inverted. The water is only
    // visible on camera layer 1, so this pass sees the banks and canopy alone.
    virtual.projectionMatrix.copy(camera.projectionMatrix)
    virtual.position.set(cx, -cy, -d)
    virtual.rotation.set(-pitch, -yaw, 0, 'YXZ')
    renderer.setRenderTarget(reflection)
    renderer.clear()
    renderer.render(world, virtual)
    renderer.setRenderTarget(view)
    renderer.clear()
    renderer.render(world, camera)
    renderer.setRenderTarget(bloom)
    renderer.render(highlight, camera)
    renderer.setRenderTarget(soft)
    renderer.render(scatter, camera)
    renderer.setRenderTarget(null)
    renderer.clear()
    renderer.render(finish, camera)
    renderer.render(spirit.object, camera)
  }
  return {
    resize,
    render,
    ripple: (x, y) => disturb(camera, x, y),
    pick: (x, y) => props.pick(camera, x, y),
  }
}
