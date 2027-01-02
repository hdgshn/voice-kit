// Builds real sculpted 3D GLBs for street furniture and vegetation.
// Every prop sits accurately on y = 0 and carries real PBR materials.
import { GLBBuilder } from './glb_writer.mjs';
import { concreteTexture, woodTexture, gunMetalTexture } from './texgen.mjs';
import { THREE, merge, xform, extrudeBevel, extrudeSide, cylinderAlong, mergeColored } from './geom_helpers.mjs';

export function buildStreetlight(outPath) {
  const glb = new GLBBuilder();
  const metalTex = glb.addTexturePNG(gunMetalTexture(), 'sl_metal');
  const matPole = glb.addMaterial({ name: 'GalvanizedPole', baseColorTex: metalTex, metalness: 0.78, roughness: 0.42, color: [0.42, 0.45, 0.48, 1] });
  const matLamp = glb.addMaterial({ name: 'SodiumLamp', metalness: 0.0, roughness: 0.2, color: [1.0, 0.86, 0.62, 1], emissive: [1.0, 0.68, 0.30] });

  const base = new THREE.LatheGeometry([
    new THREE.Vector2(0.24, 0), new THREE.Vector2(0.22, 0.14), new THREE.Vector2(0.16, 0.22),
    new THREE.Vector2(0.13, 0.90), new THREE.Vector2(0.085, 1.05),
    new THREE.Vector2(0.068, 6.2), new THREE.Vector2(0.055, 6.8),
  ], 14);
  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 6.7, 0),
    new THREE.Vector3(0, 7.1, 0.55),
    new THREE.Vector3(0, 7.15, 1.45),
    new THREE.Vector3(0, 7.05, 1.85),
  ]);
  const arm = new THREE.TubeGeometry(armCurve, 12, 0.048, 10, false);
  const housing = xform(extrudeBevel([[-0.18, -0.05], [0.18, -0.05], [0.13, 0.09], [-0.13, 0.09]], 0.56, 0.025), { pos: [0, 7.04, 1.98] });
  const lens = xform(extrudeBevel([[-0.13, -0.06], [0.13, -0.06], [0.11, 0.0], [-0.11, 0.0]], 0.42, 0.01), { pos: [0, 6.99, 1.98] });

  const m = glb.addMesh('Streetlight', [glb.addPrimitive(merge([base, arm, housing]), matPole), glb.addPrimitive(lens, matLamp)]);
  glb.addNode({ name: 'Streetlight', mesh: m }, true);
  return glb.save(outPath);
}

export function buildTrafficLight(outPath) {
  const glb = new GLBBuilder();
  const matPole = glb.addMaterial({ name: 'TrafficPole', metalness: 0.72, roughness: 0.46, color: [0.22, 0.24, 0.26, 1] });
  const matRed = glb.addMaterial({ name: 'RedLens', color: [1, 0.14, 0.10, 1], emissive: [0.95, 0.12, 0.08], roughness: 0.2 });
  const matDim = glb.addMaterial({ name: 'DimLens', color: [0.18, 0.18, 0.16, 1], roughness: 0.4 });

  const pole = merge([
    new THREE.CylinderGeometry(0.11, 0.15, 5.6, 12).translate(0, 2.8, 0),
    cylinderAlong([0, 5.2, 0], [0, 5.4, 3.2], 0.075, 0.055, 10),
    xform(extrudeBevel([[-0.18, -0.48], [0.18, -0.48], [0.18, 0.48], [-0.18, 0.48]], 0.24, 0.03), { pos: [0, 5.15, 2.95] }),
    // Signal visors
    xform(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 10, 1, true), { pos: [0, 5.42, 3.12], rot: [Math.PI / 2, 0, 0] }),
    xform(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 10, 1, true), { pos: [0, 5.15, 3.12], rot: [Math.PI / 2, 0, 0] }),
    xform(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 10, 1, true), { pos: [0, 4.88, 3.12], rot: [Math.PI / 2, 0, 0] }),
  ]);
  const red = xform(new THREE.SphereGeometry(0.095, 10, 8), { pos: [0, 5.42, 3.06], scale: [1, 1, 0.4] });
  const dim = merge([
    xform(new THREE.SphereGeometry(0.095, 10, 8), { pos: [0, 5.15, 3.06], scale: [1, 1, 0.4] }),
    xform(new THREE.SphereGeometry(0.095, 10, 8), { pos: [0, 4.88, 3.06], scale: [1, 1, 0.4] }),
  ]);
  const m = glb.addMesh('TrafficLight', [glb.addPrimitive(pole, matPole), glb.addPrimitive(red, matRed), glb.addPrimitive(dim, matDim)]);
  glb.addNode({ name: 'TrafficLight', mesh: m }, true);
  return glb.save(outPath);
}

