import * as THREE from 'three'
import { shore, creek, bridge, bridgeOffset, extent, wrap } from './journey.js'
import { hazeGLSL, reaches, shoalBounds } from './riverbed.js'

// Curvilinear river coordinates let the current follow the bends. Use the
// actual surface position for reflections, highlights and impact waves.
function channel(from, to) {
  const rows = Math.ceil((to - from) * 5)
  const grid = new THREE.PlaneGeometry(1, 1, 32, rows)
  const { position, uv } = grid.attributes
  grid.deleteAttribute('normal')
  for (let row = 0; row <= rows; row++) {
    const d = to - (row / rows) * (to - from)
    const mid = creek(d)
    const left = shore(d, -1)
    const right = shore(d, 1)
    // Extend the surface slightly under each bank to cover its uneven edge.
    for (let col = 0; col <= 32; col++) {
      const i = row * 33 + col
      const x = left - 0.55 + (right - left + 1.1) * (col / 32)
      position.setXYZ(i, x, 0, -d)
      uv.setXY(i, x - mid, Math.min(x - left, right - x))
    }
  }
  return grid
}

export function stream(scene, textures, mirror, globals, shoals) {
  const drops = Array.from({ length: 4 }, () => new THREE.Vector3(0, 0, -10))
  let next = 0
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...globals,
      bed: { value: textures.bed },
      mirror: { value: mirror.texture },
      shoals: { value: shoals },
      shoalBounds: { value: shoalBounds },
      drops: { value: drops },
      crossing: {
        value: new THREE.Vector4(bridge.x, -bridge.d, Math.sin(bridge.angle), Math.cos(bridge.angle)),
      },
      halfDeck: { value: bridge.width / 2 },
    },
    vertexShader: `
      varying vec4 screen;
      varying vec3 world;
      varying vec2 channel;
      void main() {
        world = (modelMatrix * vec4(position,1.)).xyz;
        channel = uv;
        screen = projectionMatrix * viewMatrix * vec4(world,1.);
        gl_Position = screen;
      }`,
    fragmentShader: `
      ${hazeGLSL}
      uniform sampler2D bed, mirror, shoals;
      uniform vec4 shoalBounds, crossing;
      uniform float pulse, halfDeck;
      uniform vec3 fly, drops[4];
      varying vec4 screen;
      varying vec3 world;
      varying vec2 channel;

      float waves(vec2 p) {
        return texture2D(noiseMap, p * vec2(.00390625,1./lap)).r - .5;
      }
      float sq(float v){return v*v;}
      void main(){
        vec3 eye = cameraPosition-world;
        float dist = length(eye);
        vec3 v = eye/dist;
        float nearby = 1.-smoothstep(5.,18.,dist);
        float shore = smoothstep(-.25, 1.28, channel.y);
        vec2 p = vec2(channel.x, world.z);
        vec2 flow = p - vec2(.04 * sin(time + p.y * waveRate(2.)), time*.31);
        // Two wave trains travelling at different velocities and scales.
        vec2 warp = texture2D(noiseMap, flow*vec2(.009,repeatRate(.009))).rg - .5;
        vec2 shoalUV = (vec2(world.x,-world.z)-shoalBounds.xy)/shoalBounds.zw;
        float stone = texture2D(shoals,shoalUV).r;
        // Break the wake into moving highlights and fade out crests once
        // they become finer than a pixel on the far side of the pool.
        float phase = stone*28.+time*3.7+warp.x*7.+warp.y*4.;
        float wake = smoothstep(.02,.44,stone) * (1.-smoothstep(.46,.6,stone))
                   * (1.-smoothstep(.75,3.,fwidth(phase)));
        float curl = sin(phase);
        vec2 slope = (texture2D(noiseMap, (flow+warp*.138)*vec2(.042,repeatRate(.164))).rg - .5)*.43;
        slope += (texture2D(noiseMap, (p-vec2(.1,.23)*time+warp*.085)*vec2(.091,repeatRate(.265))).rg-.5)*.33;
        slope += warp * .16;
        slope *= (.4 + nearby*.6) * (.85 + .5*(1.-shore));
        slope.y += wake * curl * .093;
        for(int i=0; i<4; ++i) {
          float age = time-drops[i].z;
          if(age >= 0. && age < 2.4) {
            vec2 delta = world.xz - drops[i].xy;
            delta.y = nearestReach(delta.y);
            float radius = length(delta);
            float front = radius - age*.62;
            float wave = sin(front*63.)*exp(-43.*sq(front))*(1.-smoothstep(.1,2.4,age));
            slope += wave * delta/max(.01,radius) * .47;
          }
        }
        vec2 uv = screen.xy/screen.w*.5+.5;
        vec2 dir = vec2(uv.x,1.-uv.y);
        vec2 offset = slope*vec2(.058,.25) * (.49+.75*nearby);
        vec3 reflected = texture2D(mirror,dir+offset).rgb;
        vec2 through = refract(-v, normalize(vec3(slope.x*.15,1.,slope.y*.29)), .751).xz;
        vec2 bottom = world.xz + through * .42;
        bottom.x += sin(waveRate(2.3)*p.y-time*2.+bottom.x*8.)*.009;
        vec3 rocks = texture2D(bed, bottom * vec2(.287,-repeatRate(.257))).rgb;
        // Long fine filaments. Each clump remains attached at its upstream end.
        float lane = bottom.x-.198*sin(p.y * waveRate(1.46)+bottom.x) + slope.x*.079;
        float along = p.y + through.y * .25;
        float clumps = waves(vec2(lane*4.,along)+55.) + .23*waves(bottom*9.);
        float wisp = sin(along * waveRate(5.3) - time * 2.3 + lane * 2.)*.018;
        float strand = lane + wisp + sin(along * waveRate(3.) - time * 1.6)*.037;
        float fibre = waves(vec2(strand*112.,along * 6.))+ .5;
        float moss = smoothstep(.14,.46,clumps+fibre*.15) * (.44+.56*fibre);
        float moon = .59 + waves(world.xz * vec2(1.7,2.) + 3.)*.55;
        vec3 floorColor = mix(rocks*vec3(.8,1.06,.94),vec3(.36,.63,.12)*fibre,moss);
        floorColor *= (.24+.85*moon);
        vec3 deep = vec3(.001,.04,.062) + floorColor*vec3(.69,.78,.64);
        // Fresnel reflection: see through the shallows, see the forest farther away.
        float incidence = clamp(v.y+dot(v.xz,slope)*.28,0.,1.);
        float fresnel = .29 + .71*pow(1.-incidence,2.55);
        vec3 water = deep*(1.-fresnel);
        float crest = smoothstep(.186,.29,-slope.y+warp.x*.069);
        water += vec3(.48,.78,.93)*crest*(.21+.47*moon);
        water += vec3(.0,.03,.049)*(.36+.74*nearby);
        float slit = p.x+.4+.36*sin(world.z*waveRate(1.4));
        float glints = exp(-sq(slit+slope.x*2.)*1.87)*smoothstep(.02,.23,-slope.y);
        water += vec3(.18,.39,.52)*glints*moon;
        // The boards interrupt moonlight in the shallows. Their reflection
        // still comes from the mirrored scene, distorted by the current.
        vec2 delta = world.xz-crossing.xy;
        delta.y = nearestReach(delta.y);
        float shadow = abs(dot(delta,crossing.zw)+.12);
        water *= .37+.63*smoothstep(halfDeck-.23,halfDeck+.45,shadow);
        // A broken path of honey-coloured light, brightest directly below the fly.
        vec3 toLamp = fly-world;
        float glow = 1./(.24 + dot(toLamp,toLamp)*2.8);
        vec3 H = normalize(v + normalize(toLamp));
        vec3 N = normalize(vec3(slope.x*.38,1.,slope.y*.63));
        float spec = pow(max(dot(H,N),0.), 195.);
        water += pulse * vec3(1.,.65,.17) * (spec * .88 + glow * .095);
        float shade = (.36+.64*shore)*(1.-.38*smoothstep(.29,.57,stone));
        water *= shade;
        water += vec3(.13,.27,.33) * wake * smoothstep(.38,1.,curl)
               * smoothstep(-.08,.36,warp.g-slope.y*1.6);
        // The mirror camera already sees mist along the reflected path.
        // Only the bed and surface highlights need the full air layer here.
        vec3 mist = fogColor(-v,dist);
        float reflection = fresnel*shade;
        water = mix(water,mist*(1.-reflection),fogAmount(world,dist));
        water += reflection*mix(reflected*vec3(.94,1.,1.16),mist,farFade(dist));
        gl_FragColor = vec4(water,1.);
      }`,
  })
  for (const { from, to } of reaches) {
    const geometry = channel(from, to)
    geometry.computeBoundingBox()
    const water = new THREE.Mesh(geometry, material)
    water.layers.set(1)
    scene.add(water)
  }
  const ray = new THREE.Raycaster()
  const surface = new THREE.Plane(new THREE.Vector3(0, 1, 0))
  const hit = new THREE.Vector3()
  return (camera, x, y) => {
    ray.setFromCamera({ x, y }, camera)
    if (!ray.ray.intersectPlane(surface, hit)) return
    const d = wrap(-hit.z, extent)
    if (Math.abs(bridgeOffset(hit.x, d)) < bridge.width / 2) return
    if (hit.x > shore(d, -1) && hit.x < shore(d, 1)) {
      drops[next].set(hit.x, hit.z, globals.time.value)
      next = (next + 1) % drops.length
    }
  }
}
