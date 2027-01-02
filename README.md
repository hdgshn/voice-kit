# NIGHTFALL: DEAD CITY

Mobile-first WebGL2 first-person zombie survival shooter built with Three.js (zero build step, static files, installable offline PWA).

## Features

- **Dead City World**: Multi-storey buildings (5–20 floors) with recessed dusk-lit windows, balconies, AC units, cornices, shopfronts, awnings, signage, rooftop water tanks & blinking antennas. Asphalt streets with lane markings, crosswalks, kerbs (`0.15m`), sidewalks (`1.6m`), manholes, sky-reflecting puddles, and overcast dusk cloud sky dome with circling birds.
- **Real binary `.glb` 3D Assets**: 22 glTF 2.0 binary models generated in `assets/models/` with embedded PBR textures:
  - Weapons: `akm.glb` (laminated wood stock/handguard, stamped receiver, curved 30-rd magazine, charging handle, iron sights), `shotgun.glb` (ribbed pump-action), `pistol.glb`, `grenade.glb`
  - Vehicles (single merged geometry per vehicle): `sedan.glb`, `suv.glb`, `wreck.glb`
  - Street Props: `streetlight.glb`, `traffic_light.glb`, `dumpster.glb`, `barrier.glb`, `bench.glb`, `hydrant.glb`, `bus_shelter.glb`, `bollard.glb`, `tree.glb`, `ammo_crate.glb`, `medkit.glb`
  - Rigged `SkinnedMesh` Characters (17 joints + 5 animation clips: `Idle`, `Walk`, `Run`, `Attack`, `Death`): `zombie_walker.glb`, `zombie_runner.glb`, `zombie_brute.glb`, `soldier.glb`
- **First-Person Combat & Feel**: Visible torso, legs, and boots when looking down; two-handed articulated arms & hands holding each weapon; depth-cleared viewmodel pass (no wall clipping); aspect-ratio adaptive offset for narrow portrait phones (`390×844`); exact iron-sight ADS; recoil/climb/recovery; timed reload & pump animations; muzzle flash light; spinning shell casings; head/body raycast hitboxes; frag grenades; pickups.
- **Mobile-First Controls & Layout Editor**: Fixed-base virtual joystick, right-half drag look, multi-touch support (move + look + fire simultaneously), Fire/ADS/Reload/Jump/Crouch/Swap/Grenade/PTT buttons, drag-and-drop Controls Layout Editor persisted in `localStorage`, plus full desktop WASD + Mouse support.
- **Arabic (RTL) & English (LTR)**: In-game language toggle, `notranslate` protection, ammo counter forced LTR with Western digits, casual Egyptian Arabic voice lines (`ar-EG` SpeechSynthesis + subtitles).
- **Audio**: 24 bundled acoustic WAV sound effects (`assets/audio/`) with Web Audio separate Master / Music / SFX / Voice sliders and 3D HRTF `PannerNode` zombie growls.
- **PWA & Offline**: `manifest.json`, maskable icons, `INSTALL APP` button, and versioned network-first Service Worker (`sw.js`) precaching all shell, vendor, model, texture, and audio files for offline play.
- **Online Squad Mode**: Room codes, lobby ready state, peer sync, WebRTC voice chat (push-to-talk, mute, speaking indicators). Uses `BroadcastChannel` for instant local multi-tab testing and accepts an optional WebSocket signalling relay URL in Settings (no secrets embedded in client code).

## Run Locally

Serve the repository root with any static HTTP server (required for ES modules & Service Worker):

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080/`.

## Regenerating Assets (Optional)

Runtime requires no build step. To rebuild the procedural `.glb` models, world textures, or acoustic `.wav` audio:

```bash
node tools/build_all.mjs
python3 tools/build_audio.py
```

## Notes

- 3D `.glb` assets and `.wav` audio files are generated cleanly inside this repo via `tools/` (no external proprietary assets or Mixamo redistributions).
- Single-player works completely offline even when no signalling server is configured.
