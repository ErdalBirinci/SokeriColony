import { diamondPath, project, screenToTile, visibleBounds } from './iso.js';
import { REGIONS, RES, RESOURCES, STRUCTURE, TILE } from '../core/content.js';
import { buildStructureDetail } from './structures.js';

/*
 * SokeriColony 3D renderer.
 *
 * The simulation stays 2D on a tile grid, but the world is drawn as a real GPU
 * scene: extruded structures with per-face lighting, a shadow map, HDR emissive
 * accents, additive particles and a post chain (bloom, ACES tonemap, age grade,
 * vignette, grain). The camera is the same affine isometric projection the rest
 * of the game uses, so picking, minimap and every overlay keep working.
 */

const ZK = 32; // height pixels per tile, used for world-space shadow maths

const C = {
  bgTop: [0.055, 0.045, 0.080],
  bgBottom: [0.012, 0.010, 0.020],
  tissue: [0.208, 0.176, 0.238],
  tissueAlt: [0.224, 0.190, 0.252],
  vessel: [0.258, 0.132, 0.170],
  capillary: [0.262, 0.196, 0.196],
  airway: [0.150, 0.222, 0.264],
  calcified: [0.206, 0.210, 0.228],
  graphite: [0.100, 0.092, 0.136],
  steel: [0.200, 0.205, 0.262],
};

// Physical heights in renderer units (32 = one tile). Buildings need real
// vertical mass or their machinery reads as props on a plate.
const HEIGHTS = {
  mitochondrion: 44,
  muscle_plant: 66,
  ketone_generator: 68,
  lactate_fermenter: 64,
  glycogen_depot: 68,
  enzyme_refinery: 66,
  vesicle_silo: 62,
  insulin_gate: 38,
  glucose_pump: 44,
  alveolar_vent: 48,
  adipose_tap: 38,
  waste_vent: 30,
  habitat: 58,
  stem_vat: 62,
  sensor_tower: 96,
  signal_array: 82,
  repair_nexus: 54,
  immune_barracks: 62,
  brain_citadel: 120,
};

const REGION_LABEL_POS = {
  brain: [26, 3],
  liver: [8, 21],
  muscle: [38, 21],
  bloodstream: [20, 31],
};

const REGION_LINE = {
  brain: 'rgba(150, 170, 255, 0.5)',
  liver: 'rgba(240, 190, 110, 0.45)',
  muscle: 'rgba(255, 130, 140, 0.45)',
  bloodstream: 'rgba(120, 210, 230, 0.18)',
};

/** Per-age post grade: tint, saturation, bloom strength, vignette. */
const GRADES = [
  { tint: [1.06, 0.99, 0.92], sat: 1.04, bloom: 0.3, vig: 0.9 },   // Infancy  - warm
  { tint: [1.00, 0.99, 1.04], sat: 1.00, bloom: 0.32, vig: 0.9 },  // Puberty  - hormonal
  { tint: [0.97, 1.02, 1.05], sat: 1.00, bloom: 0.32, vig: 0.95 }, // Growth   - clinical
  { tint: [0.94, 0.99, 1.10], sat: 0.96, bloom: 0.38, vig: 1.0 },  // Maturity - cold
  { tint: [1.02, 0.94, 1.03], sat: 0.98, bloom: 0.42, vig: 1.05 }, // Winter   - violet
];

