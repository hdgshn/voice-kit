// Builds sculpted, real-scale vehicle GLBs: sedan.glb (4.7m), suv.glb (4.85m), wreck.glb.
// Merged into a SINGLE vertex-colored BufferGeometry per car (1 draw call per car / instanced batch!).
import { GLBBuilder } from './glb_writer.mjs';
import { carPaintTexture } from './texgen.mjs';
import { THREE, xform, loftRings, extrudeSide, extrudeBevel, cylinderAlong, mergeColored } from './geom_helpers.mjs';

function makeWheel(radius, width, x, y, z, tireCol, rimCol, flat = false) {
  const parts = [];
  const sy = flat ? 0.80 : 1.0;
  // Tire (torus-beveled profile via Lathe)
  const prof = [
    [radius * 0.62, -width / 2],
    [radius * 0.94, -width * 0.48],
    [radius, -width * 0.28],
    [radius, width * 0.28],
    [radius * 0.94, width * 0.48],
    [radius * 0.62, width / 2],
  ].map(([r, px]) => new THREE.Vector2(r, px));
  const tire = new THREE.LatheGeometry(prof, 20);
  tire.rotateZ(Math.PI / 2);
  xform(tire, { pos: [x, y * sy, z], scale: [1, sy, 1] });
  parts.push({ geo: tire, color: tireCol });

  // Multi-spoke alloy rim
  const hub = new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width * 0.96, 12);
  hub.rotateZ(Math.PI / 2);
  xform(hub, { pos: [x, y * sy, z], scale: [1, sy, 1] });
  parts.push({ geo: hub, color: rimCol });

  const outSide = Math.sign(x) * width * 0.40;
  for (let s = 0; s < 5; s++) {
    const a = (s / 5) * Math.PI * 2;
    const spoke = cylinderAlong(
      [x + outSide, y * sy, z],
      [x + outSide, y * sy + Math.sin(a) * radius * 0.60 * sy, z + Math.cos(a) * radius * 0.60],
      0.028, 0.020, 6,
    );
    parts.push({ geo: spoke, color: rimCol });
  }
  // Brake disc peeking inside
  const disc = new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, width * 0.30, 14);
  disc.rotateZ(Math.PI / 2);
  xform(disc, { pos: [x, y * sy, z], scale: [1, sy, 1] });
  parts.push({ geo: disc, color: [0.32, 0.33, 0.36] });
  return parts;
}

// Build a sculpted car body from side profile (z, yBottom, yTop, halfWidthBottom, halfWidthTop)
function loftCarBody(stations) {
  const rings = stations.map((st) => {
    const [z, yb, yt, wb, wt, tumble = 0.06] = st;
    const ym = yb + (yt - yb) * 0.54;
    const wm = Math.max(wb, wt) + 0.025;
    // 10-point symmetric cross-section (bottom center -> sides -> roof center)
    return [
      [0, yb, z],
      [wb * 0.85, yb + 0.03, z],
      [wb, yb + 0.14, z],
      [wm, ym, z],
      [wt + tumble * 0.4, yt - 0.07, z],
      [wt * 0.72, yt, z],
      [-wt * 0.72, yt, z],
      [-(wt + tumble * 0.4), yt - 0.07, z],
      [-wm, ym, z],
      [-wb, yb + 0.14, z],
      [-wb * 0.85, yb + 0.03, z],
    ];
  });
  return loftRings(rings, true, 2, 1);
}

