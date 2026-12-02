import { pixelsPerDegree, wrapDeg180, type SkyViewport } from '../app/projection';
import { SHADOW_QUALITY, type RenderQuality } from '../app/renderQuality';
import type { LunarForeground } from '../terrain/lunarForeground';
import {
  overlapsShadowRegion, terrainResolution, visibleShadowRegion, type ShadowRegion, type TerrainBounds,
} from '../terrain/lunarVisibility';
import { panoramaRow, type PanoramaRegion } from '../terrain/lunarSurface';
import {
  DISTANT_SHADOW_VOLUME, NEAR_SHADOW_VOLUME,
  distantFragment, distantVertex, shadowFragment, shadowVertex, terrainFragment, terrainVertex,
} from './lunarForegroundShaders';

type Vector = [number, number, number];
type Band = 'a' | 'b';
const RAD = Math.PI / 180;
const PANORAMA_TILE_SIZE = 128;

interface GpuMesh {
  vao: WebGLVertexArrayObject;
  vertex: WebGLBuffer;
  index: WebGLBuffer;
  geometry: LunarForeground;
}

interface ShadowMap {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  size: number;
  lightKey?: string;
  matrix?: Float32Array;
  region?: ShadowRegion;
}

interface TerrainLayer { canvas: HTMLCanvasElement; top: number }

export interface ForegroundLighting {
  direction: Vector;
  shadowQuality: RenderQuality;
  lightQuality: RenderQuality;
  discSlope: number;
  irradiance: number;
  horizonVisibility: number;
}

export interface DistantTerrain {
  lightKey: string;
  width: number;
  height: number;
  ranges: Uint16Array;
  shade(pixels: Uint8ClampedArray, region: PanoramaRegion): void;
}

export interface ForegroundRenderer {
  readonly maxTextureSize: number;
  setRegolith(image: ImageBitmap): void;
  retain(keys: ReadonlySet<string>): void;
  render(
    key: string, geometry: LunarForeground, detailed: boolean, band: Band, view: SkyViewport,
    lighting: ForegroundLighting | undefined, color: Vector, pixelRatio: number, distant: DistantTerrain, terrainTop: number,
  ): TerrainLayer | undefined;
  dispose(): void;
}

function required<T>(object: T | null): T {
  if (object === null) throw new Error('Could not allocate lunar landscape graphics');
  return object;
}

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const shaders = [vertex, fragment].map((source, i) => {
    const shader = required(gl.createShader(i === 0 ? gl.VERTEX_SHADER : gl.FRAGMENT_SHADER));
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(message || 'Could not compile lunar landscape shader');
    }
    return shader;
  });
  const result = required(gl.createProgram());
  for (const shader of shaders) gl.attachShader(result, shader);
  gl.linkProgram(result);
  for (const shader of shaders) gl.deleteShader(shader);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(result);
    gl.deleteProgram(result);
    throw new Error(message || 'Could not link lunar landscape shader');
  }
  return result;
}

function lightFrame([x, y, z]: Vector): Float32Array {
  const horizontal = Math.hypot(x, y);
  const right: Vector = horizontal > 0.0001 ? [y / horizontal, -x / horizontal, 0] : [1, 0, 0];
  const up: Vector = [-z * right[1], z * right[0], x * right[1] - y * right[0]];
  return new Float32Array([right[0], up[0], x, right[1], up[1], y, right[2], up[2], z]);
}

function upload(gl: WebGL2RenderingContext, geometry: LunarForeground): GpuMesh {
  const vao = required(gl.createVertexArray());
  const vertex = required(gl.createBuffer());
  const index = required(gl.createBuffer());
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertex);
  gl.bufferData(gl.ARRAY_BUFFER, geometry.vertices, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.indices, gl.STATIC_DRAW);
  for (const [location, size, offset] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]]) {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 32, offset);
  }
  return { geometry, vao, vertex, index };
}

function createShadow(gl: WebGL2RenderingContext, size: number): ShadowMap {
  const framebuffer = required(gl.createFramebuffer());
  const texture = required(gl.createTexture());
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteTexture(texture);
    gl.deleteFramebuffer(framebuffer);
    throw new Error('Lunar shadow buffer is unavailable');
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { framebuffer, texture, size };
}

