export const earthSurfaceDetailVarying = 'varying vec3 earthSurfacePosition;';

export const earthSurfaceDetailFunctions = `
uniform float earthLaunchDetail;
${earthSurfaceDetailVarying}

float terrainHash(vec3 cell) {
  vec3 hash = fract(cell * 0.1031);
  hash += dot(hash, hash.yxz + 33.33);
  return fract((hash.x + hash.y) * hash.z);
}

float terrainGrain(vec3 point) {
  vec3 cell = floor(point);
  vec3 f = fract(point);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float nearLayer = mix(
    mix(terrainHash(cell), terrainHash(cell + vec3(1, 0, 0)), u.x),
    mix(terrainHash(cell + vec3(0, 1, 0)), terrainHash(cell + vec3(1, 1, 0)), u.x), u.y
  );
  float farLayer = mix(
    mix(terrainHash(cell + vec3(0, 0, 1)), terrainHash(cell + vec3(1, 0, 1)), u.x),
    mix(terrainHash(cell + vec3(0, 1, 1)), terrainHash(cell + vec3(1, 1, 1)), u.x), u.y
  );
  return mix(nearLayer, farLayer, u.z) - 0.5;
}
`;

export const earthSurfaceDetailColor = `
#include <map_fragment>
if (earthLaunchDetail > 0.5) {
  float nearGround = 1.0 - smoothstep(0.10, 0.65, length(vViewPosition));
  vec3 surface = normalize(earthSurfacePosition);
  float footprint = length(fwidth(surface));
  if (nearGround > 0.0) {
    float coarse = terrainGrain(surface * 440.0) * (1.0 - smoothstep(0.35, 1.0, footprint * 440.0));
    float fine = terrainGrain(surface * 2100.0) * (1.0 - smoothstep(0.35, 1.0, footprint * 2100.0));
    float blue = diffuseColor.b - max(diffuseColor.r, diffuseColor.g);
    float land = 1.0 - smoothstep(0.012, 0.06, blue);
    diffuseColor.rgb *= 1.0 + nearGround * mix(0.08, 0.62, land) * (coarse + fine * 0.45);
  }
}
`;
