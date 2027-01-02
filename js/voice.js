// Clean native WebRTC peer-to-peer voice chat (push-to-talk, mute, speaking RMS indicator).
// Polite-peer glare handling & ICE candidate queue. Signalling delegated to NetManager.

export class VoiceChat {
  constructor(sendSignal) {
    this.sendSignal = sendSignal;
    this.peers = new Map(); // peerId -> { pc, iceQueue, stream, audioEl, analyser, speaking }
    this.localStream = null;
    this.enabled = false;
    this.muted = true;
    this.pttActive = false;
    this.localSpeaking = false;
    this.myId = null;
    this.audioCtx = null;
    this.localAnalyser = null;
    this.onSpeakingChange = null;
    this.volume = 0.85;
  }

  setSelfId(id) { this.myId = id; }

  async enable() {
    if (this.localStream) {
      this.enabled = true;
      return true;
    }
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      this.localStream.getAudioTracks().forEach((tr) => { tr.enabled = !this.muted || this.pttActive; });
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.audioCtx = new AC();
        const src = this.audioCtx.createMediaStreamSource(this.localStream);
        this.localAnalyser = this.audioCtx.createAnalyser();
        this.localAnalyser.fftSize = 256;
        src.connect(this.localAnalyser);
      }
      this.enabled = true;
      for (const [, p] of this.peers) {
        this.localStream.getTracks().forEach((tr) => p.pc.addTrack(tr, this.localStream));
      }
      return true;
    } catch {
      this.enabled = false;
      return false;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    this._syncTrack();
  }

  setPTT(active) {
    this.pttActive = active;
    this._syncTrack();
  }

  _syncTrack() {
    if (!this.localStream) return;
    const live = !this.muted || this.pttActive;
    this.localStream.getAudioTracks().forEach((tr) => { tr.enabled = live; });
  }

  setVolume(v) {
    this.volume = v;
    for (const [, p] of this.peers) {
      if (p.audioEl) p.audioEl.volume = v;
    }
  }

  _ensurePeer(peerId) {
    if (this.peers.has(peerId)) return this.peers.get(peerId);
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    const state = { pc, iceQueue: [], makingOffer: false, audioEl: null, analyser: null, speaking: false };
    this.peers.set(peerId, state);

    if (this.localStream) {
      this.localStream.getTracks().forEach((tr) => pc.addTrack(tr, this.localStream));
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) this.sendSignal(peerId, { kind: 'voice-ice', candidate: ev.candidate });
    };
    pc.onnegotiationneeded = async () => {
      try {
        state.makingOffer = true;
        await pc.setLocalDescription();
        this.sendSignal(peerId, { kind: 'voice-desc', desc: pc.localDescription });
      } catch {
        // Ignore transient glare
      } finally {
        state.makingOffer = false;
      }
    };
    pc.ontrack = (ev) => {
      const stream = ev.streams[0];
      if (!state.audioEl) {
        state.audioEl = new Audio();
        state.audioEl.autoplay = true;
        state.audioEl.volume = this.volume;
      }
      state.audioEl.srcObject = stream;
      state.audioEl.play().catch(() => {});
      if (this.audioCtx) {
        const src = this.audioCtx.createMediaStreamSource(stream);
        const an = this.audioCtx.createAnalyser();
        an.fftSize = 256;
        src.connect(an);
        state.analyser = an;
      }
    };
    return state;
  }

  async call(peerId) {
    if (!peerId || peerId === this.myId) return;
    this._ensurePeer(peerId);
  }

  async handleSignal(fromPeerId, msg) {
    if (!msg?.kind?.startsWith('voice-')) return;
    const state = this._ensurePeer(fromPeerId);
    const polite = String(this.myId) > String(fromPeerId);
    try {
      if (msg.kind === 'voice-desc') {
        const desc = msg.desc;
        const collision = desc.type === 'offer' && (state.makingOffer || state.pc.signalingState !== 'stable');
        if (collision && !polite) return;
        await state.pc.setRemoteDescription(desc);
        if (desc.type === 'offer') {
          await state.pc.setLocalDescription();
          this.sendSignal(fromPeerId, { kind: 'voice-desc', desc: state.pc.localDescription });
        }
        while (state.iceQueue.length) await state.pc.addIceCandidate(state.iceQueue.shift());
      } else if (msg.kind === 'voice-ice' && msg.candidate) {
        if (state.pc.remoteDescription) await state.pc.addIceCandidate(msg.candidate);
        else state.iceQueue.push(msg.candidate);
      }
    } catch {
      // Resilience against dropped peers
    }
  }

  removePeer(peerId) {
    const p = this.peers.get(peerId);
    if (!p) return;
    p.pc.close();
    if (p.audioEl) { p.audioEl.pause(); p.audioEl.srcObject = null; }
    this.peers.delete(peerId);
  }

  pollSpeaking() {
    const rms = (an) => {
      if (!an) return 0;
      const buf = new Uint8Array(an.frequencyBinCount);
      an.getByteTimeDomainData(buf);
      let s = 0;
      for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; s += v * v; }
      return Math.sqrt(s / buf.length);
    };
    const nowLocal = this.enabled && (!this.muted || this.pttActive) && rms(this.localAnalyser) > 0.04;
    let changed = nowLocal !== this.localSpeaking;
    this.localSpeaking = nowLocal;
    for (const [, p] of this.peers) {
      const sp = rms(p.analyser) > 0.04;
      if (sp !== p.speaking) { p.speaking = sp; changed = true; }
    }
    if (changed && this.onSpeakingChange) this.onSpeakingChange(this.getSpeakingMap());
  }

  getSpeakingMap() {
    const out = {};
    if (this.myId) out[this.myId] = this.localSpeaking;
    for (const [id, p] of this.peers) out[id] = p.speaking;
    return out;
  }
}
