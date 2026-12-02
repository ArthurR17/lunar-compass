import { LUNAR_EXPOSURE, LUNAR_SCATTER_WEIGHT, NEUTRAL_TERRAIN_LIGHT, PANORAMA_BANDS, PANORAMA_RANGE_SCALE } from '../terrain/lunarSurface';
import { DETAILED_RADIUS_M } from '../terrain/lunarForeground';

export const NEAR_SHADOW_VOLUME: [number, number] = [116, 128];
export const DISTANT_SHADOW_VOLUME: [number, number] = [DETAILED_RADIUS_M * 1.12, DETAILED_RADIUS_M * 1.30];
const discSamples = Array.from({ length: 24 }, (_, i) => {
  const radius = Math.sqrt((i + 0.5) / 24);
  const angle = i * Math.PI * (3 - Math.sqrt(5));
  return `vec2(${(radius * Math.cos(angle)).toFixed(6)}, ${(radius * Math.sin(angle)).toFixed(6)})`;
}).join(',\n  ');

export const lightProject = `
uniform mat3 uLightFrame;
vec3 lightPosition(vec3 point, vec2 volume) {
  vec3 p = uLightFrame * point;
  return vec3(p.xy / volume.x, -p.z / volume.y);
}
`;

export const shadowVertex = `#version 300 es
layout(location=0) in vec3 aPosition;
uniform vec2 uShadowVolume;
${lightProject}
void main() {
  gl_Position = vec4(lightPosition(aPosition, uShadowVolume), 1.0);
}
`;

export const shadowFragment = `#version 300 es
precision highp float;
void main() {}
`;

export const terrainVertex = `#version 300 es
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aMaterial;
uniform vec4 uView;
out vec3 vPosition;
out vec3 vNormal;
out vec2 vMaterial;
const float PI = 3.141592653589793;
void main() {
  float azimuth = atan(aPosition.x, aPosition.y);
  float azimuthOffset = mod(azimuth - uView.x + PI, 2.0 * PI) - PI;
  float elevation = atan(aPosition.z, length(aPosition.xy));
  float distance = length(aPosition);
  vec2 ndc = vec2(azimuthOffset * uView.y, elevation * uView.z + uView.w);
  gl_Position = vec4(ndc * distance, distance - 0.065, distance);
  vPosition = aPosition;
  vNormal = aNormal;
  vMaterial = aMaterial;
}
`;

const grainSampling = `
float random2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 uv = fract(p);
  uv = uv * uv * (3.0 - 2.0 * uv);
  return mix(mix(random2(cell), random2(cell + vec2(1, 0)), uv.x),
    mix(random2(cell + vec2(0, 1)), random2(cell + vec2(1, 1)), uv.x), uv.y);
}

float grain(vec2 p, float scale, float footprint) {
  float strength = 1.0 - smoothstep(0.35, 1.1, footprint * scale);
  return (noise(p * scale) - 0.5) * strength;
}
`;

const landscapeMaterial = `
float texturePlane(highp sampler2D material, vec2 point, vec2 dx, vec2 dy, float span) {
  return textureGrad(material, point / span, dx / span, dy / span).r - 0.5;
}

// Keep the material fixed to the ground when focus, pitch or magnification changes.
float landscapeGrain(highp sampler2D material, vec3 point, vec3 normal, vec3 dx, vec3 dy, float span) {
  vec3 weights = max(abs(normal), vec3(0.001));
  weights *= weights;
  weights /= weights.x + weights.y + weights.z;
  return weights.x * texturePlane(material, point.yz, dx.yz, dy.yz, span)
    + weights.y * texturePlane(material, point.zx + vec2(17.3, 5.1), dx.zx, dy.zx, span)
    + weights.z * texturePlane(material, point.xy + vec2(7.7, 13.0), dx.xy, dy.xy, span);
}

float terrainFootprint(vec3 dx, vec3 dy) {
  return sqrt(max(0.00001, length(cross(dx, dy))));
}

float mineralPatches(vec2 position, float footprint) {
  vec2 diagonal = mat2(0.81, -0.59, 0.59, 0.81) * position;
  return 0.12 * grain(diagonal, 0.021, footprint)
    + 0.15 * grain(position, 0.083, footprint)
    + 0.16 * grain(diagonal, 0.41, footprint);
}

vec2 reliefGradient(vec2 p, float frequency, float amplitude, float footprint) {
  vec2 cell = floor(p * frequency);
  vec2 f = fract(p * frequency);
  vec2 smoothF = f * f * (3.0 - 2.0 * f);
  float a = random2(cell);
  float b = random2(cell + vec2(1.0, 0.0));
  float c = random2(cell + vec2(0.0, 1.0));
  float d = random2(cell + vec2(1.0, 1.0));
  vec2 slope = vec2(mix(b - a, d - c, smoothF.y), mix(c - a, d - b, smoothF.x));
  float strength = 1.0 - smoothstep(0.30, 0.9, footprint * frequency);
  return slope * 6.0 * f * (1.0 - f) * (amplitude * frequency * strength);
}

vec2 landscapeRelief(vec2 p, float footprint) {
  return reliefGradient(p, 0.78, 0.027, footprint)
    + reliefGradient(p + vec2(31.7, 97.2), 0.16, 0.14, footprint)
    + reliefGradient(p + vec2(73.5, 29.1), 0.042, 0.48, footprint);
}
`;

