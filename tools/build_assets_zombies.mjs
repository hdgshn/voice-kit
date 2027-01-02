// Builds real RIGGED humanoid SkinnedMesh .glb assets with 17 joints and 5 GLTF AnimationClips:
// Idle, Walk, Run, Attack (windup -> strike -> recovery), Death (topples to ground, stays 3D!).
// Facing direction: +Z so lookAt(target) aims face directly at target.
import { GLBBuilder } from './glb_writer.mjs';
import { zombieSkinTexture, fabricTexture } from './texgen.mjs';
import { THREE, organicTube, xform, normalizeForMerge } from './geom_helpers.mjs';
import { mergeGeometries } from '../vendor/utils/BufferGeometryUtils.js';

function quatArr(ex, ey, ez) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(ex, ey, ez, 'XYZ'));
  return [q.x, q.y, q.z, q.w];
}

function packSkinGeos(partSpecs) {
  // partSpecs: [{ geo, jointIdx, jointIdx2?, blendFn?, color:[r,g,b] }]
  const list = [];
  for (const spec of partSpecs) {
    const g = normalizeForMerge(spec.geo);
    const pos = g.getAttribute('position');
    const n = pos.count;
    const cols = new Float32Array(n * 3);
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      cols[i * 3] = spec.color[0];
      cols[i * 3 + 1] = spec.color[1];
      cols[i * 3 + 2] = spec.color[2];
      let w1 = 1.0, w2 = 0.0;
      let j2 = 0;
      if (spec.blendFn && spec.jointIdx2 !== undefined) {
        w2 = Math.max(0, Math.min(1, spec.blendFn(pos.getX(i), pos.getY(i), pos.getZ(i))));
        w1 = 1.0 - w2;
        j2 = spec.jointIdx2;
      }
      si[i * 4] = spec.jointIdx;
      si[i * 4 + 1] = j2;
      sw[i * 4] = w1;
      sw[i * 4 + 1] = w2;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    list.push(g);
  }
  return mergeGeometries(list, false);
}

// Tapered skull with brow ridge, cheekbones, sunken sockets, and jaw
function buildHeadGeo(cx, cy, cz, scale, isBrute) {
  const w = isBrute ? 1.18 : 1.0;
  const g = organicTube([
    { pos: [cx, cy - 0.06 * scale, cz + 0.025 * scale], rx: 0.068 * scale * w, ry: 0.065 * scale, power: 2.2 },
    { pos: [cx, cy + 0.01 * scale, cz + 0.03 * scale], rx: 0.088 * scale * w, ry: 0.095 * scale, power: 2.3 },
    { pos: [cx, cy + 0.09 * scale, cz + 0.01 * scale], rx: 0.096 * scale * w, ry: 0.105 * scale, power: 2.1 },
    { pos: [cx, cy + 0.17 * scale, cz - 0.01 * scale], rx: 0.092 * scale * w, ry: 0.098 * scale, power: 2.0 },
    { pos: [cx, cy + 0.22 * scale, cz - 0.02 * scale], rx: 0.058 * scale * w, ry: 0.065 * scale, power: 2.0 },
  ], 14, true);
  // Subtle organic brow/jaw sculpting
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) - cx;
    const y = p.getY(i) - cy;
    const z = p.getZ(i) - cz;
    // Rotate organicTube so its length axis was Z? Wait — organicTube rings lie in XY along Z!
    // Swap Y and Z carefully? Let's write a helper for Y-vertical tube instead!
    void x; void y; void z;
  }
  return g;
}

