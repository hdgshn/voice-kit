// Builds high-detail real .glb files for AKM, Pump Shotgun, Pistol, Grenade, Ammo Crate, Medkit.
// Weapon forward axis: -Z. Sightline sits along X = 0.
import { GLBBuilder } from './glb_writer.mjs';
import { woodTexture, gunMetalTexture, fabricTexture, makeRGBA, fbm } from './texgen.mjs';
import { THREE, merge, xform, extrudeSide, extrudeBevel, loftRings, roundedRing, latheZ, cylinderAlong, organicTube } from './geom_helpers.mjs';

function makeGripTexture() {
  return makeRGBA(128, 128, (u, v) => {
    const d = Math.abs((((u * 18 + v * 18) % 1) - 0.5)) + Math.abs((((u * 18 - v * 18 + 20) % 1) - 0.5));
    const check = d < 0.48 ? 1.0 : 0.62;
    const base = 36 * check + fbm(u, v, 8, 2, 19) * 14;
    return [base + 4, base + 2, base + 2, 255];
  });
}

function makeCrateTexture(label = 'AMMO') {
  return makeRGBA(256, 256, (u, v) => {
    const n = fbm(u, v, 8, 3, 73);
    const border = u < 0.06 || u > 0.94 || v < 0.06 || v > 0.94;
    const stripe = label === 'MED'
      ? ((Math.abs(u - 0.5) < 0.09 && v > 0.25 && v < 0.75) || (Math.abs(v - 0.5) < 0.09 && u > 0.25 && u < 0.75))
      : (v > 0.42 && v < 0.58 && u > 0.14 && u < 0.86);
    if (label === 'MED') {
      if (stripe) return [205, 36, 36, 255];
      const m = (border ? 0.78 : 1.0) * (0.9 + n * 0.16);
      return [218 * m, 220 * m, 212 * m, 255];
    }
    if (stripe) return [218, 178, 62, 255];
    const m = (border ? 0.72 : 1.0) * (0.88 + n * 0.22);
    return [68 * m, 79 * m, 52 * m, 255];
  });
}