export const terrainFragment = `#version 300 es
precision highp float;
in vec3 vPosition;
in vec3 vNormal;
in vec2 vMaterial;
uniform vec3 uSun;
uniform vec3 uColor;
uniform int uLightQuality;
uniform int uShadowFilter;
uniform float uTerrainRadius;
// Solar angular slope, relative irradiance and visible fraction at the skyline.
uniform vec3 uSolarOptics;
uniform highp sampler2D uShadow;
uniform highp sampler2D uDistantShadow;
uniform highp sampler2DShadow uFastShadow;
uniform bool uHasNearShadow;
uniform bool uHasDistantShadow;
uniform sampler2D uRegolith;
${lightProject}
${grainSampling}
${landscapeMaterial}
out vec4 outColor;

const vec2 SOLAR_DISC[24] = vec2[24](
  ${discSamples}
);

const vec2 NEAR_VOLUME = vec2(${NEAR_SHADOW_VOLUME.map((v) => v.toFixed(1)).join(', ')});
const vec2 DISTANT_VOLUME = vec2(${DISTANT_SHADOW_VOLUME.map((v) => v.toFixed(1)).join(', ')});

vec2 shadowTexel(vec2 uv, float texel) {
  return (floor(uv / texel) + 0.5) * texel;
}

float shadowSample(highp sampler2D map, vec2 uv, float receiver, vec2 offset, vec2 depthSlope, float texel) {
  // Ignore depth differences caused by the slope of the receiving surface.
  vec2 point = shadowTexel(uv + offset, texel);
  float sampleDepth = receiver + min(0.0, dot(depthSlope, point - uv));
  return step(sampleDepth, texture(map, point).r);
}

float antialiasedShadow(highp sampler2D map, vec3 shadow, float receiver, float texel, vec2 depthSlope) {
  vec2 base = floor(shadow.xy / texel - 0.5) + 0.5;
  vec2 part = shadow.xy / texel - base;
  vec2 start = -part * texel;
  float a = shadowSample(map, shadow.xy, receiver, start, depthSlope, texel);
  float b = shadowSample(map, shadow.xy, receiver, start + vec2(texel, 0.0), depthSlope, texel);
  float c = shadowSample(map, shadow.xy, receiver, start + vec2(0.0, texel), depthSlope, texel);
  float d = shadowSample(map, shadow.xy, receiver, start + vec2(texel), depthSlope, texel);
  return mix(mix(a, b, part.x), mix(c, d, part.x), part.y);
}

float softSolarShadow(highp sampler2D map, vec3 shadow, float incidence, vec3 normal, vec2 volume, float footprint) {
  float texel = 1.0 / float(textureSize(map, 0).x);
  float receiver = shadow.z - (0.000018 + 0.000065 * (1.0 - incidence));
  vec3 lightNormal = uLightFrame * normal;
  float safeIncidence = lightNormal.z < 0.0 ? min(-0.003, lightNormal.z) : max(0.003, lightNormal.z);
  vec2 depthSlope = lightNormal.xy / safeIncidence * volume.x / volume.y;
  // Orthographic light depths convert to meters along the ray. The projected
  // solar disc widens by distance times tan(apparent solar radius).
  float slope = uSolarOptics.x * volume.y / volume.x;
  // Even the widest possible penumbra is below one screen pixel here.
  if (max(0.0, shadow.z) * slope * 2.0 * volume.x < 0.5 * footprint) {
    return antialiasedShadow(map, shadow, receiver, texel, depthSlope);
  }
  float searchRadius = max(texel, shadow.z * slope);
  float blockers = 0.0;
  float blockerDepth = 0.0;
  for (int i = 0; i < 24; i += 2) {
    vec2 point = shadowTexel(shadow.xy + SOLAR_DISC[i] * searchRadius, texel);
    float depth = texture(map, point).r;
    if (depth < receiver + min(0.0, dot(depthSlope, point - shadow.xy))) {
      blockerDepth += depth;
      blockers += 1.0;
    }
  }
  if (blockers == 0.0) return antialiasedShadow(map, shadow, receiver, texel, depthSlope);
  float separation = max(0.0, shadow.z - blockerDepth / blockers);
  float radius = separation * slope;
  if (radius < 0.5 * texel) return antialiasedShadow(map, shadow, receiver, texel, depthSlope);
  float lit = 0.0;
  for (int i = 0; i < 24; i++) {
    lit += shadowSample(map, shadow.xy, receiver, SOLAR_DISC[i] * radius, depthSlope, texel);
  }
  return lit / 24.0;
}

float visibleSun(float incidence, vec3 normal, vec3 dx, vec3 dy) {
  if (!uHasNearShadow && !uHasDistantShadow) return 1.0;
  vec3 shadow = lightPosition(vPosition, NEAR_VOLUME) * 0.5 + 0.5;
  if (uShadowFilter == 2) {
    float footprint = min(length((uLightFrame * dx).xy), length((uLightFrame * dy).xy));
    float nearEdge = max(max(abs(shadow.x - 0.5), abs(shadow.y - 0.5)), abs(shadow.z - 0.5));
    float weight = smoothstep(0.34, 0.485, nearEdge);
    float nearLight = uHasNearShadow && weight < 1.0 ? softSolarShadow(uShadow, shadow, incidence, normal, NEAR_VOLUME, footprint) : 1.0;
    if (weight <= 0.0 || !uHasDistantShadow) return nearLight;
    vec3 distant = lightPosition(vPosition, DISTANT_VOLUME) * 0.5 + 0.5;
    float distantLight = softSolarShadow(uDistantShadow, distant, incidence, normal, DISTANT_VOLUME, footprint);
    return mix(nearLight, distantLight, weight);
  }
  if (any(lessThan(shadow.xy, vec2(0.0))) || any(greaterThan(shadow.xy, vec2(1.0)))) return 1.0;
  float bias = 0.00012 + 0.00017 * (1.0 - incidence);
  float depth = shadow.z - bias;
  if (uShadowFilter == 0) {
    return texture(uFastShadow, vec3(shadow.xy, depth));
  }
  vec2 d = 0.74 / vec2(textureSize(uShadow, 0));
  return 0.25 * (
    texture(uFastShadow, vec3(shadow.xy + vec2(-d.x, -d.y), depth)) +
    texture(uFastShadow, vec3(shadow.xy + vec2( d.x, -d.y), depth)) +
    texture(uFastShadow, vec3(shadow.xy + vec2(-d.x,  d.y), depth)) +
    texture(uFastShadow, vec3(shadow.xy + vec2( d.x,  d.y), depth))
  );
}

float regolithRelief(vec2 point) {
  vec2 diagonal = mat2(0.81, -0.59, 0.59, 0.81) * point;
  float aggregate = noise(diagonal * 17.0);
  float chips = noise(point * 41.0);
  return 0.004 * aggregate * aggregate + 0.0013 * chips * chips;
}

void main() {
  float distance = length(vPosition.xy);
  float fadeStart = uTerrainRadius > 110.0 ? 0.74 * uTerrainRadius : 48.0;
  float opacity = 1.0 - smoothstep(fadeStart, uTerrainRadius - 1.0, distance);
  if (opacity <= 0.0) discard;
  vec3 geometricNormal = normalize(vNormal);
  vec3 normal = geometricNormal;
  vec3 dx = dFdx(vPosition);
  vec3 dy = dFdy(vPosition);
  float rock = vMaterial.x;
  vec2 p = vPosition.xy + vPosition.z * vec2(0.34, -0.48) * rock;
  float footprint = length(fwidth(p));
  // Meter-scale patches, smaller grains and fine dust, filtered in screen space.
  float broad = grain(p, 0.37, footprint);
  float chips = grain(p, 8.0, footprint);
  float dust = grain(p, 58.0, footprint);
  float detail = texture(uRegolith, p / 0.73).r - 0.5;
  float surface = 1.03 + broad * 0.23 + chips * 0.28 + dust * 0.35 + detail * 0.94;
  if (uLightQuality != 1) {
    float micro = grain(p, 210.0, footprint);
    float shifted = texture(uRegolith, mat2(0.66, -0.75, 0.75, 0.66) * p / 2.6 + 0.36).r - 0.5;
    surface += micro * 0.20 + shifted * 0.42;
  }
  surface = mix(surface, (0.99 + broad * 0.16 + chips * 0.38 + dust * 0.31 + detail * 0.49) * vMaterial.y, rock);
  if (uLightQuality == 3) {
    // Keep the Apollo relief texture and the model's directional lighting separate.
    // The height field changes the material normal without casting large fake shadows.
    float grainVisibility = 1.0 - smoothstep(0.010, 0.062, footprint);
    float mottling = grain(p, 0.71, footprint);
    float packed = clamp(0.53 + mottling * 1.1, 0.04, 0.96);
    float photo = texture(uRegolith, mat2(0.80, -0.60, 0.60, 0.80) * p / 0.67).r - 0.5;
    float flecks = grain(p, 32.0, footprint);
    float fineSoil = 1.0 + 0.14 * mottling + mix(detail, photo, packed) * 0.62
      + chips * mix(0.14, 0.38, packed) + flecks * 0.23;
    float rockTone = (0.91 + chips * 0.22 + photo * 0.50 + dust * 0.16) * vMaterial.y;
    float dustyFace = smoothstep(0.18, 0.92, normal.z) * (0.40 + packed * 0.23);
    surface = mix(fineSoil, mix(rockTone, fineSoil, dustyFace), rock);
    float terrainScale = terrainFootprint(dx, dy);
    float coarse = landscapeGrain(uRegolith, vPosition, normal, dx, dy, 18.0);
    float field = mineralPatches(vPosition.xy, terrainScale) + 0.41 * coarse;
    float broadVisibility = smoothstep(6.0, 52.0, distance) * (1.0 - 0.36 * rock);
    surface *= 1.0 + field * broadVisibility;
    vec3 broadSlope = vec3(landscapeRelief(vPosition.xy, terrainScale), 0.0);
    broadSlope -= normal * dot(normal, broadSlope);
    float grazingLight = smoothstep(0.006, 0.095, max(0.0, dot(geometricNormal, uSun)));
    normal = normalize(normal - broadSlope * broadVisibility * mix(0.25, 1.0, grazingLight));
    if (grainVisibility > 0.0) {
      const float stepM = 0.0075;
      vec2 dx = vec2(stepM, 0.0);
      vec2 dy = vec2(0.0, stepM);
      vec2 slope = vec2(regolithRelief(p + dx) - regolithRelief(p - dx),
        regolithRelief(p + dy) - regolithRelief(p - dy)) / (2.0 * stepM);
      vec3 gradient = vec3(slope, 0.0);
      gradient -= normal * dot(normal, gradient);
      normal = normalize(normal - gradient * grainVisibility * mix(1.0, 0.48, rock));
    }
  }
  float light = ${NEUTRAL_TERRAIN_LIGHT} - 0.09 * (1.0 - clamp(normal.z, 0.0, 1.0));
  if (uLightQuality != 0) {
    float incidence = max(0.0, dot(normal, uSun));
    float horizon = uSolarOptics.z;
    // The depth map stores triangle planes. Smooth material normals at low Sun
    // angles can otherwise make a flat receiver compare against its own slope.
    vec3 plane = cross(dx, dy);
    float planeLength = length(plane);
    vec3 receiverNormal = geometricNormal;
    if (uShadowFilter == 2 && planeLength > 0.00000001) {
      receiverNormal = plane / planeLength * (dot(plane, geometricNormal) < 0.0 ? -1.0 : 1.0);
    }
    float shadowIncidence = max(0.0, dot(receiverNormal, uSun));
    float visibility = incidence > 0.0 && horizon > 0.0
      ? min(horizon, visibleSun(shadowIncidence, receiverNormal, dx, dy)) : 0.0;
    light = 0.067 + 1.08 * sqrt(incidence) * visibility;
    if (uLightQuality == 3) {
      vec3 eye = normalize(-vPosition);
      float emission = max(0.0, dot(normal, eye));
      float scatter = 2.0 * incidence / max(0.04, incidence + emission);
      float diffuse = mix(incidence, scatter, ${LUNAR_SCATTER_WEIGHT});
      float retro = 1.0 + 0.08 * smoothstep(0.82, 1.0, dot(eye, uSun));
      float roughReflection = 0.025 * rock * incidence * pow(max(0.0, dot(reflect(-uSun, normal), eye)), 14.0);
      float groundView = clamp(1.0 - normal.z, 0.0, 1.0);
      float indirect = max(0.0, uSun.z) * horizon * (0.014 + groundView * mix(0.006, 0.022, rock));
      float radiance = uSolarOptics.y * ((diffuse * retro + roughReflection) * visibility + indirect);
      light = ${LUNAR_EXPOSURE.dark} + ${LUNAR_EXPOSURE.gain} * sqrt(radiance / (1.0 + ${LUNAR_EXPOSURE.shoulder} * radiance));
    }
  }
  float color = clamp(surface * light, 0.0, 1.4);
  vec3 base = mix(vec3(dot(uColor, vec3(0.2126, 0.7152, 0.0722))), uColor, 0.34);
  outColor = vec4(base * color * opacity, opacity);
}
`;


