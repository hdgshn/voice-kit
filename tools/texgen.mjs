// Shared procedural PBR PNG texture generator (pure Node, deterministic noise, zero native deps).
import fs from 'node:fs';
import { encodePNG } from './glb_writer.mjs';

function hash2(x, y, seed = 1) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function vnoise(x, y, period = 16, seed = 1) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const wrap = (k) => ((k % period) + period) % period;
  const a = hash2(wrap(xi), wrap(yi), seed);
  const b = hash2(wrap(xi + 1), wrap(yi), seed);
  const c = hash2(wrap(xi), wrap(yi + 1), seed);
  const d = hash2(wrap(xi + 1), wrap(yi + 1), seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(u, v, basePeriod = 8, octaves = 4, seed = 1) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let per = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += vnoise(u * per, v * per, per, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    per *= 2;
  }
  return sum / norm;
}

function clampByte(v) {
  return v < 0 ? 0 : (v > 255 ? 255 : v | 0);
}

export function makeRGBA(w, h, fn) {
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const [r, g, b, a = 255] = fn(u, v, x, y);
      const i = (y * w + x) * 4;
      buf[i] = clampByte(r);
      buf[i + 1] = clampByte(g);
      buf[i + 2] = clampByte(b);
      buf[i + 3] = clampByte(a);
    }
  }
  return encodePNG(w, h, buf);
}

// Normal map from scalar height function
export function makeNormalPNG(w, h, heightFn, strength = 2.5) {
  const grid = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) grid[y * w + x] = heightFn(x / w, y / h);
  }
  return makeRGBA(w, h, (_, __, x, y) => {
    const xl = (x - 1 + w) % w;
    const xr = (x + 1) % w;
    const yu = (y - 1 + h) % h;
    const yd = (y + 1) % h;
    const dx = (grid[y * w + xr] - grid[y * w + xl]) * strength;
    const dy = (grid[yd * w + x] - grid[yu * w + x]) * strength;
    const nz = 1.0;
    const inv = 1.0 / Math.hypot(dx, dy, nz);
    return [(-dx * inv * 0.5 + 0.5) * 255, (-dy * inv * 0.5 + 0.5) * 255, (nz * inv * 0.5 + 0.5) * 255, 255];
  });
}

export function woodTexture(dark = false) {
  return makeRGBA(256, 256, (u, v) => {
    const n = fbm(u, v, 6, 4, dark ? 11 : 7);
    const ring = Math.sin((v * 22 + n * 4.5 + Math.sin(u * Math.PI * 2) * 0.4) * Math.PI);
    const grain = 0.5 + 0.5 * ring;
    const fine = hash2((u * 256) | 0, (v * 256) | 0, 5) * 0.08;
    const t = grain * 0.72 + n * 0.2 + fine;
    if (dark) {
      // Rich dark walnut for shotgun
      return [48 + t * 62, 27 + t * 32, 16 + t * 18, 255];
    }
    // Iconic Russian reddish-amber laminated AKM wood
    return [96 + t * 92, 42 + t * 44, 18 + t * 20, 255];
  });
}

export function gunMetalTexture() {
  return makeRGBA(256, 256, (u, v) => {
    const n = fbm(u, v, 10, 4, 23);
    const brush = fbm(u * 4, v * 0.5, 16, 3, 29);
    const speck = hash2((u * 256) | 0, (v * 256) | 0, 37);
    const edgeWear = Math.max(0, (n - 0.65) * 1.4);
    const base = 36 + brush * 16 + (speck - 0.5) * 8 + edgeWear * 38;
    return [base, base + 2, base + 6, 255];
  });
}

export function fabricTexture(baseRGB, camo = false) {
  return makeRGBA(128, 128, (u, v) => {
    const weave = (((u * 128) | 0) + ((v * 128) | 0)) & 1 ? 0.05 : -0.04;
    const grime = fbm(u, v, 8, 4, 51) * 0.28;
    let m = 1.0 - grime + weave;
    if (camo) {
      const c1 = fbm(u, v, 4, 3, 61);
      const c2 = fbm(u + 0.3, v + 0.1, 6, 2, 67);
      if (c1 > 0.58) m *= 0.68;
      else if (c2 < 0.36) m *= 1.24;
    }
    return [baseRGB[0] * m, baseRGB[1] * m, baseRGB[2] * m, 255];
  });
}