export function buildAKM(outPath) {
  const glb = new GLBBuilder();
  const metalTex = glb.addTexturePNG(gunMetalTexture(), 'akm_metal');
  const woodTex = glb.addTexturePNG(woodTexture(false), 'akm_wood');
  const gripTex = glb.addTexturePNG(makeGripTexture(), 'akm_grip');

  const matMetal = glb.addMaterial({ name: 'StampedSteel', baseColorTex: metalTex, metalness: 0.78, roughness: 0.36, color: [0.85, 0.87, 0.90, 1] });
  const matDark = glb.addMaterial({ name: 'BluedSteel', metalness: 0.86, roughness: 0.28, color: [0.16, 0.17, 0.19, 1] });
  const matWood = glb.addMaterial({ name: 'LaminatedWood', baseColorTex: woodTex, metalness: 0.04, roughness: 0.48, color: [1, 0.96, 0.9, 1] });
  const matBakelite = glb.addMaterial({ name: 'PistolGrip', baseColorTex: gripTex, metalness: 0.08, roughness: 0.62, color: [0.68, 0.36, 0.24, 1] });
  const matSightDot = glb.addMaterial({ name: 'SightPost', metalness: 0.1, roughness: 0.4, color: [0.86, 0.88, 0.82, 1], emissive: [0.18, 0.2, 0.16] });

  // Optical sightline y = 0.074, receiver center ~ z = 0.0 -> muzzle z = -0.58, stock rear z = +0.31
  const metalParts = [];
  const darkParts = [];
  const woodParts = [];
  const gripParts = [];

  // 1) Stamped receiver body (beveled profile along Z)
  metalParts.push(extrudeSide([
    [-0.12, -0.022], [0.12, -0.022], [0.135, -0.012], [0.135, 0.026],
    [0.125, 0.036], [-0.115, 0.036], [-0.12, 0.028],
  ], 0.034, 0.0025));

  // Stepped dust cover (lofted arched steel top with 3 stiffening ribs)
  const dustRings = [];
  for (let i = 0; i <= 14; i++) {
    const z = -0.088 + (i / 14) * 0.214;
    const rib = (i === 3 || i === 7 || i === 10) ? 0.003 : 0;
    const r = [];
    for (let k = 0; k <= 10; k++) {
      const a = Math.PI * (k / 10);
      r.push([Math.cos(a) * (0.0172 + rib), 0.028 + Math.sin(a) * (0.021 + rib), z]);
    }
    dustRings.push(r);
  }
  metalParts.push(loftRings(dustRings, true));

  // Receiver rivets + selector lever on right side
  for (const [rx, ry, rz] of [
    [0.019, 0.022, 0.095], [0.019, 0.005, 0.095], [-0.019, 0.022, 0.095],
    [0.019, 0.022, -0.085], [-0.019, 0.022, -0.085], [0.019, -0.012, -0.05],
  ]) {
    metalParts.push(xform(new THREE.SphereGeometry(0.0035, 8, 6), { pos: [rx, ry, rz] }));
  }
  darkParts.push(xform(extrudeSide([[-0.035, 0.002], [0.048, -0.006], [0.052, 0.014], [-0.02, 0.018]], 0.0035, 0.001), { pos: [0.021, 0.01, 0.045] }));

  // Trigger guard & curved trigger & mag release paddle
  darkParts.push(xform(extrudeSide([
    [0.048, -0.022], [0.048, -0.049], [0.0, -0.052], [-0.012, -0.022],
    [-0.004, -0.022], [0.004, -0.045], [0.041, -0.043], [0.041, -0.022],
  ], 0.009, 0.0012), { pos: [0, 0, 0.0] }));
  darkParts.push(xform(extrudeSide([[0.026, -0.022], [0.016, -0.042], [0.012, -0.041], [0.019, -0.022]], 0.005, 0.001), { pos: [0, 0, 0] }));
  darkParts.push(xform(extrudeSide([[-0.016, -0.022], [-0.022, -0.048], [-0.013, -0.049], [-0.009, -0.022]], 0.012, 0.001), { pos: [0, 0, 0] }));

  // 2) Angled Pistol Grip (ergonomic contoured grip with palm swell)
  gripParts.push(loftRings([
    roundedRing(0, -0.020, 0.068, 0.014, 0.024, 12, 3.2),
    roundedRing(0, -0.056, 0.082, 0.016, 0.022, 12, 2.8),
    roundedRing(0, -0.095, 0.096, 0.0155, 0.021, 12, 2.6),
    roundedRing(0, -0.122, 0.105, 0.015, 0.020, 12, 2.6),
  ], true));

  // 3) Iconic AKM Angled Laminated Wood Buttstock + steel buttplate
  woodParts.push(extrudeSide([
    [0.132, 0.024], [0.132, -0.020],
    [0.245, -0.048], [0.355, -0.082],
    [0.365, 0.008], [0.220, 0.019],
  ], 0.030, 0.006));
  darkParts.push(extrudeSide([
    [0.353, -0.083], [0.368, -0.084], [0.376, 0.009], [0.362, 0.009],
  ], 0.032, 0.002));
  // Stock tang & sling swivel
  metalParts.push(xform(new THREE.TorusGeometry(0.010, 0.0022, 6, 12), { pos: [-0.017, -0.045, 0.305], rot: [0, Math.PI / 2, 0] }));

  // 4) Lower & upper wood handguards with cooling slots + steel bands
  woodParts.push(loftRings([
    roundedRing(0, 0.002, -0.122, 0.020, 0.023, 14, 2.8),
    roundedRing(0, 0.000, -0.175, 0.024, 0.026, 14, 2.4),
    roundedRing(0, 0.002, -0.235, 0.022, 0.024, 14, 2.6),
    roundedRing(0, 0.006, -0.278, 0.018, 0.019, 14, 2.8),
  ], true));
  // Upper gas tube wood cover
  woodParts.push(loftRings([
    roundedRing(0, 0.041, -0.145, 0.0155, 0.015, 12, 2.2),
    roundedRing(0, 0.042, -0.205, 0.017, 0.016, 12, 2.0),
    roundedRing(0, 0.041, -0.268, 0.0145, 0.014, 12, 2.2),
  ], true));
  // Steel handguard retainer caps & sling loop
  darkParts.push(xform(roundedCap(-0.122, 0.014, 0.023, 0.031, 0.012)));
  darkParts.push(xform(roundedCap(-0.279, 0.015, 0.020, 0.027, 0.014)));

  // 5) Gas tube, barrel, gas block, cleaning rod, slant muzzle brake
  metalParts.push(latheZ([[0.011, -0.12], [0.011, -0.375], [0.0095, -0.382]], 14).translate(0, 0.042, 0));
  // Barrel profile (thick chamber -> medium barrel -> muzzle thread)
  darkParts.push(latheZ([
    [0.0125, -0.11], [0.011, -0.28], [0.0095, -0.38], [0.0085, -0.535],
    [0.007, -0.538], [0.007, -0.555],
  ], 16).translate(0, 0.016, 0));
  // Slanted AKM muzzle brake (iconic angle!)
  darkParts.push(extrudeSide([
    [-0.552, 0.005], [-0.552, 0.027], [-0.588, 0.027], [-0.574, 0.005],
  ], 0.017, 0.002));
  // Cleaning rod underneath barrel
  darkParts.push(cylinderAlong([0, -0.002, -0.26], [0, -0.002, -0.53], 0.0028, 0.0028, 8));
  // Gas block connecting gas tube & barrel
  darkParts.push(extrudeSide([
    [-0.365, 0.004], [-0.398, 0.004], [-0.388, 0.056], [-0.358, 0.056],
  ], 0.020, 0.002));

  // 6) Rear tangent sight block + leaf with U-notch at y = 0.072
  darkParts.push(extrudeSide([
    [-0.088, 0.032], [-0.142, 0.032], [-0.135, 0.064], [-0.095, 0.066],
  ], 0.022, 0.002));
  // Two raised ears forming crisp rear U-notch centered at x=0, y=0.072
  darkParts.push(xform(extrudeBevel([[-0.011, 0.064], [-0.0032, 0.064], [-0.0032, 0.077], [-0.011, 0.077]], 0.012, 0.001), { pos: [0, 0, -0.108] }));
  darkParts.push(xform(extrudeBevel([[0.0032, 0.064], [0.011, 0.064], [0.011, 0.077], [0.0032, 0.077]], 0.012, 0.001), { pos: [0, 0, -0.108] }));

  // 7) Iconic Front Sight Tower A-frame with curved protective hood ears + center post
  darkParts.push(extrudeSide([
    [-0.502, 0.004], [-0.532, 0.004], [-0.525, 0.066], [-0.508, 0.066],
  ], 0.018, 0.002));
  // Protective semicircular ears left & right
  darkParts.push(xform(new THREE.TorusGeometry(0.012, 0.0026, 8, 16, Math.PI * 1.15), { pos: [0, 0.068, -0.517], rot: [0, 0, -Math.PI * 0.075] }));
  // Glowing subtle center front post aligned precisely at x=0, y=0.074
  const sightPostGeo = cylinderAlong([0, 0.062, -0.517], [0, 0.0745, -0.517], 0.0016, 0.0012, 8);

  // Separate animatable Node: Curved 30-rd Banana Magazine
  const magCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.016, -0.056),
    new THREE.Vector3(0, -0.075, -0.070),
    new THREE.Vector3(0, -0.135, -0.102),
    new THREE.Vector3(0, -0.195, -0.148),
  ]);
  const magPts = magCurve.getPoints(16);
  const magRings = magPts.map((pt, idx) => {
    const t = idx / (magPts.length - 1);
    const tangent = magCurve.getTangent(t);
    const up = new THREE.Vector3(0, 0, 1);
    const fwd = tangent.clone().cross(new THREE.Vector3(1, 0, 0)).normalize();
    const rib = (idx % 3 === 1 && idx > 1 && idx < 15) ? 0.0025 : 0;
    const hw = 0.0125 + rib;
    const hd = 0.028;
    const ring = [];
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const lx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.55) * hw;
      const lz = Math.sign(sa) * Math.pow(Math.abs(sa), 0.55) * hd;
      const v = pt.clone().addScaledVector(fwd, lz);
      ring.push([lx, v.y, v.z]);
    }
    return ring;
  });
  const magGeo = loftRings(magRings, true);

  // Separate animatable Node: Charging Handle & Bolt Carrier
  const boltGeo = merge([
    xform(extrudeSide([[-0.03, 0.012], [0.06, 0.012], [0.06, 0.029], [-0.03, 0.029]], 0.010, 0.0015), { pos: [0.016, 0, -0.02] }),
    xform(latheZ([[0.0045, 0], [0.006, 0.012], [0.008, 0.026], [0.0055, 0.034]], 10), { pos: [0.020, 0.021, -0.026], rot: [0, Math.PI / 2, 0] }),
  ]);

  const mBody = glb.addMesh('AKM_Body', [
    glb.addPrimitive(merge(metalParts), matMetal),
    glb.addPrimitive(merge(darkParts), matDark),
    glb.addPrimitive(merge(woodParts), matWood),
    glb.addPrimitive(merge(gripParts), matBakelite),
    glb.addPrimitive(sightPostGeo, matSightDot),
  ]);
  const mMag = glb.addMesh('AKM_Mag', [glb.addPrimitive(magGeo, matDark)]);
  const mBolt = glb.addMesh('AKM_Bolt', [glb.addPrimitive(boltGeo, matMetal)]);

  const nMag = glb.addNode({ name: 'Magazine', mesh: mMag });
  const nBolt = glb.addNode({ name: 'Bolt', mesh: mBolt });
  const nMuzzle = glb.addNode({ name: 'Muzzle', translation: [0, 0.016, -0.59] });
  glb.addNode({ name: 'AKM', mesh: mBody, children: [nMag, nBolt, nMuzzle] }, true);

  return glb.save(outPath);
}

