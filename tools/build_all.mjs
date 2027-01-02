// Master asset build script — exports world PBR textures + all binary .glb assets.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportWorldTextures } from './texgen.mjs';
import { buildAKM, buildShotgun, buildPistol, buildGrenade, buildPickup } from './build_assets_weapons.mjs';
import { buildSedan, buildSUV } from './build_assets_vehicles.mjs';
import { buildAllCharacters } from './build_assets_zombies.mjs';
import {
  buildStreetlight, buildTrafficLight, buildDumpster, buildBarrier,
  buildBench, buildHydrant, buildBusShelter, buildBollard, buildTree,
} from './build_assets_props.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODELS = path.join(ROOT, 'assets', 'models');
const TEX = path.join(ROOT, 'assets', 'textures');
fs.mkdirSync(MODELS, { recursive: true });
fs.mkdirSync(TEX, { recursive: true });

exportWorldTextures(TEX);

const built = [
  ['akm.glb', buildAKM(`${MODELS}/akm.glb`)],
  ['shotgun.glb', buildShotgun(`${MODELS}/shotgun.glb`)],
  ['pistol.glb', buildPistol(`${MODELS}/pistol.glb`)],
  ['grenade.glb', buildGrenade(`${MODELS}/grenade.glb`)],
  ['ammo_crate.glb', buildPickup(`${MODELS}/ammo_crate.glb`, 'ammo')],
  ['medkit.glb', buildPickup(`${MODELS}/medkit.glb`, 'med')],
  ['sedan.glb', buildSedan(`${MODELS}/sedan.glb`, [1, 1, 1], false)],
  ['suv.glb', buildSUV(`${MODELS}/suv.glb`, [1, 1, 1])],
  ['wreck.glb', buildSedan(`${MODELS}/wreck.glb`, [0.22, 0.20, 0.19], true)],
  ['streetlight.glb', buildStreetlight(`${MODELS}/streetlight.glb`)],
  ['traffic_light.glb', buildTrafficLight(`${MODELS}/traffic_light.glb`)],
  ['dumpster.glb', buildDumpster(`${MODELS}/dumpster.glb`)],
  ['barrier.glb', buildBarrier(`${MODELS}/barrier.glb`)],
  ['bench.glb', buildBench(`${MODELS}/bench.glb`)],
  ['hydrant.glb', buildHydrant(`${MODELS}/hydrant.glb`)],
  ['bus_shelter.glb', buildBusShelter(`${MODELS}/bus_shelter.glb`)],
  ['bollard.glb', buildBollard(`${MODELS}/bollard.glb`)],
  ['tree.glb', buildTree(`${MODELS}/tree.glb`)],
  ...buildAllCharacters(MODELS),
];

let total = 0;
for (const [name, bytes] of built) {
  total += bytes;
  console.log(`built ${name.padEnd(20)} ${(bytes / 1024).toFixed(1)} KB`);
}
console.log(`TOTAL GLB SIZE: ${(total / 1024 / 1024).toFixed(2)} MB (${built.length} models)`);
