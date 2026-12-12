import * as THREE from 'three'
import { grove, seeded } from './grove.js'
import { stream } from './stream.js'
import { createFirefly } from './firefly.js'
import { riverbed } from './riverbed.js'

async function loadTextures() {
  const loader = new THREE.TextureLoader()
  const names = ['vista', 'maple', 'elder', 'spruce', 'sword', 'bank', 'bough', 'islet', 'bed']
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

  // The shafts are low frequency. Integrate them once per 4x4 area.
  const scatter = pass(
    `
    varying vec2 tc;
    uniform sampler2D light;
    uniform vec2 sun;
    void main() {
      vec3 glow=textureLod(light,tc,1.5).rgb;
      vec3 halo=textureLod(light,tc,3.7).rgb;
      vec3 dust=vec3(0.);
      vec2 stepUV=(sun-tc)*.016;
      vec2 p=tc;
      float weight=1.;
      for(int i=0; i<18; i++) {
        p+=stepUV;
        dust+=textureLod(light,p,1.4).rgb*weight;
        weight*=.96;
      }
      vec3 warm=vec3(1.,.76,.49);
      vec3 c=glow*.29*warm+halo*.49*warm;
      c+=dust*.019*warm*smoothstep(.24,.61,tc.y);
      gl_FragColor=vec4(c,1.);
    }`,
    { sun: globals.sun, light: { value: glow.texture } },
  )
  const finish = pass(
    `
    varying vec2 tc;
    uniform sampler2D base, rays;
    void main() {
      vec3 c=texture2D(base,tc).rgb+texture2D(rays,tc).rgb;
      float lum=dot(c,vec3(.28,.61,.11));
      c=mix(vec3(lum),c,1.09);
      c=1.04*c/(1.+max(c-.79,0.)*.79);
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
      gl_FragColor=vec4(c+(grain-.5)*.012,1.);
    }`,
    { base: { value: view.texture }, rays: { value: soft.texture } },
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
  const camera = new THREE.PerspectiveCamera(55, 1, 0.04, 100)
  camera.layers.enable(1)
  const virtual = new THREE.PerspectiveCamera()
  const world = new THREE.Scene()
  const spirit = createFirefly()
  const globals = {
    time: { value: 0 },
    fly: { value: spirit.object.position },
    pulse: { value: 1 },
    noiseMap: { value: noiseTexture() },
    sun: { value: new THREE.Vector2() },
  }
  grove(world, textures, globals)
  const shoals = riverbed(world, textures, globals, seeded(7243))
  const disturb = stream(world, textures, reflection, globals, shoals)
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
  function render({ cx, cy, d, pitch, yaw, fov, fx, fy, fz }, time, bank) {
    camera.fov = fov
    camera.updateProjectionMatrix()
    camera.position.set(cx, cy, -d)
    camera.rotation.set(pitch, -yaw, 0, 'YXZ')
    spirit.object.position.set(fx, fy, fz)
    spirit.object.scale.setScalar(camera.aspect < 0.85 ? 1.33 : 1.21)
    globals.time.value = time
    globals.pulse.value = spirit.update(time, bank)
    globals.sun.value.set(0.31 - yaw * 0.49, 1.16 - pitch)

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
  return { resize, render, ripple: (x, y) => disturb(camera, x, y) }
}