function roundedCap(z, y, rx, ry, len) {
  return loftRings([
    roundedRing(0, y, z - len / 2, rx, ry, 12, 2.6),
    roundedRing(0, y, z + len / 2, rx, ry, 12, 2.6),
  ], true);
}

export function buildShotgun(outPath) {
  const glb = new GLBBuilder();
  const metalTex = glb.addTexturePNG(gunMetalTexture(), 'sg_metal');
  const woodTex = glb.addTexturePNG(woodTexture(true), 'sg_wood');

  const matMetal = glb.addMaterial({ name: 'ShotgunSteel', baseColorTex: metalTex, metalness: 0.82, roughness: 0.34, color: [0.66, 0.68, 0.72, 1] });
  const matDark = glb.addMaterial({ name: 'ShotgunDark', metalness: 0.86, roughness: 0.28, color: [0.15, 0.16, 0.18, 1] });
  const matWood = glb.addMaterial({ name: 'Walnut', baseColorTex: woodTex, metalness: 0.03, roughness: 0.45, color: [1, 0.96, 0.9, 1] });
  const matShell = glb.addMaterial({ name: 'RedShell', metalness: 0.12, roughness: 0.42, color: [0.76, 0.14, 0.12, 1] });
  const matBrass = glb.addMaterial({ name: 'BrassRim', metalness: 0.92, roughness: 0.25, color: [0.85, 0.68, 0.28, 1] });

  const metal = [], dark = [], wood = [], shells = [], brass = [];

  // Rounded receiver
  metal.push(loftRings([
    roundedRing(0, 0.008, -0.10, 0.020, 0.032, 14, 3.0),
    roundedRing(0, 0.010, -0.02, 0.021, 0.034, 14, 3.0),
    roundedRing(0, 0.006, 0.095, 0.020, 0.032, 14, 3.0),
    roundedRing(0, -0.002, 0.125, 0.018, 0.027, 14, 2.6),
  ], true));

  // Trigger guard
  dark.push(extrudeSide([
    [0.055, -0.020], [0.055, -0.048], [0.012, -0.050], [0.005, -0.020],
    [0.012, -0.020], [0.017, -0.043], [0.048, -0.042], [0.048, -0.020],
  ], 0.010, 0.0012));

  // Contoured walnut buttstock + rubber recoil pad
  wood.push(extrudeSide([
    [0.12, 0.022], [0.12, -0.020],
    [0.165, -0.055], [0.195, -0.052], [0.225, -0.034],
    [0.375, -0.098], [0.390, 0.004], [0.205, 0.008],
  ], 0.034, 0.008));
  dark.push(extrudeSide([
    [0.374, -0.100], [0.394, -0.102], [0.405, 0.004], [0.388, 0.004],
  ], 0.036, 0.004));

  // Heavy 12-gauge barrel + ventilated top rib + brass bead sight
  dark.push(latheZ([
    [0.0155, -0.09], [0.014, -0.25], [0.013, -0.58], [0.014, -0.595],
  ], 18).translate(0, 0.024, 0));
  dark.push(extrudeBevel([[-0.0045, 0.038], [0.0045, 0.038], [0.0045, 0.044], [-0.0045, 0.044]], 0.48, 0.001).translate(0, 0, -0.34));
  brass.push(xform(new THREE.SphereGeometry(0.0032, 8, 8), { pos: [0, 0.047, -0.57] }));

  // Under-barrel tubular magazine + end cap
  metal.push(latheZ([[0.0125, -0.09], [0.0125, -0.49], [0.014, -0.498], [0.014, -0.515]], 16).translate(0, -0.005, 0));
  // Barrel clamp band
  dark.push(roundedCap(-0.46, 0.011, 0.017, 0.029, 0.016));

  // Side saddle 4 red 12-ga shells
  for (let i = 0; i < 4; i++) {
    const z = -0.04 + i * 0.025;
    shells.push(cylinderAlong([-0.024, -0.014, z], [-0.024, 0.028, z], 0.0085, 0.0085, 10));
    brass.push(cylinderAlong([-0.024, -0.021, z], [-0.024, -0.012, z], 0.0088, 0.0088, 10));
  }

  // Separate animatable Pump forend node (grooved walnut!)
  const pumpRings = [];
  for (let i = 0; i <= 14; i++) {
    const z = -0.20 - i * 0.013;
    const rib = (i % 2 === 0 && i > 0 && i < 14) ? -0.002 : 0.0025;
    pumpRings.push(roundedRing(0, -0.005, z, 0.023 + rib, 0.023 + rib, 16, 2.2));
  }
  const pumpGeo = loftRings(pumpRings, true);

  const mBody = glb.addMesh('Shotgun_Body', [
    glb.addPrimitive(merge(metal), matMetal),
    glb.addPrimitive(merge(dark), matDark),
    glb.addPrimitive(merge(wood), matWood),
    glb.addPrimitive(merge(shells), matShell),
    glb.addPrimitive(merge(brass), matBrass),
  ]);
  const mPump = glb.addMesh('Shotgun_Pump', [glb.addPrimitive(pumpGeo, matWood)]);
  const nPump = glb.addNode({ name: 'Pump', mesh: mPump });
  const nMuzzle = glb.addNode({ name: 'Muzzle', translation: [0, 0.024, -0.60] });
  glb.addNode({ name: 'Shotgun', mesh: mBody, children: [nPump, nMuzzle] }, true);
  return glb.save(outPath);
}