export function buildDumpster(outPath) {
  const glb = new GLBBuilder();
  const mat = glb.addMaterial({ name: 'DumpsterMetal', metalness: 0.45, roughness: 0.62, color: [1, 1, 1, 1] });
  const green = [0.16, 0.27, 0.20];
  const dark = [0.09, 0.09, 0.10];
  const rust = [0.34, 0.22, 0.14];
  const parts = [
    // Tapered industrial steel bin
    { geo: xform(extrudeBevel([[-0.95, 0.14], [0.95, 0.14], [1.04, 1.24], [-1.04, 1.24]], 1.18, 0.03), { pos: [0, 0, 0] }), color: green },
    // Reinforced horizontal ribs & fork sleeves
    { geo: xform(extrudeBevel([[-1.06, 0.86], [1.06, 0.86], [1.06, 0.96], [-1.06, 0.96]], 1.24, 0.015), { pos: [0, 0, 0] }), color: rust },
    { geo: xform(extrudeBevel([[-1.08, 1.18], [1.08, 1.18], [1.08, 1.28], [-1.08, 1.28]], 1.28, 0.02), { pos: [0, 0, 0] }), color: rust },
    // Twin angled plastic lids
    { geo: xform(extrudeBevel([[-0.98, 1.26], [-0.02, 1.26], [-0.04, 1.40], [-0.94, 1.36]], 1.22, 0.025), { pos: [0, 0, 0], rot: [0.08, 0, 0] }), color: dark },
    { geo: xform(extrudeBevel([[0.02, 1.26], [0.98, 1.26], [0.94, 1.36], [0.04, 1.40]], 1.22, 0.025), { pos: [0, 0, 0], rot: [-0.05, 0, 0] }), color: dark },
  ];
  for (const sx of [-0.72, 0.72]) {
    for (const sz of [-0.42, 0.42]) {
      parts.push({ geo: xform(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 10), { pos: [sx, 0.085, sz], rot: [0, 0, Math.PI / 2] }), color: dark });
    }
  }
  const m = glb.addMesh('Dumpster', [glb.addPrimitive(mergeColored(parts), mat)]);
  glb.addNode({ name: 'Dumpster', mesh: m }, true);
  return glb.save(outPath);
}

export function buildBarrier(outPath) {
  const glb = new GLBBuilder();
  const cTex = glb.addTexturePNG(concreteTexture(), 'barrier_conc');
  const mat = glb.addMaterial({ name: 'JerseyConcrete', baseColorTex: cTex, metalness: 0.02, roughness: 0.90, color: [1, 1, 1, 1] });
  const conc = [0.76, 0.74, 0.70];
  const stripe = [0.92, 0.48, 0.08];
  // Authentic sloped trapezoidal Jersey barrier profile (2.2m long, 0.92m tall, 0.62m wide base)
  const prof = extrudeSide([
    [-0.31, 0.0], [0.31, 0.0], [0.31, 0.12], [0.16, 0.34],
    [0.11, 0.90], [0.08, 0.93], [-0.08, 0.93], [-0.11, 0.90],
    [-0.16, 0.34], [-0.31, 0.12],
  ], 2.2, 0.02);
  prof.rotateY(Math.PI / 2);
  const parts = [
    { geo: prof, color: conc },
    { geo: xform(extrudeBevel([[-0.98, 0.68], [0.98, 0.68], [0.98, 0.80], [-0.98, 0.80]], 0.28, 0.008), { pos: [0, 0, 0] }), color: stripe },
  ];
  const m = glb.addMesh('Barrier', [glb.addPrimitive(mergeColored(parts), mat)]);
  glb.addNode({ name: 'Barrier', mesh: m }, true);
  return glb.save(outPath);
}