export function buildSedan(outPath, paintHex = [1, 1, 1], wreck = false) {
  const glb = new GLBBuilder();
  const tex = glb.addTexturePNG(carPaintTexture(), 'car_paint');
  const mat = glb.addMaterial({
    name: wreck ? 'CarWreck' : 'CarPaint',
    baseColorTex: tex,
    metalness: wreck ? 0.25 : 0.48,
    roughness: wreck ? 0.88 : 0.28,
    color: [1, 1, 1, 1],
  });

  // Base body is neutral white-light-grey vertex-colored so instance color can tint cleanly
  const bodyCol = wreck ? [0.22, 0.20, 0.19] : paintHex;
  const glassCol = wreck ? [0.06, 0.07, 0.08] : [0.08, 0.11, 0.15];
  const trimCol = [0.10, 0.10, 0.12];
  const tireCol = wreck ? [0.07, 0.07, 0.07] : [0.09, 0.09, 0.10];
  const rimCol = wreck ? [0.24, 0.19, 0.16] : [0.76, 0.79, 0.83];
  const headCol = wreck ? [0.18, 0.17, 0.16] : [0.96, 0.94, 0.82];
  const tailCol = wreck ? [0.24, 0.08, 0.07] : [0.78, 0.11, 0.10];

  const parts = [];
  // Sedan length 4.7m (-2.35 front .. +2.35 rear), width 1.8m, height 1.44m, wheel r=0.33m
  const lower = loftCarBody([
    [-2.35, 0.26, 0.62, 0.70, 0.68, 0.02],
    [-2.18, 0.22, 0.78, 0.86, 0.82, 0.03],
    [-1.45, 0.22, 0.88, 0.91, 0.86, 0.04],
    [-0.78, 0.20, 0.94, 0.91, 0.88, 0.04],
    [0.05, 0.20, 0.95, 0.91, 0.88, 0.04],
    [1.15, 0.20, 0.96, 0.91, 0.88, 0.04],
    [1.82, 0.24, 0.93, 0.88, 0.82, 0.03],
    [2.32, 0.28, 0.80, 0.74, 0.68, 0.02],
  ]);
  if (wreck) {
    // Dent hood slightly downward
    const p = lower.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) < -1.1 && p.getY(i) > 0.6) p.setY(i, p.getY(i) - 0.10 * Math.abs(Math.sin(p.getZ(i) * 2.5)));
    }
    lower.computeVertexNormals();
  }
  parts.push({ geo: lower, color: bodyCol });

  // Cabin greenhouse loft (raked windshield + arched roof + fastback C-pillar)
  const cabin = loftCarBody([
    [-0.86, 0.86, 0.92, 0.80, 0.74, 0.05],
    [-0.36, 0.88, 1.38, 0.78, 0.65, 0.08],
    [0.35, 0.89, 1.44, 0.79, 0.64, 0.08],
    [1.06, 0.90, 1.39, 0.78, 0.64, 0.08],
    [1.68, 0.88, 0.94, 0.76, 0.70, 0.05],
  ]);
  parts.push({ geo: cabin, color: bodyCol });

  // Recessed tinted glazing wraps slightly proud of inner cabin window band
  const windshield = extrudeSide([[-0.82, 0.93], [-0.36, 1.36], [-0.30, 1.35], [-0.74, 0.92]], 1.44, 0.01);
  parts.push({ geo: windshield, color: glassCol });
  const rearGlass = extrudeSide([[1.08, 1.37], [1.62, 0.95], [1.54, 0.94], [1.02, 1.36]], 1.40, 0.01);
  parts.push({ geo: rearGlass, color: glassCol });
  // Side windows left & right (trapezoids matching cabin!)
  const sideWin = extrudeSide([[-0.66, 0.95], [-0.28, 1.33], [0.98, 1.34], [1.44, 0.97]], 0.04, 0.008);
  parts.push({ geo: xform(sideWin.clone(), { pos: [0.76, 0, 0], rot: [0, 0, -0.22] }), color: glassCol });
  parts.push({ geo: xform(sideWin, { pos: [-0.76, 0, 0], rot: [0, 0, 0.22] }), color: glassCol });
  // B-pillars
  const bPillar = extrudeSide([[0.22, 0.95], [0.30, 0.95], [0.27, 1.37], [0.19, 1.37]], 1.62, 0.005);
  parts.push({ geo: bPillar, color: trimCol });

  // Sculpted front & rear bumpers, grille slats, license plates
  parts.push({ geo: xform(extrudeBevel([[-0.86, 0.23], [0.86, 0.23], [0.82, 0.43], [-0.82, 0.43]], 0.16, 0.04), { pos: [0, 0, -2.30] }), color: trimCol });
  parts.push({ geo: xform(extrudeBevel([[-0.84, 0.25], [0.84, 0.25], [0.80, 0.46], [-0.80, 0.46]], 0.16, 0.04), { pos: [0, 0, 2.28] }), color: trimCol });
  // Grille recess + horizontal chrome bars
  parts.push({ geo: xform(extrudeBevel([[-0.44, 0.48], [0.44, 0.48], [0.41, 0.65], [-0.41, 0.65]], 0.06, 0.01), { pos: [0, 0, -2.32] }), color: trimCol });
  // Headlights & taillights
  for (const s of [-1, 1]) {
    parts.push({ geo: xform(extrudeBevel([[-0.18, 0.52], [0.18, 0.52], [0.14, 0.66], [-0.16, 0.66]], 0.08, 0.015), { pos: [s * 0.60, 0, -2.26] }), color: headCol });
    parts.push({ geo: xform(extrudeBevel([[-0.22, 0.56], [0.22, 0.56], [0.20, 0.72], [-0.20, 0.72]], 0.08, 0.015), { pos: [s * 0.58, 0, 2.26] }), color: tailCol });
    // Side mirrors with stalks
    parts.push({ geo: cylinderAlong([s * 0.85, 0.90, -0.58], [s * 0.99, 0.96, -0.54], 0.022, 0.018, 6), color: bodyCol });
    parts.push({ geo: xform(extrudeBevel([[-0.08, -0.05], [0.08, -0.05], [0.07, 0.06], [-0.07, 0.06]], 0.11, 0.02), { pos: [s * 1.02, 0.98, -0.52] }), color: bodyCol });
  }
  // Exhaust pipe
  parts.push({ geo: cylinderAlong([0.52, 0.25, 2.15], [0.52, 0.25, 2.40], 0.036, 0.036, 10), color: [0.42, 0.42, 0.44] });

  // 4 Wheels seated precisely at y = 0.0!
  const wr = 0.33;
  for (const sx of [-1, 1]) {
    for (const wz of [-1.42, 1.38]) {
      parts.push(...makeWheel(wr, 0.23, sx * 0.82, wr, wz, tireCol, rimCol, wreck && wz < 0));
    }
  }

  const merged = mergeColored(parts);
  const m = glb.addMesh('Sedan', [glb.addPrimitive(merged, mat)]);
  glb.addNode({ name: wreck ? 'Wreck' : 'Sedan', mesh: m }, true);
  return glb.save(outPath);
}