export function buildPistol(outPath) {
  const glb = new GLBBuilder();
  const metalTex = glb.addTexturePNG(gunMetalTexture(), 'ps_metal');
  const gripTex = glb.addTexturePNG(makeGripTexture(), 'ps_grip');

  const matSlide = glb.addMaterial({ name: 'MachinedSlide', baseColorTex: metalTex, metalness: 0.85, roughness: 0.28, color: [0.55, 0.58, 0.62, 1] });
  const matFrame = glb.addMaterial({ name: 'PolymerFrame', baseColorTex: gripTex, metalness: 0.08, roughness: 0.68, color: [0.22, 0.23, 0.25, 1] });
  const matDark = glb.addMaterial({ name: 'SteelDark', metalness: 0.9, roughness: 0.24, color: [0.14, 0.15, 0.17, 1] });
  const matDots = glb.addMaterial({ name: 'NightSights', metalness: 0.05, roughness: 0.3, color: [0.7, 1.0, 0.72, 1], emissive: [0.28, 0.65, 0.32] });

  const frame = [], dark = [], slide = [], dots = [];

  // Polymer frame + angled ergonomic grip + trigger guard
  frame.push(loftRings([
    roundedRing(0, -0.012, 0.044, 0.0155, 0.022, 12, 2.8),
    roundedRing(0, -0.052, 0.054, 0.016, 0.022, 12, 2.6),
    roundedRing(0, -0.098, 0.068, 0.0155, 0.023, 12, 2.6),
  ], true));
  frame.push(extrudeSide([
    [-0.105, -0.008], [0.062, -0.008], [0.072, 0.002], [0.065, 0.012], [-0.108, 0.012],
  ], 0.028, 0.0025));
  frame.push(extrudeSide([
    [0.022, -0.008], [0.015, -0.036], [-0.038, -0.038], [-0.045, -0.008],
    [-0.037, -0.008], [-0.032, -0.031], [0.010, -0.030], [0.015, -0.008],
  ], 0.010, 0.0015));
  dark.push(xform(extrudeSide([[-0.005, -0.008], [-0.015, -0.026], [-0.010, -0.027], [0.002, -0.008]], 0.005, 0.001), { pos: [0, 0, 0] }));
  // Barrel tip extending slightly forward
  dark.push(latheZ([[0.007, -0.01], [0.007, -0.114], [0.005, -0.116]], 14).translate(0, 0.024, 0));

  // Separate animatable Slide node with beveled crown & rear serrations & 3-dot sights
  slide.push(extrudeSide([
    [-0.110, 0.010], [0.066, 0.010], [0.068, 0.034], [0.056, 0.040],
    [-0.104, 0.040], [-0.110, 0.034],
  ], 0.027, 0.003));
  for (let i = 0; i < 6; i++) {
    const z = 0.012 + i * 0.0065;
    slide.push(xform(extrudeBevel([[-0.015, 0.015], [0.015, 0.015], [0.015, 0.033], [-0.015, 0.033]], 0.0025, 0.0005), { pos: [0, 0, z] }));
  }
  // Rear U-notch ears & front blade
  slide.push(xform(extrudeBevel([[-0.010, 0.040], [-0.003, 0.040], [-0.003, 0.048], [-0.010, 0.048]], 0.008, 0.0008), { pos: [0, 0, 0.052] }));
  slide.push(xform(extrudeBevel([[0.003, 0.040], [0.010, 0.040], [0.010, 0.048], [0.003, 0.048]], 0.008, 0.0008), { pos: [0, 0, 0.052] }));
  slide.push(xform(extrudeBevel([[-0.002, 0.040], [0.002, 0.040], [0.002, 0.048], [-0.002, 0.048]], 0.009, 0.0006), { pos: [0, 0, -0.098] }));
  dots.push(xform(new THREE.SphereGeometry(0.0014, 6, 6), { pos: [-0.0065, 0.0445, 0.056] }));
  dots.push(xform(new THREE.SphereGeometry(0.0014, 6, 6), { pos: [0.0065, 0.0445, 0.056] }));
  dots.push(xform(new THREE.SphereGeometry(0.0015, 6, 6), { pos: [0, 0.045, -0.093] }));

  // Separate animatable Magazine
  const magGeo = loftRings([
    roundedRing(0, -0.032, 0.048, 0.012, 0.018, 10, 3.0),
    roundedRing(0, -0.106, 0.072, 0.012, 0.019, 10, 3.0),
    roundedRing(0, -0.114, 0.074, 0.015, 0.024, 10, 3.2),
  ], true);

  const mBody = glb.addMesh('Pistol_Body', [
    glb.addPrimitive(merge(frame), matFrame),
    glb.addPrimitive(merge(dark), matDark),
  ]);
  const mSlide = glb.addMesh('Pistol_Slide', [
    glb.addPrimitive(merge(slide), matSlide),
    glb.addPrimitive(merge(dots), matDots),
  ]);
  const mMag = glb.addMesh('Pistol_Mag', [glb.addPrimitive(magGeo, matDark)]);

  const nSlide = glb.addNode({ name: 'Slide', mesh: mSlide });
  const nMag = glb.addNode({ name: 'Magazine', mesh: mMag });
  const nMuzzle = glb.addNode({ name: 'Muzzle', translation: [0, 0.024, -0.12] });
  glb.addNode({ name: 'Pistol', mesh: mBody, children: [nSlide, nMag, nMuzzle] }, true);
  return glb.save(outPath);
}

