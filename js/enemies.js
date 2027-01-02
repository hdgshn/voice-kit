// Rigged zombie AI, escalating wave manager, raycast head/body hitboxes,
// BFS corner pathfinding, windup->hit->cooldown attacks, 3D death topple, and ground pickups.
import * as THREE from '../vendor/three.module.min.js';
import * as SkeletonUtils from '../vendor/utils/SkeletonUtils.js';
import { ZOMBIE_TYPES, WEAPONS } from './config.js';

export class EnemyManager {
  constructor(scene, world, models, audio, quality) {
    this.scene = scene;
    this.world = world;
    this.models = models;
    this.audio = audio;
    this.quality = quality;

    this.enemies = [];
    this.corpses = [];
    this.pickups = [];
    this.wave = 1;
    this.waveSpawnRemaining = 0;
    this.waveBannerTimer = 0;
    this.spawnTimer = 0;
    this.interWaveTimer = 0;
    this.kills = 0;
    this.headshots = 0;
    this.bestWave = Number(localStorage.getItem('nf_best_wave') || 1);
    this.onWaveChange = null;
    this.onKill = null;
    this.onPickup = null;
    this.nearbyWeaponPickup = null;
  }

  reset() {
    for (const e of this.enemies) this.scene.remove(e.group);
    for (const c of this.corpses) this.scene.remove(c.group);
    for (const p of this.pickups) this.scene.remove(p.mesh);
    this.enemies.length = 0;
    this.corpses.length = 0;
    this.pickups.length = 0;
    this.wave = 1;
    this.kills = 0;
    this.headshots = 0;
    this.nearbyWeaponPickup = null;
    this._startWave(1);
    this._seedPickups();
  }

  _startWave(n) {
    this.wave = n;
    if (n > this.bestWave) {
      this.bestWave = n;
      localStorage.setItem('nf_best_wave', String(n));
    }
    this.waveSpawnRemaining = 6 + n * 3;
    this.waveBannerTimer = 2.6;
    this.spawnTimer = 0.6;
    this.audio.speakEgyptian('waveStart', false);
    if (this.onWaveChange) this.onWaveChange(n);
  }