// Vertical organic tube stacked along Y (x, y, z centers with rx width & rz depth!)
function vTube(stations, segs = 12, closedEnds = true) {
  const rings = stations.map((s) => {
    const [cx, cy, cz] = s.pos;
    const rx = s.rx;
    const rz = s.rz ?? rx;
    const pow = s.power ?? 2.0;
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const x = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / pow) * rx;
      const z = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / pow) * rz;
      ring.push([cx + x, cy, cz + z]);
    }
    return ring;
  });
  const rc = rings.length;
  const vc = rings[0].length;
  const positions = [], uvs = [], indices = [];
  for (let r = 0; r < rc; r++) {
    const v = r / (rc - 1);
    for (let i = 0; i <= vc; i++) {
      const pt = rings[r][i % vc];
      positions.push(pt[0], pt[1], pt[2]);
      uvs.push(i / vc, v);
    }
  }
  const stride = vc + 1;
  for (let r = 0; r < rc - 1; r++) {
    for (let i = 0; i < vc; i++) {
      const a = r * stride + i, b = a + stride, c = b + 1, d = a + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  if (closedEnds) {
    const avg = (ring) => ring.reduce((acc, q) => [acc[0] + q[0], acc[1] + q[1], acc[2] + q[2]], [0, 0, 0]).map((w) => w / vc);
    const c0 = avg(rings[0]);
    const c0i = positions.length / 3;
    positions.push(...c0); uvs.push(0.5, 0.5);
    for (let i = 0; i < vc; i++) indices.push(c0i, i + 1, i);
    const last = (rc - 1) * stride;
    const c1 = avg(rings[rc - 1]);
    const c1i = positions.length / 3;
    positions.push(...c1); uvs.push(0.5, 0.5);
    for (let i = 0; i < vc; i++) indices.push(c1i, last + i, last + i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function buildHumanoid(outPath, cfg) {
  const glb = new GLBBuilder();
  const s = cfg.scale;
  const w = cfg.bulk;

  const skinTex = glb.addTexturePNG(zombieSkinTexture(cfg.skinRGB, cfg.bloodAmt, cfg.veinGlow), `${cfg.name}_skin`);
  const clothTex = glb.addTexturePNG(fabricTexture(cfg.clothRGB, cfg.camo), `${cfg.name}_cloth`);
  const matSkin = glb.addMaterial({
    name: `${cfg.name}_Skin`,
    baseColorTex: skinTex,
    roughness: cfg.veinGlow ? 0.55 : 0.78,
    metalness: 0.04,
    color: [1, 1, 1, 1],
  });
  const matCloth = glb.addMaterial({
    name: `${cfg.name}_Cloth`,
    baseColorTex: clothTex,
    roughness: 0.90,
    metalness: 0.05,
    color: [1, 1, 1, 1],
  });
  const matEyes = glb.addMaterial({
    name: `${cfg.name}_Eyes`,
    color: cfg.eyeColor,
    emissive: cfg.eyeEmissive,
    roughness: 0.15,
  });

  // Joint indices (17 joints)
  // 0:Hips 1:Spine 2:Chest 3:Neck 4:Head
  // 5:L_UpperArm 6:L_ForeArm 7:L_Hand
  // 8:R_UpperArm 9:R_ForeArm 10:R_Hand
  // 11:L_Thigh 12:L_Shin 13:L_Foot
  // 14:R_Thigh 15:R_Shin 16:R_Foot
  const hipY = 0.94 * s;
  const shX = 0.21 * s * w;
  const hipX = 0.105 * s * (0.9 + w * 0.1);
  const jointDefs = [
    { name: 'Hips', parent: -1, pos: [0, hipY, 0] },
    { name: 'Spine', parent: 0, pos: [0, 0.18 * s, 0.01 * s] },
    { name: 'Chest', parent: 1, pos: [0, 0.24 * s, 0.02 * s] },
    { name: 'Neck', parent: 2, pos: [0, 0.22 * s, 0.03 * s] },
    { name: 'Head', parent: 3, pos: [0, 0.10 * s, 0.02 * s] },
    { name: 'L_UpperArm', parent: 2, pos: [shX, 0.18 * s, 0.0] },
    { name: 'L_ForeArm', parent: 5, pos: [0.02 * s, -0.27 * s, 0.02 * s] },
    { name: 'L_Hand', parent: 6, pos: [0.0, -0.24 * s, 0.03 * s] },
    { name: 'R_UpperArm', parent: 2, pos: [-shX, 0.18 * s, 0.0] },
    { name: 'R_ForeArm', parent: 8, pos: [-0.02 * s, -0.27 * s, 0.02 * s] },
    { name: 'R_Hand', parent: 9, pos: [0.0, -0.24 * s, 0.03 * s] },
    { name: 'L_Thigh', parent: 0, pos: [hipX, -0.04 * s, 0] },
    { name: 'L_Shin', parent: 11, pos: [0, -0.43 * s, 0.01 * s] },
    { name: 'L_Foot', parent: 12, pos: [0, -0.41 * s, -0.02 * s] },
    { name: 'R_Thigh', parent: 0, pos: [-hipX, -0.04 * s, 0] },
    { name: 'R_Shin', parent: 14, pos: [0, -0.43 * s, 0.01 * s] },
    { name: 'R_Foot', parent: 15, pos: [0, -0.41 * s, -0.02 * s] },
  ];

  // Compute world rest positions for geometry authoring & inverseBindMatrices
  const worldPos = [];
  const nodeIndices = [];
  for (let i = 0; i < jointDefs.length; i++) {
    const jd = jointDefs[i];
    if (jd.parent === -1) worldPos.push([...jd.pos]);
    else {
      const pp = worldPos[jd.parent];
      worldPos.push([pp[0] + jd.pos[0], pp[1] + jd.pos[1], pp[2] + jd.pos[2]]);
    }
    const nIdx = glb.addNode({ name: jd.name, translation: jd.pos, children: [] });
    nodeIndices.push(nIdx);
    if (jd.parent !== -1) glb.json.nodes[nodeIndices[jd.parent]].children.push(nIdx);
  }
  for (const ni of nodeIndices) {
    if (!glb.json.nodes[ni].children.length) delete glb.json.nodes[ni].children;
  }

  // Inverse bind matrices
  const ibm = new Float32Array(jointDefs.length * 16);
  const tmpM = new THREE.Matrix4();
  for (let i = 0; i < jointDefs.length; i++) {
    const wp = worldPos[i];
    tmpM.makeTranslation(-wp[0], -wp[1], -wp[2]);
    tmpM.toArray(ibm, i * 16);
  }

  // Build sculpted anatomical meshes (split across Cloth & Skin & Eyes primitives!)
  const clothSpecs = [];
  const skinSpecs = [];

  const H = worldPos[0]; // Hips
  const SP = worldPos[1];
  const CH = worldPos[2];
  const NK = worldPos[3];
  const HD = worldPos[4];

  // Torso jacket/shirt/vest (sculpted tapered pelvis -> pinched waist -> broad ribcage -> shoulders)
  const torso = vTube([
    { pos: [H[0], H[1] - 0.12 * s, H[2]], rx: 0.16 * s * w, rz: 0.115 * s * w, power: 2.4 },
    { pos: [SP[0], SP[1] - 0.04 * s, SP[2]], rx: 0.142 * s * w, rz: 0.105 * s * w, power: 2.2 },
    { pos: [CH[0], CH[1] - 0.02 * s, CH[2]], rx: 0.185 * s * w, rz: 0.128 * s * w, power: 2.4 },
    { pos: [CH[0], CH[1] + 0.19 * s, CH[2]], rx: 0.215 * s * w, rz: 0.132 * s * w, power: 2.5 },
    { pos: [NK[0], NK[1] + 0.01 * s, NK[2]], rx: 0.08 * s * w, rz: 0.075 * s * w, power: 2.0 },
  ], 14, true);
  clothSpecs.push({
    geo: torso,
    jointIdx: 1,
    jointIdx2: 2,
    blendFn: (_, y) => (y - SP[1]) / (CH[1] - SP[1] + 0.01),
    color: [1, 1, 1],
  });

  // Brute shoulder armor/mutation hump & soldier tactical helmet
  if (cfg.isBrute) {
    const hump = xform(new THREE.IcosahedronGeometry(0.14 * s, 2), { pos: [CH[0] + 0.12 * s, CH[1] + 0.22 * s, CH[2] - 0.05 * s], scale: [1.3, 0.85, 1.1] });
    skinSpecs.push({ geo: hump, jointIdx: 2, color: [1.0, 0.82, 0.78] });
  }
  if (cfg.isSoldier) {
    const helmet = vTube([
      { pos: [HD[0], HD[1] + 0.09 * s, HD[2] - 0.01 * s], rx: 0.118 * s, rz: 0.130 * s, power: 2.1 },
      { pos: [HD[0], HD[1] + 0.17 * s, HD[2] - 0.01 * s], rx: 0.112 * s, rz: 0.120 * s, power: 2.0 },
      { pos: [HD[0], HD[1] + 0.23 * s, HD[2] - 0.015 * s], rx: 0.068 * s, rz: 0.072 * s, power: 2.0 },
    ], 14, true);
    clothSpecs.push({ geo: helmet, jointIdx: 4, color: [0.68, 0.74, 0.64] });
  }

  // Neck + sculpted head (brow, sunken cheeks, open jaw for zombies!)
  skinSpecs.push({
    geo: vTube([
      { pos: [NK[0], NK[1] - 0.03 * s, NK[2]], rx: 0.064 * s * w, rz: 0.062 * s * w },
      { pos: [HD[0], HD[1] - 0.01 * s, HD[2]], rx: 0.058 * s * w, rz: 0.058 * s * w },
    ], 10, true),
    jointIdx: 3,
    color: [0.92, 0.90, 0.88],
  });
  const head = vTube([
    { pos: [HD[0], HD[1] - 0.03 * s, HD[2] + 0.045 * s], rx: 0.060 * s, rz: 0.075 * s, power: 2.2 }, // jaw
    { pos: [HD[0], HD[1] + 0.04 * s, HD[2] + 0.025 * s], rx: 0.088 * s, rz: 0.102 * s, power: 2.3 }, // cheek/nose
    { pos: [HD[0], HD[1] + 0.12 * s, HD[2] + 0.015 * s], rx: 0.095 * s, rz: 0.108 * s, power: 2.2 }, // brow
    { pos: [HD[0], HD[1] + 0.20 * s, HD[2] - 0.01 * s], rx: 0.086 * s, rz: 0.096 * s, power: 2.0 },
    { pos: [HD[0], HD[1] + 0.24 * s, HD[2] - 0.015 * s], rx: 0.045 * s, rz: 0.052 * s, power: 2.0 },
  ], 14, true);
  skinSpecs.push({ geo: head, jointIdx: 4, color: [1, 1, 1] });

  // Sunken dark eyes / glowing infected eyes
  const eyeGeos = [];
  for (const sx of [-1, 1]) {
    eyeGeos.push(xform(new THREE.SphereGeometry(0.014 * s, 8, 6), { pos: [HD[0] + sx * 0.036 * s, HD[1] + 0.115 * s, HD[2] + 0.108 * s] }));
  }
  const eyesGeo = normalizeForMerge(mergeGeometries(eyeGeos.map(normalizeForMerge), false));
  const en = eyesGeo.getAttribute('position').count;
  const esi = new Uint16Array(en * 4);
  const esw = new Float32Array(en * 4);
  for (let i = 0; i < en; i++) { esi[i * 4] = 4; esw[i * 4] = 1.0; }
  eyesGeo.setAttribute('skinIndex', new THREE.BufferAttribute(esi, 4));
  eyesGeo.setAttribute('skinWeight', new THREE.BufferAttribute(esw, 4));

  // Arms & Forearms & Clawed hands
  for (const side of ['L', 'R']) {
    const jUA = side === 'L' ? 5 : 8;
    const jFA = side === 'L' ? 6 : 9;
    const jH = side === 'L' ? 7 : 10;
    const UA = worldPos[jUA], FA = worldPos[jFA], HA = worldPos[jH];
    const armScale = (cfg.isBrute && side === 'R') ? 1.38 : w;

    // Upper arm (sleeve/fabric for walker/soldier, bare rotting flesh for runner/brute!)
    const uArm = vTube([
      { pos: [UA[0], UA[1] + 0.03 * s, UA[2]], rx: 0.070 * s * armScale, rz: 0.072 * s * armScale },
      { pos: [(UA[0] + FA[0]) / 2, (UA[1] + FA[1]) / 2, (UA[2] + FA[2]) / 2], rx: 0.058 * s * armScale, rz: 0.060 * s * armScale },
      { pos: [FA[0], FA[1], FA[2]], rx: 0.052 * s * armScale, rz: 0.052 * s * armScale },
    ], 10, true);
    (cfg.shortSleeve ? skinSpecs : clothSpecs).push({ geo: uArm, jointIdx: jUA, jointIdx2: jFA, blendFn: (_, y) => (FA[1] + 0.08 * s - y) / (0.14 * s), color: cfg.shortSleeve ? [1, 1, 1] : [0.85, 0.85, 0.85] });

    // Forearm (mostly bare bloodied skin for zombies!)
    const fArm = vTube([
      { pos: [FA[0], FA[1] + 0.02 * s, FA[2]], rx: 0.050 * s * armScale, rz: 0.050 * s * armScale },
      { pos: [(FA[0] + HA[0]) / 2, (FA[1] + HA[1]) / 2, (FA[2] + HA[2]) / 2], rx: 0.044 * s * armScale, rz: 0.045 * s * armScale },
      { pos: [HA[0], HA[1], HA[2]], rx: 0.036 * s * armScale, rz: 0.034 * s * armScale },
    ], 10, true);
    (cfg.isSoldier ? clothSpecs : skinSpecs).push({ geo: fArm, jointIdx: jFA, color: [0.95, 0.90, 0.88] });

    // Sculpted palm + claw fingers
    const hand = vTube([
      { pos: [HA[0], HA[1] + 0.01 * s, HA[2]], rx: 0.034 * s * armScale, rz: 0.022 * s * armScale, power: 2.6 },
      { pos: [HA[0], HA[1] - 0.075 * s, HA[2] + 0.018 * s], rx: 0.042 * s * armScale, rz: 0.018 * s * armScale, power: 2.6 },
      { pos: [HA[0], HA[1] - 0.135 * s, HA[2] + 0.036 * s], rx: 0.032 * s * armScale, rz: 0.012 * s * armScale, power: 2.2 },
    ], 10, true);
    skinSpecs.push({ geo: hand, jointIdx: jH, color: [0.85, 0.72, 0.70] });
  }

  // Legs & Boots
  for (const side of ['L', 'R']) {
    const jTH = side === 'L' ? 11 : 14;
    const jSH = side === 'L' ? 12 : 15;
    const jFT = side === 'L' ? 13 : 16;
    const TH = worldPos[jTH], SH = worldPos[jSH], FT = worldPos[jFT];
    const legCol = cfg.pantsColor;

    clothSpecs.push({
      geo: vTube([
        { pos: [TH[0], TH[1] + 0.05 * s, TH[2]], rx: 0.095 * s * w, rz: 0.100 * s * w },
        { pos: [(TH[0] + SH[0]) / 2, (TH[1] + SH[1]) / 2, (TH[2] + SH[2]) / 2], rx: 0.078 * s * w, rz: 0.082 * s * w },
        { pos: [SH[0], SH[1], SH[2]], rx: 0.064 * s * w, rz: 0.066 * s * w },
      ], 10, true),
      jointIdx: jTH,
      jointIdx2: jSH,
      blendFn: (_, y) => (SH[1] + 0.07 * s - y) / (0.14 * s),
      color: legCol,
    });
    clothSpecs.push({
      geo: vTube([
        { pos: [SH[0], SH[1] + 0.02 * s, SH[2]], rx: 0.062 * s * w, rz: 0.064 * s * w },
        { pos: [(SH[0] + FT[0]) / 2, (SH[1] + FT[1]) / 2, (SH[2] + FT[2]) / 2], rx: 0.058 * s * w, rz: 0.062 * s * w },
        { pos: [FT[0], FT[1] + 0.02 * s, FT[2]], rx: 0.048 * s * w, rz: 0.050 * s * w },
      ], 10, true),
      jointIdx: jSH,
      color: legCol,
    });
    // Boot seated cleanly at y = 0.0
    const boot = vTube([
      { pos: [FT[0], 0.00, FT[2] + 0.065 * s], rx: 0.055 * s * w, rz: 0.125 * s, power: 2.8 },
      { pos: [FT[0], 0.055 * s, FT[2] + 0.055 * s], rx: 0.053 * s * w, rz: 0.118 * s, power: 2.6 },
      { pos: [FT[0], 0.11 * s, FT[2] + 0.01 * s], rx: 0.050 * s * w, rz: 0.062 * s, power: 2.2 },
    ], 10, true);
    clothSpecs.push({ geo: boot, jointIdx: jFT, color: [0.22, 0.20, 0.19] });
  }

  const skinMeshGeo = packSkinGeos(skinSpecs);
  const clothMeshGeo = packSkinGeos(clothSpecs);

  const meshIdx = glb.addMesh(cfg.name, [
    glb.addPrimitive(clothMeshGeo, matCloth),
    glb.addPrimitive(skinMeshGeo, matSkin),
    glb.addPrimitive(eyesGeo, matEyes),
  ]);

  const skinIdx = glb.addSkin(`${cfg.name}_Skin`, nodeIndices, ibm, nodeIndices[0]);
  const rootIdx = glb.addNode({ name: `${cfg.name}_Root`, children: [nodeIndices[0]] }, true);
  const meshNode = glb.addNode({ name: `${cfg.name}_Mesh`, mesh: meshIdx, skin: skinIdx });
  glb.json.nodes[rootIdx].children.push(meshNode);

  // Build 5 GLTF AnimationClips: Idle, Walk, Run, Attack, Death
  const rotCh = (jIdx, times, eulers) => ({
    nodeIdx: nodeIndices[jIdx],
    path: 'rotation',
    times: new Float32Array(times),
    values: new Float32Array(eulers.flatMap(([x, y, z]) => quatArr(x, y, z))),
  });
  const posCh = (jIdx, times, pts) => ({
    nodeIdx: nodeIndices[jIdx],
    path: 'translation',
    times: new Float32Array(times),
    values: new Float32Array(pts.flat()),
  });

  // 1) Idle (2.0s breathing hunch)
  glb.addAnimation('Idle', [
    posCh(0, [0, 1.0, 2.0], [[0, hipY, 0], [0, hipY - 0.025 * s, 0], [0, hipY, 0]]),
    rotCh(1, [0, 1.0, 2.0], [[0.14, 0, 0.03], [0.22, 0.03, -0.02], [0.14, 0, 0.03]]),
    rotCh(4, [0, 1.0, 2.0], [[-0.08, 0.08, 0.06], [-0.04, -0.08, -0.05], [-0.08, 0.08, 0.06]]),
    rotCh(5, [0, 1.0, 2.0], [[-0.38, 0, 0.08], [-0.46, 0, 0.06], [-0.38, 0, 0.08]]),
    rotCh(8, [0, 1.0, 2.0], [[-0.42, 0, -0.08], [-0.34, 0, -0.06], [-0.42, 0, -0.08]]),
  ]);

  // 2) Walk (1.2s shuffling zombie gait, outstretched arms!)
  const wt = [0, 0.3, 0.6, 0.9, 1.2];
  glb.addAnimation('Walk', [
    posCh(0, wt, [[0, hipY, 0], [0, hipY - 0.045 * s, 0], [0, hipY, 0], [0, hipY - 0.045 * s, 0], [0, hipY, 0]]),
    rotCh(0, wt, [[0.06, -0.08, 0.04], [0.06, 0, -0.04], [0.06, 0.08, -0.04], [0.06, 0, 0.04], [0.06, -0.08, 0.04]]),
    rotCh(1, wt, [[0.18, 0.06, 0.04], [0.22, 0, -0.02], [0.18, -0.06, -0.04], [0.22, 0, 0.02], [0.18, 0.06, 0.04]]),
    rotCh(4, wt, [[-0.12, -0.08, 0.08], [-0.08, 0.06, -0.04], [-0.12, 0.08, -0.08], [-0.08, -0.06, 0.04], [-0.12, -0.08, 0.08]]),
    // Outstretched grasping zombie arms
    rotCh(5, wt, [[-1.18, 0.05, 0.08], [-1.05, 0, 0.12], [-1.25, -0.05, 0.06], [-1.08, 0, 0.10], [-1.18, 0.05, 0.08]]),
    rotCh(6, wt, [[-0.25, 0, 0], [-0.35, 0, 0], [-0.20, 0, 0], [-0.32, 0, 0], [-0.25, 0, 0]]),
    rotCh(8, wt, [[-1.10, -0.05, -0.08], [-1.24, 0, -0.06], [-1.02, 0.05, -0.10], [-1.18, 0, -0.08], [-1.10, -0.05, -0.08]]),
    rotCh(9, wt, [[-0.30, 0, 0], [-0.22, 0, 0], [-0.38, 0, 0], [-0.24, 0, 0], [-0.30, 0, 0]]),
    // Alternating legs
    rotCh(11, wt, [[-0.48, 0, 0], [0.05, 0, 0], [0.42, 0, 0], [0.0, 0, 0], [-0.48, 0, 0]]),
    rotCh(12, wt, [[0.14, 0, 0], [0.08, 0, 0], [0.45, 0, 0], [0.62, 0, 0], [0.14, 0, 0]]),
    rotCh(14, wt, [[0.42, 0, 0], [0.0, 0, 0], [-0.48, 0, 0], [0.05, 0, 0], [0.42, 0, 0]]),
    rotCh(15, wt, [[0.45, 0, 0], [0.62, 0, 0], [0.14, 0, 0], [0.08, 0, 0], [0.45, 0, 0]]),
  ]);

  // 3) Run (0.64s aggressive hunched sprint!)
  const rt = [0, 0.16, 0.32, 0.48, 0.64];
  glb.addAnimation('Run', [
    posCh(0, rt, [[0, hipY - 0.05 * s, 0], [0, hipY + 0.02 * s, 0], [0, hipY - 0.05 * s, 0], [0, hipY + 0.02 * s, 0], [0, hipY - 0.05 * s, 0]]),
    rotCh(1, rt, [[0.34, 0.12, 0], [0.30, 0, 0], [0.34, -0.12, 0], [0.30, 0, 0], [0.34, 0.12, 0]]),
    rotCh(5, rt, [[-1.42, 0.1, 0.14], [-0.95, 0, 0.2], [-0.45, -0.05, 0.14], [-1.05, 0, 0.16], [-1.42, 0.1, 0.14]]),
    rotCh(8, rt, [[-0.45, -0.05, -0.14], [-1.05, 0, -0.16], [-1.42, -0.1, -0.14], [-0.95, 0, -0.2], [-0.45, -0.05, -0.14]]),
    rotCh(11, rt, [[-0.82, 0, 0], [0.05, 0, 0], [0.68, 0, 0], [-0.15, 0, 0], [-0.82, 0, 0]]),
    rotCh(12, rt, [[0.24, 0, 0], [0.18, 0, 0], [0.85, 0, 0], [0.95, 0, 0], [0.24, 0, 0]]),
    rotCh(14, rt, [[0.68, 0, 0], [-0.15, 0, 0], [-0.82, 0, 0], [0.05, 0, 0], [0.68, 0, 0]]),
    rotCh(15, rt, [[0.85, 0, 0], [0.95, 0, 0], [0.24, 0, 0], [0.18, 0, 0], [0.85, 0, 0]]),
  ]);

  // 4) Attack (1.05s: clear windup 0..0.40s -> violent slash/slam 0.45..0.62s -> recovery 0.65..1.05s)
  const at = [0, 0.40, 0.56, 0.78, 1.05];
  glb.addAnimation('Attack', [
    posCh(0, at, [[0, hipY, 0], [0, hipY - 0.04 * s, -0.08 * s], [0, hipY - 0.08 * s, 0.16 * s], [0, hipY - 0.04 * s, 0.08 * s], [0, hipY, 0]]),
    rotCh(1, at, [[0.14, 0, 0], [-0.28, -0.26, 0], [0.48, 0.22, 0], [0.28, 0.10, 0], [0.14, 0, 0]]),
    rotCh(5, at, [[-0.9, 0, 0.1], [-2.55, 0.2, 0.36], [-0.55, -0.25, 0.05], [-0.75, -0.1, 0.08], [-0.9, 0, 0.1]]),
    rotCh(8, at, [[-0.9, 0, -0.1], [-2.40, -0.2, -0.36], [-0.50, 0.25, -0.05], [-0.75, 0.1, -0.08], [-0.9, 0, -0.1]]),
    rotCh(4, at, [[0, 0, 0], [-0.25, 0, 0], [0.28, 0, 0], [0.12, 0, 0], [0, 0, 0]]),
  ]);

  // 5) Death (1.15s: stagger -> buckle -> topple back onto asphalt keeping full 3D silhouette!)
  const dt = [0, 0.25, 0.58, 0.85, 1.15];
  glb.addAnimation('Death', [
    posCh(0, dt, [
      [0, hipY, 0],
      [0.04 * s, hipY * 0.84, -0.10 * s],
      [0.08 * s, hipY * 0.42, -0.32 * s],
      [0.10 * s, 0.21 * s, -0.45 * s],
      [0.10 * s, 0.19 * s, -0.46 * s],
    ]),
    rotCh(0, dt, [
      [0, 0, 0],
      [-0.36, 0.12, 0.08],
      [-1.08, 0.20, 0.18],
      [-1.50, 0.24, 0.22],
      [-1.54, 0.24, 0.22],
    ]),
    rotCh(1, dt, [[0.1, 0, 0], [-0.22, 0.1, 0], [-0.08, 0.08, -0.06], [0.06, 0.05, -0.08], [0.06, 0.05, -0.08]]),
    rotCh(4, dt, [[0, 0, 0], [-0.3, 0.25, 0], [-0.15, 0.35, 0.2], [0.08, 0.48, 0.25], [0.08, 0.48, 0.25]]),
    // Arms flop outward resting slightly off ground
    rotCh(5, dt, [[-0.8, 0, 0.1], [-1.3, 0.2, 0.45], [-0.6, 0.3, 0.95], [-0.25, 0.35, 1.15], [-0.20, 0.35, 1.18]]),
    rotCh(8, dt, [[-0.8, 0, -0.1], [-1.1, -0.2, -0.4], [-0.45, -0.3, -0.85], [-0.18, -0.25, -1.05], [-0.15, -0.25, -1.08]]),
    // Knees bent organically so corpse is 3D, never flat!
    rotCh(11, dt, [[0, 0, 0], [-0.38, 0, 0.08], [-0.25, 0, 0.15], [-0.18, 0.05, 0.18], [-0.18, 0.05, 0.18]]),
    rotCh(12, dt, [[0, 0, 0], [0.68, 0, 0], [0.52, 0, 0], [0.42, 0, 0], [0.42, 0, 0]]),
    rotCh(14, dt, [[0, 0, 0], [-0.22, 0, -0.08], [-0.10, 0, -0.14], [-0.08, -0.04, -0.16], [-0.08, -0.04, -0.16]]),
    rotCh(15, dt, [[0, 0, 0], [0.35, 0, 0], [0.22, 0, 0], [0.16, 0, 0], [0.16, 0, 0]]),
  ]);

  return glb.save(outPath);
}

export function buildAllCharacters(outDir) {
  const results = [];
  results.push(['zombie_walker.glb', buildHumanoid(`${outDir}/zombie_walker.glb`, {
    name: 'Walker',
    scale: 1.0,
    bulk: 0.98,
    skinRGB: [122, 134, 114],
    bloodAmt: 0.35,
    veinGlow: false,
    clothRGB: [72, 78, 86],
    pantsColor: [0.32, 0.36, 0.44],
    eyeColor: [0.88, 0.85, 0.72, 1],
    eyeEmissive: [0.22, 0.24, 0.12],
    shortSleeve: false,
    camo: false,
    isBrute: false,
    isSoldier: false,
  })]);
  results.push(['zombie_runner.glb', buildHumanoid(`${outDir}/zombie_runner.glb`, {
    name: 'Runner',
    scale: 0.96,
    bulk: 0.82,
    skinRGB: [148, 118, 108],
    bloodAmt: 0.62,
    veinGlow: false,
    clothRGB: [126, 42, 38],
    pantsColor: [0.24, 0.24, 0.26],
    eyeColor: [1.0, 0.32, 0.18, 1],
    eyeEmissive: [0.85, 0.22, 0.08],
    shortSleeve: true,
    camo: false,
    isBrute: false,
    isSoldier: false,
  })]);
  results.push(['zombie_brute.glb', buildHumanoid(`${outDir}/zombie_brute.glb`, {
    name: 'Brute',
    scale: 1.20,
    bulk: 1.38,
    skinRGB: [98, 92, 98],
    bloodAmt: 0.55,
    veinGlow: true,
    clothRGB: [58, 62, 54],
    pantsColor: [0.28, 0.26, 0.24],
    eyeColor: [1.0, 0.65, 0.15, 1],
    eyeEmissive: [1.0, 0.55, 0.10],
    shortSleeve: true,
    camo: true,
    isBrute: true,
    isSoldier: false,
  })]);
  results.push(['soldier.glb', buildHumanoid(`${outDir}/soldier.glb`, {
    name: 'Soldier',
    scale: 1.0,
    bulk: 1.06,
    skinRGB: [188, 150, 124],
    bloodAmt: 0.0,
    veinGlow: false,
    clothRGB: [74, 82, 66],
    pantsColor: [0.56, 0.58, 0.50],
    eyeColor: [0.12, 0.14, 0.16, 1],
    eyeEmissive: [0, 0, 0],
    shortSleeve: false,
    camo: true,
    isBrute: false,
    isSoldier: true,
  })]);
  return results;
}