export function buildSUV(outPath, paintHex = [1, 1, 1]) {
  const glb = new GLBBuilder();
  const tex = glb.addTexturePNG(carPaintTexture(), 'suv_paint');
  const mat = glb.addMaterial({
    name: 'SUVPaint',
    baseColorTex: tex,
    metalness: 0.42,
    roughness: 0.32,
    color: [1, 1, 1, 1],
  });

  const bodyCol = paintHex;
  const glassCol = [0.08, 0.11, 0.15];
  const trimCol = [0.11, 0.11, 0.12];
  const tireCol = [0.09, 0.09, 0.10];
  const rimCol = [0.68, 0.72, 0.76];
  const headCol = [0.96, 0.94, 0.84];
  const tailCol = [0.80, 0.12, 0.11];

  const parts = [];
  // SUV length 4.85m, width 1.96m, height 1.82m, wheel r = 0.40m
  const lower = loftCarBody([
    [-2.42, 0.34, 0.82, 0.78, 0.76, 0.02],
    [-2.20, 0.30, 1.02, 0.94, 0.90, 0.03],
    [-1.45, 0.28, 1.08, 0.98, 0.94, 0.04],
    [-0.80, 0.28, 1.12, 0.98, 0.95, 0.04],
    [1.60, 0.28, 1.14, 0.98, 0.95, 0.04],
    [2.32, 0.34, 1.08, 0.92, 0.88, 0.03],
    [2.44, 0.38, 0.94, 0.82, 0.78, 0.02],
  ]);
  parts.push({ geo: lower, color: bodyCol });

  const cabin = loftCarBody([
    [-0.88, 1.04, 1.10, 0.90, 0.84, 0.04],
    [-0.38, 1.06, 1.78, 0.88, 0.78, 0.06],
    [1.92, 1.08, 1.80, 0.88, 0.78, 0.06],
    [2.28, 1.06, 1.16, 0.86, 0.82, 0.04],
  ]);
  parts.push({ geo: cabin, color: bodyCol });

  // Roof rails
  for (const s of [-1, 1]) {
    parts.push({ geo: cylinderAlong([s * 0.62, 1.84, -0.25], [s * 0.62, 1.84, 1.85], 0.024, 0.024, 8), color: trimCol });
  }

  // Glazing
  parts.push({ geo: extrudeSide([[-0.84, 1.14], [-0.40, 1.74], [-0.34, 1.73], [-0.76, 1.13]], 1.62, 0.01), color: glassCol });
  parts.push({ geo: extrudeSide([[1.96, 1.74], [2.26, 1.16], [2.18, 1.15], [1.88, 1.73]], 1.56, 0.01), color: glassCol });
  const sideWin = extrudeSide([[-0.64, 1.16], [-0.32, 1.70], [1.88, 1.71], [2.04, 1.18]], 0.04, 0.01);
  parts.push({ geo: xform(sideWin.clone(), { pos: [0.87, 0, 0], rot: [0, 0, -0.14] }), color: glassCol });
  parts.push({ geo: xform(sideWin, { pos: [-0.87, 0, 0], rot: [0, 0, 0.14] }), color: glassCol });

  // Bumpers, skid plate, spare tire on rear hatch
  parts.push({ geo: xform(extrudeBevel([[-0.94, 0.30], [0.94, 0.30], [0.90, 0.56], [-0.90, 0.56]], 0.18, 0.04), { pos: [0, 0, -2.36] }), color: trimCol });
  parts.push({ geo: xform(extrudeBevel([[-0.92, 0.32], [0.92, 0.32], [0.88, 0.58], [-0.88, 0.58]], 0.18, 0.04), { pos: [0, 0, 2.38] }), color: trimCol });
  // Grille
  parts.push({ geo: xform(extrudeBevel([[-0.50, 0.62], [0.50, 0.62], [0.48, 0.94], [-0.48, 0.94]], 0.08, 0.012), { pos: [0, 0, -2.38] }), color: trimCol });
  for (const s of [-1, 1]) {
    parts.push({ geo: xform(extrudeBevel([[-0.18, 0.68], [0.18, 0.68], [0.16, 0.90], [-0.16, 0.90]], 0.08, 0.015), { pos: [s * 0.68, 0, -2.34] }), color: headCol });
    parts.push({ geo: xform(extrudeBevel([[-0.14, 0.72], [0.14, 0.72], [0.12, 1.04], [-0.12, 1.04]], 0.08, 0.015), { pos: [s * 0.78, 0, 2.35] }), color: tailCol });
    parts.push({ geo: xform(extrudeBevel([[-0.10, -0.06], [0.10, -0.06], [0.09, 0.08], [-0.09, 0.08]], 0.12, 0.02), { pos: [s * 1.10, 1.18, -0.58] }), color: bodyCol });
  }
  // Rear-mounted spare tire
  parts.push(...makeWheel(0.37, 0.22, 0.0, 0.98, 2.50, tireCol, rimCol, false).map((p) => {
    const g = p.geo.clone();
    g.translate(0, -0.98, -2.50);
    g.rotateY(Math.PI / 2);
    g.translate(0, 1.06, 2.48);
    return { geo: g, color: p.color };
  }));

  const wr = 0.40;
  for (const sx of [-1, 1]) {
    for (const wz of [-1.48, 1.52]) {
      parts.push(...makeWheel(wr, 0.27, sx * 0.88, wr, wz, tireCol, rimCol));
    }
  }

  const merged = mergeColored(parts);
  const m = glb.addMesh('SUV', [glb.addPrimitive(merged, mat)]);
  glb.addNode({ name: 'SUV', mesh: m }, true);
  return glb.save(outPath);
}