export function zombieSkinTexture(baseRGB, bloodAmt = 0.35, veinGlow = false) {
  return makeRGBA(256, 256, (u, v) => {
    const mott = fbm(u, v, 8, 4, 83);
    const bruise = fbm(u + 0.25, v + 0.4, 5, 3, 91);
    const blood = fbm(u * 1.5, v * 1.2, 6, 4, 97);
    let r = baseRGB[0] * (0.72 + mott * 0.48);
    let g = baseRGB[1] * (0.70 + mott * 0.46);
    let b = baseRGB[2] * (0.72 + mott * 0.45);
    // Purplish bruises
    if (bruise > 0.56) {
      const k = Math.min(1, (bruise - 0.56) * 3.0);
      r = r * (1 - k) + 64 * k;
      g = g * (1 - k) + 46 * k;
      b = b * (1 - k) + 58 * k;
    }
    // Dried blood patches
    if (blood > 1.0 - bloodAmt * 0.72) {
      const k = Math.min(1, (blood - (1.0 - bloodAmt * 0.72)) * 4.5);
      r = r * (1 - k) + 98 * k;
      g = g * (1 - k) + 14 * k;
      b = b * (1 - k) + 16 * k;
    }
    if (veinGlow) {
      const vPattern = Math.abs(fbm(u * 2, v * 2, 10, 3, 107) - 0.5);
      if (vPattern < 0.025) {
        const k = (0.025 - vPattern) / 0.025;
        r += k * 145;
        g += k * 42;
        b += k * 10;
      }
    }
    return [r, g, b, 255];
  });
}

export function carPaintTexture() {
  // Subtle metallic clearcoat variation + faint panel shut lines (doors, hood seam)
  return makeRGBA(256, 256, (u, v) => {
    const flake = (hash2((u * 256) | 0, (v * 256) | 0, 121) - 0.5) * 10;
    const dirt = fbm(u, v, 8, 3, 127);
    const lowDirt = Math.max(0, 1.0 - v * 3.2) * dirt * 46;
    let m = 240 + flake - lowDirt;
    // Vertical door shut lines
    const dx1 = Math.abs(u - 0.34);
    const dx2 = Math.abs(u - 0.62);
    if (dx1 < 0.004 || dx2 < 0.004) m *= 0.42;
    return [m, m, m, 255];
  });
}

export function asphaltTexture() {
  return makeRGBA(512, 512, (u, v) => {
    const macro = fbm(u, v, 4, 4, 151);
    const mid = fbm(u, v, 16, 3, 157);
    const agg = hash2((u * 512) | 0, (v * 512) | 0, 163);
    // Subtle tar repair patches
    const patch = fbm(u, v, 3, 2, 173);
    const isPatch = patch > 0.69 && patch < 0.78 ? -16 : 0;
    // Dark hairline cracks
    const crackField = Math.abs(fbm(u * 1.4, v * 1.4, 7, 4, 181) - 0.5);
    const crack = crackField < 0.0055 ? -28 : 0;
    const damp = macro > 0.58 ? -12 * (macro - 0.58) / 0.42 : 0;
    const base = 44 + macro * 18 + mid * 14 + (agg - 0.5) * 20 + isPatch + crack + damp;
    return [base, base + 1, base + 4, 255];
  });
}

export function asphaltNormal() {
  return makeNormalPNG(256, 256, (u, v) => {
    const mid = fbm(u, v, 16, 3, 157);
    const agg = hash2((u * 256) | 0, (v * 256) | 0, 163);
    const crack = Math.abs(fbm(u * 1.4, v * 1.4, 7, 4, 181) - 0.5) < 0.007 ? -0.45 : 0;
    return mid * 0.5 + agg * 0.25 + crack;
  }, 2.4);
}

export function sidewalkTexture() {
  return makeRGBA(256, 256, (u, v) => {
    const n = fbm(u, v, 8, 4, 211);
    const speck = hash2((u * 256) | 0, (v * 256) | 0, 223);
    // Concrete expansion joints every 0.5
    const gu = Math.min(u % 0.25, 0.25 - (u % 0.25));
    const gv = Math.min(v % 0.25, 0.25 - (v % 0.25));
    const seam = (gu < 0.008 || gv < 0.008) ? -34 : 0;
    const base = 112 + (n - 0.5) * 32 + (speck - 0.5) * 14 + seam;
    return [base + 2, base, base - 3, 255];
  });
}

export function concreteTexture() {
  return makeRGBA(256, 256, (u, v) => {
    const n = fbm(u, v, 6, 4, 251);
    const streak = fbm(u * 4, v * 0.5, 8, 3, 257);
    const grime = Math.max(0, v - 0.65) * 0.55;
    const base = (128 + (n - 0.5) * 30 - streak * 18) * (1 - grime * 0.45);
    return [base + 3, base + 1, base - 2, 255];
  });
}