export function buildGrenade(outPath) {
  const glb = new GLBBuilder();
  const matOlive = glb.addMaterial({ name: 'GrenadeOlive', metalness: 0.35, roughness: 0.55, color: [0.27, 0.32, 0.22, 1] });
  const matMetal = glb.addMaterial({ name: 'FuseMetal', metalness: 0.82, roughness: 0.3, color: [0.58, 0.60, 0.62, 1] });

  // Pineapple / M67 frag contoured body
  const bodyPts = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const y = -0.048 + t * 0.092;
    const r = 0.008 + Math.sin(t * Math.PI) * 0.028;
    bodyPts.push(new THREE.Vector2(r, y));
  }
  const body = new THREE.LatheGeometry(bodyPts, 16);
  const fuse = merge([
    xform(new THREE.CylinderGeometry(0.012, 0.014, 0.026, 12), { pos: [0, 0.052, 0] }),
    // Spoon lever
    extrudeSide([[0.010, 0.064], [0.028, 0.056], [0.036, 0.005], [0.031, 0.005], [0.022, 0.050], [0.008, 0.058]], 0.012, 0.0015),
    // Pull ring
    xform(new THREE.TorusGeometry(0.012, 0.002, 6, 14), { pos: [-0.016, 0.055, 0], rot: [0, Math.PI / 2, 0] }),
  ]);

  const m = glb.addMesh('Grenade', [glb.addPrimitive(body, matOlive), glb.addPrimitive(fuse, matMetal)]);
  glb.addNode({ name: 'Grenade', mesh: m }, true);
  return glb.save(outPath);
}

