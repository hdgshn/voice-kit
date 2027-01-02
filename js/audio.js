// Web Audio engine with separate Master / Music-Ambience / SFX / Voice buses,
// 3D positional zombie growls (PannerNode), seamless war ambience loop,
// and Egyptian Arabic voice lines (ar-EG SpeechSynthesis + radio blip + subtitle callback).
import { EGYPTIAN_LINES } from './config.js';

const AUDIO_FILES = [
  'akm_0', 'akm_1', 'akm_2',
  'shotgun_0', 'shotgun_pump',
  'pistol_0', 'pistol_1',
  'reload_out', 'reload_in', 'reload_bolt',
  'shell_clink',
  'step_asphalt_0', 'step_asphalt_1',
  'step_concrete_0', 'step_concrete_1',
  'zombie_growl_0', 'zombie_growl_1',
  'zombie_attack', 'zombie_death',
  'explosion', 'hit_body', 'hit_head',
  'radio_blip', 'ambience_war',
];

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.buffers = new Map();
    this.ambienceNode = null;
    this.volumes = {
      master: Number(localStorage.getItem('nf_vol_master') ?? 0.85),
      music: Number(localStorage.getItem('nf_vol_music') ?? 0.55),
      sfx: Number(localStorage.getItem('nf_vol_sfx') ?? 0.90),
      voice: Number(localStorage.getItem('nf_vol_voice') ?? 0.85),
    };
    this.buses = {};
    this.onSubtitle = null;
    this.lastLineTime = 0;
    this.rawCache = new Map();
    this.unlocked = false;
  }

  async preload() {
    await Promise.all(AUDIO_FILES.map(async (name) => {
      try {
        const res = await fetch(`assets/audio/${name}.wav`);
        if (res.ok) this.rawCache.set(name, await res.arrayBuffer());
      } catch {
        // Offline tolerance: skip gracefully if missing
      }
    }));
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.buses.master = this.ctx.createGain();
      this.buses.music = this.ctx.createGain();
      this.buses.sfx = this.ctx.createGain();
      this.buses.voice = this.ctx.createGain();
      this.buses.music.connect(this.buses.master);
      this.buses.sfx.connect(this.buses.master);
      this.buses.voice.connect(this.buses.master);
      this.buses.master.connect(this.ctx.destination);
      this.applyVolumes();
      this._decodeAll();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
  }

  async _decodeAll() {
    const entries = [...this.rawCache.entries()];
    this.rawCache.clear();
    await Promise.all(entries.map(async ([name, arr]) => {
      try {
        const buf = await this.ctx.decodeAudioData(arr.slice(0));
        this.buffers.set(name, buf);
      } catch {
        // Ignore undecodable buffer
      }
    }));
    this.startAmbience();
  }

  applyVolumes() {
    if (!this.ctx || !this.buses.master) return;
    this.buses.master.gain.value = this.volumes.master;
    this.buses.music.gain.value = this.volumes.music;
    this.buses.sfx.gain.value = this.volumes.sfx;
    this.buses.voice.gain.value = this.volumes.voice;
  }

  setVolume(bus, val) {
    this.volumes[bus] = Math.max(0, Math.min(1, Number(val)));
    localStorage.setItem(`nf_vol_${bus}`, String(this.volumes[bus]));
    this.applyVolumes();
  }

  startAmbience() {
    if (!this.ctx || this.ambienceNode) return;
    const buf = this.buffers.get('ambience_war');
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0.55;
    src.connect(g).connect(this.buses.music);
    src.start();
    this.ambienceNode = src;
  }

  play(name, { gain = 1, pitch = 1, jitter = 0, bus = 'sfx' } = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = pitch + (jitter ? (Math.random() - 0.5) * jitter : 0);
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(this.buses[bus] || this.buses.sfx);
    src.start();
  }

  playAt(name, worldPos, { gain = 1, pitch = 1, refDist = 4, maxDist = 45 } = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = pitch + (Math.random() - 0.5) * 0.14;
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = refDist;
    p.maxDistance = maxDist;
    p.rolloffFactor = 1.25;
    if (p.positionX) {
      p.positionX.value = worldPos.x;
      p.positionY.value = worldPos.y;
      p.positionZ.value = worldPos.z;
    } else {
      p.setPosition(worldPos.x, worldPos.y, worldPos.z);
    }
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(p).connect(g).connect(this.buses.sfx);
    src.start();
  }

  updateListener(pos, forward, up) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = pos.x;
      l.positionY.value = pos.y;
      l.positionZ.value = pos.z;
      l.forwardX.value = forward.x;
      l.forwardY.value = forward.y;
      l.forwardZ.value = forward.z;
      l.upX.value = up.x;
      l.upY.value = up.y;
      l.upZ.value = up.z;
    } else if (l.setPosition) {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  speakEgyptian(category, isEnemy = false) {
    const now = performance.now();
    if (now - this.lastLineTime < 4200 && category !== 'waveStart') return;
    const list = EGYPTIAN_LINES[category];
    if (!list?.length) return;
    const line = list[(Math.random() * list.length) | 0];
    this.lastLineTime = now;

    if (this.volumes.master * this.volumes.voice <= 0.02) return;
    this.play('radio_blip', { gain: isEnemy ? 0.16 : 0.25, pitch: isEnemy ? 0.72 : 1.0, bus: 'voice' });
    if (this.onSubtitle) this.onSubtitle(line, isEnemy);

    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(line);
        const voices = window.speechSynthesis.getVoices();
        const eg = voices.find((v) => /ar-EG/i.test(v.lang)) || voices.find((v) => /^ar/i.test(v.lang));
        if (eg) u.voice = eg;
        u.lang = eg ? eg.lang : 'ar-EG';
        u.rate = isEnemy ? 0.88 : 1.08;
        u.pitch = isEnemy ? 0.58 : 0.96;
        u.volume = Math.min(1, this.volumes.master * this.volumes.voice);
        window.speechSynthesis.speak(u);
      } catch {
        // Subtitle still displays cleanly
      }
    }
  }
}
