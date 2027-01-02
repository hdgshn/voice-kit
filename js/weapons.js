// Weapons manager: real GLB AKM, Pump Shotgun, Pistol, Frag Grenade.
// Two-handed articulated forearms + gloved hands + wrapped fingers gripping stock/handguard.
// Aspect-ratio adaptive offset for 390x844 phones + depth-cleared foreground scene (ZERO wall clipping!).
// Timed reloads (mag out -> mag in -> charging handle), pump cycling, ADS iron-sight alignment,
// recoil/climb/recovery, muzzle flash light (1 frame), spinning brass shells, pooled particles, frag grenades!
import * as THREE from '../vendor/three.module.min.js';
import { WEAPONS } from './config.js';

function makeMuzzleFlashTex() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(255, 255, 240, 1.0)');
  g.addColorStop(0.25, 'rgba(255, 200, 96, 0.95)');
  g.addColorStop(0.65, 'rgba(255, 110, 28, 0.45)');
  g.addColorStop(1.0, 'rgba(255, 80, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  // Star rays
  ctx.fillStyle = 'rgba(255, 232, 160, 0.9)';
  for (let i = 0; i < 6; i++) {
    ctx.save(); ctx.translate(64, 64); ctx.rotate(i * Math.PI / 3);
    ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(0, -60); ctx.lineTo(4, 0); ctx.lineTo(0, 60); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  return new THREE.CanvasTexture(c);
}

export class WeaponSystem {
  constructor(worldScene, worldCamera, models, audio, quality) {
    this.worldScene = worldScene;
    this.worldCamera = worldCamera;
    this.models = models;
    this.audio = audio;
    this.quality = quality;

    // Dedicated depth-cleared foreground scene so arms & weapon NEVER clip walls!
    this.viewScene = new THREE.Scene();
    this.viewCamera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.02, 10);
    const vHemi = new THREE.HemisphereLight('#a8c0dd', '#544a40', 1.35);
    this.viewScene.add(vHemi);
    const vKey = new THREE.DirectionalLight('#ffdec0', 1.85);
    vKey.position.set(-1.5, 2.2, 1.2);
    this.viewScene.add(vKey);
    const vRim = new THREE.DirectionalLight('#7ea2cb', 0.85);
    vRim.position.set(1.8, 0.8, -1.5);
    this.viewScene.add(vRim);

    this.root = new THREE.Group();
    this.viewScene.add(this.root);

    this.weaponGroups = {};
    this.armsGroup = new THREE.Group();
    this.root.add(this.armsGroup);
    this._buildViewArms();

    // State per weapon
    this.order = ['akm', 'shotgun', 'pistol'];
    this.activeId = 'akm';
    this.ammo = {};
    this.grenades = 3;
    for (const id of this.order) {
      const def = WEAPONS[id];
      this.ammo[id] = { mag: def.magSize, reserve: def.reserveStart };
      const g = this._mountWeapon(def);
      g.visible = id === this.activeId;
      this.weaponGroups[id] = g;
    }

    // Muzzle flash sprite + 1-frame bright street flash light in world space
    const flashMat = new THREE.SpriteMaterial({ map: makeMuzzleFlashTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.flashSprite = new THREE.Sprite(flashMat);
    this.flashSprite.visible = false;
    this.root.add(this.flashSprite);
    this.flashLight = new THREE.PointLight('#ffbe66', 0, 20, 1.5);
    this.worldScene.add(this.flashLight);
    this.flashTimer = 0;

    // Animation timers
    this.adsBlend = 0;
    this.recoilZ = 0;
    this.recoilPitch = 0;
    this.sustainedClimb = 0;
    this.fireCooldown = 0;
    this.pumpTimer = 0;
    this.pumpSoundPlayed = false;
    this.reloadTimer = 0;
    this.reloading = false;
    this.reloadPhase = 0;
    this.switchTimer = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.idlePhase = 0;
    this.triggerWasDown = false;
    this.aspect = window.innerWidth / window.innerHeight;

    // Pooled shells, tracer particles, and thrown grenades
    this.shells = [];
    this.particles = [];
    this.activeGrenades = [];
    this._initPools();
  }

  _mountWeapon(def) {
    const src = this.models[def.id];
    const wrapper = new THREE.Group();
    if (src) {
      const clone = src.scene.clone(true);
      clone.traverse((c) => {
        if (c.isMesh && c.material) {
          c.material = c.material.clone();
          c.castShadow = false;
        }
      });
      wrapper.add(clone);
      wrapper.userData.mag = clone.getObjectByName('Magazine');
      wrapper.userData.bolt = clone.getObjectByName('Bolt');
      wrapper.userData.pump = clone.getObjectByName('Pump');
      wrapper.userData.slide = clone.getObjectByName('Slide');
      wrapper.userData.muzzle = clone.getObjectByName('Muzzle');
      if (wrapper.userData.mag) wrapper.userData.magRest = wrapper.userData.mag.position.clone();
      if (wrapper.userData.bolt) wrapper.userData.boltRest = wrapper.userData.bolt.position.clone();
      if (wrapper.userData.pump) wrapper.userData.pumpRest = wrapper.userData.pump.position.clone();
      if (wrapper.userData.slide) wrapper.userData.slideRest = wrapper.userData.slide.position.clone();
    }
    this.root.add(wrapper);
    return wrapper;
  }

  _buildViewArms() {
    const matSleeve = new THREE.MeshStandardMaterial({ color: '#3b4436', roughness: 0.88, metalness: 0.04 });
    const matGlove = new THREE.MeshStandardMaterial({ color: '#21201f', roughness: 0.72, metalness: 0.14 });
    const matSkin = new THREE.MeshStandardMaterial({ color: '#b88d70', roughness: 0.75 });

    const makeHand = (isRight) => {
      const hand = new THREE.Group();
      // Palm
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.044, 0.072), matGlove);
      hand.add(palm);
      // 4 wrapped fingers curled around grip/handguard
      for (let f = 0; f < 4; f++) {
        const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0075, 0.042, 7), matGlove);
        finger.position.set(isRight ? -0.026 : 0.026, 0.006, -0.022 + f * 0.0155);
        finger.rotation.z = isRight ? 1.15 : -1.15;
        hand.add(finger);
      }
      // Thumb
      const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.008, 0.036, 7), matGlove);
      thumb.position.set(isRight ? 0.022 : -0.022, 0.024, -0.012);
      thumb.rotation.set(0.7, 0, isRight ? -0.6 : 0.6);
      hand.add(thumb);
      // Exposed wrist cuff
      const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.030, 0.042, 10), matSkin);
      wrist.rotation.x = Math.PI / 2;
      wrist.position.set(0, -0.004, 0.052);
      hand.add(wrist);
      // Tactical forearm sleeve extending off bottom-left / bottom-right (NEVER crossing screen center!)
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.052, 0.34, 10), matSleeve);
      arm.rotation.x = Math.PI / 2 - 0.14;
      arm.rotation.z = isRight ? -0.34 : 0.34;
      arm.position.set(isRight ? 0.072 : -0.072, -0.042, 0.21);
      hand.add(arm);
      return hand;
    };

    this.rightHand = makeHand(true);
    this.leftHand = makeHand(false);
    this.armsGroup.add(this.rightHand, this.leftHand);
  }

  _initPools() {
    this.shellGeoRifle = new THREE.CylinderGeometry(0.006, 0.006, 0.036, 6);
    this.shellGeoShot = new THREE.CylinderGeometry(0.010, 0.010, 0.052, 7);
    this.shellMatBrass = new THREE.MeshStandardMaterial({ color: '#cfa648', metalness: 0.9, roughness: 0.25 });
    this.shellMatRed = new THREE.MeshStandardMaterial({ color: '#a8221d', metalness: 0.2, roughness: 0.45 });

    this.partGeo = new THREE.SphereGeometry(0.04, 5, 4);
    this.grenadeThrowGeo = this.models.grenade ? null : new THREE.SphereGeometry(0.06, 8, 8);
  }

  reset() {
    for (const id of this.order) {
      const def = WEAPONS[id];
      this.ammo[id] = { mag: def.magSize, reserve: def.reserveStart };
    }
    this.grenades = 3;
    this.switchWeapon('akm', true);
    this.reloading = false;
    this.reloadTimer = 0;
    this.pumpTimer = 0;
    this.sustainedClimb = 0;
    for (const s of this.shells) this.worldScene.remove(s.mesh);
    this.shells.length = 0;
    for (const p of this.particles) this.worldScene.remove(p.mesh);
    this.particles.length = 0;
    for (const gr of this.activeGrenades) this.worldScene.remove(gr.mesh);
    this.activeGrenades.length = 0;
  }

  resize(w, h) {
    this.aspect = w / h;
    this.viewCamera.aspect = this.aspect;
    this.viewCamera.updateProjectionMatrix();
  }

  getActiveDef() { return WEAPONS[this.activeId]; }
  getActiveAmmo() { return this.ammo[this.activeId]; }

  switchWeapon(id, instant = false) {
    if (!WEAPONS[id]) return;
    if (id === this.activeId && !instant) return;
    this.activeId = id;
    this.reloading = false;
    this.reloadTimer = 0;
    this.pumpTimer = 0;
    this.switchTimer = instant ? 0 : 0.28;
    for (const k of this.order) this.weaponGroups[k].visible = k === id;
    this.audio.play('reload_in', { gain: 0.35, pitch: 1.15 });
  }

  cycleWeapon() {
    const idx = this.order.indexOf(this.activeId);
    this.switchWeapon(this.order[(idx + 1) % this.order.length]);
  }

  addAmmo(mult = 1) {
    for (const id of this.order) {
      const def = WEAPONS[id];
      const st = this.ammo[id];
      st.reserve = Math.min(def.reserveMax, st.reserve + Math.round(def.magSize * 1.5 * mult));
    }
    this.grenades = Math.min(5, this.grenades + 1);
  }

  startReload() {
    const def = this.getActiveDef();
    const st = this.getActiveAmmo();
    if (this.reloading || st.mag >= def.magSize || st.reserve <= 0) return;
    this.reloading = true;
    this.reloadTimer = def.reloadTime;
    this.reloadPhase = 0;
    this.audio.play('reload_out', { gain: 0.65 });
    if (Math.random() < 0.35) this.audio.speakEgyptian('reload', false);
  }

  throwGrenade(player, onExplode) {
    if (this.grenades <= 0) return false;
    this.grenades--;
    const dir = player.getForward();
    const mesh = this.models.grenade
      ? this.models.grenade.scene.clone(true)
      : new THREE.Mesh(this.grenadeThrowGeo, new THREE.MeshStandardMaterial({ color: '#465236' }));
    mesh.scale.setScalar(1.3);
    mesh.position.copy(this.worldCamera.position).addScaledVector(dir, 0.55);
    this.worldScene.add(mesh);
    const vel = dir.multiplyScalar(15.5);
    vel.y += 4.6;
    this.activeGrenades.push({ mesh, vel, fuse: 2.1, onExplode });
    this.audio.play('reload_bolt', { gain: 0.35, pitch: 1.4 });
    this.audio.speakEgyptian('grenade', false);
    return true;
  }

  spawnParticles(pos, normal, color, count = 7, speed = 4.2) {
    const cap = this.quality.maxParticles;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= cap) {
        const old = this.particles.shift();
        this.worldScene.remove(old.mesh);
      }
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 });
      const m = new THREE.Mesh(this.partGeo, mat);
      m.position.copy(pos);
      m.scale.setScalar(0.4 + Math.random() * 0.9);
      this.worldScene.add(m);
      const vel = new THREE.Vector3(
        normal.x * 2 + (Math.random() - 0.5) * 2.2,
        normal.y * 2 + Math.random() * 2.0,
        normal.z * 2 + (Math.random() - 0.5) * 2.2,
      ).normalize().multiplyScalar(speed * (0.45 + Math.random() * 0.7));
      this.particles.push({ mesh: m, vel, life: 0.32 + Math.random() * 0.25, maxLife: 0.55 });
    }
  }

  _ejectShell(def, player) {
    if (this.shells.length >= this.quality.maxShells) {
      const old = this.shells.shift();
      this.worldScene.remove(old.mesh);
    }
    const isShot = def.shellType === 'shotgun';
    const mesh = new THREE.Mesh(isShot ? this.shellGeoShot : this.shellGeoRifle, isShot ? this.shellMatRed : this.shellMatBrass);
    const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
    const fwd = player.getForward();
    mesh.position.copy(this.worldCamera.position).addScaledVector(fwd, 0.35).addScaledVector(right, 0.14).add(new THREE.Vector3(0, -0.06, 0));
    this.worldScene.add(mesh);
    const vel = right.multiplyScalar(1.8 + Math.random() * 1.1).add(new THREE.Vector3(0, 1.5 + Math.random() * 0.7, 0));
    this.shells.push({ mesh, vel, rotVel: new THREE.Vector3(Math.random() * 14, Math.random() * 14, Math.random() * 14), life: 2.2, bounced: false });
  }

  update(dt, player, input, onFireRay, onMuzzleShot) {
    const def = this.getActiveDef();
    const st = this.getActiveAmmo();
    const wGrp = this.weaponGroups[this.activeId];
    this.idlePhase += dt;

    // Timers
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.switchTimer > 0) this.switchTimer -= dt;
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flashSprite.visible = false;
        this.flashLight.intensity = 0;
      }
    }

    // Pump shotgun cycling between shots
    if (this.pumpTimer > 0) {
      this.pumpTimer -= dt;
      if (!this.pumpSoundPlayed && this.pumpTimer < 0.44 && def.pumpSound) {
        this.pumpSoundPlayed = true;
        this.audio.play(def.pumpSound, { gain: 0.72 });
      }
    }

    // Reload choreography (mag out -> mag in -> charging handle!)
    if (this.reloading) {
      this.reloadTimer -= dt;
      const p = 1.0 - Math.max(0, this.reloadTimer) / def.reloadTime;
      if (p > 0.56 && this.reloadPhase < 1) {
        this.reloadPhase = 1;
        this.audio.play('reload_in', { gain: 0.75 });
      }
      if (p > 0.80 && this.reloadPhase < 2) {
        this.reloadPhase = 2;
        this.audio.play('reload_bolt', { gain: 0.80 });
      }
      if (this.reloadTimer <= 0) {
        const take = Math.min(def.magSize - st.mag, st.reserve);
        st.mag += take;
        st.reserve -= take;
        this.reloading = false;
        this.reloadTimer = 0;
      }
    } else if (input.reload) {
      this.startReload();
    }

    // Firing logic (supports semi & full auto cleanly)
    const firePressed = Boolean(input.fire);
    const wantsFire = def.auto ? firePressed : (firePressed && !this.triggerWasDown);
    this.triggerWasDown = firePressed;
    if (wantsFire && !this.reloading && this.switchTimer <= 0 && this.fireCooldown <= 0 && !player.dead) {
      if (st.mag > 0) {
        st.mag--;
        this.fireCooldown = 60 / def.rpm;
        this.recoilZ = Math.min(0.085, this.recoilZ + (def.id === 'shotgun' ? 0.08 : 0.042));
        this.recoilPitch = Math.min(0.18, this.recoilPitch + def.recoilPitch * 2.2);
        this.sustainedClimb = Math.min(0.09, this.sustainedClimb + def.climbRate);

        const rYaw = (Math.random() - 0.5) * def.recoilYaw * 2;
        player.applyRecoilKick(def.recoilPitch + this.sustainedClimb * 0.15, rYaw);

        const snd = def.sounds[(Math.random() * def.sounds.length) | 0];
        this.audio.play(snd, { gain: 0.92, jitter: 0.06 });
        if (def.pumpSound) {
          this.pumpTimer = 0.56;
          this.pumpSoundPlayed = false;
        }

        // Muzzle flash sprite + 1-frame bright street flash light!
        this.flashSprite.position.set(def.muzzleOffset[0], def.muzzleOffset[1], def.muzzleOffset[2] - 0.04);
        this.flashSprite.scale.setScalar(def.id === 'shotgun' ? 0.42 : (def.id === 'pistol' ? 0.22 : 0.30));
        this.flashSprite.material.rotation = Math.random() * Math.PI * 2;
        this.flashSprite.visible = true;
        const fwd = player.getForward();
        this.flashLight.position.copy(this.worldCamera.position).addScaledVector(fwd, 0.9);
        this.flashLight.intensity = def.id === 'shotgun' ? 14 : 9.5;
        this.flashTimer = 0.045;

        this._ejectShell(def, player);

        const spread = (this.adsBlend > 0.6 ? def.spreadAds : def.spreadHip) * (player.moving ? 1.35 : 1.0);
        for (let i = 0; i < def.pellets; i++) {
          onFireRay(def, spread);
        }
        if (onMuzzleShot) onMuzzleShot(def.id);
        if (st.mag === 0 && st.reserve > 0) this.startReload();
      } else if (st.reserve > 0) {
        this.startReload();
      }
    } else if (!firePressed) {
      this.sustainedClimb *= Math.exp(-dt * 7);
    }

    // Smooth ADS + FOV narrowing
    const targetAds = (input.ads && !this.reloading && this.switchTimer <= 0 && !player.dead) ? 1 : 0;
    this.adsBlend += (targetAds - this.adsBlend) * Math.min(1, dt * 13);
    const targetFov = 68 + (def.adsFov - 68) * this.adsBlend;
    this.worldCamera.fov += (targetFov - this.worldCamera.fov) * Math.min(1, dt * 12);
    this.worldCamera.updateProjectionMatrix();
    const portraitFactor = Math.max(0, Math.min(1, (1.0 - this.aspect) / 0.55));
    const baseViewFov = 64 + portraitFactor * 16;
    this.viewCamera.fov = baseViewFov + (42 - baseViewFov) * this.adsBlend;
    this.viewCamera.updateProjectionMatrix();

    // Aspect-ratio adaptive hip offset so weapon + BOTH hands stay 100% INSIDE a narrow 390x844 phone screen!
    const hipX = def.hipPos[0] - 0.055 - portraitFactor * 0.085;
    const hipY = def.hipPos[1] + 0.015 + portraitFactor * 0.025;
    const hipZ = def.hipPos[2] - 0.14 - portraitFactor * 0.16;

    const px = hipX + (def.adsPos[0] - hipX) * this.adsBlend;
    const py = hipY + 0.022 * (1 - this.adsBlend) + (def.adsPos[1] - hipY) * this.adsBlend;
    const pz = hipZ + (def.adsPos[2] - hipZ) * this.adsBlend;

    // Idle sway, walk bob, sprint tilt, turn sway
    const bobAmt = (player.moving ? (player.sprinting ? 0.022 : 0.011) : 0.003) * (1 - this.adsBlend * 0.85);
    const bx = Math.sin(player.bobPhase * 0.5) * bobAmt + Math.sin(this.idlePhase * 1.6) * 0.002 * (1 - this.adsBlend);
    const by = Math.abs(Math.cos(player.bobPhase * 0.5)) * bobAmt + Math.cos(this.idlePhase * 2.1) * 0.002 * (1 - this.adsBlend);
    this.swayX += ((input.lookDeltaX || 0) * -0.0012 - this.swayX) * Math.min(1, dt * 10);
    this.swayY += ((input.lookDeltaY || 0) * -0.0012 - this.swayY) * Math.min(1, dt * 10);
    this.recoilZ *= Math.exp(-dt * 14);
    this.recoilPitch *= Math.exp(-dt * 13);

    const sprintTilt = (player.sprinting && !this.reloading && this.adsBlend < 0.2) ? 1 : 0;
    const switchDrop = this.switchTimer > 0 ? Math.sin((this.switchTimer / 0.28) * Math.PI) * 0.16 : 0;
    let reloadDrop = 0, reloadRoll = 0, reloadPitch = 0;
    if (this.reloading) {
      const p = 1.0 - Math.max(0, this.reloadTimer) / def.reloadTime;
      const env = Math.sin(Math.min(1, p * 1.1) * Math.PI);
      reloadDrop = env * 0.085;
      reloadRoll = env * 0.36;
      reloadPitch = env * 0.24;
    }

    this.root.position.set(px + bx + this.swayX, py - by + this.swayY - switchDrop - reloadDrop, pz + this.recoilZ);
    this.root.rotation.set(
      this.recoilPitch + reloadPitch - sprintTilt * 0.12,
      sprintTilt * 0.42 + (1 - this.adsBlend) * 0.09,
      reloadRoll - sprintTilt * 0.22,
    );

    // Animate moving weapon sub-nodes (Mag out/in, Bolt/Slide blowback, Shotgun Pump rack)
    if (wGrp.userData.mag && wGrp.userData.magRest) {
      const rest = wGrp.userData.magRest;
      if (this.reloading) {
        const p = 1.0 - Math.max(0, this.reloadTimer) / def.reloadTime;
        const drop = p < 0.56 ? Math.min(1, p / 0.3) : Math.max(0, 1 - (p - 0.56) / 0.16);
        wGrp.userData.mag.position.set(rest.x, rest.y - drop * 0.22, rest.z + drop * 0.06);
      } else {
        wGrp.userData.mag.position.copy(rest);
      }
    }
    if (wGrp.userData.bolt && wGrp.userData.boltRest) {
      const rest = wGrp.userData.boltRest;
      let back = this.recoilZ * 1.25;
      if (this.reloading) {
        const p = 1.0 - Math.max(0, this.reloadTimer) / def.reloadTime;
        if (p > 0.78 && p < 0.96) back = Math.sin(((p - 0.78) / 0.18) * Math.PI) * 0.085;
      }
      wGrp.userData.bolt.position.set(rest.x, rest.y, rest.z + back);
    }
    if (wGrp.userData.slide && wGrp.userData.slideRest) {
      const rest = wGrp.userData.slideRest;
      wGrp.userData.slide.position.set(rest.x, rest.y, rest.z + this.recoilZ * 0.75);
    }
    let pumpBack = 0;
    if (wGrp.userData.pump && wGrp.userData.pumpRest) {
      const rest = wGrp.userData.pumpRest;
      if (this.pumpTimer > 0 && this.pumpTimer < 0.45) {
        pumpBack = Math.sin(((0.45 - this.pumpTimer) / 0.45) * Math.PI) * 0.105;
      }
      wGrp.userData.pump.position.set(rest.x, rest.y, rest.z + pumpBack);
    }

    // Position BOTH hands onto real pistol grip & handguard/pump; drop slightly out of sight when ADS!
    this.rightHand.position.set(def.gripRight[0] + 0.012, def.gripRight[1] - this.adsBlend * 0.032, def.gripRight[2] + 0.02);
    this.leftHand.position.set(def.gripLeft[0] - 0.014, def.gripLeft[1] - this.adsBlend * 0.038 - (this.reloading ? 0.08 : 0), def.gripLeft[2] + pumpBack);
    this.armsGroup.visible = !player.dead;
    const armShrink = 1.0 - this.adsBlend * 0.24;
    this.armsGroup.scale.set(armShrink, armShrink, 1);

    this._updateShellsAndParticles(dt);
    this._updateGrenades(dt);
  }

  _updateShellsAndParticles(dt) {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      if (s.life <= 0) { this.worldScene.remove(s.mesh); this.shells.splice(i, 1); continue; }
      s.vel.y -= 18 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.rotVel.x * dt;
      s.mesh.rotation.y += s.rotVel.y * dt;
      if (s.mesh.position.y < 0.02) {
        s.mesh.position.y = 0.02;
        s.vel.y *= -0.35;
        s.vel.x *= 0.65;
        s.vel.z *= 0.65;
        if (!s.bounced) {
          s.bounced = true;
          this.audio.play('shell_clink', { gain: 0.2, jitter: 0.2 });
        }
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.worldScene.remove(p.mesh); p.mesh.material.dispose(); this.particles.splice(i, 1); continue; }
      p.vel.y -= 9.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.material.opacity = Math.max(0, p.life / p.maxLife);
    }
  }

  _updateGrenades(dt) {
    for (let i = this.activeGrenades.length - 1; i >= 0; i--) {
      const g = this.activeGrenades[i];
      g.fuse -= dt;
      g.vel.y -= 19.5 * dt;
      g.mesh.position.addScaledVector(g.vel, dt);
      g.mesh.rotation.x += 6.5 * dt;
      g.mesh.rotation.z += 4.2 * dt;
      if (g.mesh.position.y < 0.08) {
        g.mesh.position.y = 0.08;
        g.vel.y *= -0.45;
        g.vel.x *= 0.68;
        g.vel.z *= 0.68;
      }
      if (g.fuse <= 0) {
        const pos = g.mesh.position.clone();
        this.worldScene.remove(g.mesh);
        this.activeGrenades.splice(i, 1);
        this.audio.play('explosion', { gain: 1.0 });
        this.spawnParticles(pos, new THREE.Vector3(0, 1, 0), '#ff9c38', 22, 10.5);
        this.spawnParticles(pos, new THREE.Vector3(0, 1, 0), '#4a4642', 14, 6.2);
        this.flashLight.position.copy(pos).add(new THREE.Vector3(0, 1.5, 0));
        this.flashLight.intensity = 28;
        this.flashTimer = 0.16;
        if (g.onExplode) g.onExplode(pos);
      }
    }
  }

  renderForeground(renderer) {
    renderer.clearDepth();
    renderer.render(this.viewScene, this.viewCamera);
  }
}
