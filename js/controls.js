// Mobile-first multi-touch controls + Fixed-Base Virtual Stick + Drag-and-Drop Layout Editor
// + Desktop WASD / PointerLock / Mouse fallback.
// Guarantees 3+ simultaneous touches (move + look + fire) via independent pointerId tracking.

const DEFAULT_LAYOUT = {
  // Normalized center coordinates (xPct, yPct) inside viewport (strictly non-overlapping on 390x844 & 844x390!)
  joystick:    { x: 18, y: 78 },
  btnFire:     { x: 82, y: 72 },
  btnAds:      { x: 84, y: 55 },
  btnReload:   { x: 64, y: 80 },
  btnJump:     { x: 66, y: 64 },
  btnCrouch:   { x: 48, y: 85 },
  btnSwap:     { x: 84, y: 39 },
  btnGrenade:  { x: 64, y: 49 },
  btnPtt:      { x: 18, y: 52 },
};

const LAYOUT_KEY_PREFIX = 'nf_controls_layout_v2_';

const DEFAULT_LANDSCAPE = {
  joystick:   { x: 13, y: 68 },
  btnFire:    { x: 89, y: 66 },
  btnAds:     { x: 89, y: 40 },
  btnReload:  { x: 78, y: 76 },
  btnJump:    { x: 78, y: 51 },
  btnCrouch:  { x: 28, y: 76 },
  btnSwap:    { x: 91, y: 20 },
  btnGrenade: { x: 80, y: 27 },
  btnPtt:     { x: 13, y: 36 },
};

export class ControlSystem {
  constructor(canvas, hudRoot) {
    this.canvas = canvas;
    this.hudRoot = hudRoot;
    this.sensitivity = Number(localStorage.getItem('nf_sens') ?? 1.0);

    // Output state read each tick by Player & Weapons
    this.state = {
      moveX: 0,
      moveY: 0,
      lookDeltaX: 0,
      lookDeltaY: 0,
      fire: false,
      ads: false,
      reload: false,
      jump: false,
      crouch: false,
      sprint: false,
      grenade: false,
      swap: false,
      ptt: false,
    };

    this.keys = new Set();
    this.stickPointerId = null;
    this.stickOrigin = { x: 0, y: 0 };
    this.stickRadius = 46;
    this.lookPointerId = null;
    this.lookLast = { x: 0, y: 0 };
    this.mouseButtons = 0;
    this.active = false;
    this.editing = false;
    this.onPauseKey = null;
    this.onWeaponKey = null;
    this.onSwapKey = null;
    this.onGrenadeKey = null;
    this.onPTTChange = null;
    this.onFirstInteract = null;

    this.stickEl = document.getElementById('touch-stick');
    this.knobEl = document.getElementById('touch-knob');
    this.controlIds = {
      joystick: 'touch-stick',
      btnFire: 'btn-fire',
      btnAds: 'btn-ads',
      btnReload: 'btn-reload',
      btnJump: 'btn-jump',
      btnCrouch: 'btn-crouch',
      btnSwap: 'btn-swap',
      btnGrenade: 'btn-grenade',
      btnPtt: 'btn-ptt',
    };

    this.layout = this._loadLayout();
    this.applyLayout();
    this._bindTouchButtons();
    this._bindStick();
    this._bindLookSurface();
    this._bindKeyboardMouse();
    this._bindLayoutEditor();
    window.addEventListener('resize', () => {
      this.layout = this._loadLayout();
      this.applyLayout();
    });
  }

  _orientKey() {
    return LAYOUT_KEY_PREFIX + (window.innerWidth > window.innerHeight ? 'land' : 'port');
  }

  _loadLayout() {
    const base = window.innerWidth > window.innerHeight ? DEFAULT_LANDSCAPE : DEFAULT_LAYOUT;
    try {
      const saved = JSON.parse(localStorage.getItem(this._orientKey()) || 'null');
      if (saved && typeof saved === 'object') {
        return { ...base, ...saved };
      }
    } catch { /* ignore */ }
    return structuredClone(base);
  }

  saveLayout() {
    localStorage.setItem(this._orientKey(), JSON.stringify(this.layout));
  }

  resetLayout() {
    localStorage.removeItem(this._orientKey());
    this.layout = this._loadLayout();
    this.applyLayout();
  }

  applyLayout() {
    const base = window.innerWidth > window.innerHeight ? DEFAULT_LANDSCAPE : DEFAULT_LAYOUT;
    for (const [key, domId] of Object.entries(this.controlIds)) {
      const el = document.getElementById(domId);
      if (!el) continue;
      const pos = this.layout[key] || base[key];
      el.style.left = `${pos.x}%`;
      el.style.top = `${pos.y}%`;
    }
  }