export function buildPickup(outPath, kind = 'ammo') {
  const glb = new GLBBuilder();
  const tex = glb.addTexturePNG(makeCrateTexture(kind === 'med' ? 'MED' : 'AMMO'), `${kind}_tex`);
  const matMain = glb.addMaterial({ name: `${kind}_main`, baseColorTex: tex, metalness: kind === 'med' ? 0.15 : 0.45, roughness: 0.48, color: [1, 1, 1, 1] });
  const matTrim = glb.addMaterial({ name: 'Trim', metalness: 0.72, roughness: 0.38, color: kind === 'med' ? [0.78, 0.18, 0.18, 1] : [0.22, 0.25, 0.18, 1] });

  const body = extrudeBevel([[-0.22, 0.02], [0.22, 0.02], [0.23, 0.24], [-0.23, 0.24]], 0.28, 0.018);
  const lid = extrudeBevel([[-0.24, 0.23], [0.24, 0.23], [0.23, 0.29], [-0.23, 0.29]], 0.30, 0.014);
  const handle = xform(new THREE.TorusGeometry(0.065, 0.012, 8, 16, Math.PI), { pos: [0, 0.29, 0] });
  const latches = merge([
    xform(extrudeBevel([[-0.03, 0.18], [0.03, 0.18], [0.03, 0.26], [-0.03, 0.26]], 0.02, 0.004), { pos: [-0.14, 0, 0.15] }),
    xform(extrudeBevel([[-0.03, 0.18], [0.03, 0.18], [0.03, 0.26], [-0.03, 0.26]], 0.02, 0.004), { pos: [0.14, 0, 0.15] }),
  ]);

  const m = glb.addMesh(kind, [
    glb.addPrimitive(merge([body, lid]), matMain),
    glb.addPrimitive(merge([handle, latches]), matTrim),
  ]);
  glb.addNode({ name: kind, mesh: m }, true);
  return glb.save(outPath);
}