export function buildBench(outPath) {
  const glb = new GLBBuilder();
  const wTex = glb.addTexturePNG(woodTexture(true), 'bench_wood');
  const matWood = glb.addMaterial({ name: 'BenchWood', baseColorTex: wTex, roughness: 0.72, metalness: 0.02, color: [0.9, 0.84, 0.78, 1] });
  const matIron = glb.addMaterial({ name: 'CastIron', roughness: 0.5, metalness: 0.78, color: [0.14, 0.15, 0.16, 1] });

  const slats = [];
  for (let i = 0; i < 4; i++) {
    slats.push(xform(extrudeBevel([[-0.88, -0.02], [0.88, -0.02], [0.88, 0.02], [-0.88, 0.02]], 0.09, 0.006), { pos: [0, 0.45, -0.17 + i * 0.11] }));
  }
  for (let i = 0; i < 3; i++) {
    slats.push(xform(extrudeBevel([[-0.88, -0.04], [0.88, -0.04], [0.88, 0.04], [-0.88, 0.04]], 0.032, 0.006), { pos: [0, 0.62 + i * 0.12, -0.24 - i * 0.025], rot: [-0.2, 0, 0] }));
  }
  const legs = [];
  for (const sx of [-0.74, 0.74]) {
    legs.push(cylinderAlong([sx, 0, 0.16], [sx, 0.45, 0.14], 0.028, 0.024, 8));
    legs.push(cylinderAlong([sx, 0, -0.20], [sx, 0.90, -0.28], 0.028, 0.024, 8));
    legs.push(cylinderAlong([sx, 0.43, 0.14], [sx, 0.43, -0.20], 0.022, 0.022, 8));
    legs.push(cylinderAlong([sx, 0.64, 0.14], [sx, 0.64, -0.23], 0.018, 0.018, 8));
    legs.push(cylinderAlong([sx, 0.43, 0.14], [sx, 0.64, 0.14], 0.018, 0.018, 8));
  }
  const m = glb.addMesh('Bench', [glb.addPrimitive(merge(slats), matWood), glb.addPrimitive(merge(legs), matIron)]);
  glb.addNode({ name: 'Bench', mesh: m }, true);
  return glb.save(outPath);
}

export function buildHydrant(outPath) {
  const glb = new GLBBuilder();
  const mat = glb.addMaterial({ name: 'HydrantPaint', metalness: 0.45, roughness: 0.44, color: [0.68, 0.14, 0.11, 1] });
  const body = new THREE.LatheGeometry([
    new THREE.Vector2(0.18, 0), new THREE.Vector2(0.18, 0.08),
    new THREE.Vector2(0.13, 0.12), new THREE.Vector2(0.115, 0.56),
    new THREE.Vector2(0.16, 0.59), new THREE.Vector2(0.16, 0.65),
    new THREE.Vector2(0.125, 0.67), new THREE.Vector2(0.105, 0.77),
    new THREE.Vector2(0.05, 0.81), new THREE.Vector2(0.04, 0.87),
    new THREE.Vector2(0.005, 0.87),
  ], 16);
  const nozzles = merge([
    body,
    xform(new THREE.CylinderGeometry(0.068, 0.068, 0.34, 10), { pos: [0, 0.46, 0], rot: [0, 0, Math.PI / 2] }),
    xform(new THREE.CylinderGeometry(0.082, 0.082, 0.22, 10), { pos: [0, 0.45, 0.10], rot: [Math.PI / 2, 0, 0] }),
  ]);
  const m = glb.addMesh('Hydrant', [glb.addPrimitive(nozzles, mat)]);
  glb.addNode({ name: 'Hydrant', mesh: m }, true);
  return glb.save(outPath);
}

export function buildBusShelter(outPath) {
  const glb = new GLBBuilder();
  const matFrame = glb.addMaterial({ name: 'ShelterSteel', metalness: 0.8, roughness: 0.36, color: [0.18, 0.21, 0.24, 1] });
  const matGlass = glb.addMaterial({ name: 'ShelterGlass', metalness: 0.1, roughness: 0.08, color: [0.46, 0.58, 0.66, 0.42], alphaMode: 'BLEND', doubleSided: true });

  const frame = [
    cylinderAlong([-1.75, 0, -0.75], [-1.75, 2.38, -0.75], 0.055, 0.055, 10),
    cylinderAlong([1.75, 0, -0.75], [1.75, 2.38, -0.75], 0.055, 0.055, 10),
    cylinderAlong([-1.75, 0, 0.65], [-1.75, 2.28, 0.65], 0.05, 0.05, 10),
    cylinderAlong([1.75, 0, 0.65], [1.75, 2.28, 0.65], 0.05, 0.05, 10),
    // Arched roof canopy frame
    xform(extrudeSide([[-0.98, 2.32], [0.98, 2.24], [0.98, 2.34], [0.0, 2.52], [-0.98, 2.40]], 3.85, 0.025), { pos: [0, 0, 0] }),
    // Inner bench seat
    xform(extrudeBevel([[-1.35, 0.42], [1.35, 0.42], [1.35, 0.48], [-1.35, 0.48]], 0.38, 0.015), { pos: [0, 0, -0.45] }),
  ];
  const glass = [
    xform(extrudeBevel([[-1.70, 0.14], [1.70, 0.14], [1.70, 2.26], [-1.70, 2.26]], 0.02, 0.0), { pos: [0, 0, -0.75] }),
    xform(extrudeBevel([[-0.65, 0.14], [0.65, 0.14], [0.65, 2.22], [-0.65, 2.22]], 0.02, 0.0), { pos: [-1.75, 0, -0.05], rot: [0, Math.PI / 2, 0] }),
  ];
  const m = glb.addMesh('BusShelter', [glb.addPrimitive(merge(frame), matFrame), glb.addPrimitive(merge(glass), matGlass)]);
  glb.addNode({ name: 'BusShelter', mesh: m }, true);
  return glb.save(outPath);
}

