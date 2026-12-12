// Layer material: MeshStandardMaterial with injected colour modes, contour lines and wall shading.
import * as THREE from 'three'
import { COLORMAPS, rampTextureData } from '../data/colormaps.js'

export const MODE = { LAYER: 0, ELEV: 1, THICK: 2, DEPTH: 3 }

const rampCache = new Map()
export function rampTexture(name) {
  if (rampCache.has(name)) return rampCache.get(name)
  const tex = new THREE.DataTexture(rampTextureData(COLORMAPS[name].stops), 256, 1, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true; rampCache.set(name, tex); return tex
}

/** Shared uniforms object so every layer material follows the global colour mode. */
export function createSharedUniforms() {
  return {
    uMode: { value: MODE.LAYER },
    uRange: { value: new THREE.Vector2(-8400, 1300) },
    uRamp: { value: rampTexture('batlow') },
    uContour: { value: 0 },            // metres, 0 = off
    uWallDarken: { value: 0.88 },
    uHighlight: { value: 0 },
    // overlay fills (tenures, mines, CMA) drawn into a canvas texture in map space, painted on the land surface only
    uOverlay: { value: null },
    uOverlayOn: { value: 0 },
    uOverlayBounds: { value: new THREE.Vector4(-1, -1, 1, 1) }, // x0, y0, x1, y1 in scene km
    // LiDAR drape (scene/lidar.js): the May 2026 hillshade (grey + alpha) and a change grid (metres, half float, 0 = none)
    uLidarHs: { value: null },
    uLidarDz: { value: null },
    uLidarHsBounds: { value: new THREE.Vector4(0, 0, 1, 1) },
    uLidarDzBounds: { value: new THREE.Vector4(0, 0, 1, 1) },
    uLidarMode: { value: 0 },          // 0 off, 1 hillshade, 2 change, 3 both
    uLidarOpacity: { value: 1 },
    uDzScale: { value: 0.3 },          // metres of change at full colour
    uDzThreshold: { value: 0.05 },     // metres of change hidden
    uLidarDzMix: { value: 1 },         // 0..1 fade of the change colours (the chapter 11 entry animation)
  }
}
export const LIDAR_UNIFORM_KEYS = ['uLidarHs', 'uLidarDz', 'uLidarHsBounds', 'uLidarDzBounds', 'uLidarMode', 'uLidarOpacity', 'uDzScale', 'uDzThreshold', 'uLidarDzMix']

/**
 * LiDAR drape snippets, applied to the land surface before the overlay fills: the hillshade multiplies the base colour
 * (nothing where its alpha is 0), the change grid paints lowering red rgb(170,60,39) and rise blue rgb(39,92,109)
 * (linear values here) through transparent below the threshold.
 */
export const LIDAR_GLSL = {
  uniforms: `uniform sampler2D uLidarHs; uniform sampler2D uLidarDz; uniform vec4 uLidarHsBounds; uniform vec4 uLidarDzBounds; uniform float uLidarMode; uniform float uLidarOpacity; uniform float uDzScale; uniform float uDzThreshold; uniform float uLidarDzMix;`,
  apply: `if (uLidarMode > 0.5) {
          vec2 huv = (vWorldXY - uLidarHsBounds.xy) / (uLidarHsBounds.zw - uLidarHsBounds.xy);
          if (all(greaterThan(huv, vec2(0.0))) && all(lessThan(huv, vec2(1.0)))) {
            vec4 lhs = texture2D(uLidarHs, huv);
            if (lhs.a > 0.02) {
              if (uLidarMode < 1.5 || uLidarMode > 2.5) base = mix(base, base * (0.4 + lhs.r), uLidarOpacity * lhs.a);
              if (uLidarMode > 1.5) {
                vec2 duv = (vWorldXY - uLidarDzBounds.xy) / (uLidarDzBounds.zw - uLidarDzBounds.xy);
                if (all(greaterThan(duv, vec2(0.0))) && all(lessThan(duv, vec2(1.0)))) {
                  float dz = texture2D(uLidarDz, duv).r;
                  if (abs(dz) >= uDzThreshold) {
                    float dt = clamp(abs(dz) / uDzScale, 0.0, 1.0);
                    vec3 dc = dz < 0.0 ? vec3(0.410, 0.042, 0.016) : vec3(0.016, 0.106, 0.154);
                    base = mix(base, dc, uLidarDzMix * uLidarOpacity * lhs.a * (0.25 + 0.75 * pow(dt, 0.7)));
                  }
                }
              }
            }
          }
        }`,
}

/** GLSL snippets shared by the layer material and the context terrain so overlays look identical on both. */
export const OVERLAY_GLSL = {
  uniforms: `uniform sampler2D uOverlay; uniform float uOverlayOn; uniform vec4 uOverlayBounds; varying vec2 vWorldXY;`,
  vertex: `vWorldXY = (modelMatrix * vec4(position, 1.0)).xy;`,
  apply: `if (uOverlayOn > 0.0) {
          vec2 ouv = (vWorldXY - uOverlayBounds.xy) / (uOverlayBounds.zw - uOverlayBounds.xy);
          if (all(greaterThan(ouv, vec2(0.0))) && all(lessThan(ouv, vec2(1.0)))) {
            vec4 o = texture2D(uOverlay, ouv);
            base = mix(base, o.rgb, o.a * uOverlayOn);
          }
        }`,
}

export function createLayerMaterial(color, shared, opts = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color), roughness: 0.82, metalness: 0.0, flatShading: false,
    side: THREE.FrontSide, clipShadows: true, transparent: false, opacity: 1,
    ...opts,
  })
  mat.userData.uLayerColor = { value: new THREE.Color(color) }
  mat.userData.uHighlight = { value: 0 }
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared)
    shader.uniforms.uLayerColor = mat.userData.uLayerColor
    shader.uniforms.uHighlight = mat.userData.uHighlight
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aThick; attribute float aKind; attribute float aGround;
        varying float vElev; varying float vThick; varying float vKind; varying float vGround; varying vec2 vWorldXY;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vElev = position.z * 1000.0; vThick = aThick; vKind = aKind; vGround = aGround;
        ${OVERLAY_GLSL.vertex}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform int uMode; uniform vec2 uRange; uniform sampler2D uRamp; uniform float uContour;
        uniform float uWallDarken; uniform vec3 uLayerColor; uniform float uHighlight;
        uniform sampler2D uOverlay; uniform float uOverlayOn; uniform vec4 uOverlayBounds;
        ${LIDAR_GLSL.uniforms}
        varying float vElev; varying float vThick; varying float vKind; varying float vGround; varying vec2 vWorldXY;
        vec3 rampColor(float t) { return texture2D(uRamp, vec2(clamp(t, 0.001, 0.999), 0.5)).rgb; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 base = uLayerColor;
        if (uMode == 1) base = rampColor((vElev - uRange.x) / (uRange.y - uRange.x));
        else if (uMode == 2) base = rampColor((vThick - uRange.x) / (uRange.y - uRange.x));
        if (vKind > 1.5) base *= uWallDarken;
        if (uContour > 0.0 && vKind < 0.5) {
          float f = vElev / uContour; float g = fract(f); float d = min(g, 1.0 - g);
          float aw = max(fwidth(f), 1e-4);
          float line = 1.0 - smoothstep(aw * 0.6, aw * 1.6, d);
          line *= 1.0 - smoothstep(0.15, 0.45, aw);   // fade where contours would merge into solid dark
          base = mix(base, base * 0.45, line * 0.85);
        }
        if (vGround > 0.5) { ${LIDAR_GLSL.apply} ${OVERLAY_GLSL.apply} }
        base = mix(base, vec3(1.0), uHighlight * 0.35);
        diffuseColor.rgb = base;`)
  }
  mat.customProgramCacheKey = () => 'geo-layer'
  return mat
}

/** Material for section caps and fence ribbons: same colour modes, double sided, no clipping. */
export function createCapMaterial(color, shared) {
  const m = createLayerMaterial(color, shared, { side: THREE.DoubleSide, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  m.userData.isCap = true
  return m
}
