// Online multiplayer room, lobby, player/shot sync, and voice signalling.
// Supports BOTH zero-backend multi-tab BroadcastChannel sync AND pluggable WebSocket signalling URL
// (e.g. Supabase Realtime / custom WS relay) with NO secret keys stored in the client.
// Single-player always works even if signalling is unreachable!
import * as THREE from '../vendor/three.module.min.js';
import * as SkeletonUtils from '../vendor/utils/SkeletonUtils.js';
import { VoiceChat } from './voice.js';

function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += chars[(Math.random() * chars.length) | 0];
  return s;
}

export class NetManager {
  constructor(scene, models) {
    this.scene = scene;
    this.models = models;
    this.id = 'P' + Math.random().toString(36).slice(2, 8).toUpperCase();
    this.name = localStorage.getItem('nf_callsign') || `OP-${this.id.slice(1, 4)}`;
    this.roomCode = '';
    this.isHost = false;
    this.ready = false;
    this.inMatch = false;
    this.members = new Map(); // id -> { id, name, ready, isHost, pos, yaw, mesh, mixer }
    this.bc = null;
    this.ws = null;
    this.syncAccum = 0;
    this.onLobbyUpdate = null;
    this.onMatchStart = null;
    this.onPeerShot = null;

    this.voice = new VoiceChat((toPeerId, payload) => {
      this._send({ type: 'signal', to: toPeerId, from: this.id, payload });
    });
    this.voice.setSelfId(this.id);
    this.voice.onSpeakingChange = () => this._emitLobby();
  }

  getServerUrl() {
    return localStorage.getItem('nf_ws_url') || '';
  }

  setServerUrl(url) {
    localStorage.setItem('nf_ws_url', (url || '').trim());
  }

  createRoom() {
    this.leaveRoom();
    this.roomCode = genCode();
    this.isHost = true;
    this.ready = true;
    this._connect();
    this._addSelf();
    this._broadcastPresence();
    this._emitLobby();
    return this.roomCode;
  }