/* ------------------------------------------------------------------ utils */

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function mix3(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function scale3(a, k) {
  return [a[0] * k, a[1] * k, a[2] * k];
}

function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function multiply(out, a, b) {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
}

function ortho(out, l, r, b, t, n, f) {
  out.fill(0);
  out[0] = 2 / (r - l);
  out[5] = 2 / (t - b);
  out[10] = -2 / (f - n);
  out[12] = -(r + l) / (r - l);
  out[13] = -(t + b) / (t - b);
  out[14] = -(f + n) / (f - n);
  out[15] = 1;
}

function lookAt(out, eye, center, up) {
  let zx = eye[0] - center[0];
  let zy = eye[1] - center[1];
  let zz = eye[2] - center[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
}

/* --------------------------------------------------------------- geometry */

function meshData(positions, normals, uvs, indices) {
  const verts = positions.length / 3;
  const data = new Float32Array(verts * 8);
  for (let i = 0; i < verts; i++) {
    data[i * 8 + 0] = positions[i * 3 + 0];
    data[i * 8 + 1] = positions[i * 3 + 1];
    data[i * 8 + 2] = positions[i * 3 + 2];
    data[i * 8 + 3] = normals[i * 3 + 0];
    data[i * 8 + 4] = normals[i * 3 + 1];
    data[i * 8 + 5] = normals[i * 3 + 2];
    data[i * 8 + 6] = uvs ? uvs[i * 2 + 0] : 0;
    data[i * 8 + 7] = uvs ? uvs[i * 2 + 1] : 0;
  }
  return { data, indices: new Uint16Array(indices) };
}

function makeCube() {
  const p = [];
  const n = [];
  const idx = [];
  const faces = [
    { n: [0, 0, 1], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
    { n: [0, 0, -1], v: [[0, 1, 0], [1, 1, 0], [1, 0, 0], [0, 0, 0]] },
    { n: [1, 0, 0], v: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
    { n: [-1, 0, 0], v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
    { n: [0, 1, 0], v: [[1, 1, 1], [1, 1, 0], [0, 1, 0], [0, 1, 1]] },
    { n: [0, -1, 0], v: [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]] },
  ];
  faces.forEach((f, fi) => {
    for (const v of f.v) {
      p.push(v[0], v[1], v[2]);
      n.push(f.n[0], f.n[1], f.n[2]);
    }
    const b = fi * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  return meshData(p, n, null, idx);
}

function makeCylinder(segments = 14) {
  const p = [];
  const n = [];
  const idx = [];
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const x0 = 0.5 + Math.cos(a0) * 0.5;
    const y0 = 0.5 + Math.sin(a0) * 0.5;
    const x1 = 0.5 + Math.cos(a1) * 0.5;
    const y1 = 0.5 + Math.sin(a1) * 0.5;
    const b = p.length / 3;
    p.push(x0, y0, 0, x1, y1, 0, x1, y1, 1, x0, y0, 1);
    n.push(Math.cos(a0), Math.sin(a0), 0, Math.cos(a1), Math.sin(a1), 0, Math.cos(a1), Math.sin(a1), 0, Math.cos(a0), Math.sin(a0), 0);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const cap = p.length / 3;
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    p.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5, 1);
    n.push(0, 0, 1);
  }
  for (let i = 1; i < segments - 1; i++) idx.push(cap, cap + i, cap + i + 1);
  return meshData(p, n, null, idx);
}

function makeQuad() {
  return meshData(
    [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
    [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    [0, 0, 1, 0, 1, 1, 0, 1],
    [0, 1, 2, 0, 2, 3],
  );
}

/* ---------------------------------------------------------------- shaders */

const GROUND_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=2) in vec3 iOffset;
layout(location=3) in vec4 iData;
uniform vec2 uRes;
uniform vec2 uCam;
uniform float uZoom;
out vec3 vWorld;
out vec2 vUV;
out vec4 vData;
void main() {
  vec3 p = aPos + iOffset;
  float sx = (p.x - p.y) * 32.0;
  float sy = (p.x + p.y) * 16.0;
  vec2 sp = vec2(sx, sy) * uZoom + uCam + uRes * 0.5;
  gl_Position = vec4(sp.x / uRes.x * 2.0 - 1.0, 1.0 - sp.y / uRes.y * 2.0,
                     clamp(1.0 - (p.x + p.y) * 0.011, 0.0, 1.0), 1.0);
  vWorld = p;
  vUV = aPos.xy;
  vData = iData;
}`;

const GROUND_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec2 vUV;
in vec4 vData;
uniform sampler2D uShadow;
uniform mat4 uLightVP;
uniform vec2 uMapSize;
uniform float uTime;
uniform float uContrast;
out vec4 outColor;

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash2(i);
  float b = hash2(i + vec2(1.0, 0.0));
  float c = hash2(i + vec2(0.0, 1.0));
  float d = hash2(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float shadowAt(vec3 w) {
  vec3 sc = (uLightVP * vec4(w, 1.0)).xyz * 0.5 + 0.5;
  if (sc.x < 0.002 || sc.x > 0.998 || sc.y < 0.002 || sc.y > 0.998) return 1.0;
  float texel = 1.0 / 1024.0;
  float sum = 0.0;
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) {
      float d = texture(uShadow, sc.xy + vec2(float(i), float(j)) * texel).r;
      sum += (sc.z - 0.0022 > d) ? 0.0 : 1.0;
    }
  }
  return sum / 9.0;
}

void main() {
  float type = vData.x;
  float region = vData.y;
  float ao = vData.z;
  float checker = vData.w;

  // Soft pastel tissue: one continuous organic surface, no checkerboard.
  vec3 base = vec3(0.248, 0.210, 0.280);
  if (type > 0.5 && type < 1.5) base = vec3(0.292, 0.150, 0.192);
  else if (type > 1.5 && type < 2.5) base = vec3(0.298, 0.222, 0.222);
  else if (type > 2.5 && type < 3.5) base = vec3(0.172, 0.252, 0.300);
  else if (type > 3.5) base = vec3(0.234, 0.238, 0.260);

  vec3 tint = vec3(0.0);
  if (region > 0.5 && region < 1.5) tint = vec3(0.212, 0.176, 0.322);
  else if (region > 1.5 && region < 2.5) tint = vec3(0.300, 0.222, 0.156);
  else if (region > 2.5) tint = vec3(0.300, 0.170, 0.190);
  base = mix(base, tint, region > 0.5 ? 0.30 : 0.0);

  // Only a slow tone drift: fine noise reads as grid lines at this zoom.
  base *= 0.94 + valueNoise(vWorld.xy * 0.55) * 0.12;

  vec2 q = vUV - 0.5;
  vec3 col = base;

  // One soft pip per cell: a graph-paper dot instead of a diamond lattice.
  float pip = smoothstep(0.050, 0.006, length(q));
  col += vec3(0.20, 0.24, 0.30) * pip * 0.34;

  vec2 cell = vec2(vWorld.x, vWorld.y);
  if (type > 0.5 && type < 1.5) {
    float pulse = 0.55 + 0.45 * sin(uTime * 2.1 + cell.x * 1.3 + cell.y * 0.7);
    float band = exp(-pow((vUV.y - 0.5) * 5.2, 2.0));
    col += vec3(0.52, 0.10, 0.18) * band * pulse * 0.42;
  } else if (type > 2.5 && type < 3.5) {
    float glow = exp(-pow(length(q) * 3.2, 2.0));
    col += vec3(0.10, 0.40, 0.50) * glow * (0.34 + 0.16 * sin(uTime * 1.4 + cell.y));
  } else if (type > 3.5) {
    float crack = smoothstep(0.02, 0.0, abs(fract(vUV.x * 2.0 + vUV.y * 1.3) - 0.5));
    col += vec3(0.14, 0.15, 0.18) * crack * 0.42;
  }

  float shadow = shadowAt(vWorld);
  col *= mix(0.38, 1.0, shadow);
  col *= mix(0.74, 1.0, clamp(ao, 0.0, 1.0));
  if (uContrast > 0.5) col = pow(col, vec3(1.05)) * 1.1;

  // The host floor dissolves into the dark instead of ending on a hard edge.
  float dEdge = min(min(vWorld.x, uMapSize.x - vWorld.x), min(vWorld.y, uMapSize.y - vWorld.y));
  outColor = vec4(col, smoothstep(-0.2, 1.9, dEdge));
}`;

const MESH_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 iOffset;
layout(location=3) in vec3 iScale;
layout(location=4) in vec4 iColor;
layout(location=5) in vec4 iEmissive;
layout(location=6) in vec4 iMisc;
uniform vec2 uRes;
uniform vec2 uCam;
uniform float uZoom;
out vec3 vColor;
out vec3 vEmissive;
out vec3 vNormal;
out vec3 vWorld;
out float vMat;
out float vSeed;
out float vHeight;
out vec3 vLocal;

void main() {
  float rot = iMisc.x;
  float c = cos(rot);
  float s = sin(rot);
  vec2 l = aPos.xy - 0.5;
  vec2 rl = vec2(l.x * c - l.y * s, l.x * s + l.y * c);
  vec2 xy = rl * iScale.xy + iOffset.xy;
  float z = aPos.z * iScale.z + iOffset.z;

  vec3 n = aNormal;
  n.xy = vec2(n.x * c - n.y * s, n.x * s + n.y * c);

  float sx = (xy.x - xy.y) * 32.0;
  float sy = (xy.x + xy.y) * 16.0 - z;
  vec2 sp = vec2(sx, sy) * uZoom + uCam + uRes * 0.5;
  float depth = (xy.x + xy.y) + z / 40.0;

  gl_Position = vec4(sp.x / uRes.x * 2.0 - 1.0, 1.0 - sp.y / uRes.y * 2.0,
                     clamp(1.0 - depth * 0.011, 0.0, 1.0), 1.0);

  vColor = iColor.rgb;
  vMat = iColor.a;
  vEmissive = iEmissive.rgb * iEmissive.a;
  vNormal = normalize(n);
  vWorld = vec3(xy, z / 32.0);
  vSeed = iMisc.w;
  vHeight = aPos.z;
  vLocal = aPos;
}`;

const MESH_FS = `#version 300 es
precision highp float;
in vec3 vColor;
in vec3 vEmissive;
in vec3 vNormal;
in vec3 vWorld;
in float vMat;
in float vSeed;
in float vHeight;
in vec3 vLocal;
uniform vec3 uLight;
uniform float uTime;
uniform float uContrast;
uniform float uFlat;
out vec4 outColor;

void main() {
  if (uFlat > 0.5) {
    outColor = vec4(vColor, 1.0);
    return;
  }
  vec3 n = normalize(vNormal);
  float diff = max(dot(n, uLight), 0.0);
  float hemi = 0.30 + 0.12 * n.z;
  float spec = 0.0;
  if (vMat > 0.5) {
    vec3 h = normalize(uLight + vec3(0.0, 0.0, 1.0));
    spec = pow(max(dot(n, h), 0.0), vMat > 1.5 ? 110.0 : 40.0) * (vMat > 1.5 ? 1.5 : 0.32);
  }
  float rim = pow(1.0 - abs(n.z), 3.0) * 0.10;
  vec3 col = vColor * (hemi + diff * 1.02);
  // Glass is a cool pane with a sky gradient, never a black hole.
  if (vMat > 2.0) col = vec3(0.052, 0.108, 0.132) + vec3(0.030, 0.052, 0.062) * smoothstep(0.2, 0.9, vHeight);
  // Roofs read as a lighter lid so the silhouette stays toy-like and readable.
  if (n.z > 0.5) col = vColor * 0.62 + vec3(0.008, 0.008, 0.014);
  if (abs(n.z) < 0.5) {
    col *= mix(0.74, 1.0, smoothstep(0.0, 0.55, vHeight));
    // Rounded-looking edges: a soft bevel highlight on every vertical corner.
    float bevel = smoothstep(0.10, 0.0, min(min(vLocal.x, 1.0 - vLocal.x), min(vLocal.y, 1.0 - vLocal.y)));
    col += vec3(0.055, 0.070, 0.090) * bevel;
    // Panel seams: thin dark lines every third of the facade.
    float g = fract(vLocal.z * 3.0 + 0.02);
    float seam = 1.0 - smoothstep(0.0, 0.03, min(g, 1.0 - g));
    col *= 1.0 - seam * 0.28;
    // A lit service band and a bright top cap give the facade a second read
    // at gameplay distance without adding geometry.
    float band = 1.0 - smoothstep(0.0, 0.022, abs(vHeight - 0.56));
    col += vColor * band * 0.45 + vec3(0.014, 0.030, 0.038) * band;
    float cap = smoothstep(0.055, 0.0, vHeight - 0.945);
    col += vColor * cap * 0.28;
  }
  col += spec * vec3(0.82, 0.94, 1.0);
  col += vEmissive * 0.45 * (0.9 + 0.1 * sin(uTime * 2.0 + vSeed * 6.283));
  col += rim * vec3(0.35, 0.62, 0.86);
  if (uContrast > 0.5) col = pow(col, vec3(1.12)) * 1.22;
  outColor = vec4(col, 1.0);
}`;

const SHADOW_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=2) in vec3 iOffset;
layout(location=3) in vec3 iScale;
layout(location=6) in vec4 iMisc;
uniform mat4 uLightVP;
void main() {
  float rot = iMisc.x;
  float c = cos(rot);
  float s = sin(rot);
  vec2 l = aPos.xy - 0.5;
  vec2 rl = vec2(l.x * c - l.y * s, l.x * s + l.y * c);
  vec2 xy = rl * iScale.xy + iOffset.xy;
  float z = aPos.z * iScale.z + iOffset.z;
  gl_Position = uLightVP * vec4(xy, z / 32.0, 1.0);
}`;

const SHADOW_FS = `#version 300 es
precision mediump float;
out vec4 outColor;
void main() { outColor = vec4(1.0); }`;

const PARTICLE_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aColor;
uniform vec2 uRes;
uniform vec2 uCam;
uniform float uZoom;
uniform float uDpr;
out vec4 vColor;
void main() {
  float sx = (aPos.x - aPos.y) * 32.0;
  float sy = (aPos.x + aPos.y) * 16.0 - aPos.z;
  vec2 sp = vec2(sx, sy) * uZoom + uCam + uRes * 0.5;
  float depth = (aPos.x + aPos.y) + aPos.z / 40.0;
  gl_Position = vec4(sp.x / uRes.x * 2.0 - 1.0, 1.0 - sp.y / uRes.y * 2.0,
                     clamp(1.0 - depth * 0.011, 0.0, 1.0), 1.0);
  gl_PointSize = clamp(aColor.a * uZoom * uDpr * 0.5, 1.0, 13.0);
  vColor = aColor;
}`;

const PARTICLE_FS = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 outColor;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  float core = exp(-r * r * 4.5);
  outColor = vec4(vColor.rgb * core, core * 0.9);
}`;

const FS_TRI_VS = `#version 300 es
out vec2 vUV;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uScene;
out vec4 outColor;
void main() {
  vec3 c = texture(uScene, vUV).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float k = smoothstep(0.85, 1.7, l);
  outColor = vec4(c * k, 1.0);
}`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 outColor;
void main() {
  float w[5];
  w[0] = 0.227027;
  w[1] = 0.194594;
  w[2] = 0.121621;
  w[3] = 0.054054;
  w[4] = 0.016216;
  vec3 sum = texture(uTex, vUV).rgb * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 o = uDir * float(i);
    sum += texture(uTex, vUV + o).rgb * w[i];
    sum += texture(uTex, vUV - o).rgb * w[i];
  }
  outColor = vec4(sum, 1.0);
}`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uTint;
uniform float uSat;
uniform float uBloomStrength;
uniform float uVignette;
uniform float uStress;
uniform float uRaw;
out vec4 outColor;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec2 uv = vUV;
  vec2 d = uv - 0.5;
  float r2 = dot(d, d);

  vec3 bg = mix(vec3(0.012, 0.010, 0.020), vec3(0.055, 0.045, 0.080), pow(1.0 - uv.y, 1.5));
  bg += vec3(0.050, 0.030, 0.070) * exp(-r2 * 5.0);

  float ca = 0.00035 + uStress * 0.0022;
  vec2 off = d * ca * 3.0;
  vec3 scene;
  scene.r = texture(uScene, uv + off).r;
  scene.g = texture(uScene, uv).g;
  scene.b = texture(uScene, uv - off).b;
  float cover = texture(uScene, uv).a;
  vec3 col = mix(bg, scene, cover);

  if (uRaw > 0.5) {
    outColor = vec4(col, 1.0);
    return;
  }

  col += texture(uBloom, uv).rgb * uBloomStrength;
  // Gentle shoulder: keep the pastel mids open, protect the bright roofs.
  col *= 1.95;
  col = col / (1.0 + col * 0.34);

  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSat * 1.22);
  col *= uTint;
  col = (col - 0.40) * 1.04 + 0.40;

  float vig = smoothstep(1.30, 0.30, length(d) * 1.62);
  col *= mix(1.0, vig, uVignette * 0.8);

  float grain = fract(sin(dot(uv * uRes + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  col += grain * 0.006;

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

/* --------------------------------------------------------------- renderer */

export class Renderer3D {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl;
    this.cam = { x: 0, y: 0, zoom: 1.1, targetZoom: 1.1 };
    this.hover = null;
    this.time = 0;
    this.contrast = false;
    this.maxDpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = 1;
    this.w = 1;
    this.h = 1;
    this.frameAvg = 16;
    this.adaptAvg = 16;
    this.adaptTimer = 0;
    this.renderScale = 1;
    this.lightVP = new Float32Array(16);
    this.lightDir = new Float32Array([-0.46, -0.55, 0.79]);
    this.lightDir[0] = 0.499;
    this.lightDir[1] = 0.419;
    this.lightDir[2] = 0.758;

    this.debugRaw = new URLSearchParams(location.search).get('raw') === '1';
    this.debugFlat = new URLSearchParams(location.search).get('flat') === '1';
    this.float = !!gl.getExtension('EXT_color_buffer_float');
    if (this.float) gl.getExtension('OES_texture_float_linear');

    this.prog = {
      ground: this.program(GROUND_VS, GROUND_FS),
      mesh: this.program(MESH_VS, MESH_FS),
      shadow: this.program(SHADOW_VS, SHADOW_FS),
      particle: this.program(PARTICLE_VS, PARTICLE_FS),
      bright: this.program(FS_TRI_VS, BRIGHT_FS),
      blur: this.program(FS_TRI_VS, BLUR_FS),
      composite: this.program(FS_TRI_VS, COMPOSITE_FS),
    };
    this.emptyVao = gl.createVertexArray();

    this.buildGeometry();
    this.buildShadow();
    this.buildTargets(1, 1);
    this.buildHud();

    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearColor(0, 0, 0, 0);

    this.meshCapacity = 0;
    this.groundCapacity = 0;
    this.particleCapacity = 0;
    this.resize();
  }

  /* ------------------------------------------------------------- plumbing */

  program(vsSrc, fsSrc) {
    const gl = this.gl;
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error('Shader compile failed: ' + gl.getShaderInfoLog(sh));
      }
      return sh;
    };
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Program link failed: ' + gl.getProgramInfoLog(p));
    }
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
    }
    return { program: p, u };
  }

  buildGeometry() {
    const gl = this.gl;
    const make = (mesh, instCapacity, layout) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
      const inst = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      gl.bufferData(gl.ARRAY_BUFFER, instCapacity * layout.stride * 4, gl.DYNAMIC_DRAW);
      for (const a of layout.attrs) {
        gl.enableVertexAttribArray(a.loc);
        gl.vertexAttribPointer(a.loc, a.size, gl.FLOAT, false, layout.stride * 4, a.offset * 4);
        gl.vertexAttribDivisor(a.loc, 1);
      }
      gl.bindVertexArray(null);
      return { vao, inst, count: mesh.indices.length, capacity: instCapacity };
    };

    this.cube = make(makeCube(), 0, {
      stride: 18,
      attrs: [
        { loc: 2, size: 3, offset: 0 },
        { loc: 3, size: 3, offset: 3 },
        { loc: 4, size: 4, offset: 6 },
        { loc: 5, size: 4, offset: 10 },
        { loc: 6, size: 4, offset: 14 },
      ],
    });
    this.cylinder = make(makeCylinder(), 0, {
      stride: 18,
      attrs: [
        { loc: 2, size: 3, offset: 0 },
        { loc: 3, size: 3, offset: 3 },
        { loc: 4, size: 4, offset: 6 },
        { loc: 5, size: 4, offset: 10 },
        { loc: 6, size: 4, offset: 14 },
      ],
    });
    this.quad = make(makeQuad(), 2048, {
      stride: 8,
      attrs: [
        { loc: 2, size: 3, offset: 0 },
        { loc: 3, size: 4, offset: 4 },
      ],
    });

    const pvao = gl.createVertexArray();
    gl.bindVertexArray(pvao);
    const pbuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pbuf);
    gl.bufferData(gl.ARRAY_BUFFER, 320 * 8 * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12);
    gl.bindVertexArray(null);
    this.particles = { vao: pvao, inst: pbuf, capacity: 320 };

    this.meshData = new Float32Array(4096 * 18);
    this.cylData = new Float32Array(1024 * 18);
    this.groundData = new Float32Array(2048 * 8);
    this.particleData = new Float32Array(320 * 8);
  }

  ensureInstances(which, needed) {
    if (which.capacity >= needed) return;
    let cap = Math.max(256, which.capacity || 256);
    while (cap < needed) cap *= 2;
    const stride = which === this.quad ? 8 : 18;
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, which.inst);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, cap * stride * 4, this.gl.DYNAMIC_DRAW);
    which.capacity = cap;
  }

  buildShadow() {
    const gl = this.gl;
    const size = 1024;
    this.shadowSize = size;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.shadowTex = tex;
    this.shadowFbo = ok ? fbo : null;
  }

  buildTargets(w, h) {
    const gl = this.gl;
    const dispose = (t) => {
      if (!t) return;
      gl.deleteFramebuffer(t.fbo);
      gl.deleteTexture(t.tex);
    };
    dispose(this.scene);
    dispose(this.bloomA);
    dispose(this.bloomB);

    const colorFormat = this.float ? gl.RGBA16F : gl.RGBA8;
    const colorType = this.float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;

    const target = (tw, th, filter) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, colorFormat, tw, th, 0, gl.RGBA, colorType, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { fbo, tex, w: tw, h: th };
    };

    this.scene = target(w, h, gl.LINEAR);
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    if (this.sceneDepth) gl.deleteRenderbuffer(this.sceneDepth);
    this.sceneDepth = depth;

    // The whole frame is drawn into a multisampled buffer and resolved into
    // `scene` before bloom, so tile diamonds and roof edges stop stair-stepping.
    if (this.msaa) {
      gl.deleteFramebuffer(this.msaa.fbo);
      gl.deleteRenderbuffer(this.msaa.color);
      gl.deleteRenderbuffer(this.msaa.depth);
      this.msaa = null;
    }
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
    if (samples >= 2) {
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      const colorRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, colorRb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, colorFormat, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colorRb);
      const depthRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        this.msaa = { fbo, color: colorRb, depth: depthRb, w, h };
      } else {
        gl.deleteFramebuffer(fbo);
        gl.deleteRenderbuffer(colorRb);
        gl.deleteRenderbuffer(depthRb);
      }
    }

    const bw = Math.max(160, Math.floor(w / 4));
    const bh = Math.max(90, Math.floor(h / 4));
    this.bloomA = target(bw, bh, gl.LINEAR);
    this.bloomB = target(bw, bh, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  buildHud() {
    const hud = document.createElement('canvas');
    hud.setAttribute('aria-hidden', 'true');
    hud.style.position = 'absolute';
    hud.style.inset = '0';
    hud.style.width = '100%';
    hud.style.height = '100%';
    hud.style.pointerEvents = 'none';
    hud.style.zIndex = '1';
    this.canvas.parentNode.insertBefore(hud, this.canvas.nextSibling);
    this.canvas.parentNode.classList.add('gl');
    this.hud = hud;
    this.hudCtx = hud.getContext('2d');
  }

  /** Keep the frame under budget on weak GPUs by stepping the render scale. */
  adapt(frameMs) {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return;
    this.adaptAvg = this.adaptAvg * 0.92 + Math.min(80, frameMs) * 0.08;
    this.adaptTimer += frameMs;
    if (this.adaptTimer < 2000) return;
    this.adaptTimer = 0;
    if (this.adaptAvg > 23 && this.renderScale > 0.75) {
      this.renderScale = Math.max(0.75, this.renderScale - 0.05);
      this.resize();
    } else if (this.adaptAvg < 14 && this.renderScale < 1) {
      this.renderScale = Math.min(1, this.renderScale + 0.1);
      this.resize();
    }
  }

  resize() {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const budget = Math.sqrt(3400000 / (w * h)) * this.renderScale;
    const dpr = Math.max(0.55, Math.min(this.maxDpr, budget));
    if (w === this.w && h === this.h && Math.abs(dpr - this.dpr) < 0.02 && this.canvas.width) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    const hudDpr = Math.min(2, window.devicePixelRatio || 1);
    this.hud.width = Math.round(w * hudDpr);
    this.hud.height = Math.round(h * hudDpr);
    this.hudDpr = hudDpr;
    this.buildTargets(this.canvas.width, this.canvas.height);
  }

  pick(clientX, clientY) {
    return screenToTile(this.cam, this.canvas, clientX, clientY);
  }

  /* ------------------------------------------------------------ instances */

  pushMesh(x, y, z, sx, sy, sz, color, mat, emissive, eIntensity, rot, seed) {
    if (this.meshCount >= this.meshData.length / 18) {
      const bigger = new Float32Array(this.meshData.length * 2);
      bigger.set(this.meshData);
      this.meshData = bigger;
    }
    const d = this.meshData;
    let o = this.meshCount * 18;
    d[o++] = x; d[o++] = y; d[o++] = z;
    d[o++] = sx; d[o++] = sy; d[o++] = sz;
    d[o++] = color[0]; d[o++] = color[1]; d[o++] = color[2]; d[o++] = mat;
    d[o++] = emissive[0]; d[o++] = emissive[1]; d[o++] = emissive[2]; d[o++] = eIntensity;
    d[o++] = rot; d[o++] = 1; d[o++] = 0; d[o++] = seed;
    this.meshCount++;
  }

  pushCyl(x, y, z, sx, sy, sz, color, mat, emissive, eIntensity, rot, seed) {
    if (this.cylCount >= this.cylData.length / 18) {
      const bigger = new Float32Array(this.cylData.length * 2);
      bigger.set(this.cylData);
      this.cylData = bigger;
    }
    const d = this.cylData;
    let o = this.cylCount * 18;
    d[o++] = x; d[o++] = y; d[o++] = z;
    d[o++] = sx; d[o++] = sy; d[o++] = sz;
    d[o++] = color[0]; d[o++] = color[1]; d[o++] = color[2]; d[o++] = mat;
    d[o++] = emissive[0]; d[o++] = emissive[1]; d[o++] = emissive[2]; d[o++] = eIntensity;
    d[o++] = rot; d[o++] = 1; d[o++] = 0; d[o++] = seed;
    this.cylCount++;
  }

  buildInstances(state, ui) {
    const gl = this.gl;
    this.meshCount = 0;
    this.cylCount = 0;
    this.groundCount = 0;
    this.particleCount = 0;
    const t = this.time;
    const zoom = this.cam.zoom;

    /* ---- ground: visible tiles only ---- */
    const b = visibleBounds(this.cam, this.canvas, state.map.w, state.map.h);
    const occ = this.occlusion(state);
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        const i = y * state.map.w + x;
        // Zooming out can expose more tiles than the initial scratch buffer.
        if (this.groundCount >= this.groundData.length / 8) {
          const bigger = new Float32Array(this.groundData.length * 2);
          bigger.set(this.groundData);
          this.groundData = bigger;
        }
        const d = this.groundData;
        let o = this.groundCount * 8;
        d[o++] = x; d[o++] = y; d[o++] = 0;
        d[o++] = 0; // padding: iData starts at float 4
        d[o++] = state.map.tiles[i];
        d[o++] = state.map.region[i];
        d[o++] = occ[i];
        d[o++] = (x + y) % 2;
        d[o++] = 0;
        this.groundCount++;
      }
    }

    /* ---- pipes ---- */
    const W = state.map.w;
    const H = state.map.h;
    const cells = Object.keys(state.pipes).map(Number);
    const cellSet = new Set(cells);
    const pipeTint = {
      glucose: rgb(RES.glucose.color), oxygen: rgb(RES.oxygen.color), atp: rgb(RES.atp.color),
      glycogen: rgb(RES.glycogen.color), lactate: rgb(RES.lactate.color), protein: rgb(RES.protein.color),
      lipids: rgb(RES.lipids.color),
    };
    for (const i of cells) {
      const x = i % W;
      const y = (i - x) / W;
      const bag = state.pipes[i] || {};
      let dominant = null;
      let best = 1.2;
      for (const r of RESOURCES) {
        if (r === 'lactate') continue;
        if ((bag[r] || 0) > best) { best = bag[r]; dominant = r; }
      }
      const conduit = !!(state.conduits && state.conduits[i]);
      const block = state.blockedPipes && state.blockedPipes[i];
      const blocked = !!block && state.tick < block.until;
      const tint = blocked ? [0.58, 0.07, 0.10] : dominant ? pipeTint[dominant] : (conduit ? [0.72, 0.62, 0.98] : [0.92, 0.42, 0.52]);
      const sleep = dominant ? 1 : 0.35;
      const width = conduit ? 0.21 : 0.15;
      const z0 = 6;
      const z1 = conduit ? 5 : 4;
      const seed = hash(i + 3);

      // junction hub
      this.pushCyl(x + 0.5, y + 0.5, 2.2, 0.24, 0.24, 7, mix3(C.graphite, tint, 0.32), 0.8, tint, 0.10 * sleep, 0, seed);
      this.pushMesh(x + 0.5 - 0.06, y + 0.5 - 0.06, 8.6, 0.12, 0.12, 0.5, tint, 2.0, tint, 0.35 * sleep, 0, seed);
      const links = [];
      if (x < W - 1 && cellSet.has(i + 1)) links.push([x + 0.5, y + 0.5, 1, 0]);
      if (y < H - 1 && cellSet.has(i + W)) links.push([x + 0.5, y + 0.5, 0, 1]);
      for (const l of links) {
        const seg = l[2] ? 1 : 1;
        const sx = l[2] ? seg : width;
        const sy = l[3] ? seg : width;
        const ox = l[2] ? x + 0.5 : x + 0.5 - width / 2;
        const oy = l[3] ? y + 0.5 - width / 2 : y + 0.5;
        this.pushMesh(ox, oy, z0 - 1.4, sx, sy, 3.4, mix3(C.graphite, tint, 0.34), 0.7, tint, 0.05 * sleep, 0, seed);
        const coreX = l[2] ? x + 0.5 : x + 0.5 - width * 0.26;
        const coreY = l[3] ? y + 0.5 - width * 0.26 : y + 0.5;
        this.pushMesh(coreX, coreY, 6.4, l[2] ? 1 : width * 0.4, l[3] ? 1 : width * 0.4, 0.4, tint, 2.0, tint, 0.55 * sleep, 0, seed);
      }
    }

    /* ---- buildings ---- */
    for (const bd of state.buildings) {
      this.buildStructure(state, bd, t);
    }

    /* ---- particles travelling through the network ---- */
    const sparkBudget = this.renderScale < 0.85 ? 140 : 260;
    let sparks = 0;
    for (const i of cells) {
      if (sparks >= sparkBudget) break;
      const x = i % W;
      const y = (i - x) / W;
      const block = state.blockedPipes && state.blockedPipes[i];
      if (block && state.tick < block.until) continue;
      const bag = state.pipes[i] || {};
      let dominant = null;
      let best = 1.5;
      for (const r of RESOURCES) {
        if (r === 'lactate') continue;
        if ((bag[r] || 0) > best) { best = bag[r]; dominant = r; }
      }
      if (!dominant) continue;
      const forward = x < W - 1 && cellSet.has(i + 1);
      const down = y < H - 1 && cellSet.has(i + W);
      if (!forward && !down) continue;
      const phase = (t * 0.32 + hash(i) * 3.1) % 1;
      const tint = pipeTint[dominant];
      for (let k = 0; k < 2; k++) {
        const u = (phase + k * 0.5) % 1;
        const useX = forward && (!down || hash(i + k * 7) > 0.4);
        const px = x + 0.5 + (useX ? u : 0);
        const py = y + 0.5 + (useX ? 0 : u);
        const d = this.particleData;
        let o = this.particleCount * 8;
        d[o++] = px; d[o++] = py; d[o++] = 12 + Math.sin((u + t) * 6.0) * 1.6;
        d[o++] = 0.6 + Math.sin(u * Math.PI) * 1.6;
        d[o++] = tint[0]; d[o++] = tint[1]; d[o++] = tint[2]; d[o++] = 0.6;
        this.particleCount++;
        sparks++;
      }
    }

    /* ---- upload ---- */
    this.ensureInstances(this.cube, Math.max(this.meshCount, 512));
    this.ensureInstances(this.cylinder, Math.max(this.cylCount, 256));
    this.ensureInstances(this.quad, Math.max(this.groundCount, 512));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cube.inst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.meshData, 0, this.meshCount * 18);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cylinder.inst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.cylData, 0, this.cylCount * 18);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad.inst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.groundData, 0, this.groundCount * 8);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particles.inst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particleData, 0, this.particleCount * 8);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.shadowCount = this.meshCount;
    this.zoomForFrame = zoom;
  }

  occlusion(state) {
    const key = state.map.w + 'x' + state.map.h + ':' + state.buildings.length + ':' + state.buildings.map((b) => b.uid + b.x + b.y).join('');
    if (this.occKey === key && this.occ) return this.occ;
    const { w, h } = state.map;
    const occ = new Float32Array(w * h).fill(1);
    for (const bd of state.buildings) {
      const def = STRUCTURE[bd.id];
      if (!def) continue;
      for (let y = bd.y - 2; y <= bd.y + def.h + 1; y++) {
        for (let x = bd.x - 2; x <= bd.x + def.w + 1; x++) {
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const inside = x >= bd.x && x < bd.x + def.w && y >= bd.y && y < bd.y + def.h;
          const v = inside ? 0.5 : (x >= bd.x - 1 && x < bd.x + def.w + 1 && y >= bd.y - 1 && y < bd.y + def.h + 1 ? 0.72 : 0.9);
          const i = y * w + x;
          if (v < occ[i]) occ[i] = v;
        }
      }
    }
    this.occKey = key;
    this.occ = occ;
    return occ;
  }

  buildStructure(state, bd, t) {
    const def = STRUCTURE[bd.id];
    if (!def) return;
    const tint = rgb(def.tint);
    const base = HEIGHTS[bd.id] || 30;
    const big = def.w * def.h >= 4;
    const H = base * (big ? 1.1 : 1);
    const on = bd.on !== false;
    const stalled = !!bd.stalled;
    const pulse = stalled ? 0.55 + 0.45 * Math.sin(t * 7 + bd.uid) : 1;
    const glow = stalled ? [0.95, 0.16, 0.2] : tint;
    const e = (on ? 1 : 0.16) * pulse;
    const seed = hash(bd.uid + 1.7);
    const inset = big ? 0.36 : 0.18;
    const bx = bd.x + inset;
    const by = bd.y + inset;
    const bw = def.w - inset * 2;
    const bh = Math.max(0.3, def.h - inset * 2);
    const bodyCol = mix3(C.graphite, tint, 0.46);
    const frame = mix3(C.graphite, tint, 0.64);
    const glassCol = [0.05, 0.078, 0.098];
    const capCol = mix3(C.graphite, tint, 0.30);
    const lit = mix3(glow, [1, 1, 1], 0.12);

    const part = (x, y, z, sx, sy, sz, col, mat, em, inten, rot) => {
      this.pushMesh(x, y, z, sx, sy, sz, col, mat, em, inten, rot || 0, seed);
    };
    const tube = (x, y, z, sx, sy, sz, col, mat, em, inten) => {
      this.pushCyl(x, y, z, sx, sy, sz, col, mat, em, inten, 0, seed);
    };

    // Foundation: a soft pad that blends into the tissue, not a black square.
    part(bd.x - 0.04, bd.y - 0.04, 0, def.w + 0.08, def.h + 0.08, 1.7, mix3(C.graphite, tint, 0.12), 0, glow, 0.04, 0);
    part(bd.x - 0.04, bd.y + def.h + 0.02, 0.6, def.w + 0.08, 0.04, 0.9, mix3(C.graphite, tint, 0.34), 0.9, glow, 0.10 * e, 0);
    part(bd.x + def.w + 0.02, bd.y - 0.04, 0.6, 0.04, def.h + 0.08, 0.9, mix3(C.graphite, tint, 0.34), 0.9, glow, 0.10 * e, 0);

    // Each structure has its own detail kit. The shared plinth above and the
    // service edge keep the skyline consistent without repeating silhouettes.
    buildStructureDetail(
      {
        part,
        tube,
        mix: mix3,
        palette: {
          body: bodyCol,
          frame,
          glass: glassCol,
          cap: capCol,
          glow,
          lit,
          tint,
          graphite: C.graphite,
          steel: C.steel,
          dark: [0.014, 0.018, 0.024],
          brass: [0.46, 0.34, 0.17],
        },
        dims: { bx, by, bw, bh, H, base, inset, big, seed, e, on, stalled },
        time: t,
      },
      bd,
      def,
      t,
    );

    // Glazed service band and wall lamp on the two visible faces. This is the
    // architectural layer the detail kits sit on: without it the machinery
    // floats on a plinth instead of belonging to a building.
    if (['power', 'support', 'defense', 'intake', 'command'].includes(def.cat)) {
      const bandZ = 2.2 + H * 0.34;
      const bandH = Math.max(1.1, H * 0.055);
      part(bx + 0.05, by - 0.012, bandZ, bw * 0.58, 0.025, bandH, glassCol, 2.5, [0, 0, 0], 0);
      part(bx - 0.012, by + 0.05, bandZ, 0.025, bh * 0.58, bandH, glassCol, 2.5, [0, 0, 0], 0);
      part(bx + 0.05, by - 0.016, bandZ + bandH + 0.25, bw * 0.24, 0.02, 0.2, lit, 1.8, glow, 0.55 * e, 0);
    }
  }
  /* ---------------------------------------------------------------- passes */

  drawQuad() {
    const gl = this.gl;
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  updateLight(state) {
    const cx = state.map.w * 0.5;
    const cy = state.map.h * 0.5;
    const half = Math.max(state.map.w, state.map.h) * 0.78;
    const L = this.lightDir;
    const eye = [cx + L[0] * 120, cy + L[1] * 120, 90 + L[2] * 120];
    const view = new Float32Array(16);
    const proj = new Float32Array(16);
    lookAt(view, eye, [cx, cy, 0], [0, 0, 1]);
    ortho(proj, -half, half, -half, half, 1, 320);
    multiply(this.lightVP, proj, view);
  }

  passShadow() {
    const gl = this.gl;
    if (!this.shadowFbo) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    const p = this.prog.shadow;
    gl.useProgram(p.program);
    gl.uniformMatrix4fv(p.u.uLightVP, false, this.lightVP);
    gl.bindVertexArray(this.cube.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, this.cube.count, gl.UNSIGNED_SHORT, 0, this.meshCount);
    gl.bindVertexArray(this.cylinder.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, this.cylinder.count, gl.UNSIGNED_SHORT, 0, this.cylCount);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  passScene(state, ui) {
    const gl = this.gl;
    const sceneTarget = this.msaa || this.scene;
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneTarget.fbo);
    gl.viewport(0, 0, sceneTarget.w, sceneTarget.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // ground
    const gp = this.prog.ground;
    gl.useProgram(gp.program);
    gl.uniform2f(gp.u.uRes, this.w, this.h);
    gl.uniform2f(gp.u.uCam, this.cam.x, this.cam.y);
    gl.uniform1f(gp.u.uZoom, this.cam.zoom);
    gl.uniform2f(gp.u.uMapSize, state.map.w, state.map.h);
    gl.uniform1f(gp.u.uTime, this.time);
    gl.uniform1f(gp.u.uContrast, ui.contrast ? 1 : 0);
    gl.uniformMatrix4fv(gp.u.uLightVP, false, this.lightVP);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(gp.u.uShadow, 0);
    gl.bindVertexArray(this.quad.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, this.quad.count, gl.UNSIGNED_SHORT, 0, this.groundCount);

    // structures
    const mp = this.prog.mesh;
    gl.useProgram(mp.program);
    gl.uniform2f(mp.u.uRes, this.w, this.h);
    gl.uniform2f(mp.u.uCam, this.cam.x, this.cam.y);
    gl.uniform1f(mp.u.uZoom, this.cam.zoom);
    gl.uniform1f(mp.u.uTime, this.time);
    gl.uniform1f(mp.u.uContrast, ui.contrast ? 1 : 0);
    gl.uniform3f(mp.u.uLight, this.lightDir[0], this.lightDir[1], this.lightDir[2]);
    gl.uniform1f(mp.u.uFlat, this.debugFlat ? 1 : 0);
    gl.bindVertexArray(this.cube.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, this.cube.count, gl.UNSIGNED_SHORT, 0, this.meshCount);
    gl.bindVertexArray(this.cylinder.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, this.cylinder.count, gl.UNSIGNED_SHORT, 0, this.cylCount);
    gl.bindVertexArray(null);

    // particles (additive)
    if (this.particleCount) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      const pp = this.prog.particle;
      gl.useProgram(pp.program);
      gl.uniform2f(pp.u.uRes, this.w, this.h);
      gl.uniform2f(pp.u.uCam, this.cam.x, this.cam.y);
      gl.uniform1f(pp.u.uZoom, this.cam.zoom);
      gl.uniform1f(pp.u.uDpr, this.dpr);
      gl.bindVertexArray(this.particles.vao);
      gl.drawArrays(gl.POINTS, 0, this.particleCount);
      gl.bindVertexArray(null);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    this.resolveScene();
  }

  /** Blit the multisampled scene into the texture the post chain samples. */
  resolveScene() {
    const gl = this.gl;
    if (this.msaa) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaa.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.scene.fbo);
      gl.blitFramebuffer(0, 0, this.msaa.w, this.msaa.h, 0, 0, this.scene.w, this.scene.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  passBloom() {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA.fbo);
    gl.viewport(0, 0, this.bloomA.w, this.bloomA.h);
    gl.useProgram(this.prog.bright.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.scene.tex);
    gl.uniform1i(this.prog.bright.u.uScene, 0);
    this.drawQuad();

    const blur = this.prog.blur;
    gl.useProgram(blur.program);
    for (let i = 0; i < 2; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomB.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
      gl.uniform1i(blur.u.uTex, 0);
      gl.uniform2f(blur.u.uDir, 1.0 / this.bloomA.w, 0);
      this.drawQuad();

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomB.tex);
      gl.uniform1i(blur.u.uTex, 0);
      gl.uniform2f(blur.u.uDir, 0, 1.0 / this.bloomA.h);
      this.drawQuad();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  passComposite(state, ui) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.DEPTH_TEST);
    const p = this.prog.composite;
    gl.useProgram(p.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.scene.tex);
    gl.uniform1i(p.u.uScene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
    gl.uniform1i(p.u.uBloom, 1);
    gl.uniform2f(p.u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(p.u.uTime, this.time);
    const grade = GRADES[Math.min(GRADES.length - 1, state.era || 0)] || GRADES[0];
    const stress = Math.max(0, Math.min(1, (55 - (state.colony ? state.colony.viability : 100)) / 55));
    gl.uniform3f(p.u.uTint, grade.tint[0], grade.tint[1], grade.tint[2]);
    gl.uniform1f(p.u.uSat, grade.sat);
    gl.uniform1f(p.u.uBloomStrength, grade.bloom * 0.6);
    gl.uniform1f(p.u.uVignette, grade.vig);
    gl.uniform1f(p.u.uStress, stress);
    gl.uniform1f(p.u.uRaw, this.debugRaw ? 1 : 0);
    this.drawQuad();
    gl.activeTexture(gl.TEXTURE0);
  }

  /* ---------------------------------------------------------------- frame */

  render(state, time, ui) {
    if (!state) return;
    this.time = ui.reduceMotion ? 0 : time / 1000;
    this.resize();
    const gl = this.gl;
    this.meshCount = 0;
    this.buildInstances(state, ui);
    this.updateLight(state);
    this.passShadow();
    this.passScene(state, ui);
    this.passBloom();
    this.passComposite(state, ui);
    this.drawHud(state, ui);
    if (gl.getError() === gl.CONTEXT_LOST_WEBGL) {
      console.warn('SokeriColony: WebGL context lost');
    }
  }

  /* ------------------------------------------------------------------ hud */

  drawHud(state, ui) {
    const ctx = this.hudCtx;
    const { w, h, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2 + this.cam.x, h / 2 + this.cam.y);
    ctx.scale(this.cam.zoom, this.cam.zoom);

    const bounds = visibleBounds(this.cam, this.canvas, state.map.w, state.map.h);
    this.drawRegionLabels(state, ctx, bounds);
    this.drawMarkers(state, ctx);
    this.drawSpatial(state, ctx);
    if (ui.lens) this.drawFlowLens(state, ctx, bounds);
    this.drawOverlays(state, ctx, ui);
    ctx.restore();
  }

  drawSpatial(state, ctx) {
    const W = state.map.w;
    const blocked = Object.entries(state.blockedPipes || {}).filter(([, b]) => state.tick < b.until);
    if (blocked.length) {
      let cx = 0;
      let cy = 0;
      for (const [key] of blocked) {
        const i = Number(key);
        const x = i % W;
        const y = (i - x) / W;
        const p = project(x + 0.5, y + 0.5);
        cx += p.x;
        cy += p.y;
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 78, 92, 0.9)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y - 4, 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(p.x - 4, p.y - 8);
        ctx.lineTo(p.x + 4, p.y);
        ctx.moveTo(p.x + 4, p.y - 8);
        ctx.lineTo(p.x - 4, p.y);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.font = '700 8px "Segoe UI", system-ui, sans-serif';
      const label = 'CLOT';
      const tw = ctx.measureText(label).width;
      const mx = cx / blocked.length;
      const my = cy / blocked.length;
      ctx.fillStyle = 'rgba(30, 8, 12, 0.85)';
      ctx.beginPath();
      ctx.roundRect(mx - tw / 2 - 6, my - 32, tw + 12, 14, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 120, 130, 0.95)';
      ctx.textAlign = 'center';
      ctx.fillText(label, mx, my - 22);
      ctx.restore();
    }
    for (const key of Object.keys(state.floodCells || {})) {
      const cell = state.floodCells[key];
      if (state.tick >= cell.until) continue;
      const i = Number(key);
      const x = i % W;
      const y = (i - x) / W;
      const p = project(x + 0.5, y + 0.5);
      ctx.save();
      ctx.fillStyle = 'rgba(200, 70, 140, 0.35)';
      ctx.beginPath();
      ctx.arc(p.x, p.y - 3, 6 + Math.sin(this.time * 4 + i) * 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawFlowLens(state, ctx, bounds) {
    const W = state.map.w;
    const cap = state.nets ? state.nets.cap : null;
    ctx.save();
    for (const i of Object.keys(state.pipes).map(Number)) {
      const x = i % W;
      const y = (i - x) / W;
      if (x < bounds.x0 - 1 || x > bounds.x1 + 1 || y < bounds.y0 - 1 || y > bounds.y1 + 1) continue;
      const bag = state.pipes[i];
      if (!bag) continue;
      const limit = cap ? cap[i] : 12;
      let load = 0;
      for (const r of RESOURCES) load = Math.max(load, (bag[r] || 0) / Math.max(1, limit));
      const block = state.blockedPipes && state.blockedPipes[i];
      const blocked = !!block && state.tick < block.until;
      const p = project(x + 0.5, y + 0.5);
      const col = blocked ? [220, 60, 74] : load > 0.9 ? [244, 120, 80] : load > 0.5 ? [226, 186, 90] : [86, 200, 200];
      ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${blocked ? 0.35 : 0.08 + load * 0.26})`;
      diamondPath(ctx, x, y);
      ctx.fill();
      if (!blocked) {
        let best = null;
        let bestLoad = load;
        const around = [[1, 0, i + 1], [-1, 0, i - 1], [0, 1, i + W], [0, -1, i - W]];
        for (const [dx, dy, n] of around) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= state.map.h) continue;
          const nb = state.pipes[n];
          if (!nb) continue;
          let nl = 0;
          for (const r of RESOURCES) nl = Math.max(nl, (nb[r] || 0) / Math.max(1, cap ? cap[n] : 12));
          if (nl < bestLoad) {
            bestLoad = nl;
            best = [dx, dy];
          }
        }
        if (best) {
          ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},0.85)`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - 4 - load * 6);
          ctx.lineTo(p.x + best[0] * 14, p.y - 4 - load * 6 + best[1] * 7);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = 'rgba(255, 90, 100, 0.9)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(p.x - 5, p.y - 9);
        ctx.lineTo(p.x + 5, p.y + 1);
        ctx.moveTo(p.x + 5, p.y - 9);
        ctx.lineTo(p.x - 5, p.y + 1);
        ctx.stroke();
      }
    }
    for (const bd of state.buildings) {
      if (!bd.stalled) continue;
      const def = STRUCTURE[bd.id];
      const p = project(bd.x + def.w / 2, bd.y + def.h / 2);
      ctx.strokeStyle = 'rgba(255, 92, 100, 0.9)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 18, 11, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawRegionLabels(state, ctx, b) {
    ctx.save();
    ctx.textAlign = 'center';
    for (const [key, [x, y]] of Object.entries(REGION_LABEL_POS)) {
      if (x < b.x0 - 2 || x > b.x1 + 2 || y < b.y0 - 2 || y > b.y1 + 2) continue;
      const p = project(x + 0.5, y + 0.5);
      // Region labels near the frame edge would be clipped by the canvas or
      // hidden under a panel; the minimap already names those districts.
      if (p.x < 110 || p.x > this.w - 110 || p.y < 52) continue;
      const reg = REGIONS[key];
      const text = key === 'bloodstream' ? 'BLOODSTREAM' : key.toUpperCase();
      ctx.font = '600 9px "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(text).width;
      ctx.font = '400 7.5px "Segoe UI", system-ui, sans-serif';
      const bonusW = ctx.measureText(reg.bonus).width;
      // Keep the pill and its bonus line inside the canvas instead of clipping
      // at the map edge; both share one clamped anchor.
      const span = Math.max(tw, bonusW);
      const cx = Math.min(Math.max(p.x, span / 2 + 8), this.w - span / 2 - 8);
      ctx.font = '600 9px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(6, 10, 15, 0.62)';
      ctx.beginPath();
      ctx.roundRect(cx - tw / 2 - 8, p.y - 13, tw + 16, 17, 8);
      ctx.fill();
      ctx.strokeStyle = REGION_LINE[key];
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = reg.ink;
      ctx.fillText(text, cx, p.y);
      ctx.font = '400 7.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(220, 236, 244, 0.4)';
      ctx.fillText(reg.bonus, cx, p.y + 20);
    }
    ctx.restore();
  }

  drawMarkers(state, ctx) {
    for (const bd of state.buildings) {
      if (!bd.stalled && bd.on !== false) continue;
      const def = STRUCTURE[bd.id];
      if (!def) continue;
      const H = (HEIGHTS[bd.id] || 30) * (def.w * def.h >= 4 ? 1.1 : 1);
      const p = project(bd.x + def.w / 2, bd.y + def.h / 2);
      const y = p.y - H - 10;
      ctx.save();
      ctx.fillStyle = bd.stalled ? 'rgba(255, 88, 96, 0.92)' : 'rgba(180, 200, 214, 0.55)';
      ctx.beginPath();
      ctx.moveTo(p.x, y - 7);
      ctx.lineTo(p.x + 6, y + 2);
      ctx.lineTo(p.x - 6, y + 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(8, 12, 18, 0.9)';
      ctx.font = '700 7px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', p.x, y + 1);
      if (bd.stalled) {
        ctx.strokeStyle = 'rgba(255, 88, 96, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(p.x, y + 1, 10, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawOverlays(state, ctx, ui) {
    const hover = ui.hover;
    if (hover && hover.x >= 0 && hover.y >= 0 && hover.x < state.map.w && hover.y < state.map.h && !ui.ghost) {
      ctx.save();
      diamondPath(ctx, hover.x, hover.y);
      ctx.fillStyle = 'rgba(120, 225, 255, 0.07)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(150, 235, 255, 0.6)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    if (ui.selected) {
      const bd = state.buildings.find((x) => x.uid === ui.selected);
      if (bd) {
        const def = STRUCTURE[bd.id];
        const hh = (HEIGHTS[bd.id] || 30) * (def.w * def.h >= 4 && bd.id !== 'brain_citadel' ? 1.16 : 1);
        const at = (x, y) => {
          const p = project(x, y);
          return { x: p.x, y: p.y - hh };
        };
        const ground = [project(bd.x, bd.y), project(bd.x + def.w, bd.y), project(bd.x + def.w, bd.y + def.h), project(bd.x, bd.y + def.h)];
        const roof = [at(bd.x, bd.y), at(bd.x + def.w, bd.y), at(bd.x + def.w, bd.y + def.h), at(bd.x, bd.y + def.h)];
        ctx.save();
        ctx.strokeStyle = 'rgba(140, 240, 255, 0.32)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(ground[i].x, ground[i].y);
          ctx.lineTo(roof[i].x, roof[i].y);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(150, 250, 255, 0.95)';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        for (let i = 0; i < 4; i++) {
          const c = roof[i];
          const prev = roof[(i + 3) % 4];
          const next = roof[(i + 1) % 4];
          const lp = { x: c.x + (prev.x - c.x) * 0.26, y: c.y + (prev.y - c.y) * 0.26 };
          const ln = { x: c.x + (next.x - c.x) * 0.26, y: c.y + (next.y - c.y) * 0.26 };
          ctx.beginPath();
          ctx.moveTo(lp.x, lp.y);
          ctx.lineTo(c.x, c.y);
          ctx.lineTo(ln.x, ln.y);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(140, 235, 255, 0.42)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(ground[3].x, ground[3].y);
        ctx.lineTo(ground[2].x, ground[2].y);
        ctx.lineTo(ground[1].x, ground[1].y);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (ui.ghost && ui.buildId) {
      const def = STRUCTURE[ui.buildId];
      if (def) {
        const g = ui.ghost;
        ctx.save();
        diamondPath(ctx, g.x, g.y, def.w, def.h);
        ctx.fillStyle = g.ok ? 'rgba(94, 234, 212, 0.18)' : 'rgba(255, 96, 96, 0.2)';
        ctx.fill();
        ctx.strokeStyle = g.ok ? 'rgba(120, 255, 225, 0.95)' : 'rgba(255, 120, 120, 0.95)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.lineDashOffset = -this.time * 20;
        ctx.stroke();
        ctx.restore();
      }
    }

    if (ui.keyCursor) {
      ctx.save();
      diamondPath(ctx, ui.keyCursor.x, ui.keyCursor.y);
      ctx.strokeStyle = 'rgba(140, 235, 255, 0.95)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.restore();
    }

    if (ui.blueprintRect) {
      const { a, b } = ui.blueprintRect;
      const x = Math.min(a.x, b.x);
      const y = Math.min(a.y, b.y);
      const w = Math.abs(a.x - b.x) + 1;
      const h = Math.abs(a.y - b.y) + 1;
      ctx.save();
      diamondPath(ctx, x, y, w, h);
      ctx.fillStyle = 'rgba(130, 200, 255, 0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(160, 225, 255, 0.95)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.restore();
    }

    if (ui.blueprintGhost && ui.blueprintGhost.w > 0) {
      const g = ui.blueprintGhost;
      ctx.save();
      diamondPath(ctx, g.x, g.y, g.w, g.h);
      ctx.fillStyle = 'rgba(94, 234, 212, 0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(140, 255, 225, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.restore();
    }
  }
}

export function supportsWebGL2() {
  try {
    const probe = document.createElement('canvas');
    return !!probe.getContext('webgl2');
  } catch (err) {
    return false;
  }
}
