// Shared sculpting helpers using vendor Three.js math & BufferGeometryUtils.
import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries } from '../vendor/utils/BufferGeometryUtils.js';

export { THREE };

export function normalizeForMerge(g) {
  let geo = g.index ? g.toNonIndexed() : g.clone();
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  if (!geo.getAttribute('uv')) {
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = pos.getX(i) * 2 + pos.getZ(i) * 0.5;
      uvs[i * 2 + 1] = pos.getY(i) * 2 + pos.getZ(i) * 0.5;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  // Remove tangent or extra attributes that could break merge
  for (const k of Object.keys(geo.attributes)) {
    if (!['position', 'normal', 'uv', 'color'].includes(k)) geo.deleteAttribute(k);
  }
  return geo;
}

export function merge(geos) {
  const norm = geos.filter(Boolean).map(normalizeForMerge);
  if (!norm.length) throw new Error('merge called with empty list');
  const merged = mergeGeometries(norm, false);
  if (!merged) throw new Error('mergeGeometries failed');
  return merged;
}

export function xform(g, { pos, rot, scale } = {}) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  if (rot) q.setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ'));
  const s = scale ? (Array.isArray(scale) ? new THREE.Vector3(...scale) : new THREE.Vector3(scale, scale, scale)) : new THREE.Vector3(1, 1, 1);
  const p = pos ? new THREE.Vector3(...pos) : new THREE.Vector3(0, 0, 0);
  m.compose(p, q, s);
  g.applyMatrix4(m);
  return g;
}

// Extrude a 2D shape in XY along Z, then rotate/position into place with smooth bevels
export function extrudeBevel(pts, depth, bevel = 0.004, curveSegs = 8) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: bevel > 0 ? 3 : 0,
    curveSegments: curveSegs,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

// Extrude a profile drawn in (Z, Y) side-view with thickness along X
export function extrudeSide(zyPts, widthX, bevel = 0.004) {
  const g = extrudeBevel(zyPts.map(([z, y]) => [-z, y]), widthX, bevel);
  g.rotateY(Math.PI / 2);
  return g;
}

// Loft closed rings of [x, y, z] vertices (all rings must have same vertex count)
export function loftRings(rings, closedEnds = true, uScale = 1, vScale = 1) {
  const rc = rings.length;
  const vc = rings[0].length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r < rc; r++) {
    const v = (r / (rc - 1)) * vScale;
    for (let i = 0; i <= vc; i++) {
      const p = rings[r][i % vc];
      positions.push(p[0], p[1], p[2]);
      uvs.push((i / vc) * uScale, v);
    }
  }
  const stride = vc + 1;
  for (let r = 0; r < rc - 1; r++) {
    for (let i = 0; i < vc; i++) {
      const a = r * stride + i;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b, b, d, c);
    }
  }
  if (closedEnds) {
    // Cap start
    const c0 = rings[0].reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1], acc[2] + p[2]], [0, 0, 0]).map((v) => v / vc);
    const c0Idx = positions.length / 3;
    positions.push(...c0);
    uvs.push(0.5, 0.5);
    for (let i = 0; i < vc; i++) indices.push(c0Idx, i, i + 1);
    // Cap end
    const lastOff = (rc - 1) * stride;
    const c1 = rings[rc - 1].reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1], acc[2] + p[2]], [0, 0, 0]).map((v) => v / vc);
    const c1Idx = positions.length / 3;
    positions.push(...c1);
    uvs.push(0.5, 0.5);
    for (let i = 0; i < vc; i++) indices.push(c1Idx, lastOff + i + 1, lastOff + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Create a rounded superellipse cross-section ring centered at (cx, cy, cz) in XY plane
export function roundedRing(cx, cy, cz, rx, ry, segs = 16, power = 2.0) {
  const pts = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const x = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / power) * rx;
    const y = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / power) * ry;
    pts.push([cx + x, cy + y, cz]);
  }
  return pts;
}

// Create a smooth organic tapered tube along a list of { pos:[x,y,z], rx, ry, power }
export function organicTube(stations, segs = 14, closedEnds = true) {
  const rings = stations.map((s) => roundedRing(s.pos[0], s.pos[1], s.pos[2], s.rx, s.ry ?? s.rx, segs, s.power ?? 2.0));
  return loftRings(rings, closedEnds);
}

// Lathe around Y, then optionally orient along Z
export function latheZ(profileXY, segs = 18) {
  // profileXY: [[radius, zCoord], ...]
  const pts = profileXY.map(([r, z]) => new THREE.Vector2(Math.max(0.0001, r), z));
  const g = new THREE.LatheGeometry(pts, segs);
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

export function cylinderAlong(p0, p1, r0, r1 = r0, segs = 12) {
  const v0 = new THREE.Vector3(...p0);
  const v1 = new THREE.Vector3(...p1);
  const dir = new THREE.Vector3().subVectors(v1, v0);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, segs, 1);
  const mid = new THREE.Vector3().addVectors(v0, v1).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}

export function addVertexColor(geo, r, g, b) {
  const n = geo.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = r;
    arr[i * 3 + 1] = g;
    arr[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

// Assign vertex color per geometry and merge into a single draw-call geometry!
export function mergeColored(parts) {
  // parts: [{ geo, color:[r,g,b] }]
  const list = parts.map(({ geo, color }) => {
    const ng = normalizeForMerge(geo);
    return addVertexColor(ng, color[0], color[1], color[2]);
  });
  return mergeGeometries(list, false);
}