  setSensitivity(v) {
    this.sensitivity = Math.max(0.3, Math.min(2.5, Number(v)));
    localStorage.setItem('nf_sens', String(this.sensitivity));
  }

  setActive(active) {
    this.active = active;
    if (!active) this.releaseAll();
  }

  setEditing(editing) {
    this.editing = editing;
    this.hudRoot.classList.toggle('layout-editing', editing);
  }

  releaseAll() {
    this.stickPointerId = null;
    this.lookPointerId = null;
    this.state.moveX = 0;
    this.state.moveY = 0;
    this.state.fire = false;
    this.state.ads = false;
    this.state.reload = false;
    this.state.jump = false;
    this.state.grenade = false;
    this.state.swap = false;
    this.keys.clear();
    if (this.knobEl) this.knobEl.style.transform = 'translate(-50%, -50%)';
    document.querySelectorAll('.touch-btn.pressed').forEach((b) => b.classList.remove('pressed'));
  }

  _bindStick() {
    const el = this.stickEl;
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      if (this.editing || !this.active) return;
      if (this.onFirstInteract) this.onFirstInteract();
      e.preventDefault();
      e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      this.stickPointerId = e.pointerId;
      // FIXED BASE: center measured from the element's fixed layout box (NEVER moves/drifts!)
      const rect = el.getBoundingClientRect();
      this.stickOrigin.x = rect.left + rect.width / 2;
      this.stickOrigin.y = rect.top + rect.height / 2;
      this.stickRadius = rect.width * 0.42;
      this._updateStick(e.clientX, e.clientY);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickPointerId || this.editing) return;
      e.preventDefault();
      this._updateStick(e.clientX, e.clientY);
    });
    const end = (e) => {
      if (e.pointerId !== this.stickPointerId) return;
      this.stickPointerId = null;
      this.state.moveX = 0;
      this.state.moveY = 0;
      this.knobEl.style.transform = 'translate(-50%, -50%)';
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  _updateStick(cx, cy) {
    const dx = cx - this.stickOrigin.x;
    const dy = cy - this.stickOrigin.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, this.stickRadius);
    const nx = dist > 0.001 ? dx / dist : 0;
    const ny = dist > 0.001 ? dy / dist : 0;
    const ox = nx * clamped;
    const oy = ny * clamped;
    this.knobEl.style.transform = `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))`;
    // Exact axes: right=+X, left=-X, UP (negative screen Y) = FORWARD (+moveY)!
    const strength = clamped / this.stickRadius;
    this.state.moveX = strength < 0.08 ? 0 : nx * strength;
    this.state.moveY = strength < 0.08 ? 0 : -ny * strength;
  }

  _bindTouchButtons() {
    const holdBtn = (id, key, isToggle = false) => {
      const el = document.getElementById(id);
      if (!el) return;
      const pointers = new Set();
      el.addEventListener('pointerdown', (e) => {
        if (this.editing || !this.active) return;
        if (this.onFirstInteract) this.onFirstInteract();
        e.preventDefault();
        e.stopPropagation();
        el.setPointerCapture(e.pointerId);
        pointers.add(e.pointerId);
        if (isToggle) {
          this.state[key] = !this.state[key];
          el.classList.toggle('pressed', this.state[key]);
        } else {
          this.state[key] = true;
          el.classList.add('pressed');
          if (key === 'ptt' && this.onPTTChange) this.onPTTChange(true);
        }
      });
      const up = (e) => {
        pointers.delete(e.pointerId);
        if (isToggle || pointers.size > 0) return;
        this.state[key] = false;
        el.classList.remove('pressed');
        if (key === 'ptt' && this.onPTTChange) this.onPTTChange(false);
      };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    };

    holdBtn('btn-fire', 'fire', false);
    holdBtn('btn-ads', 'ads', true);
    holdBtn('btn-crouch', 'crouch', true);
    holdBtn('btn-ptt', 'ptt', false);

    const tapBtn = (id, fn) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        if (this.editing || !this.active) return;
        if (this.onFirstInteract) this.onFirstInteract();
        e.preventDefault();
        e.stopPropagation();
        el.classList.add('pressed');
        fn();
        setTimeout(() => el.classList.remove('pressed'), 120);
      });
    };
    tapBtn('btn-reload', () => { this.state.reload = true; });
    tapBtn('btn-jump', () => { this.state.jump = true; });
    tapBtn('btn-swap', () => { if (this.onSwapKey) this.onSwapKey(); });
    tapBtn('btn-grenade', () => { if (this.onGrenadeKey) this.onGrenadeKey(); });
  }

  _bindLookSurface() {
    const zone = document.getElementById('look-zone');
    if (!zone) return;
    zone.addEventListener('pointerdown', (e) => {
      if (this.editing || !this.active) return;
      if (this.onFirstInteract) this.onFirstInteract();
      if (e.pointerType === 'mouse' && document.pointerLockElement !== this.canvas && e.button === 0) {
        // On desktop, allow both click-drag look and pointer lock!
        this.mouseButtons |= (1 << e.button);
      }
      if (this.lookPointerId !== null) return;
      zone.setPointerCapture(e.pointerId);
      this.lookPointerId = e.pointerId;
      this.lookLast.x = e.clientX;
      this.lookLast.y = e.clientY;
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointerId || this.editing) return;
      const dx = e.clientX - this.lookLast.x;
      const dy = e.clientY - this.lookLast.y;
      this.lookLast.x = e.clientX;
      this.lookLast.y = e.clientY;
      this.state.lookDeltaX += dx * this.sensitivity;
      this.state.lookDeltaY += dy * this.sensitivity;
    });
    const end = (e) => {
      if (e.pointerType === 'mouse') this.mouseButtons &= ~(1 << e.button);
      if (e.pointerId === this.lookPointerId) this.lookPointerId = null;
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
  }

  _bindKeyboardMouse() {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (this.onFirstInteract) this.onFirstInteract();
      if (e.code === 'Escape' && this.onPauseKey) { this.onPauseKey(); return; }
      if (!this.active) return;
      this.keys.add(e.code);
      if (e.code === 'KeyR') this.state.reload = true;
      if (e.code === 'Space') this.state.jump = true;
      if (e.code === 'KeyC') this.state.crouch = !this.state.crouch;
      if (e.code === 'KeyQ' && this.onSwapKey) this.onSwapKey();
      if (e.code === 'KeyG' && this.onGrenadeKey) this.onGrenadeKey();
      if (e.code === 'Digit1' && this.onWeaponKey) this.onWeaponKey('akm');
      if (e.code === 'Digit2' && this.onWeaponKey) this.onWeaponKey('shotgun');
      if (e.code === 'Digit3' && this.onWeaponKey) this.onWeaponKey('pistol');
      if (e.code === 'KeyE' && this.onWeaponKey) this.onWeaponKey('__pickup');
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });

    // Desktop Mouse Pointer Lock look + LMB fire + RMB ADS
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.active || this.editing) return;
      if (this.onFirstInteract) this.onFirstInteract();
      if (e.button === 0) {
        this.state.fire = true;
        if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
          this.canvas.requestPointerLock?.();
        }
      } else if (e.button === 2) {
        this.state.ads = true;
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.state.fire = false;
      else if (e.button === 2) this.state.ads = false;
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (!this.active || this.editing || document.pointerLockElement !== this.canvas) return;
      this.state.lookDeltaX += e.movementX * this.sensitivity * 0.85;
      this.state.lookDeltaY += e.movementY * this.sensitivity * 0.85;
    });
  }

  _bindLayoutEditor() {
    for (const [key, domId] of Object.entries(this.controlIds)) {
      const el = document.getElementById(domId);
      if (!el) continue;
      let dragId = null;
      el.addEventListener('pointerdown', (e) => {
        if (!this.editing) return;
        e.preventDefault();
        e.stopPropagation();
        dragId = e.pointerId;
        el.setPointerCapture(e.pointerId);
        el.classList.add('dragging');
      });
      el.addEventListener('pointermove', (e) => {
        if (!this.editing || e.pointerId !== dragId) return;
        const pctX = Math.max(8, Math.min(92, (e.clientX / window.innerWidth) * 100));
        const pctY = Math.max(14, Math.min(92, (e.clientY / window.innerHeight) * 100));
        this.layout[key] = { x: Math.round(pctX * 10) / 10, y: Math.round(pctY * 10) / 10 };
        el.style.left = `${pctX}%`;
        el.style.top = `${pctY}%`;
      });
      const end = (e) => {
        if (e.pointerId !== dragId) return;
        dragId = null;
        el.classList.remove('dragging');
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
    }
  }

  sample() {
    // Combine keyboard WASD with touch stick seamlessly
    let mx = this.state.moveX;
    let my = this.state.moveY;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my -= 1;

    const out = {
      moveX: Math.max(-1, Math.min(1, mx)),
      moveY: Math.max(-1, Math.min(1, my)),
      lookDeltaX: this.state.lookDeltaX,
      lookDeltaY: this.state.lookDeltaY,
      fire: this.state.fire,
      ads: this.state.ads,
      reload: this.state.reload,
      jump: this.state.jump,
      crouch: this.state.crouch,
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
    };
    // Clear one-shot triggers & look delta accumulator
    this.state.lookDeltaX = 0;
    this.state.lookDeltaY = 0;
    this.state.reload = false;
    this.state.jump = false;
    return out;
  }
}
