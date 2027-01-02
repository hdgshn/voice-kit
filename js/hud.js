// HUD updater: circular canvas minimap, reactive crosshair & hitmarker,
// health bar, LTR Western-digit ammo counter, wave/hostiles counters,
// directional hit indicator, red damage vignette, subtitle toast, pickup prompt.
import { t, formatNum } from './i18n.js';

export class HUD {
  constructor() {
    this.hpBar = document.getElementById('hud-hp-fill');
    this.hpVal = document.getElementById('hud-hp-val');
    this.ammoMag = document.getElementById('hud-ammo-mag');
    this.ammoRes = document.getElementById('hud-ammo-res');
    this.weaponLabel = document.getElementById('hud-weapon-name');
    this.grenadeCount = document.getElementById('hud-grenades');
    this.waveVal = document.getElementById('hud-wave-val');
    this.hostilesVal = document.getElementById('hud-hostiles-val');
    this.crosshair = document.getElementById('crosshair');
    this.hitmarker = document.getElementById('hitmarker');
    this.vignette = document.getElementById('damage-vignette');
    this.hitArc = document.getElementById('hit-arc');
    this.banner = document.getElementById('wave-banner');
    this.toast = document.getElementById('hud-toast');
    this.subtitle = document.getElementById('subtitle-box');
    this.pickupBtn = document.getElementById('btn-pickup');
    this.reloadBar = document.getElementById('reload-progress');
    this.minimapCanvas = document.getElementById('minimap');
    this.mmCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;

    this.hitmarkerTimer = 0;
    this.toastTimer = 0;
    this.subtitleTimer = 0;
    this.crossSpread = 8;
  }

  triggerHitmarker(headshot = false) {
    this.hitmarkerTimer = headshot ? 0.24 : 0.14;
    if (this.hitmarker) {
      this.hitmarker.classList.toggle('head', headshot);
      this.hitmarker.classList.add('show');
    }
    if (headshot) this.showToast(t('headshot'), 1.1);
  }

  showToast(text, dur = 1.6) {
    if (!this.toast) return;
    this.toast.textContent = text;
    this.toast.classList.add('show');
    this.toastTimer = dur;
  }

  showSubtitle(text, isEnemy = false) {
    if (!this.subtitle) return;
    this.subtitle.textContent = text;
    this.subtitle.classList.toggle('enemy', isEnemy);
    this.subtitle.classList.add('show');
    this.subtitleTimer = 3.2;
  }

