import * as THREE from 'three'
import { grove, seeded } from './grove.js'
import { stream } from './stream.js'
import { createFirefly } from './firefly.js'
import { riverbed } from './riverbed.js'
import { clearings, extent, smooth } from './journey.js'
import { footbridge } from './bridge.js'

async function loadTextures() {
  const loader = new THREE.TextureLoader()
  const names = ['vista', 'maple', 'spruce', 'sword', 'bank', 'bough', 'islet', 'bed', 'mycena']
  const textures = {}
  await Promise.all(
    names.map(async (key) => {
      const art = await loader.loadAsync('/forest/' + key + '.webp')
      art.anisotropy = key === 'vista' ? 1 : 4
      // Keep the leaf colour at translucent edges when building mipmaps.
      art.premultiplyAlpha = key !== 'bed' && key !== 'vista'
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

  // Spread the glow of the lantern into the surrounding mist.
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
    void main() {
      vec2 stepUV = 1. / vec2(textureSize(base,0));
      vec3 c=texture2D(base,tc).rgb;
      vec3 near = texture2D(base,tc+vec2(stepUV.x,0.)).rgb
                + texture2D(base,tc-vec2(stepUV.x,0.)).rgb
                + texture2D(base,tc+vec2(0.,stepUV.y)).rgb
                + texture2D(base,tc-vec2(0.,stepUV.y)).rgb;
      // Restore fine detail in the bark without outlining bright silhouettes.
      c += .42 * clamp(c - .25*near, -.018, .018);
      c += texture2D(rays,tc).rgb;
      float lum=dot(c,vec3(.28,.61,.11));
      c=mix(vec3(lum),c,1.10)*grade;
      c=1.04*c/(1.+max(c-.79,0.)*.79);
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
      gl_FragColor=vec4(c+(grain-.5)*.012,1.);
    }`,
    {
      base: { value: view.texture },
      rays: { value: soft.texture },
      grade: globals.grade,
    },
  )
  return { highlight, scatter, finish }
}

export async function createForest(canvas, context) {
  const textures = await loadTextures()
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: false })
  renderer.autoClear = false
  renderer.setClearColor(0x0c2728)
  const view = new THREE.WebGLRenderTarget(1, 1, { samples: 4, resolveDepthBuffer: false })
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
    grade: { value: new THREE.Vector3(1, 1, 1) },
    time: { value: 0 },
    fly: { value: spirit.object.position },
    pulse: { value: 1 },
    noiseMap: { value: noiseTexture() },
    vista: { value: textures.vista },
  }
  grove(world, textures, globals)
  footbridge(world, globals)
  const shoals = riverbed(world, textures, globals, seeded(7243))
  const disturb = stream(world, textures, reflection, globals, shoals)
  const reaches = world.children.filter((c) => c.geometry?.boundingBox)
  const colors = [
    [0.94, 0.98, 1.06],
    [0.82, 0.92, 1.19],
    [0.89, 1, 1.08],
    [0.83, 0.82, 1.16],
    [0.97, 0.87, 1.11],
    [0.84, 0.94, 1.12],
    [0.94, 0.98, 1.06],
  ].map((c) => new THREE.Vector3(...c))
  const { highlight, scatter, finish } = atmosphere(view, bloom, soft, globals)

  const standardPixels = 1920 * 1080
  let maxPixels = 4_000_000
  let frames = 0,
    slowFrames = 0
  let viewportWidth, viewportHeight
  function resize(w, h) {
    viewportWidth = w
    viewportHeight = h
    frames = slowFrames = 0
    const scale = Math.min(devicePixelRatio, 2, Math.sqrt(maxPixels / (w * h)))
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
    // Keep the extra resolution unless the display repeatedly misses frames.
    // Fall back once, so detail never oscillates during a long scroll.
    const dt = time - globals.time.value
    if (maxPixels > standardPixels && view.width * view.height > standardPixels && dt > 0) {
      if (dt > 0.022) slowFrames++
      if (++frames === 60) {
        if (slowFrames >= 24) {
          maxPixels = standardPixels
          resize(viewportWidth, viewportHeight)
        }
        frames = slowFrames = 0
      }
    }
    // Let the tint change with the canopy, even when drifting downstream.
    globals.grade.value.copy(colors[0])
    for (const [i, center] of clearings.entries()) {
      if (-fz < center) break
      globals.grade.value.lerp(colors[i + 1], smooth(center, center + 14, -fz))
    }
    positionReaches(reaches, d)
    camera.fov = fov
    camera.updateProjectionMatrix()
    camera.position.set(cx, cy, -d)
    camera.rotation.set(pitch, -yaw, 0, 'YXZ')
    spirit.object.position.set(fx, fy, fz)
    spirit.object.scale.setScalar(camera.aspect < 0.85 ? 1.68 : 1.34)
    globals.time.value = time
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
  }
}

// Each reach has a single mesh. Move the distant ones a whole lap while
// they're out of sight, including in the reflected view.
export function positionReaches(reaches, d) {
  for (const mesh of reaches) {
    const box = mesh.geometry.boundingBox
    const shift = Math.round((d + box.min.z) / extent) * extent
    mesh.position.z = -shift
    mesh.visible = shift - box.min.z > d - 1 && shift - box.max.z < d + 38
  }
}