  joinRoom(code) {
    const clean = (code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (clean.length < 4) return false;
    this.leaveRoom();
    this.roomCode = clean;
    this.isHost = false;
    this.ready = false;
    this._connect();
    this._addSelf();
    this._broadcastPresence();
    this._emitLobby();
    return true;
  }

  leaveRoom() {
    if (this.roomCode) this._send({ type: 'leave', from: this.id });
    if (this.bc) { this.bc.close(); this.bc = null; }
    if (this.ws) { this.ws.close(); this.ws = null; }
    for (const [id, m] of this.members) {
      if (m.mesh) this.scene.remove(m.mesh);
      if (id !== this.id) this.voice.removePeer(id);
    }
    this.members.clear();
    this.roomCode = '';
    this.inMatch = false;
    this._emitLobby();
  }

  toggleReady() {
    this.ready = !this.ready;
    const me = this.members.get(this.id);
    if (me) me.ready = this.ready;
    this._broadcastPresence();
    this._emitLobby();
  }

  startMatch() {
    if (!this.roomCode) return;
    this.inMatch = true;
    this._send({ type: 'start', from: this.id });
    if (this.onMatchStart) this.onMatchStart();
  }

  sendShot(weaponId) {
    if (!this.roomCode || !this.inMatch) return;
    this._send({ type: 'shot', from: this.id, weaponId });
  }

  _addSelf() {
    this.members.set(this.id, { id: this.id, name: this.name, ready: this.ready, isHost: this.isHost, mesh: null });
  }

  _connect() {
    const wsUrl = this.getServerUrl();
    if (wsUrl && (wsUrl.startsWith('ws://') || wsUrl.startsWith('wss://'))) {
      try {
        this.ws = new WebSocket(wsUrl);
        this.ws.onopen = () => {
          this.ws.send(JSON.stringify({ room: this.roomCode, type: 'join', from: this.id, name: this.name, ready: this.ready, isHost: this.isHost }));
        };
        this.ws.onmessage = (ev) => {
          try { this._onMessage(JSON.parse(ev.data)); } catch { /* ignore bad frame */ }
        };
        this.ws.onerror = () => { /* keep single-player / BC fallback alive */ };
      } catch {
        this.ws = null;
      }
    }
    if ('BroadcastChannel' in window) {
      this.bc = new BroadcastChannel(`nightfall-room-${this.roomCode}`);
      this.bc.onmessage = (ev) => this._onMessage(ev.data);
    }
  }

  _send(msg) {
    const full = { ...msg, room: this.roomCode };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(full));
    }
    if (this.bc) this.bc.postMessage(full);
  }

  _broadcastPresence() {
    this._send({ type: 'presence', from: this.id, name: this.name, ready: this.ready, isHost: this.isHost });
  }

  _spawnPeerAvatar(peer) {
    const src = this.models.soldier;
    if (!src) return null;
    const clone = SkeletonUtils.clone(src.scene);
    const g = new THREE.Group();
    g.add(clone);
    this.scene.add(g);
    const mixer = new THREE.AnimationMixer(clone);
    const walk = src.animations?.find((a) => a.name === 'Walk');
    if (walk) mixer.clipAction(walk).play();
    peer.mesh = g;
    peer.mixer = mixer;
    return g;
  }

  _onMessage(msg) {
    if (!msg || msg.from === this.id || msg.room !== this.roomCode) return;
    if (msg.type === 'join' || msg.type === 'presence') {
      const existing = this.members.get(msg.from);
      if (!existing) {
        const peer = { id: msg.from, name: msg.name || msg.from, ready: Boolean(msg.ready), isHost: Boolean(msg.isHost), mesh: null, mixer: null, targetPos: new THREE.Vector3(), targetYaw: 0 };
        this.members.set(msg.from, peer);
        this._spawnPeerAvatar(peer);
        this._broadcastPresence();
        this.voice.call(msg.from);
      } else {
        existing.ready = Boolean(msg.ready);
        existing.name = msg.name || existing.name;
      }
      this._emitLobby();
    } else if (msg.type === 'leave') {
      const p = this.members.get(msg.from);
      if (p?.mesh) this.scene.remove(p.mesh);
      this.members.delete(msg.from);
      this.voice.removePeer(msg.from);
      this._emitLobby();
    } else if (msg.type === 'start') {
      this.inMatch = true;
      if (this.onMatchStart) this.onMatchStart();
    } else if (msg.type === 'state') {
      const p = this.members.get(msg.from);
      if (p) {
        if (!p.targetPos) p.targetPos = new THREE.Vector3();
        p.targetPos.set(msg.x, msg.y, msg.z);
        p.targetYaw = msg.yaw;
        p.moving = msg.moving;
      }
    } else if (msg.type === 'shot') {
      if (this.onPeerShot) this.onPeerShot(msg.from, msg.weaponId);
    } else if (msg.type === 'signal' && msg.to === this.id) {
      this.voice.handleSignal(msg.from, msg.payload);
    }
  }

  _emitLobby() {
    if (!this.onLobbyUpdate) return;
    const sp = this.voice.getSpeakingMap();
    const list = [...this.members.values()].map((m) => ({
      id: m.id,
      name: m.name,
      ready: m.ready,
      isHost: m.isHost,
      isSelf: m.id === this.id,
      speaking: Boolean(sp[m.id]),
    }));
    this.onLobbyUpdate({ roomCode: this.roomCode, isHost: this.isHost, ready: this.ready, players: list });
  }

  update(dt, player) {
    if (!this.roomCode) return;
    this.voice.pollSpeaking();
    this.syncAccum += dt;
    if (this.inMatch && this.syncAccum >= 0.08) {
      this.syncAccum = 0;
      this._send({ type: 'state', from: this.id, x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw: player.yaw, moving: player.moving });
    }
    for (const [id, m] of this.members) {
      if (id === this.id || !m.mesh) continue;
      if (m.targetPos) {
        m.mesh.position.lerp(m.targetPos, Math.min(1, dt * 10));
        m.mesh.rotation.y = m.targetYaw + Math.PI;
      }
      if (m.mixer && m.moving) m.mixer.update(dt);
    }
  }
}