export function createForegroundRenderer(onRedraw: () => void): ForegroundRenderer | undefined {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', {
    alpha: true, antialias: true, depth: true, premultipliedAlpha: true,
    preserveDrawingBuffer: true, powerPreference: 'high-performance',
  });
  if (!context) return undefined;
  const gl = context;
  const distantProgram = program(gl, distantVertex, distantFragment);
  let shadow: { program: WebGLProgram; light: WebGLUniformLocation | null; volume: WebGLUniformLocation | null } | undefined;
  function compileTerrain(fragment: string) {
    const shader = program(gl, terrainVertex, fragment);
    const uniform = (name: string) => gl.getUniformLocation(shader, name);
    return {
      shader,
      view: uniform('uView'), lightFrame: uniform('uLightFrame'), sun: uniform('uSun'),
      lightQuality: uniform('uLightQuality'), shadowFilter: uniform('uShadowFilter'), solarOptics: uniform('uSolarOptics'),
      color: uniform('uColor'), shadow: uniform('uShadow'), fastShadow: uniform('uFastShadow'),
      distantShadow: uniform('uDistantShadow'), hasDistantShadow: uniform('uHasDistantShadow'),
      hasNearShadow: uniform('uHasNearShadow'), radius: uniform('uTerrainRadius'), regolith: uniform('uRegolith'),
    };
  }
  const terrainPrograms = new Map<number, ReturnType<typeof compileTerrain>>();
  function terrainFor(lightQuality: number, shadowFilter: number) {
    // Specialize matching presets so the driver removes the unused lighting and shadow paths.
    const preset = lightQuality === shadowFilter + 1 ? lightQuality : -1;
    let terrain = terrainPrograms.get(preset);
    if (!terrain) {
      const fragment = preset < 0 ? terrainFragment : terrainFragment
        .replace('uniform int uLightQuality;', `const int uLightQuality = ${lightQuality};`)
        .replace('uniform int uShadowFilter;', `const int uShadowFilter = ${shadowFilter};`);
      terrain = compileTerrain(fragment);
      terrainPrograms.set(preset, terrain);
    }
    return terrain;
  }
  const distantViewLocation = gl.getUniformLocation(distantProgram, 'uView');
  const distantColorLocation = gl.getUniformLocation(distantProgram, 'uPanorama');
  const distantRangeLocation = gl.getUniformLocation(distantProgram, 'uRange');
  const distantMaterialLocation = gl.getUniformLocation(distantProgram, 'uRegolith');
  const distantDetailLocation = gl.getUniformLocation(distantProgram, 'uDetailed');
  const distantSunLocation = gl.getUniformLocation(distantProgram, 'uTerrainSun');
  const regolith = required(gl.createTexture());
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, regolith);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  const shadowSampler = required(gl.createSampler());
  gl.samplerParameteri(shadowSampler, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.samplerParameteri(shadowSampler, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  gl.samplerParameteri(shadowSampler, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.samplerParameteri(shadowSampler, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.samplerParameteri(shadowSampler, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.samplerParameteri(shadowSampler, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindSampler(5, shadowSampler);
  const clearDepth = required(gl.createTexture());
  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(gl.TEXTURE_2D, clearDepth);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT16, 1, 1, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, new Uint16Array([65535]));
  const meshes = new Map<string, GpuMesh>();
  const shadows = new Map<Band, ShadowMap>();
  const distantShadows = new Map<Band, ShadowMap>();
  let distantShadowAvailable = true;
  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  let maxShadowSize = maxTextureSize;
  const rangeTextures = new Map<string, { texture: WebGLTexture; ranges?: Uint16Array }>();
  const panoramaTextures = new Map<Band, { texture: WebGLTexture; lightKey: string; width: number; height: number; tiles: Set<number> }>();
  const tilePixels = new Uint8ClampedArray(PANORAMA_TILE_SIZE * PANORAMA_TILE_SIZE * 4);
  type Frame = { key: string; view: SkyViewport; terrainTop: number };
  const budgets = new Map<Band, {
    frame: Frame; controller: ReturnType<typeof terrainResolution>; scale: number; lastDraw: number; top: number; timer?: number;
  }>();
  let lastFrame: Frame & { layer: TerrainLayer } | undefined;

  function deleteMesh(mesh: GpuMesh): void {
    gl.deleteVertexArray(mesh.vao);
    gl.deleteBuffer(mesh.vertex);
    gl.deleteBuffer(mesh.index);
  }

  function deleteShadow(map: ShadowMap): void {
    gl.deleteTexture(map.texture);
    gl.deleteFramebuffer(map.framebuffer);
  }

  function containsShadowRegion(a: ShadowRegion, b: ShadowRegion): boolean {
    return a.x <= b.x && a.y <= b.y && a.x + a.width >= b.x + b.width && a.y + a.height >= b.y + b.height && a.minDepth <= b.minDepth;
  }

  function drawBatches(batches: LunarForeground['shadowBatches']): void {
    let start = 0, end = 0;
    for (const batch of batches) {
      if (batch.offset !== end) {
        if (end > start) gl.drawElements(gl.TRIANGLES, end - start, gl.UNSIGNED_INT, start * 4);
        start = batch.offset;
      }
      end = batch.offset + batch.count;
    }
    if (end > start) gl.drawElements(gl.TRIANGLES, end - start, gl.UNSIGNED_INT, start * 4);
  }

  function drawShadow(
    map: ShadowMap, key: string, matrix: Float32Array, casters: LunarForeground['shadowBatches'],
    volume: [number, number], region: ShadowRegion,
  ): void {
    if (!shadow) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, map.framebuffer);
    gl.viewport(0, 0, map.size, map.size);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(region.x, region.y, region.width, region.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(shadow.program);
    gl.uniformMatrix3fv(shadow.light, false, matrix);
    gl.uniform2fv(shadow.volume, volume);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1, 1);
    drawBatches(casters);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    map.lightKey = key;
    map.matrix = matrix;
    map.region = region;
  }

  function shadowMap(
    maps: Map<Band, ShadowMap>, band: Band, size: number, key: string, matrix: Float32Array,
    geometry: LunarForeground, volume: [number, number], ground: boolean, receivers: TerrainBounds[], discSlope: number,
  ): ShadowMap | undefined {
    const region = visibleShadowRegion(receivers, matrix, volume, size, discSlope);
    if (!region || !region.width || !region.height) return undefined;
    let map = maps.get(band);
    if (map?.size === size && map.lightKey === key && map.region && containsShadowRegion(map.region, region)) return map;
    const padded = visibleShadowRegion(receivers, matrix, volume, size, discSlope, 0.055) ?? region;
    const casters = geometry.shadowBatches.filter((batch) => (ground || !batch.ground) && overlapsShadowRegion(batch.bounds, matrix, padded));
    if (!casters.length) return undefined;
    if (!map || map.size !== size) {
      if (map) {
        maps.delete(band);
        deleteShadow(map);
      }
      map = createShadow(gl, size);
      maps.set(band, map);
    }
    drawShadow(map, key, matrix, casters, volume, padded);
    return map;
  }

  function sameView(frame: Frame | undefined, key: string, view: SkyViewport, terrainTop: number, ratio: number): boolean {
    if (frame?.key !== key) return false;
    const previous = frame.view;
    const ppd = pixelsPerDegree(view);
    const oldPpd = pixelsPerDegree(previous);
    const horizontal = Math.abs(wrapDeg180(view.lookAzDeg - previous.lookAzDeg)) * oldPpd
      + Math.abs(1 - oldPpd / ppd) * view.width / 2;
    const vertical = Math.abs(view.horizonY - previous.horizonY)
      + Math.abs(1 - oldPpd * previous.exaggeration / (ppd * view.exaggeration))
      * Math.max(Math.abs(view.horizonY), Math.abs(view.height - view.horizonY));
    return Math.max(horizontal, vertical, Math.abs(terrainTop - frame.terrainTop)) * ratio < 0.125;
  }

  function prepareDistant(key: string, band: Band, distant: DistantTerrain, view: SkyViewport, terrainTop: number): void {
    const { width, height, ranges } = distant;
    let panorama = panoramaTextures.get(band);
    gl.activeTexture(gl.TEXTURE2);
    if (!panorama) {
      panorama = { texture: required(gl.createTexture()), lightKey: '', width: 0, height: 0, tiles: new Set() };
      panoramaTextures.set(band, panorama);
      gl.bindTexture(gl.TEXTURE_2D, panorama.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    } else gl.bindTexture(gl.TEXTURE_2D, panorama.texture);
    if (panorama.width !== width || panorama.height !== height) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      panorama.width = width;
      panorama.height = height;
      panorama.tiles.clear();
    }
    if (panorama.lightKey !== distant.lightKey) {
      panorama.tiles.clear();
      panorama.lightKey = distant.lightKey;
    }

    // The shader uses wrapped azimuth and Catmull–Rom taps outside the viewport.
    const ppd = pixelsPerDegree(view) * view.exaggeration;
    const top = Math.max(0, Math.floor(panoramaRow((view.horizonY - terrainTop + 3) / ppd, height)) - 3);
    const bottom = Math.min(height - 1, Math.ceil(panoramaRow((view.horizonY - view.height) / ppd, height)) + 3);
    for (let x = 0; x < width; x += PANORAMA_TILE_SIZE) {
      const tileWidth = Math.min(PANORAMA_TILE_SIZE, width - x);
      const tileAz = (x + tileWidth / 2) * 360 / width;
      const padding = (tileWidth / 2 + 4) * 360 / width;
      if (Math.abs(wrapDeg180(tileAz - view.lookAzDeg)) > view.hFovDeg / 2 + padding) continue;
      for (let y = Math.floor(top / PANORAMA_TILE_SIZE) * PANORAMA_TILE_SIZE; y <= bottom; y += PANORAMA_TILE_SIZE) {
        const id = y * width + x;
        if (panorama.tiles.has(id)) continue;
        const tileHeight = Math.min(PANORAMA_TILE_SIZE, height - y);
        distant.shade(tilePixels, { x, y, width: tileWidth, height: tileHeight });
        gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, tileWidth, tileHeight, gl.RGBA, gl.UNSIGNED_BYTE, tilePixels);
        panorama.tiles.add(id);
      }
    }

    gl.activeTexture(gl.TEXTURE3);
    let range = rangeTextures.get(key);
    if (!range) {
      range = { texture: required(gl.createTexture()) };
      rangeTextures.set(key, range);
      gl.bindTexture(gl.TEXTURE_2D, range.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    } else gl.bindTexture(gl.TEXTURE_2D, range.texture);
    if (range.ranges !== ranges) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, width, height, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, ranges);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      range.ranges = ranges;
    }

  }

  function drawDistant(angularView: [number, number, number, number], sun?: Vector): void {
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, regolith);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
    gl.useProgram(distantProgram);
    gl.uniform4fv(distantViewLocation, angularView);
    gl.uniform1i(distantColorLocation, 2);
    gl.uniform1i(distantRangeLocation, 3);
    gl.uniform1i(distantMaterialLocation, 1);
    gl.uniform1i(distantDetailLocation, sun ? 1 : 0);
    if (sun) gl.uniform3fv(distantSunLocation, sun);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return {
    maxTextureSize,
    setRegolith(image) {
      lastFrame = undefined;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, regolith);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      const filter = gl.getExtension('EXT_texture_filter_anisotropic');
      if (filter) gl.texParameterf(gl.TEXTURE_2D, filter.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(12, gl.getParameter(filter.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    },
    retain(keys) {
      lastFrame = undefined;
      for (const budget of budgets.values()) window.clearTimeout(budget.timer);
      budgets.clear();
      for (const [key, mesh] of meshes) {
        if (keys.has(key)) continue;
        deleteMesh(mesh);
        meshes.delete(key);
      }
      for (const map of shadows.values()) map.lightKey = undefined;
      for (const map of distantShadows.values()) map.lightKey = undefined;
      for (const [key, range] of rangeTextures) {
        if (keys.has(key)) continue;
        gl.deleteTexture(range.texture);
        rangeTextures.delete(key);
      }
    },
    render(key, geometry, detailed, band, view, lighting, color, pixelRatio, distant, terrainTop) {
      if (gl.isContextLost() || !(view.width > 0 && view.height > 0)) return undefined;
      // Keep still views on the GPU between updates. The Sun moves slowly at real-time speed.
      const shadowQuality = lighting?.shadowQuality ?? 'normal';
      const profile = SHADOW_QUALITY[shadowQuality];
      const sun = lighting?.direction;
      const lightKey = `${key}/${detailed}/${shadowQuality}/${sun?.map((value) => Math.round(value * profile.directionSteps)).join(',') ?? 'neutral'}`;
      const horizonKey = lighting ? Math.round(lighting.horizonVisibility * 256) : 0;
      const frameKey = `${lightKey}/${distant.lightKey}/${horizonKey}/${band}/${pixelRatio}/${view.width}/${view.height}`;
      const frame = { key: frameKey, view, terrainTop };
      const now = performance.now();
      const previous = budgets.get(band);
      const still = sameView(previous?.frame, frameKey, view, terrainTop, pixelRatio);
      const restore = !!previous && previous.scale < 1 && now - previous.lastDraw >= 165;
      if (!restore && lastFrame && sameView(lastFrame, frameKey, view, terrainTop, pixelRatio)) return lastFrame.layer;
      const controller = previous?.controller ?? terrainResolution();
      const demandingQuality = lighting?.lightQuality === 'realistic' || shadowQuality === 'realistic' ? 'realistic' : shadowQuality;
      const moving = !!previous && !still && now - previous.lastDraw < 380;
      const scale = controller.update(now, moving, demandingQuality);
      window.clearTimeout(previous?.timer);
      const timer = scale < 1 ? window.setTimeout(onRedraw, 170) : undefined;
      const previousTop = previous?.top;
      const top = moving && previousTop !== undefined && previousTop < view.height && terrainTop - previousTop >= 2 &&
        terrainTop - previousTop < 128 ? previousTop : Math.max(0, Math.floor((terrainTop - 24) / 48) * 48);
      budgets.set(band, { frame, controller, scale, lastDraw: now, top, timer });
      const layerHeight = view.height - top;
      const width = Math.max(1, Math.round(view.width * pixelRatio * scale));
      const height = Math.max(1, Math.round(layerHeight * pixelRatio * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      let mesh = meshes.get(key);
      if (mesh?.geometry !== geometry) {
        if (mesh) deleteMesh(mesh);
        mesh = upload(gl, geometry);
        meshes.set(key, mesh);
      }
      gl.bindVertexArray(mesh.vao);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      const ppd = pixelsPerDegree(view) * view.exaggeration;
      const low = (view.horizonY - view.height) / ppd - 0.5;
      const high = (view.horizonY - terrainTop + 3) / ppd + 0.5;
      const visible = geometry.shadowBatches.filter((batch) => batch.highDeg >= low && batch.lowDeg <= high &&
        Math.abs(wrapDeg180(batch.azimuthDeg - view.lookAzDeg)) < view.hFovDeg / 2 + batch.halfAzimuthDeg + 1.5);
      // Quantize shadow updates independently of rendering, keeping pan and zoom responsive.
      let map: ShadowMap | undefined;
      let distantMap: ShadowMap | undefined;
      const useDistantMap = detailed && shadowQuality === 'realistic' && distantShadowAvailable;
      if (!useDistantMap) {
        const oldMap = distantShadows.get(band);
        if (oldMap) {
          deleteShadow(oldMap);
          distantShadows.delete(band);
        }
      }
      if (sun && lighting.horizonVisibility > 0) {
        const receivers = visible.map((batch) => batch.bounds);
        const previousMap = shadows.get(band);
        const previousDistantMap = distantShadows.get(band);
        const matrix = (previousMap?.lightKey === lightKey ? previousMap.matrix : undefined) ??
          (previousDistantMap?.lightKey === lightKey ? previousDistantMap.matrix : undefined) ?? lightFrame(sun);
        if (!shadow) {
          const pass = program(gl, shadowVertex, shadowFragment);
          shadow = { program: pass, light: gl.getUniformLocation(pass, 'uLightFrame'), volume: gl.getUniformLocation(pass, 'uShadowVolume') };
        }
        const size = Math.min(profile.size, maxShadowSize);
        const slope = shadowQuality === 'realistic' ? lighting.discSlope : 0;
        const nearMap = (resolution: number) => shadowMap(shadows, band, resolution, lightKey, matrix,
          geometry, NEAR_SHADOW_VOLUME, shadowQuality === 'realistic', receivers, slope);
        try {
          map = nearMap(size);
        } catch (error) {
          if (size <= SHADOW_QUALITY.normal.size) throw error;
          maxShadowSize = SHADOW_QUALITY.normal.size;
          map = nearMap(maxShadowSize);
        }
        if (useDistantMap) {
          try {
            distantMap = shadowMap(distantShadows, band, Math.min(3072, maxShadowSize), lightKey, matrix,
              geometry, DISTANT_SHADOW_VOLUME, true, receivers, slope);
          } catch {
            distantShadowAvailable = false;
          }
        }
      }
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const angularView: [number, number, number, number] = [
        view.lookAzDeg * RAD, 2 / (view.hFovDeg * RAD),
        (2 / RAD) * pixelsPerDegree(view) * view.exaggeration / layerHeight, 1 - 2 * (view.horizonY - top) / layerHeight,
      ];
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, width, Math.min(height, Math.ceil((view.height - terrainTop) * height / layerHeight) + 2));
      prepareDistant(key, band, distant, view, terrainTop);
      drawDistant(angularView, detailed ? sun : undefined);
      gl.bindVertexArray(mesh.vao);
      gl.enable(gl.DEPTH_TEST);
      const lightQuality = lighting ? (lighting.lightQuality === 'light' ? 1 : lighting.lightQuality === 'normal' ? 2 : 3) : 0;
      const terrain = terrainFor(lightQuality, profile.filter);
      gl.useProgram(terrain.shader);
      gl.uniform4fv(terrain.view, angularView);
      gl.uniform1f(terrain.radius, geometry.radiusM);
      gl.uniform1i(terrain.hasNearShadow, map ? 1 : 0);
      gl.uniform1i(terrain.hasDistantShadow, distantMap ? 1 : 0);
      gl.uniform1i(terrain.lightQuality, lightQuality);
      if (lighting) {
        gl.uniform1i(terrain.shadowFilter, profile.filter);
        gl.uniform3f(terrain.solarOptics, lighting.discSlope, lighting.irradiance, lighting.horizonVisibility);
        gl.uniform3fv(terrain.sun, lighting.direction);
        const matrix = map?.matrix ?? distantMap?.matrix;
        if (matrix) gl.uniformMatrix3fv(terrain.lightFrame, false, matrix);
      }
      gl.uniform3fv(terrain.color, color);
      gl.activeTexture(gl.TEXTURE0);
      // WebGL requires a complete texture even when the shader skips the shadow lookup.
      gl.bindTexture(gl.TEXTURE_2D, map?.texture ?? regolith);
      gl.uniform1i(terrain.shadow, 0);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, distantMap?.texture ?? regolith);
      gl.uniform1i(terrain.distantShadow, 4);
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, map?.texture ?? clearDepth);
      gl.uniform1i(terrain.fastShadow, 5);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, regolith);
      gl.uniform1i(terrain.regolith, 1);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      drawBatches(visible);
      gl.disable(gl.BLEND);
      gl.disable(gl.SCISSOR_TEST);
      const layer = { canvas, top };
      lastFrame = { ...frame, layer };
      return layer;
    },
    dispose() {
      for (const budget of budgets.values()) window.clearTimeout(budget.timer);
      for (const mesh of meshes.values()) deleteMesh(mesh);
      for (const map of shadows.values()) deleteShadow(map);
      for (const map of distantShadows.values()) deleteShadow(map);
      for (const { texture } of rangeTextures.values()) gl.deleteTexture(texture);
      for (const { texture } of panoramaTextures.values()) gl.deleteTexture(texture);
      for (const terrain of terrainPrograms.values()) gl.deleteProgram(terrain.shader);
      if (shadow) gl.deleteProgram(shadow.program);
      gl.deleteProgram(distantProgram);
      gl.deleteTexture(regolith);
      gl.deleteTexture(clearDepth);
      gl.deleteSampler(shadowSampler);
      canvas.width = canvas.height = 1;
    },
  };
}
