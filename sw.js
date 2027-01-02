// Versioned Service Worker for NIGHTFALL: DEAD CITY
// Network-first for HTML, JS, CSS, manifest so updates always reach phones on next open.
// Cache-first for heavy immutable binary assets (.glb, .wav, .png, vendor/*) for fast offline play!
const CACHE_NAME = 'nightfall-dead-city-v1.0.2';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/main.js',
  './js/config.js',
  './js/i18n.js',
  './js/audio.js',
  './js/world.js',
  './js/player.js',
  './js/weapons.js',
  './js/enemies.js',
  './js/controls.js',
  './js/hud.js',
  './js/voice.js',
  './js/net.js',
  './vendor/three.module.min.js',
  './vendor/loaders/GLTFLoader.js',
  './vendor/utils/BufferGeometryUtils.js',
  './vendor/utils/SkeletonUtils.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
];

const BINARY_ASSETS = [
  'akm', 'shotgun', 'pistol', 'grenade', 'ammo_crate', 'medkit',
  'sedan', 'suv', 'wreck',
  'streetlight', 'traffic_light', 'dumpster', 'barrier', 'bench', 'hydrant', 'bus_shelter', 'bollard', 'tree',
  'zombie_walker', 'zombie_runner', 'zombie_brute', 'soldier',
].map((n) => `./assets/models/${n}.glb`).concat([
  'asphalt.png', 'asphalt_n.png', 'sidewalk.png', 'concrete.png', 'brick.png', 'wood_akm.png', 'gunmetal.png',
  'facade_0.png', 'facade_0_e.png', 'facade_1.png', 'facade_1_e.png',
  'facade_2.png', 'facade_2_e.png', 'facade_3.png', 'facade_3_e.png',
].map((n) => `./assets/textures/${n}`)).concat([
  'akm_0', 'akm_1', 'akm_2', 'shotgun_0', 'shotgun_pump', 'pistol_0', 'pistol_1',
  'reload_out', 'reload_in', 'reload_bolt', 'shell_clink',
  'step_asphalt_0', 'step_asphalt_1', 'step_concrete_0', 'step_concrete_1',
  'zombie_growl_0', 'zombie_growl_1', 'zombie_attack', 'zombie_death',
  'explosion', 'hit_body', 'hit_head', 'radio_blip', 'ambience_war',
].map((n) => `./assets/audio/${n}.wav`));

self.addEventListener('install', (ev) => {
  ev.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(CORE_ASSETS).catch(() => {});
      await Promise.all(BINARY_ASSETS.map((url) => cache.add(url).catch(() => {})));
    }).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isCodeOrDoc =
    req.mode === 'navigate' ||
    /\.(html|js|css|json)(\?|$)/i.test(url.pathname) ||
    url.pathname.endsWith('/');

  if (isCodeOrDoc) {
    // NETWORK FIRST for HTML/JS/CSS/manifest so updates arrive on next open!
    ev.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((m) => m || caches.match('./index.html'))),
    );
  } else {
    // CACHE FIRST for binary GLB/WAV/PNG/vendor assets -> instant offline boot!
    ev.respondWith(
      caches.match(req).then((cached) =>
        cached || fetch(req).then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        }),
      ),
    );
  }
});
