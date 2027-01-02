// NIGHTFALL: DEAD CITY — Main entry point.
// Zero-build-step Three.js WebGL2 engine, GLB preloader, quality auto-detection,
// menu camera orbit, combat loop, PWA install prompt & SW registration.
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';
import { QUALITY_PRESETS, detectBestQuality } from './config.js';
import { applyLanguage, getLang, t, formatNum } from './i18n.js';
import { GameAudio } from './audio.js';
import { DeadCityWorld } from './world.js';
import { Player } from './player.js';
import { WeaponSystem } from './weapons.js';
import { EnemyManager } from './enemies.js';
import { ControlSystem } from './controls.js';
import { HUD } from './hud.js';
import { NetManager } from './net.js';

const MODEL_LIST = [
  'akm', 'shotgun', 'pistol', 'grenade', 'ammo_crate', 'medkit',
  'sedan', 'suv', 'wreck',
  'streetlight', 'traffic_light', 'dumpster', 'barrier', 'bench', 'hydrant', 'bus_shelter', 'bollard', 'tree',
  'zombie_walker', 'zombie_runner', 'zombie_brute', 'soldier',
];

class NightfallGame {
  constructor() {
    this.mode = 'loading'; // loading | menu | playing | paused | dead | settings | lobby | editing
    this.qualityKey = detectBestQuality();
    this.quality = QUALITY_PRESETS[this.qualityKey];
    this.deferredInstall = null;
    this.models = {};
    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.deathShown = false;

    this.canvas = document.getElementById('game-canvas');
    this.audio = new GameAudio();
    this.hud = new HUD();
    this.controls = new ControlSystem(this.canvas, document.getElementById('hud-layer'));

    this._initRenderer();
    this._setupPWA();
    this._bindUI();
    applyLanguage(getLang());
    this._boot();
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: this.qualityKey !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.pixelRatioCap));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    if (this.quality.shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.08, 340);

    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      if (this.weapons) this.weapons.resize(w, h);
    });
  }

  _setupPWA() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        reg.update?.();
      }).catch(() => {});
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstall = e;
      document.querySelectorAll('.btn-install').forEach((b) => { b.disabled = false; });
    });
    window.addEventListener('appinstalled', () => {
      this.deferredInstall = null;
      document.querySelectorAll('.btn-install').forEach((b) => {
        b.textContent = t('installed');
        b.disabled = true;
      });
    });
  }

  async lockLandscape(requestFs = false) {
    try {
      if (requestFs && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
      }
    } catch { /* ignore */ }
    try {
      if (screen.orientation?.lock) {
        await screen.orientation.lock('landscape').catch(() => {});
      }
    } catch { /* unsupported or blocked outside fullscreen/PWA */ }
  }

  async triggerInstall() {
    if (this.deferredInstall) {
      this.deferredInstall.prompt();
      await this.deferredInstall.userChoice.catch(() => {});
      this.deferredInstall = null;
    } else {
      alert(t('installHint'));
    }
  }

  async _boot() {
    const bar = document.getElementById('load-bar');
    const lbl = document.getElementById('load-status');
    const loader = new GLTFLoader();

    lbl.textContent = t('loadingModels');
    let loaded = 0;
    await Promise.all(MODEL_LIST.map((key) => new Promise((resolve) => {
      loader.load(
        `assets/models/${key}.glb`,
        (gltf) => {
          this.models[key] = gltf;
          loaded++;
          bar.style.width = `${Math.round((loaded / MODEL_LIST.length) * 65)}%`;
          resolve();
        },
        undefined,
        () => {
          loaded++;
          resolve();
        },
      );
    })));
    // Alias keys for enemy types
    this.models.walker = this.models.zombie_walker;
    this.models.runner = this.models.zombie_runner;
    this.models.brute = this.models.zombie_brute;

    lbl.textContent = t('loadingCity');
    bar.style.width = '78%';
    this.world = new DeadCityWorld(this.scene, this.models, this.quality);
    await this.world.build();

    lbl.textContent = t('loadingAudio');
    bar.style.width = '92%';
    await this.audio.preload();

    this.player = new Player(this.scene, this.camera, this.world, this.audio);
    this.weapons = new WeaponSystem(this.scene, this.camera, this.models, this.audio, this.quality);
    this.enemies = new EnemyManager(this.scene, this.world, this.models, this.audio, this.quality);
    this.net = new NetManager(this.scene, this.models);

    this.audio.onSubtitle = (txt, isEnemy) => this.hud.showSubtitle(txt, isEnemy);
    this.enemies.onPickup = (kind, wId) => {
      if (kind === 'ammo') this.hud.showToast(t('pickedAmmo'));
      else if (kind === 'med') this.hud.showToast(t('pickedMed'));
      else if (kind === 'weapon') this.hud.showToast(`${t('pickedWeapon')} ${t(wId)}`);
    };
    this.enemies.onWaveChange = (w) => this.hud.showToast(`${t('wave')} ${formatNum(w)}`, 2.0);
    this.net.onLobbyUpdate = (st) => this._renderLobby(st);
    this.net.onMatchStart = () => this.startMatch();
    this.net.onPeerShot = (_, wId) => {
      const snd = wId === 'shotgun' ? 'shotgun_0' : (wId === 'pistol' ? 'pistol_0' : 'akm_0');
      this.audio.play(snd, { gain: 0.35, jitter: 0.1 });
    };

    this.controls.onFirstInteract = () => {
      this.audio.unlock();
      if (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) this.lockLandscape(false);
    };
    this.controls.onPauseKey = () => {
      if (this.mode === 'playing') this.setMode('paused');
      else if (this.mode === 'paused') this.setMode('playing');
    };
    this.controls.onSwapKey = () => this.weapons.cycleWeapon();
    this.controls.onGrenadeKey = () => {
      this.weapons.throwGrenade(this.player, (pos) => {
        this.enemies.damageRadius(pos, 8.5, 220, this.weapons);
      });
    };
    this.controls.onWeaponKey = (id) => {
      if (id === '__pickup') this.enemies.swapNearbyWeapon(this.weapons);
      else this.weapons.switchWeapon(id);
    };
    this.controls.onPTTChange = async (down) => {
      if (down && !this.net.voice.enabled) await this.net.voice.enable();
      this.net.voice.setPTT(down);
    };

    bar.style.width = '100%';
    this.lockLandscape(false);
    setTimeout(() => {
      this.setMode('menu');
      this.clock.start();
      this._loop();
    }, 180);
  }

  setMode(mode) {
    this.mode = mode;
    document.body.dataset.mode = mode;
    this.controls.setActive(mode === 'playing');
    this.controls.setEditing(mode === 'editing');
    if (mode !== 'playing' && document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
    if (mode === 'playing') {
      this.audio.unlock();
      document.getElementById('btn-ptt').style.display = this.net?.roomCode ? 'flex' : 'none';
    }
  }

  startMatch() {
    this.audio.unlock();
    if (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) {
      this.lockLandscape(true);
    }
    this.deathShown = false;
    this.player.reset();
    this.weapons.reset();
    this.enemies.reset();
    this.setMode('playing');
  }

  _bindUI() {
    const byId = (id) => document.getElementById(id);
    const forceBtn = byId('btn-force-landscape');
    if (forceBtn) forceBtn.onclick = () => this.lockLandscape(true);
    const skipBtn = byId('btn-skip-rotate');
    if (skipBtn) skipBtn.onclick = () => document.body.classList.add('allow-portrait');
    byId('btn-play').onclick = () => this.startMatch();
    byId('btn-online').onclick = () => this.setMode('lobby');
    byId('btn-settings').onclick = () => this.setMode('settings');
    byId('btn-settings-pause').onclick = () => { this._prevMode = 'paused'; this.setMode('settings'); };
    byId('btn-settings-back').onclick = () => this.setMode(this._prevMode === 'paused' ? 'paused' : 'menu');
    byId('btn-pause').onclick = () => this.setMode('paused');
    byId('btn-resume').onclick = () => this.setMode('playing');
    byId('btn-quit').onclick = () => { this._prevMode = 'menu'; this.setMode('menu'); };
    byId('btn-restart').onclick = () => this.startMatch();
    byId('btn-dead-menu').onclick = () => this.setMode('menu');
    byId('btn-pickup').onclick = () => this.enemies?.swapNearbyWeapon(this.weapons);

    // Controls layout editor
    byId('btn-edit-layout').onclick = () => this.setMode('editing');
    byId('btn-save-layout').onclick = () => {
      this.controls.saveLayout();
      this.setMode('paused');
    };
    byId('btn-reset-layout').onclick = () => this.controls.resetLayout();

    // Language switchers
    document.querySelectorAll('.lang-pill').forEach((btn) => {
      btn.onclick = () => applyLanguage(btn.dataset.lang);
    });
    // Install app buttons
    document.querySelectorAll('.btn-install').forEach((b) => {
      b.onclick = () => this.triggerInstall();
    });

    // Settings controls
    const qSel = byId('sel-quality');
    qSel.value = this.qualityKey;
    qSel.onchange = () => {
      localStorage.setItem('nf_quality', qSel.value);
      this.qualityKey = qSel.value;
      this.quality = QUALITY_PRESETS[qSel.value];
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.pixelRatioCap));
      if (this.scene.fog) this.scene.fog.density = this.quality.fogDensity;
    };
    const sens = byId('rng-sens');
    sens.value = String(this.controls.sensitivity);
    sens.oninput = () => this.controls.setSensitivity(sens.value);

    for (const bus of ['master', 'music', 'sfx', 'voice']) {
      const el = byId(`rng-${bus}`);
      el.value = String(this.audio.volumes[bus]);
      el.oninput = () => {
        this.audio.setVolume(bus, el.value);
        if (bus === 'voice' && this.net) this.net.voice.setVolume(Number(el.value));
      };
    }

    const wsInput = byId('inp-ws-url');
    wsInput.value = localStorage.getItem('nf_ws_url') || '';
    wsInput.onchange = () => this.net?.setServerUrl(wsInput.value);

    // Online Lobby actions
    byId('btn-lobby-back').onclick = () => this.setMode('menu');
    byId('btn-create-room').onclick = () => {
      const code = this.net.createRoom();
      byId('lobby-code-display').textContent = code;
    };
    byId('btn-join-room').onclick = () => {
      const ok = this.net.joinRoom(byId('inp-room-code').value);
      if (ok) byId('lobby-code-display').textContent = this.net.roomCode;
    };
    byId('lobby-code-display').onclick = () => {
      if (this.net?.roomCode) {
        navigator.clipboard?.writeText(this.net.roomCode).catch(() => {});
        this.hud.showToast(t('copyCode'));
      }
    };
    byId('btn-ready').onclick = () => this.net.toggleReady();
    byId('btn-start-match').onclick = () => this.net.startMatch();
    byId('btn-leave-room').onclick = () => this.net.leaveRoom();
    byId('btn-mic').onclick = async () => {
      if (!this.net.voice.enabled) await this.net.voice.enable();
      this.net.voice.setMuted(!this.net.voice.muted);
      byId('btn-mic').textContent = this.net.voice.muted ? t('micOff') : t('micOn');
    };
  }

  _renderLobby(st) {
    const hasRoom = Boolean(st.roomCode);
    document.getElementById('lobby-join-panel').style.display = hasRoom ? 'none' : 'flex';
    document.getElementById('lobby-room-panel').style.display = hasRoom ? 'flex' : 'none';
    document.getElementById('lobby-code-display').textContent = st.roomCode || '------';
    document.getElementById('btn-ready').textContent = st.ready ? t('unready') : t('ready');
    document.getElementById('btn-start-match').style.display = st.isHost ? 'block' : 'none';
    const ul = document.getElementById('lobby-players');
    ul.innerHTML = '';
    for (const p of st.players) {
      const li = document.createElement('li');
      li.className = p.speaking ? 'speaking' : '';
      li.textContent = `${p.speaking ? '● ' : ''}${p.name}${p.isHost ? ' ★' : ''} — ${p.ready ? t('ready') : t('unready')}`;
      ul.appendChild(li);
    }
  }

  _handleFireRay(def, spread) {
    const origin = this.camera.position.clone();
    const dir = this.player.getForward();
    dir.x += (Math.random() - 0.5) * spread * 2;
    dir.y += (Math.random() - 0.5) * spread * 2;
    dir.z += (Math.random() - 0.5) * spread * 2;
    dir.normalize();

    const hit = this.enemies.raycastShoot(origin, dir, def.range);
    if (hit && !this.world.hasObstacleBetween(origin.x, origin.z, hit.point.x, hit.point.z)) {
      const dmg = hit.headshot ? def.damage * def.headMult : def.damage;
      this.enemies.damageEnemy(hit.enemy, dmg, hit.headshot, hit.point, this.weapons);
      this.audio.play(hit.headshot ? 'hit_head' : 'hit_body', { gain: hit.headshot ? 0.65 : 0.42 });
      this.hud.triggerHitmarker(hit.headshot);
    } else {
      // Impact sparks & concrete dust puff against nearest approximate surface!
      const impactPt = origin.clone().addScaledVector(dir, Math.min(24, def.range * 0.4));
      if (impactPt.y < 0.05) {
        impactPt.y = 0.05;
        this.weapons.spawnParticles(impactPt, new THREE.Vector3(0, 1, 0), '#c8baa0', 3, 2.8);
      }
    }
  }

  _loop() {
    requestAnimationFrame(() => this._loop());
    const dt = Math.min(0.05, this.clock.getDelta());
    this.elapsed += dt;

    if (this.mode === 'menu' || this.mode === 'lobby' || (this.mode === 'settings' && this._prevMode !== 'paused')) {
      // Cinematic dusk drone orbit above Dead City streets behind menu
      const center = this.world.getSafePlayerSpawn();
      const ang = this.elapsed * 0.08;
      this.camera.position.set(center.x + Math.sin(ang) * 18, 9.5 + Math.sin(this.elapsed * 0.25) * 1.4, center.z + Math.cos(ang) * 18);
      this.camera.lookAt(center.x + Math.sin(ang + 0.8) * 12, 4.2, center.z + Math.cos(ang + 0.8) * 12);
      this.world.update(dt, this.elapsed, this.camera.position);
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.mode === 'playing') {
      const inp = this.controls.sample();
      const lookScale = 0.0046 * (this.weapons.adsBlend > 0.5 ? 0.58 : 1.0);
      this.player.addLook(-inp.lookDeltaX * lookScale, -inp.lookDeltaY * lookScale);
      this.player.update(dt, inp, this.weapons.adsBlend > 0.5);

      const fwd = this.player.getForward();
      this.audio.updateListener(this.camera.position, fwd, new THREE.Vector3(0, 1, 0));

      this.weapons.update(
        dt,
        this.player,
        inp,
        (def, spread) => this._handleFireRay(def, spread),
        (wId) => this.net.sendShot(wId),
      );
      this.enemies.update(dt, this.elapsed, this.player, this.weapons);
      this.world.update(dt, this.elapsed, this.player.pos);
      this.net.update(dt, this.player);
      this.hud.update(dt, this.player, this.weapons, this.enemies, this.world);

      if (this.player.dead && !this.deathShown) {
        this.deathShown = true;
        document.getElementById('dead-wave').textContent = formatNum(this.enemies.wave);
        document.getElementById('dead-kills').textContent = formatNum(this.enemies.kills);
        document.getElementById('dead-headshots').textContent = formatNum(this.enemies.headshots);
        document.getElementById('dead-best').textContent = formatNum(this.enemies.bestWave);
        setTimeout(() => this.setMode('dead'), 900);
      }
    }

    // Render world + depth-cleared foreground two-handed weapon (never clips walls!)
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'editing') {
      this.weapons.renderForeground(this.renderer);
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__NIGHTFALL = new NightfallGame();
});