  update(dt, player, weapons, enemies, world) {
    // Health
    const pct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
    if (this.hpBar) {
      this.hpBar.style.width = `${pct}%`;
      this.hpBar.classList.toggle('low', pct <= 30);
    }
    if (this.hpVal) this.hpVal.textContent = formatNum(player.hp);

    // Ammo (ALWAYS LTR Western digits!)
    const def = weapons.getActiveDef();
    const st = weapons.getActiveAmmo();
    if (this.ammoMag) {
      this.ammoMag.textContent = formatNum(st.mag);
      this.ammoMag.classList.toggle('low', st.mag <= Math.ceil(def.magSize * 0.25));
    }
    if (this.ammoRes) this.ammoRes.textContent = formatNum(st.reserve);
    if (this.weaponLabel) this.weaponLabel.textContent = t(def.id);
    if (this.grenadeCount) this.grenadeCount.textContent = formatNum(weapons.grenades);

    // Wave & remaining hostiles
    if (this.waveVal) this.waveVal.textContent = formatNum(enemies.wave);
    if (this.hostilesVal) this.hostilesVal.textContent = formatNum(enemies.enemies.length + enemies.waveSpawnRemaining);
    if (this.banner) {
      if (enemies.waveBannerTimer > 0) {
        this.banner.textContent = `${t('wave')} ${formatNum(enemies.wave)}`;
        this.banner.classList.add('show');
      } else {
        this.banner.classList.remove('show');
      }
    }

    // Reload bar
    if (this.reloadBar) {
      if (weapons.reloading) {
        const p = 1 - Math.max(0, weapons.reloadTimer) / def.reloadTime;
        this.reloadBar.style.display = 'block';
        this.reloadBar.firstElementChild.style.width = `${Math.round(p * 100)}%`;
      } else {
        this.reloadBar.style.display = 'none';
      }
    }

    // Reactive crosshair
    const targetSpread = (weapons.adsBlend > 0.55)
      ? 2
      : (6 + (player.moving ? 8 : 0) + (player.sprinting ? 7 : 0) + weapons.recoilPitch * 120);
    this.crossSpread += (targetSpread - this.crossSpread) * Math.min(1, dt * 15);
    if (this.crosshair) {
      this.crosshair.style.setProperty('--gap', `${this.crossSpread.toFixed(1)}px`);
      this.crosshair.style.opacity = String(Math.max(0.18, 1.0 - weapons.adsBlend * 0.72));
    }

    // Hitmarker, toast, subtitle timers
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0 && this.hitmarker) this.hitmarker.classList.remove('show');
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0 && this.toast) this.toast.classList.remove('show');
    }
    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0 && this.subtitle) this.subtitle.classList.remove('show');
    }

    // Damage vignette + directional hit arc
    if (this.vignette) {
      const lowPulse = player.hp < 30 ? (0.2 + 0.14 * Math.sin(performance.now() * 0.008)) : 0;
      this.vignette.style.opacity = String(Math.min(1, player.hurtFlash * 0.85 + lowPulse));
    }
    if (this.hitArc) {
      this.hitArc.style.opacity = String(player.hitArcAlpha);
      const deg = (-player.lastHitAngle * 180) / Math.PI;
      this.hitArc.style.transform = `translate(-50%, -50%) rotate(${deg}deg)`;
    }

    // Nearby ground weapon swap prompt
    if (this.pickupBtn) {
      if (enemies.nearbyWeaponPickup) {
        this.pickupBtn.style.display = 'flex';
        this.pickupBtn.textContent = `${t('swapPrompt')} ${t(enemies.nearbyWeaponPickup.weaponId)}`;
      } else {
        this.pickupBtn.style.display = 'none';
      }
    }

    this._drawMinimap(player, enemies, world);
  }

  _drawMinimap(player, enemies, world) {
    const ctx = this.mmCtx;
    if (!ctx) return;
    const w = this.minimapCanvas.width;
    const r = w / 2;
    const scale = 2.0; // pixels per metre

    ctx.clearRect(0, 0, w, w);
    ctx.save();
    ctx.beginPath(); ctx.arc(r, r, r - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(14, 19, 25, 0.82)';
    ctx.fillRect(0, 0, w, w);

    ctx.translate(r, r);
    // Rotate map so UP is player facing direction!
    ctx.rotate(player.yaw);

    // Buildings
    ctx.fillStyle = 'rgba(72, 82, 94, 0.85)';
    for (const b of world.minimapBlocks) {
      const bx = (b.minX - player.pos.x) * scale;
      const bz = (b.minZ - player.pos.z) * scale;
      const bw = (b.maxX - b.minX) * scale;
      const bd = (b.maxZ - b.minZ) * scale;
      if (Math.abs(bx) > r * 2 && Math.abs(bz) > r * 2) continue;
      ctx.fillRect(bx, bz, bw, bd);
    }

    // Cars
    ctx.fillStyle = 'rgba(128, 138, 148, 0.65)';
    for (const c of world.minimapCars) {
      const cx = (c.minX - player.pos.x) * scale;
      const cz = (c.minZ - player.pos.z) * scale;
      ctx.fillRect(cx, cz, (c.maxX - c.minX) * scale, (c.maxZ - c.minZ) * scale);
    }

    // Pickups
    for (const p of enemies.pickups) {
      ctx.fillStyle = p.kind === 'med' ? '#3ee082' : (p.kind === 'ammo' ? '#f5b942' : '#5cc0ff');
      ctx.beginPath();
      ctx.arc((p.pos.x - player.pos.x) * scale, (p.pos.z - player.pos.z) * scale, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Zombies
    for (const e of enemies.enemies) {
      ctx.fillStyle = e.typeId === 'brute' ? '#ff9d2e' : (e.typeId === 'runner' ? '#ff4646' : '#e03e3e');
      ctx.beginPath();
      ctx.arc((e.group.position.x - player.pos.x) * scale, (e.group.position.z - player.pos.z) * scale, e.typeId === 'brute' ? 3.8 : 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Player FOV cone & center chevron
    ctx.save();
    ctx.translate(r, r);
    ctx.fillStyle = 'rgba(255, 200, 120, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r * 0.65, -Math.PI / 2 - 0.48, -Math.PI / 2 + 0.48);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8f0dc';
    ctx.beginPath();
    ctx.moveTo(0, -5); ctx.lineTo(4, 4); ctx.lineTo(0, 2); ctx.lineTo(-4, 4);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}
