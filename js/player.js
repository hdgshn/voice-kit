// First-person player controller with sliding capsule collision, kerb step-up,
// gravity/jump/crouch/sprint, surface-aware footsteps, health/damage, and visible torso/legs/boots.
import * as THREE from '../vendor/three.module.min.js';
import { WORLD_CONFIG } from './config.js';

export class Player {
  constructor(scene, camera, world, audio) {
    this.scene = scene;
    this.camera = camera;
    this.world = world;
    this.audio = audio;

    this.pos = new THREE.Vector3(0, 0, 0); // Feet position
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.eyeHeight = WORLD_CONFIG.eyeHeight;
    this.grounded = true;
    this.crouching = false;
    this.sprinting = false;
    this.moving = false;
    this.moveSpeed = 0;
    this.bobPhase = 0;
    this.stepAccum = 0;
    this.surface = 'asphalt';

    this.hp = 100;
    this.maxHp = 100;
    this.dead = false;
    this.hurtFlash = 0;
    this.lastHitAngle = 0;
    this.hitArcAlpha = 0;
    this.camKickPitch = 0;
    this.camKickYaw = 0;

    this.bodyGroup = this._buildVisibleBody();
    this.scene.add(this.bodyGroup);
    this.reset();
  }

  _buildVisibleBody() {
    // Visible torso, legs, and boots when player looks straight down!
    const g = new THREE.Group();
    const matVest = new THREE.MeshStandardMaterial({ color: '#454e3e', roughness: 0.85, metalness: 0.1 });
    const matPants = new THREE.MeshStandardMaterial({ color: '#5c6151', roughness: 0.88 });
    const matBoot = new THREE.MeshStandardMaterial({ color: '#3b3024', roughness: 0.68, metalness: 0.14 });
    const matPouch = new THREE.MeshStandardMaterial({ color: '#2b2d24', roughness: 0.82 });

    // Torso tactical vest shifted back so looking straight down shows vest, thighs, knees, and BOTH combat boots!
    this.torso = new THREE.Group();
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.135, 0.42, 12), matVest);
    chest.scale.set(1.22, 1, 0.66);
    chest.position.set(0, 1.24, 0.22);
    this.torso.add(chest);
    for (let i = -1; i <= 1; i++) {
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.13, 0.045), matPouch);
      pouch.position.set(i * 0.095, 1.13, 0.11);
      this.torso.add(pouch);
    }
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.148, 0.065, 12), matBoot);
    belt.scale.set(1.18, 1, 0.68);
    belt.position.set(0, 0.99, 0.20);
    this.torso.add(belt);
    g.add(this.torso);

    // Articulated left & right legs + boots slightly forward (-Z) so looking down cleanly frames boots!
    this.legs = [];
    for (const sx of [-0.125, 0.125]) {
      const leg = new THREE.Group();
      leg.position.set(sx, 0.94, 0.04);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.064, 0.45, 10), matPants);
      thigh.position.set(0, -0.22, -0.02);
      leg.add(thigh);
      const knee = new THREE.Group();
      knee.position.set(0, -0.44, -0.04);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.050, 0.40, 10), matPants);
      shin.position.set(0, -0.20, -0.03);
      knee.add(shin);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.105, 0.29), matBoot);
      boot.position.set(0, -0.44, -0.14);
      knee.add(boot);
      leg.add(knee);
      leg.userData.knee = knee;
      g.add(leg);
      this.legs.push(leg);
    }
    return g;
  }

  reset() {
    const sp = this.world.getSafePlayerSpawn();
    this.pos.copy(sp);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = -0.02;
    this.eyeHeight = WORLD_CONFIG.eyeHeight;
    this.grounded = true;
    this.crouching = false;
    this.sprinting = false;
    this.hp = this.maxHp;
    this.dead = false;
    this.hurtFlash = 0;
    this.hitArcAlpha = 0;
    this.camKickPitch = 0;
    this.camKickYaw = 0;
    this._syncCamera(0);
  }

  addLook(dYaw, dPitch) {
    this.yaw += dYaw;
    this.pitch = Math.max(-1.46, Math.min(1.42, this.pitch + dPitch));
  }

  applyRecoilKick(pitch, yaw) {
    this.camKickPitch += pitch;
    this.camKickYaw += yaw;
  }

  takeDamage(amount, sourcePos) {
    if (this.dead) return;
    this.hp = Math.max(0, this.hp - amount);
    this.hurtFlash = Math.min(1.0, this.hurtFlash + 0.72);
    if (sourcePos) {
      const dx = sourcePos.x - this.pos.x;
      const dz = sourcePos.z - this.pos.z;
      const worldAngle = Math.atan2(-dx, -dz);
      this.lastHitAngle = worldAngle - this.yaw;
      this.hitArcAlpha = 1.0;
    }
    if (this.hp <= 28 && this.hp > 0) {
      this.audio.speakEgyptian('lowHp', false);
    }
    if (this.hp <= 0) {
      this.dead = true;
    }
  }

  heal(amount) {
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  getForward(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)).normalize();
  }

  update(dt, input, isAds) {
    if (this.dead) {
      this.eyeHeight += (0.35 - this.eyeHeight) * Math.min(1, dt * 4);
      this.pitch += (-0.35 - this.pitch) * Math.min(1, dt * 2.5);
      this._syncCamera(dt);
      return;
    }

    this.crouching = Boolean(input.crouch);
    const targetEye = this.crouching ? WORLD_CONFIG.crouchEye : WORLD_CONFIG.eyeHeight;
    this.eyeHeight += (targetEye - this.eyeHeight) * Math.min(1, dt * 11);

    // Move vector relative to player yaw: forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw)
    let mx = input.moveX || 0;
    let my = input.moveY || 0; // +1 forward, -1 backward
    const mag = Math.hypot(mx, my);
    if (mag > 1) { mx /= mag; my /= mag; }

    this.sprinting = !isAds && !this.crouching && (my > 0.72) && (input.sprint || mag > 0.92);
    const maxSpeed = this.crouching ? 2.25 : (isAds ? 2.55 : (this.sprinting ? 6.2 : 4.25));

    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const desiredX = (fx * my + rx * mx) * maxSpeed;
    const desiredZ = (fz * my + rz * mx) * maxSpeed;

    // Crisp acceleration & deceleration (zero skating!)
    const accel = this.grounded ? 14.0 : 5.0;
    this.vel.x += (desiredX - this.vel.x) * Math.min(1, dt * accel);
    this.vel.z += (desiredZ - this.vel.z) * Math.min(1, dt * accel);

    // Jump & gravity
    if (input.jump && this.grounded && !this.crouching) {
      this.vel.y = 7.4;
      this.grounded = false;
    }
    this.vel.y -= 21.0 * dt;

    // Horizontal motion + sliding collision
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.world.resolveCircle(this.pos, WORLD_CONFIG.playerRadius, this.pos.y);

    // Ground & kerb step-up
    const gInfo = this.world.getGroundInfo(this.pos.x, this.pos.z);
    this.surface = gInfo.surface;
    const nextY = this.pos.y + this.vel.y * dt;
    if (nextY <= gInfo.y) {
      this.pos.y = gInfo.y;
      this.vel.y = 0;
      this.grounded = true;
    } else if (this.grounded && gInfo.y - this.pos.y > 0 && gInfo.y - this.pos.y <= WORLD_CONFIG.stepHeight) {
      this.pos.y = gInfo.y;
      this.vel.y = 0;
    } else {
      this.pos.y = nextY;
      if (this.pos.y > gInfo.y + 0.04) this.grounded = false;
    }

    // Head bob + surface-aware footsteps
    this.moveSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.moving = this.grounded && this.moveSpeed > 0.35;
    if (this.moving) {
      const freq = this.sprinting ? 11.2 : (this.crouching ? 5.8 : 8.2);
      this.bobPhase += dt * freq;
      this.stepAccum += this.moveSpeed * dt;
      const stride = this.sprinting ? 2.25 : 1.75;
      if (this.stepAccum >= stride) {
        this.stepAccum = 0;
        const idx = Math.random() < 0.5 ? 0 : 1;
        this.audio.play(`step_${this.surface}_${idx}`, { gain: this.crouching ? 0.14 : (this.sprinting ? 0.42 : 0.28), jitter: 0.14 });
      }
    }

    // Damage vignette & recoil recovery
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.1);
    this.hitArcAlpha = Math.max(0, this.hitArcAlpha - dt * 1.4);
    this.camKickPitch *= Math.exp(-dt * 12);
    this.camKickYaw *= Math.exp(-dt * 12);

    this._syncCamera(dt);
    this._updateBody();
  }

  _syncCamera(dt) {
    void dt;
    const bobY = this.moving ? Math.abs(Math.sin(this.bobPhase)) * (this.sprinting ? 0.055 : 0.032) : 0;
    this.camera.position.set(this.pos.x, this.pos.y + this.eyeHeight + bobY, this.pos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw + this.camKickYaw;
    this.camera.rotation.x = Math.max(-1.48, Math.min(1.45, this.pitch + this.camKickPitch));
    this.camera.rotation.z = 0;
  }

  _updateBody() {
    this.bodyGroup.visible = !this.dead;
    this.bodyGroup.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.bodyGroup.rotation.y = this.yaw;
    this.torso.position.y = this.crouching ? -0.34 : 0;
    const swing = this.moving ? Math.sin(this.bobPhase) * (this.sprinting ? 0.55 : 0.34) : 0;
    this.legs[0].rotation.x = swing;
    this.legs[1].rotation.x = -swing;
    this.legs[0].userData.knee.rotation.x = this.crouching ? -0.95 : Math.max(0, -swing * 0.65);
    this.legs[1].userData.knee.rotation.x = this.crouching ? -0.95 : Math.max(0, swing * 0.65);
    this.legs[0].position.y = this.crouching ? 0.66 : 0.92;
    this.legs[1].position.y = this.crouching ? 0.66 : 0.92;
  }
}