export const distantVertex = `#version 300 es
out vec2 vScreen;
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vScreen = corner * 2.0 - 1.0;
  gl_Position = vec4(vScreen, 0.0, 1.0);
}
`;

export const distantFragment = `#version 300 es
precision highp float;
precision highp int;
in vec2 vScreen;
uniform vec4 uView;
uniform sampler2D uPanorama;
uniform highp usampler2D uRange;
uniform sampler2D uRegolith;
uniform bool uDetailed;
uniform vec3 uTerrainSun;
out vec4 outColor;
${grainSampling}
${landscapeMaterial}
const float TAU = 6.283185307179586;

float panoramaY(float elevation) {
  ${PANORAMA_BANDS.map(({ top, bottom, start, end }, i) => {
    const sample = `mix(${start.toFixed(4)}, ${end.toFixed(4)}, clamp((${top.toFixed(1)} - elevation) / ${(top - bottom).toFixed(1)}, 0.0, 1.0))`;
    return i < PANORAMA_BANDS.length - 1
      ? `if (elevation >= ${bottom.toFixed(1)}) return ${sample};` : `return ${sample};`;
  }).join('\n  ')}
}

ivec2 panoramaPixel(ivec2 pixel, ivec2 size) {
  return ivec2((pixel.x % size.x + size.x) % size.x, clamp(pixel.y, 0, size.y - 1));
}

float groundRange(vec2 samplePoint, ivec2 size) {
  ivec2 cell = ivec2(floor(samplePoint));
  vec2 part = fract(samplePoint);
  float a = float(texelFetch(uRange, panoramaPixel(cell, size), 0).r);
  float b = float(texelFetch(uRange, panoramaPixel(cell + ivec2(1, 0), size), 0).r);
  float c = float(texelFetch(uRange, panoramaPixel(cell + ivec2(0, 1), size), 0).r);
  float d = float(texelFetch(uRange, panoramaPixel(cell + ivec2(1, 1), size), 0).r);
  float spread = max(max(a, b), max(c, d)) - min(min(a, b), min(c, d));
  // Avoid projecting a fictional surface in the gap between a ridge and the slope behind it.
  float encoded = spread < 1000.0
    ? mix(mix(a, b, part.x), mix(c, d, part.x), part.y)
    : (part.y < 0.5 ? (part.x < 0.5 ? a : b) : (part.x < 0.5 ? c : d));
  return exp2(encoded / ${PANORAMA_RANGE_SCALE.toFixed(1)}) - 1.0;
}

vec3 smoothPanorama(vec2 samplePoint, vec2 size) {
  // Catmull–Rom interpolation. Combine the middle pair of samples in each axis
  // using the GPU's linear filter so an enlarged ridge has no square texel edges.
  vec2 cell = floor(samplePoint);
  vec2 f = fract(samplePoint);
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 low = -0.5 * f + f2 - 0.5 * f3;
  vec2 middleA = 1.0 - 2.5 * f2 + 1.5 * f3;
  vec2 middleB = 0.5 * f + 2.0 * f2 - 1.5 * f3;
  vec2 high = -0.5 * f2 + 0.5 * f3;
  vec2 middle = middleA + middleB;
  vec2 uv0 = (cell - 0.5) / size;
  vec2 uv1 = (cell + 0.5 + middleB / middle) / size;
  vec2 uv2 = (cell + 2.5) / size;
  vec3 row0 = texture(uPanorama, vec2(uv0.x, uv0.y)).rgb * low.x
    + texture(uPanorama, vec2(uv1.x, uv0.y)).rgb * middle.x
    + texture(uPanorama, vec2(uv2.x, uv0.y)).rgb * high.x;
  vec3 row1 = texture(uPanorama, vec2(uv0.x, uv1.y)).rgb * low.x
    + texture(uPanorama, vec2(uv1.x, uv1.y)).rgb * middle.x
    + texture(uPanorama, vec2(uv2.x, uv1.y)).rgb * high.x;
  vec3 row2 = texture(uPanorama, vec2(uv0.x, uv2.y)).rgb * low.x
    + texture(uPanorama, vec2(uv1.x, uv2.y)).rgb * middle.x
    + texture(uPanorama, vec2(uv2.x, uv2.y)).rgb * high.x;
  return clamp(row0 * low.y + row1 * middle.y + row2 * high.y, 0.0, 1.0);
}

void main() {
  float azimuth = vScreen.x / uView.y + uView.x;
  float elevation = (vScreen.y - uView.w) / uView.z;
  ivec2 size = textureSize(uRange, 0);
  vec2 texel = vec2(fract(azimuth / TAU) * float(size.x), panoramaY(degrees(elevation)) * float(size.y) - 0.5);
  vec3 base = smoothPanorama(texel, vec2(size));
  float distance = groundRange(texel, size);
  vec2 heading = vec2(sin(azimuth), cos(azimuth));
  vec2 ground = heading * distance;
  // A slight vertical component keeps the projected material from smearing up steep faces.
  float height = tan(clamp(elevation, -1.4, 1.4)) * distance;
  if (uDetailed) {
    vec3 point = vec3(ground, height);
    vec3 dx = dFdx(point);
    vec3 dy = dFdy(point);
    vec3 slope = cross(dx, dy);
    vec3 normal = slope / max(0.00001, length(slope));
    float footprint = terrainFootprint(dx, dy);
    float stones = landscapeGrain(uRegolith, point, normal, dx, dy, 38.0);
    float chips = landscapeGrain(uRegolith, point, normal, dx, dy, 5.8);
    float outcrops = landscapeGrain(uRegolith, point, normal, dx, dy, 132.0);
    float field = mineralPatches(ground, footprint);
    vec2 roughness = landscapeRelief(ground, footprint);
    float sunlitSlope = -dot(roughness, uTerrainSun.xy);
    float reliefLight = clamp(sunlitSlope / max(0.10, abs(uTerrainSun.z)), -0.22, 0.22);
    float tone = 1.0 + 0.52 * stones + 0.29 * chips + 0.42 * outcrops + field + reliefLight;
    float luma = dot(base, vec3(0.2126, 0.7152, 0.0722));
    outColor = vec4(mix(vec3(luma), base, 0.34) * max(0.0, tone), 1.0);
    return;
  }
  ground += height * vec2(0.29, -0.34);
  float across = length(dFdx(ground));
  float down = length(dFdy(ground));
  float footprint = length(fwidth(ground));
  float broad = grain(ground, 0.008, footprint);
  float patches = grain(ground, 0.043, footprint);
  float aggregate = grain(ground, 0.19, footprint);
  float stoneGrain = texture(uRegolith, ground / 21.0).r - 0.5;
  float dust = texture(uRegolith, ground / 2.6).r - 0.5;
  // At a grazing angle a horizontal texel covers so much ground that it becomes a streak.
  // Blend in a coarser rocky face sample, projected on the ray at the measured distance.
  float grazing = smoothstep(3.0, 10.0, max(across, down) / max(0.04, min(across, down)));
  vec3 ray = vec3(heading * cos(elevation), sin(elevation));
  vec3 face = ray * (9.0 * sqrt(max(distance, 8.0)));
  float faceGrain = mix(texture(uRegolith, face.xz).r,
    texture(uRegolith, face.yz + vec2(0.41, 0.22)).r, heading.x * heading.x) - 0.5;
  stoneGrain = mix(stoneGrain, faceGrain, grazing * 0.70);
  float tone = 1.0 + broad * 0.17 + patches * 0.24 + aggregate * 0.20 + stoneGrain * 0.48 + dust * 0.24;
  // At extreme grazing angles the footprint spans many meters and fine dust averages out.
  float luma = dot(base, vec3(0.2126, 0.7152, 0.0722));
  vec3 albedo = mix(vec3(luma), base, 0.4);
  outColor = vec4(albedo * max(0.0, tone), 1.0);
}
`;
