export function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// All forest materials are composed in the artwork's display space.
export const moonlight = `
uniform vec3 fly;
uniform float pulse,time;
uniform sampler2D noiseMap;
float canopy(vec3 p){
  vec2 uv=p.xz+vec2(.44,-.28)*p.y;
  float moon=texture2D(noiseMap,uv*.009+vec2(.00036*time,.0)).r;
  float leaves=texture2D(noiseMap,uv*.037).g;
  return .48+.74*smoothstep(.22,.96,moon+.32*leaves);
}
vec3 lamp(vec3 p){
  vec3 delta=fly-p;
  return vec3(1.,.61,.205)*pulse/(.49+dot(delta,delta)*1.26);
}
vec3 mist(vec3 rgb,vec3 p){
  float d=distance(fly.xz,p.xz);
  vec3 fog=vec3(.046,.14,.205);
  vec3 ray=normalize(p-cameraPosition);
  float arc=ray.x+.21+.3*ray.y;
  float haze=exp(-7.*arc*arc);
  fog+=vec3(.059,.137,.158)*haze;
  float gauze=smoothstep(1.9,16.,d)*.73+smoothstep(10.,20.,d)*.27;
  return mix(rgb,fog,gauze);
}`