export function buildBollard(outPath) {
  const glb = new GLBBuilder();
  const mat = glb.addMaterial({ name: 'BollardSteel', metalness: 0.72, roughness: 0.4, color: [1, 1, 1, 1] });
  const parts = [
    { geo: new THREE.LatheGeometry([new THREE.Vector2(0.11, 0), new THREE.Vector2(0.088, 0.04), new THREE.Vector2(0.08, 0.86), new THREE.Vector2(0.06, 0.92), new THREE.Vector2(0.005, 0.94)], 14), color: [0.22, 0.24, 0.27] },
    { geo: new THREE.CylinderGeometry(0.083, 0.083, 0.08, 14).translate(0, 0.72, 0), color: [0.92, 0.68, 0.14] },
  ];
  const m = glb.addMesh('Bollard', [glb.addPrimitive(mergeColored(parts), mat)]);
  glb.addNode({ name: 'Bollard', mesh: m }, true);
  return glb.save(outPath);
}

export function buildTree(outPath) {
  const glb = new GLBBuilder();
  const mat = glb.addMaterial({ name: 'CityTree', metalness: 0.0, roughness: 0.88, color: [1, 1, 1, 1], doubleSided: true });
  const bark = [0.26, 0.21, 0.17];
  const parts = [];
  // Tapered curved trunk + primary & secondary limbs
  const trunk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.06, 1.3, 0.04),
    new THREE.Vector3(-0.04, 2.8, -0.05),
    new THREE.Vector3(0.02, 4.1, 0.02),
  ]), 10, 0.20, 10, false);
  // Taper trunk radius upward
  const tp = trunk.getAttribute('position');
  for (let i = 0; i < tp.count; i++) {
    const h = Math.max(0, tp.getY(i));
    const s = 1.0 - (h / 4.6) * 0.62;
    tp.setX(i, tp.getX(i) * s);
    tp.setZ(i, tp.getZ(i) * s);
  }
  trunk.computeVertexNormals();
  parts.push({ geo: trunk, color: bark });

  const branches = [
    [[0.0, 2.6, 0.0], [1.1, 3.8, 0.6]],
    [[0.0, 2.9, 0.0], [-1.0, 4.0, 0.7]],
    [[0.0, 3.1, 0.0], [0.5, 4.4, -1.1]],
    [[0.0, 3.3, 0.0], [-0.9, 4.5, -0.7]],
    [[0.0, 3.9, 0.0], [0.1, 5.2, 0.2]],
  ];
  for (const [p0, p1] of branches) {
    parts.push({ geo: cylinderAlong(p0, p1, 0.10, 0.038, 7), color: bark });
    // Layered dusk-muted organic leaf cards/fronds clustered around each branch tip
    const leafCol = [0.18 + Math.random() * 0.06, 0.24 + Math.random() * 0.07, 0.14 + Math.random() * 0.04];
    for (let k = 0; k < 5; k++) {
      const ox = (Math.random() - 0.5) * 1.1;
      const oy = (Math.random() - 0.3) * 0.85;
      const oz = (Math.random() - 0.5) * 1.1;
      const blob = new THREE.IcosahedronGeometry(0.45 + Math.random() * 0.32, 1);
      const bp = blob.getAttribute('position');
      for (let v = 0; v < bp.count; v++) {
        bp.setY(v, bp.getY(v) * 0.62);
        const jitter = 0.85 + Math.sin(v * 3.1) * 0.18;
        bp.setX(v, bp.getX(v) * jitter);
        bp.setZ(v, bp.getZ(v) * jitter);
      }
      blob.computeVertexNormals();
      xform(blob, { pos: [p1[0] + ox, p1[1] + oy, p1[2] + oz], rot: [Math.random(), Math.random() * 3, Math.random()] });
      parts.push({ geo: blob, color: leafCol });
    }
  }
  const m = glb.addMesh('Tree', [glb.addPrimitive(mergeColored(parts), mat)]);
  glb.addNode({ name: 'Tree', mesh: m }, true);
  return glb.save(outPath);
}