  _seedPickups() {
    const spots = this.world.pickupSpots;
    if (!spots.length) return;
    // Place ammo crates, medkits, and at least 1 swappable weapon on the ground
    const shuffled = [...spots].sort(() => Math.random() - 0.5);
    const add = (spot, kind, weaponId = null) => {
      let mesh;
      if (kind === 'weapon') {
        const src = this.models[weaponId];
        mesh = src ? src.scene.clone(true) : new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.8), new THREE.MeshStandardMaterial({ color: '#886644' }));
        mesh.scale.setScalar(1.35);
      } else {
        const src = this.models[kind === 'med' ? 'medkit' : 'ammo_crate'];
        mesh = src ? src.scene.clone(true) : new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: kind === 'med' ? '#cc3333' : '#556644' }));
      }
      // Subtle glow ring so pickups are readable in dusk haze
      const ringColor = kind === 'med' ? '#3ee082' : (kind === 'ammo' ? '#f5b942' : '#5cc0ff');
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.32, 0.44, 18),
        new THREE.MeshBasicMaterial({ color: ringColor, side: THREE.DoubleSide, transparent: true, opacity: 0.65 }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      const g = new THREE.Group();
      mesh.position.y = kind === 'weapon' ? 0.42 : 0.14;
      g.add(mesh, ring);
      g.position.set(spot.x, 0, spot.z);
      this.scene.add(g);
      this.pickups.push({ mesh: g, inner: mesh, kind, weaponId, pos: g.position, life: 999 });
    };
    const maxS = Math.min(shuffled.length, 6);
    for (let i = 0; i < maxS; i++) {
      if (i === 0) add(shuffled[i], 'weapon', 'shotgun');
      else if (i === 1) add(shuffled[i], 'weapon', 'akm');
      else if (i % 2 === 0) add(shuffled[i], 'ammo');
      else add(shuffled[i], 'med');
    }
  }

  _pickTypeForWave() {
    const r = Math.random();
    if (this.wave === 1) return r < 0.8 ? 'walker' : 'runner';
    if (this.wave === 2) return r < 0.58 ? 'walker' : (r < 0.90 ? 'runner' : 'brute');
    return r < 0.44 ? 'walker' : (r < 0.80 ? 'runner' : 'brute');
  }

  _spawnZombie(playerPos) {
    const typeId = this._pickTypeForWave();
    const spec = ZOMBIE_TYPES[typeId];
    const gltf = this.models[typeId];
    if (!gltf) return;

    // Pick a spawn point out of sight or at safe distance behind corners
    const pts = this.world.spawnPoints.filter((sp) => {
      const d = sp.distanceTo(playerPos);
      return d > 18 && d < 92;
    });
    const outOfSight = pts.filter((sp) => this.world.hasObstacleBetween(sp.x, sp.z, playerPos.x, playerPos.z));
    const pool = outOfSight.length ? outOfSight : (pts.length ? pts : this.world.spawnPoints);
    const sp = pool[(Math.random() * pool.length) | 0];
    const sx = sp.x + (Math.random() - 0.5) * 3.5;
    const sz = sp.z + (Math.random() - 0.5) * 3.5;

    const clone = SkeletonUtils.clone(gltf.scene);
    clone.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = this.quality.shadows;
        c.receiveShadow = true;
        c.frustumCulled = false;
      }
    });
    const group = new THREE.Group();
    group.add(clone);
    group.position.set(sx, 0, sz);
    this.scene.add(group);

    // Real GLTF AnimationMixer driving Idle / Walk / Run / Attack / Death
    const mixer = new THREE.AnimationMixer(clone);
    const actions = {};
    for (const clip of gltf.animations || []) {
      actions[clip.name] = mixer.clipAction(clip);
    }
    const moveAnim = typeId === 'runner' && actions.Run ? 'Run' : 'Walk';
    if (actions[moveAnim]) actions[moveAnim].play();

    // Scale HP & speed gently per wave
    const waveScale = 1 + (this.wave - 1) * 0.14;
    this.enemies.push({
      id: Math.random().toString(36).slice(2, 9),
      typeId,
      spec,
      group,
      modelRoot: clone,
      mixer,
      actions,
      currentAnim: moveAnim,
      hp: Math.round(spec.hp * waveScale),
      maxHp: Math.round(spec.hp * waveScale),
      speed: spec.speed * (1 + Math.min(0.45, (this.wave - 1) * 0.05)),
      state: 'chase', // chase | windup | recover
      attackTimer: 0,
      cooldown: 0,
      hitDealt: false,
      flinchTimer: 0,
      navTimer: 0,
      navDir: { x: 0, z: 1 },
      growlTimer: 1.5 + Math.random() * 4.5,
      dead: false,
    });
  }

  _setAnim(e, name, once = false, fade = 0.16) {
    if (e.currentAnim === name || !e.actions[name]) return;
    const prev = e.actions[e.currentAnim];
    const next = e.actions[name];
    next.reset();
    if (once) {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
    } else {
      next.setLoop(THREE.LoopRepeat, Infinity);
    }
    next.play();
    if (prev) next.crossFadeFrom(prev, fade, false);
    e.currentAnim = name;
  }

  raycastShoot(origin, dir, maxDist) {
    // Analytic fast ray-vs-head-sphere & ray-vs-body-cylinder hit registration!
    let best = null;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const ex = e.group.position.x;
      const ey = e.group.position.y;
      const ez = e.group.position.z;

      // 1) Head hitbox sphere
      const hx = ex, hy = ey + e.spec.headY, hz = ez;
      const ocx = origin.x - hx, ocy = origin.y - hy, ocz = origin.z - hz;
      const b = ocx * dir.x + ocy * dir.y + ocz * dir.z;
      const c = ocx * ocx + ocy * ocy + ocz * ocz - e.spec.headR * e.spec.headR;
      const disc = b * b - c;
      if (disc >= 0) {
        const t = -b - Math.sqrt(disc);
        if (t > 0.1 && t < maxDist && (!best || t < best.dist)) {
          best = { enemy: e, dist: t, headshot: true, point: origin.clone().addScaledVector(dir, t) };
          continue;
        }
      }

      // 2) Body vertical cylinder hitbox
      const dx = dir.x, dz = dir.z;
      const ox = origin.x - ex, oz = origin.z - ez;
      const A = dx * dx + dz * dz;
      const R = e.spec.radius * 1.15;
      if (A > 0.0001) {
        const B = 2 * (ox * dx + oz * dz);
        const C = ox * ox + oz * oz - R * R;
        const D = B * B - 4 * A * C;
        if (D >= 0) {
          const t = (-B - Math.sqrt(D)) / (2 * A);
          if (t > 0.1 && t < maxDist && (!best || t < best.dist)) {
            const hitY = origin.y + dir.y * t;
            if (hitY >= ey && hitY <= ey + e.spec.height) {
              best = { enemy: e, dist: t, headshot: false, point: origin.clone().addScaledVector(dir, t) };
            }
          }
        }
      }
    }
    return best;
  }

  damageEnemy(e, amount, headshot, hitPoint, weapons) {
    if (!e || e.dead) return;
    e.hp -= amount;
    e.flinchTimer = 0.14;
    if (hitPoint && weapons) {
      weapons.spawnParticles(hitPoint, new THREE.Vector3(0, 0.5, 0), headshot ? '#c21818' : '#7d1212', headshot ? 10 : 6, 4.4);
    }
    if (e.hp <= 0) {
      this._killEnemy(e, headshot, weapons);
    }
  }

  damageRadius(center, radius, maxDmg, weapons) {
    for (const e of [...this.enemies]) {
      if (e.dead) continue;
      const d = e.group.position.distanceTo(center);
      if (d <= radius) {
        const dmg = maxDmg * (1 - d / radius * 0.72);
        this.damageEnemy(e, dmg, false, e.group.position.clone().add(new THREE.Vector3(0, 1.0, 0)), weapons);
      }
    }
  }

  _killEnemy(e, headshot, weapons) {
    e.dead = true;
    this.kills++;
    if (headshot) {
      this.headshots++;
      if (Math.random() < 0.45) this.audio.speakEgyptian('headshot', false);
    }
    this.audio.playAt('zombie_death', e.group.position, { gain: 0.7, pitch: e.typeId === 'brute' ? 0.72 : 1.0 });

    // Remove from active chase list, move to corpses list playing real 3D Death clip!
    const idx = this.enemies.indexOf(e);
    if (idx !== -1) this.enemies.splice(idx, 1);
    this._setAnim(e, 'Death', true, 0.10);
    // Keep body resting cleanly on ground for 16 seconds before gentle sink/fade!
    this.corpses.push({ group: e.group, mixer: e.mixer, timer: 16.0 });

    // Occasional drop from killed zombie
    if (Math.random() < 0.19) {
      const kind = Math.random() < 0.65 ? 'ammo' : 'med';
      const src = this.models[kind === 'med' ? 'medkit' : 'ammo_crate'];
      if (src) {
        const g = new THREE.Group();
        const m = src.scene.clone(true);
        m.position.y = 0.12;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.28, 0.38, 16),
          new THREE.MeshBasicMaterial({ color: kind === 'med' ? '#3ee082' : '#f5b942', side: THREE.DoubleSide, transparent: true, opacity: 0.6 }),
        );
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04;
        g.add(m, ring);
        g.position.set(e.group.position.x, 0, e.group.position.z);
        this.scene.add(g);
        this.pickups.push({ mesh: g, inner: m, kind, pos: g.position, life: 28 });
      }
    }
    if (this.onKill) this.onKill(e, headshot);
    void weapons;
  }

  update(dt, elapsed, player, weapons) {
    if (this.waveBannerTimer > 0) this.waveBannerTimer -= dt;

    // Spawn pacing (cap simultaneous alive zombies for smooth 60fps Android play!)
    const maxAlive = Math.min(20, 6 + this.wave * 2);
    if (this.waveSpawnRemaining > 0 && this.enemies.length < maxAlive && !player.dead) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this._spawnZombie(player.pos);
        this.waveSpawnRemaining--;
        this.spawnTimer = Math.max(0.45, 1.55 - this.wave * 0.1);
      }
    } else if (this.waveSpawnRemaining <= 0 && this.enemies.length === 0 && !player.dead) {
      this.interWaveTimer += dt;
      if (this.interWaveTimer >= 3.0) {
        this.interWaveTimer = 0;
        this._startWave(this.wave + 1);
      }
    }

    // Update alive zombies
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      e.mixer.update(dt);
      if (e.cooldown > 0) e.cooldown -= dt;
      if (e.flinchTimer > 0) e.flinchTimer -= dt;

      const toPlayerX = player.pos.x - e.group.position.x;
      const toPlayerZ = player.pos.z - e.group.position.z;
      const dist = Math.hypot(toPlayerX, toPlayerZ);

      // Periodic 3D panned zombie growls & occasional funny Egyptian taunt!
      e.growlTimer -= dt;
      if (e.growlTimer <= 0 && dist < 34) {
        e.growlTimer = 4.5 + Math.random() * 6.0;
        this.audio.playAt(Math.random() < 0.5 ? 'zombie_growl_0' : 'zombie_growl_1', e.group.position, {
          gain: e.typeId === 'brute' ? 0.65 : 0.45,
          pitch: e.typeId === 'brute' ? 0.7 : (e.typeId === 'runner' ? 1.25 : 0.95),
        });
        if (Math.random() < 0.12 && dist < 16) this.audio.speakEgyptian('zombieTaunt', true);
      }

      if (e.state === 'chase') {
        if (dist <= e.spec.attackRange && e.cooldown <= 0 && !player.dead) {
          // Enter Attack windup (MUST complete cleanly so player takes real damage!)
          e.state = 'windup';
          e.attackTimer = 0;
          e.hitDealt = false;
          this._setAnim(e, 'Attack', true, 0.10);
          this.audio.playAt('zombie_attack', e.group.position, { gain: 0.55, pitch: e.typeId === 'brute' ? 0.7 : 1.0 });
        } else {
          // BFS waypoint pathing around city corners every 0.35s
          e.navTimer -= dt;
          if (e.navTimer <= 0) {
            e.navTimer = 0.32 + Math.random() * 0.15;
            e.navDir = this.world.findDirection(e.group.position.x, e.group.position.z, player.pos.x, player.pos.z);
          }
          let mvX = e.navDir.x;
          let mvZ = e.navDir.z;
          // Soft crowd separation so horde fans out cleanly
          for (let j = 0; j < this.enemies.length; j++) {
            if (i === j) continue;
            const o = this.enemies[j];
            const sx = e.group.position.x - o.group.position.x;
            const sz = e.group.position.z - o.group.position.z;
            const sd = Math.hypot(sx, sz);
            if (sd > 0.01 && sd < e.spec.radius + o.spec.radius + 0.35) {
              const push = (1.0 - sd / (e.spec.radius + o.spec.radius + 0.35)) * 1.4;
              mvX += (sx / sd) * push;
              mvZ += (sz / sd) * push;
            }
          }
          const mLen = Math.hypot(mvX, mvZ) || 1;
          const slow = e.flinchTimer > 0 ? 0.35 : 1.0;
          e.group.position.x += (mvX / mLen) * e.speed * slow * dt;
          e.group.position.z += (mvZ / mLen) * e.speed * slow * dt;
          this.world.resolveCircle(e.group.position, e.spec.radius, 0);
          const g = this.world.getGroundInfo(e.group.position.x, e.group.position.z);
          e.group.position.y = g.y;
          // Face movement/player smoothly (+Z forward!)
          const targetYaw = Math.atan2(mvX, mvZ);
          let dy = targetYaw - e.group.rotation.y;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          e.group.rotation.y += dy * Math.min(1, dt * 8);
          this._setAnim(e, e.typeId === 'runner' && e.actions.Run ? 'Run' : 'Walk', false, 0.16);
        }
      } else if (e.state === 'windup') {
        e.attackTimer += dt;
        // Turn steadily toward player during windup
        e.group.rotation.y = Math.atan2(toPlayerX, toPlayerZ);
        // Strike frame when windup finishes!
        if (!e.hitDealt && e.attackTimer >= e.spec.windupTime) {
          e.hitDealt = true;
          if (dist <= e.spec.attackRange + 0.72 && !player.dead) {
            player.takeDamage(e.spec.damage, e.group.position);
          }
        }
        if (e.attackTimer >= 0.92) {
          e.state = 'chase';
          e.cooldown = e.spec.attackCooldown;
        }
      }

      // Subtle flinch tilt backwards on bullet impact
      e.modelRoot.rotation.x = e.flinchTimer > 0 ? -0.18 * (e.flinchTimer / 0.14) : 0;
    }

    // Update corpses (hold full 3D resting pose for ~16s, then sink gently!)
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i];
      c.mixer.update(dt);
      c.timer -= dt;
      if (c.timer < 2.0) {
        c.group.position.y -= dt * 0.25;
      }
      if (c.timer <= 0) {
        this.scene.remove(c.group);
        this.corpses.splice(i, 1);
      }
    }

    // Update pickups & player overlap
    this.nearbyWeaponPickup = null;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.life -= dt;
      p.inner.rotation.y = elapsed * 1.4 + i;
      p.inner.position.y = (p.kind === 'weapon' ? 0.42 : 0.16) + Math.sin(elapsed * 2.8 + i) * 0.05;
      const d = Math.hypot(player.pos.x - p.pos.x, player.pos.z - p.pos.z);
      if (p.kind === 'weapon') {
        if (d < 2.3) this.nearbyWeaponPickup = p;
      } else if (d < 1.55 && !player.dead) {
        if (p.kind === 'ammo') weapons.addAmmo(1);
        else if (p.kind === 'med' && player.hp < player.maxHp) player.heal(40);
        else continue;
        this.audio.play('reload_in', { gain: 0.7, pitch: 1.3 });
        this.audio.speakEgyptian('pickup', false);
        if (this.onPickup) this.onPickup(p.kind);
        this.scene.remove(p.mesh);
        this.pickups.splice(i, 1);
      }
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.pickups.splice(i, 1);
      }
    }
  }

  swapNearbyWeapon(weapons) {
    if (!this.nearbyWeaponPickup) return false;
    const p = this.nearbyWeaponPickup;
    weapons.switchWeapon(p.weaponId);
    weapons.ammo[p.weaponId].reserve = Math.min(WEAPONS[p.weaponId].reserveMax, weapons.ammo[p.weaponId].reserve + WEAPONS[p.weaponId].magSize * 2);
    this.audio.play('reload_bolt', { gain: 0.7 });
    if (this.onPickup) this.onPickup('weapon', p.weaponId);
    return true;
  }
}