export function brickTexture() {
  return makeRGBA(256, 256, (u, v) => {
    const rows = 16;
    const cols = 8;
    const r = Math.floor(v * rows);
    const uShift = (r % 2) * 0.5 / cols;
    const bu = ((u + uShift) * cols) % 1;
    const bv = (v * rows) % 1;
    const mortar = bu < 0.06 || bv < 0.1;
    const n = fbm(u, v, 10, 3, 307);
    if (mortar) {
      const m = 86 + n * 24;
      return [m, m - 2, m - 5, 255];
    }
    const id = hash2(Math.floor((u + uShift) * cols), r, 311);
    const baseR = 96 + id * 34 + (n - 0.5) * 20;
    const baseG = 54 + id * 20 + (n - 0.5) * 14;
    const baseB = 42 + id * 14 + (n - 0.5) * 12;
    return [baseR, baseG, baseB, 255];
  });
}

export function facadeWindowAtlas(style = 0) {
  // Returns { albedo, emissive } PNGs representing a 4x4 window-bay tile
  const cols = 4;
  const rows = 4;
  const w = 512;
  const h = 512;
  const wallBases = [
    [98, 96, 94],   // concrete slate
    [118, 102, 88], // warm weathered plaster
    [82, 88, 98],   // cool office precast
    [104, 68, 56],  // aged red-brown brick
  ];
  const wb = wallBases[style % wallBases.length];

  const albedo = makeRGBA(w, h, (u, v) => {
    const cu = (u * cols) % 1;
    const rv = (v * rows) % 1;
    const ci = Math.floor(u * cols);
    const ri = Math.floor(v * rows);
    const winId = hash2(ci + style * 13, ri + style * 7, 401);
    const n = fbm(u, v, 8, 4, 409 + style * 11);
    const stain = Math.max(0, 0.5 - Math.abs(cu - 0.5)) * (rv > 0.72 ? (rv - 0.72) * 0.9 : 0);

    // Recessed window frame opening
    const inFrame = cu > 0.17 && cu < 0.83 && rv > 0.17 && rv < 0.79;
    const inGlass = cu > 0.21 && cu < 0.79 && rv > 0.21 && rv < 0.75;
    const mullion = inGlass && (Math.abs(cu - 0.5) < 0.018 || Math.abs(rv - 0.48) < 0.018);

    if (inGlass && !mullion) {
      const lit = winId > 0.72;
      const warm = winId > 0.84;
      if (lit) {
        return warm ? [242, 184, 108, 255] : [188, 206, 224, 255];
      }
      // Dark sky-reflecting dusty glass with interior silhouette hint
      const grad = (1.0 - rv) * 0.6;
      const cur = (winId > 0.4 && cu < 0.36) ? 14 : 0;
      return [20 + grad * 32 + cur, 28 + grad * 38 + cur, 38 + grad * 48 + cur, 255];
    }
    if (inFrame || mullion) {
      return [34, 36, 40, 255];
    }
    // Concrete ledge under window + horizontal floor cornice groove
    const sill = cu > 0.14 && cu < 0.86 && rv >= 0.79 && rv < 0.85;
    const cornice = rv < 0.04;
    const mod = (0.86 + n * 0.26) * (1 - stain * 0.45) + (sill ? 0.16 : 0) - (cornice ? 0.18 : 0);
    return [wb[0] * mod, wb[1] * mod, wb[2] * mod, 255];
  });

  const emissive = makeRGBA(w, h, (u, v) => {
    const cu = (u * cols) % 1;
    const rv = (v * rows) % 1;
    const ci = Math.floor(u * cols);
    const ri = Math.floor(v * rows);
    const winId = hash2(ci + style * 13, ri + style * 7, 401);
    const inGlass = cu > 0.21 && cu < 0.79 && rv > 0.21 && rv < 0.75;
    const mullion = Math.abs(cu - 0.5) < 0.018 || Math.abs(rv - 0.48) < 0.018;
    if (inGlass && !mullion && winId > 0.72) {
      const warm = winId > 0.84;
      const br = 0.55 + (winId - 0.72) * 1.4;
      return warm ? [245 * br, 165 * br, 80 * br, 255] : [130 * br, 165 * br, 200 * br, 255];
    }
    return [0, 0, 0, 255];
  });

  return { albedo, emissive };
}

export function exportWorldTextures(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const files = {
    'asphalt.png': asphaltTexture(),
    'asphalt_n.png': asphaltNormal(),
    'sidewalk.png': sidewalkTexture(),
    'concrete.png': concreteTexture(),
    'brick.png': brickTexture(),
    'wood_akm.png': woodTexture(false),
    'gunmetal.png': gunMetalTexture(),
  };
  for (let i = 0; i < 4; i++) {
    const f = facadeWindowAtlas(i);
    files[`facade_${i}.png`] = f.albedo;
    files[`facade_${i}_e.png`] = f.emissive;
  }
  for (const [name, buf] of Object.entries(files)) {
    fs.writeFileSync(`${outDir}/${name}`, buf);
  }
  console.log(`exported ${Object.keys(files).length} world textures to ${outDir}`);
}
