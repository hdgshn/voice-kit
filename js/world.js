// Dead City world generator: grid blocks, detailed multi-storey buildings (5-20 floors),
// asphalt streets w/ lane markings/crosswalks/manholes/puddles/kerbs/sidewalks,
// real instanced GLB cars/SUVs/wrecks & street furniture, overcast dusk sky shader,
// circling birds, streetlight pools, exact AABB collision, and BFS grid pathfinding.
import * as THREE from '../vendor/three.module.min.js';
import { WORLD_CONFIG } from './config.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRoadDecalTex(kind) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  if (kind === 'manhole') {
    ctx.clearRect(0, 0, 256, 256);
    ctx.fillStyle = '#25272b';
    ctx.beginPath(); ctx.arc(128, 128, 112, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3c4046'; ctx.lineWidth = 10; ctx.stroke();
    ctx.strokeStyle = '#181a1d'; ctx.lineWidth = 4;
    for (let r = 30; r < 100; r += 22) { ctx.beginPath(); ctx.arc(128, 128, r, 0, Math.PI * 2); ctx.stroke(); }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(128 + Math.cos(a) * 105, 128 + Math.sin(a) * 105); ctx.stroke();
    }
  } else if (kind === 'lightpool') {
    const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
    g.addColorStop(0.0, 'rgba(255, 188, 92, 0.55)');
    g.addColorStop(0.45, 'rgba(255, 162, 68, 0.24)');
    g.addColorStop(0.8, 'rgba(220, 120, 48, 0.06)');
    g.addColorStop(1.0, 'rgba(200, 100, 40, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  } else if (kind === 'puddle') {
    const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 118);
    g.addColorStop(0.0, 'rgba(130, 152, 178, 0.72)');
    g.addColorStop(0.6, 'rgba(84, 102, 124, 0.45)');
    g.addColorStop(1.0, 'rgba(40, 50, 62, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const r = 90 + Math.sin(a * 3) * 18 + Math.cos(a * 5) * 10;
      const px = 128 + Math.cos(a) * r;
      const py = 128 + Math.sin(a) * r * 0.78;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'crosswalk') {
    ctx.clearRect(0, 0, 256, 256);
    ctx.fillStyle = 'rgba(218, 214, 200, 0.68)';
    for (let x = 16; x < 248; x += 38) ctx.fillRect(x, 8, 22, 240);
  } else if (kind === 'shop_sign') {
    const colors = ['#7d2922', '#20455e', '#2f573d', '#6b4d23'];
    ctx.fillStyle = colors[(Math.random() * colors.length) | 0];
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = 'rgba(240,220,175,0.5)';
    ctx.lineWidth = 4; ctx.strokeRect(6, 6, 244, 52);
    ctx.fillStyle = 'rgba(255, 232, 180, 0.9)';
    ctx.font = 'bold 28px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labels = ['PHARMACY', 'MARKET 24H', 'AUTO REPAIR', 'CAFE NOIR', 'BAKERY', 'HARDWARE', 'CLINIC', 'ELECTRONICS'];
    ctx.fillText(labels[(Math.random() * labels.length) | 0], 128, 33);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class DeadCityWorld {
  constructor(scene, models, quality) {
    this.scene = scene;
    this.models = models;
    this.quality = quality;
    this.colliders = [];     // Solid AABBs { minX, maxX, minZ, maxZ, height, kind }
    this.sidewalks = [];     // Elevated walkable slabs (y = 0.15)
    this.roadLights = [];    // Positions of lamp heads for dynamic point-light pooling
    this.lampPool = [];      // Actual capped THREE.PointLight instances
    this.birds = [];
    this.skyUniforms = null;
    this.beaconMeshes = [];
    this.spawnPoints = [];
    this.pickupSpots = [];
    this.minimapBlocks = [];
    this.minimapCars = [];
    this.bounds = 0;

    // 2D Pathfinding grid (resolution 2m per cell)
    this.navStep = 2.0;
    this.navSize = 0;
    this.navOrigin = 0;
    this.navBlocked = null;
  }

  async build() {
    const rng = mulberry32(20261230);
    const tl = new THREE.TextureLoader();
    const loadTex = (path, repeatX = 1, repeatY = 1, isColor = true) => {
      const t = tl.load(path);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX, repeatY);
      if (isColor) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    };

    const texAsphalt = loadTex('assets/textures/asphalt.png', 26, 26, true);
    const texAsphaltN = loadTex('assets/textures/asphalt_n.png', 26, 26, false);
    const texSidewalk = loadTex('assets/textures/sidewalk.png', 5, 5, true);
    const texConcrete = loadTex('assets/textures/concrete.png', 2, 2, true);
    const facades = [0, 1, 2, 3].map((i) => ({
      map: loadTex(`assets/textures/facade_${i}.png`, 1, 1, true),
      emissiveMap: loadTex(`assets/textures/facade_${i}_e.png`, 1, 1, true),
    }));

    const cfg = WORLD_CONFIG;
    const pitch = cfg.cellPitch;
    const worldSpan = cfg.blocksX * pitch + cfg.roadWidth;
    this.bounds = worldSpan / 2 - 2.0;

    this._buildSkyAndLighting(worldSpan);
    this._buildGroundAndStreets(worldSpan, texAsphalt, texAsphaltN, texSidewalk);
    this._buildCityBlocks(worldSpan, rng, facades, texConcrete, texSidewalk);
    this._buildDistantSkyline(worldSpan, rng);
    this._populateCarsAndProps(worldSpan, rng);
    this._buildNavGrid(worldSpan);
    this._buildBirds(worldSpan);
  }

  _buildSkyAndLighting(worldSpan) {
    // Overcast dusk sky dome shader with drifting layered clouds & warm city horizon haze
    this.skyUniforms = {
      uTime: { value: 0 },
      uZenith: { value: new THREE.Color('#131b26') },
      uHorizon: { value: new THREE.Color('#3b424c') },
      uGlow: { value: new THREE.Color('#7a5338') },
    };
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uGlow;
        varying vec3 vDir;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453123); }
        float noise(vec2 p){
          vec2 i = floor(p), f = fract(p);
          f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x), mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), f.x), f.y);
        }
        float fbm(vec2 p){
          float v = 0.0, a = 0.5;
          for(int i=0;i<4;i++){ v += a*noise(p); p *= 2.04; a *= 0.5; }
          return v;
        }
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
          // Subtle dusk sunset glow band near western horizon
          float sunDot = max(0.0, dot(normalize(vDir), normalize(vec3(-0.75, 0.14, -0.62))));
          col += uGlow * pow(sunDot, 5.0) * (1.0 - h * 0.7) * 0.65;
          // Multi-layer drifting overcast clouds
          if (vDir.y > 0.02) {
            vec2 uv = vDir.xz / (vDir.y + 0.24);
            float c1 = fbm(uv * 1.4 + vec2(uTime * 0.012, uTime * 0.005));
            float c2 = fbm(uv * 2.8 - vec2(uTime * 0.008, uTime * 0.014));
            float density = smoothstep(0.32, 0.82, c1 * 0.68 + c2 * 0.32);
            vec3 cloudCol = mix(vec3(0.14, 0.17, 0.22), vec3(0.38, 0.36, 0.36), sunDot * 0.55 + 0.25);
            col = mix(col, cloudCol, density * smoothstep(0.02, 0.25, h) * 0.82);
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(worldSpan * 1.9, 24, 16), skyMat);
    this.scene.add(sky);

    // Distance haze
    this.scene.fog = new THREE.FogExp2('#262d38', this.quality.fogDensity);

    // Hemisphere ambient fill (cool slate dusk sky + gritty warm asphalt bounce)
    const hemi = new THREE.HemisphereLight('#94b0d2', '#524940', 1.25);
    this.scene.add(hemi);

    // Single directional dusk key light with long soft shadows
    const sun = new THREE.DirectionalLight('#ffd7ab', 1.65);
    sun.position.set(-68, 52, -56);
    if (this.quality.shadows) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(this.quality.shadowSize, this.quality.shadowSize);
      const r = 75;
      sun.shadow.camera.left = -r; sun.shadow.camera.right = r;
      sun.shadow.camera.top = r; sun.shadow.camera.bottom = -r;
      sun.shadow.camera.near = 5; sun.shadow.camera.far = 220;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.04;
    }
    this.scene.add(sun);

    // Dynamic rim/fill opposite sun so shadow faces stay readable on phones
    const rim = new THREE.DirectionalLight('#86a4c8', 0.65);
    rim.position.set(50, 28, 45);
    this.scene.add(rim);

    // Capped dynamic PointLight pool reassigned each tick to streetlights nearest the player
    for (let i = 0; i < this.quality.pointLights; i++) {
      const pl = new THREE.PointLight('#ffaa55', 0, 22, 1.65);
      pl.position.set(0, -50, 0);
      this.scene.add(pl);
      this.lampPool.push(pl);
    }
  }

  _buildGroundAndStreets(worldSpan, texAsphalt, texAsphaltN, texSidewalk) {
    const ext = worldSpan + 80;
    const roadMat = new THREE.MeshStandardMaterial({
      map: texAsphalt,
      normalMap: texAsphaltN,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.78,
      metalness: 0.08,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(ext, ext), roadMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const cfg = WORLD_CONFIG;
    const pitch = cfg.cellPitch;
    const half = worldSpan / 2;
    const lineMatY = new THREE.MeshBasicMaterial({ color: '#c49b3d', transparent: true, opacity: 0.76, depthWrite: false });
    const lineMatW = new THREE.MeshBasicMaterial({ color: '#d0cdc4', transparent: true, opacity: 0.66, depthWrite: false });
    const crossTex = makeRoadDecalTex('crosswalk');
    const crossMat = new THREE.MeshBasicMaterial({ map: crossTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
    const manholeMat = new THREE.MeshStandardMaterial({ map: makeRoadDecalTex('manhole'), transparent: true, roughness: 0.55, metalness: 0.65, depthWrite: false });
    const puddleMat = new THREE.MeshStandardMaterial({
      map: makeRoadDecalTex('puddle'),
      transparent: true,
      roughness: 0.06,
      metalness: 0.55,
      color: '#9db4cc',
      depthWrite: false,
    });

    // Street center lines along X and Z roads
    for (let i = 0; i <= cfg.blocksX; i++) {
      const rx = -half + cfg.roadWidth / 2 + i * pitch;
      // Double yellow divider segments between intersections
      for (let j = 0; j < cfg.blocksZ; j++) {
        const zCenter = -half + cfg.roadWidth + j * pitch + (cfg.blockSize + cfg.sidewalkWidth * 2) / 2;
        const segLen = cfg.blockSize + cfg.sidewalkWidth * 2 - 1.5;
        for (const off of [-0.14, 0.14]) {
          const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.11, segLen), lineMatY);
          strip.rotation.x = -Math.PI / 2;
          strip.position.set(rx + off, 0.014, zCenter);
          this.scene.add(strip);
        }
        // Dashed lane guides
        for (let k = -segLen / 2 + 1.5; k < segLen / 2 - 1; k += 4.2) {
          for (const side of [-3.5, 3.5]) {
            const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 1.8), lineMatW);
            dash.rotation.x = -Math.PI / 2;
            dash.position.set(rx + side, 0.014, zCenter + k);
            this.scene.add(dash);
          }
        }
      }
      // Same along Z-parallel? Actually build X-running roads too:
      const rz = -half + cfg.roadWidth / 2 + i * pitch;
      for (let j = 0; j < cfg.blocksX; j++) {
        const xCenter = -half + cfg.roadWidth + j * pitch + (cfg.blockSize + cfg.sidewalkWidth * 2) / 2;
        const segLen = cfg.blockSize + cfg.sidewalkWidth * 2 - 1.5;
        for (const off of [-0.14, 0.14]) {
          const strip = new THREE.Mesh(new THREE.PlaneGeometry(segLen, 0.11), lineMatY);
          strip.rotation.x = -Math.PI / 2;
          strip.position.set(xCenter, 0.013, rz + off);
          this.scene.add(strip);
        }
      }
      // Intersection spawn points & crosswalks & manholes
      for (let j = 0; j <= cfg.blocksZ; j++) {
        const iz = -half + cfg.roadWidth / 2 + j * pitch;
        if (i >= 1 && i < cfg.blocksX && j >= 1 && j < cfg.blocksZ) {
          this.spawnPoints.push(new THREE.Vector3(rx, 0, iz));
        } else {
          this.spawnPoints.push(new THREE.Vector3(rx, 0, iz));
        }
        // Zebra crosswalks on 4 approaches
        if (j < cfg.blocksZ) {
          const cw1 = new THREE.Mesh(new THREE.PlaneGeometry(cfg.roadWidth * 0.78, 2.2), crossMat);
          cw1.rotation.x = -Math.PI / 2; cw1.position.set(rx, 0.016, iz + cfg.roadWidth / 2 + 1.1);
          this.scene.add(cw1);
        }
        if (i < cfg.blocksX) {
          const cw2 = new THREE.Mesh(new THREE.PlaneGeometry(cfg.roadWidth * 0.78, 2.2), crossMat);
          cw2.rotation.set(-Math.PI / 2, Math.PI / 2, 0); cw2.position.set(rx + cfg.roadWidth / 2 + 1.1, 0.016, iz);
          this.scene.add(cw2);
        }
        // Manhole cover near intersection
        const mh = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.86), manholeMat);
        mh.rotation.x = -Math.PI / 2;
        mh.position.set(rx + 2.2, 0.018, iz - 1.8);
        this.scene.add(mh);

        // Sky-reflecting puddles
        if (this.quality.puddles && ((i + j) % 2 === 0)) {
          const pd = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.1), puddleMat);
          pd.rotation.x = -Math.PI / 2;
          pd.rotation.z = (i * 1.1 + j * 0.7);
          pd.position.set(rx - 2.4, 0.017, iz + 4.4);
          this.scene.add(pd);
        }
      }
    }

    // Perimeter concrete barricade walls keeping player inside the city combat zone
    const borderMat = new THREE.MeshStandardMaterial({ color: '#5c5e60', roughness: 0.9, map: texSidewalk });
    const h = 2.6;
    const wLen = worldSpan + 4;
    for (const [x, z, sx, sz] of [
      [0, -half - 0.8, wLen, 1.4],
      [0, half + 0.8, wLen, 1.4],
      [-half - 0.8, 0, 1.4, wLen],
      [half + 0.8, 0, 1.4, wLen],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), borderMat);
      m.position.set(x, h / 2, z);
      m.receiveShadow = true;
      this.scene.add(m);
      this.colliders.push({ minX: x - sx / 2, maxX: x + sx / 2, minZ: z - sz / 2, maxZ: z + sz / 2, height: h, kind: 'wall' });
    }
  }

  _buildCityBlocks(worldSpan, rng, facades, texConcrete, texSidewalk) {
    const cfg = WORLD_CONFIG;
    const pitch = cfg.cellPitch;
    const half = worldSpan / 2;
    const swMat = new THREE.MeshStandardMaterial({ map: texSidewalk, roughness: 0.88, metalness: 0.03 });
    const trimMat = new THREE.MeshStandardMaterial({ map: texConcrete, roughness: 0.84, metalness: 0.06, color: '#8e9094' });
    const darkMetal = new THREE.MeshStandardMaterial({ color: '#26292e', roughness: 0.45, metalness: 0.72 });
    const glassShopMat = new THREE.MeshStandardMaterial({ color: '#1b2632', roughness: 0.14, metalness: 0.55, emissive: '#22180e', emissiveIntensity: 0.35 });
    const awningMats = ['#782924', '#224156', '#2e4c36', '#5e4c2a'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.82 }));
    const beaconMat = new THREE.MeshBasicMaterial({ color: '#ff2b22' });

    for (let bx = 0; bx < cfg.blocksX; bx++) {
      for (let bz = 0; bz < cfg.blocksZ; bz++) {
        const blockSpan = cfg.blockSize + cfg.sidewalkWidth * 2;
        const cx = -half + cfg.roadWidth + bx * pitch + blockSpan / 2;
        const cz = -half + cfg.roadWidth + bz * pitch + blockSpan / 2;

        // 0.15m raised sidewalk slab with real kerb!
        const sw = new THREE.Mesh(new THREE.BoxGeometry(blockSpan, cfg.kerbHeight, blockSpan), swMat);
        sw.position.set(cx, cfg.kerbHeight / 2, cz);
        sw.receiveShadow = true;
        this.scene.add(sw);
        this.sidewalks.push({
          minX: cx - blockSpan / 2, maxX: cx + blockSpan / 2,
          minZ: cz - blockSpan / 2, maxZ: cz + blockSpan / 2,
        });

        // Subdivide each city block into 2-4 varied footprints with real alleyways between them!
        const splitX = rng() > 0.35;
        const parcels = [];
        const bSize = cfg.blockSize;
        if (splitX) {
          const w1 = 10.5 + rng() * 6.5;
          const alley = 2.8;
          const w2 = bSize - w1 - alley;
          parcels.push({ x: cx - bSize / 2 + w1 / 2, z: cz, w: w1, d: bSize - 0.5 });
          if (rng() > 0.38) {
            const d1 = 11 + rng() * 5;
            parcels.push({ x: cx + bSize / 2 - w2 / 2, z: cz - bSize / 2 + d1 / 2, w: w2, d: d1 });
            parcels.push({ x: cx + bSize / 2 - w2 / 2, z: cz + bSize / 2 - (bSize - d1 - alley) / 2, w: w2, d: bSize - d1 - alley });
          } else {
            parcels.push({ x: cx + bSize / 2 - w2 / 2, z: cz, w: w2, d: bSize - 0.5 });
          }
        } else {
          const d1 = 11 + rng() * 6;
          const alley = 2.8;
          const d2 = bSize - d1 - alley;
          parcels.push({ x: cx, z: cz - bSize / 2 + d1 / 2, w: bSize - 0.5, d: d1 });
          parcels.push({ x: cx, z: cz + bSize / 2 - d2 / 2, w: bSize - 0.5, d: d2 });
        }

        for (const p of parcels) {
          // 5 to 20 floors (3m per floor!)
          const floors = 5 + Math.floor(rng() * 16);
          const totalH = floors * cfg.floorHeight;
          const fIdx = Math.floor(rng() * facades.length);
          const fTex = facades[fIdx];

          // Clone tiled texture repeat proportionate to parcel meters so windows are never stretched!
          const sideMap = fTex.map.clone(); sideMap.needsUpdate = true;
          sideMap.repeat.set(Math.max(1, Math.round(p.w / 10)), Math.max(1, Math.round(floors / 4)));
          const sideEm = fTex.emissiveMap.clone(); sideEm.needsUpdate = true;
          sideEm.repeat.copy(sideMap.repeat);
          const matFacade = new THREE.MeshStandardMaterial({
            map: sideMap,
            emissive: new THREE.Color('#ffdfb0'),
            emissiveMap: sideEm,
            emissiveIntensity: 0.78,
            roughness: 0.78,
            metalness: 0.14,
          });

          // Main tower body above 3.4m recessed ground-floor plinth
          const plinthH = 3.4;
          const towerH = Math.max(6, totalH - plinthH);
          const tower = new THREE.Mesh(new THREE.BoxGeometry(p.w, towerH, p.d), matFacade);
          tower.position.set(p.x, cfg.kerbHeight + plinthH + towerH / 2, p.z);
          tower.castShadow = this.quality.shadows;
          tower.receiveShadow = true;
          this.scene.add(tower);

          // Recessed ground floor shopfront core (slightly narrower so pilasters & awnings overhang!)
          const core = new THREE.Mesh(new THREE.BoxGeometry(p.w - 0.8, plinthH, p.d - 0.8), glassShopMat);
          core.position.set(p.x, cfg.kerbHeight + plinthH / 2, p.z);
          this.scene.add(core);

          // Corner architectural pilasters framing ground floor
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              const pil = new THREE.Mesh(new THREE.BoxGeometry(0.95, plinthH + 0.1, 0.95), trimMat);
              pil.position.set(p.x + sx * (p.w / 2 - 0.45), cfg.kerbHeight + plinthH / 2, p.z + sz * (p.d / 2 - 0.45));
              this.scene.add(pil);
            }
          }

          // Projecting cornice ledge above ground floor & at roof parapet
          const c1 = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.55, 0.42, p.d + 0.55), trimMat);
          c1.position.set(p.x, cfg.kerbHeight + plinthH + 0.15, p.z);
          this.scene.add(c1);

          const cTop = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.65, 0.65, p.d + 0.65), trimMat);
          cTop.position.set(p.x, cfg.kerbHeight + totalH - 0.1, p.z);
          this.scene.add(cTop);

          // Ground floor shop awnings & backlit signage facing road edges
          const awMat = awningMats[Math.floor(rng() * awningMats.length)];
          const signMat = new THREE.MeshStandardMaterial({
            map: makeRoadDecalTex('shop_sign'),
            emissive: '#3a2a18',
            emissiveIntensity: 0.4,
            roughness: 0.4,
          });
          for (const dir of [-1, 1]) {
            const awn = new THREE.Mesh(new THREE.BoxGeometry(Math.min(p.w * 0.62, 6.2), 0.12, 1.35), awMat);
            awn.position.set(p.x, cfg.kerbHeight + 2.75, p.z + dir * (p.d / 2 + 0.45));
            awn.rotation.x = dir * 0.34;
            this.scene.add(awn);
            const sign = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.68, 0.18), signMat);
            sign.position.set(p.x, cfg.kerbHeight + 3.25, p.z + dir * (p.d / 2 + 0.18));
            this.scene.add(sign);
          }

          // Projecting AC condenser units & balconies on mid floors
          const maxBal = Math.min(floors - 2, 5);
          for (let f = 2; f <= maxBal; f += 2) {
            const fy = cfg.kerbHeight + plinthH + (f - 1) * cfg.floorHeight;
            if (rng() > 0.35) {
              const bSide = rng() > 0.5 ? 1 : -1;
              const bal = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.18, 1.05), trimMat);
              bal.position.set(p.x + (rng() - 0.5) * (p.w * 0.45), fy, p.z + bSide * (p.d / 2 + 0.5));
              this.scene.add(bal);
              const rail = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.95, 0.08), darkMetal);
              rail.position.set(bal.position.x, fy + 0.52, bal.position.z + bSide * 0.48);
              this.scene.add(rail);
            }
            if (rng() > 0.45) {
              const ac = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.52, 0.42), trimMat);
              ac.position.set(p.x + (rng() > 0.5 ? 1 : -1) * (p.w / 2 + 0.2), fy + 0.6, p.z + (rng() - 0.5) * (p.d * 0.5));
              this.scene.add(ac);
            }
          }

          // Rooftop clutter: elevator penthouse, water tank on stilts, antenna mast + blinking beacon!
          const roofY = cfg.kerbHeight + totalH + 0.22;
          const ph = new THREE.Mesh(new THREE.BoxGeometry(p.w * 0.34, 2.8, p.d * 0.34), trimMat);
          ph.position.set(p.x - p.w * 0.18, roofY + 1.4, p.z - p.d * 0.15);
          this.scene.add(ph);

          if (rng() > 0.4) {
            const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 2.2, 12), darkMetal);
            tank.position.set(p.x + p.w * 0.22, roofY + 2.1, p.z + p.d * 0.18);
            this.scene.add(tank);
            for (const lx of [-0.65, 0.65]) {
              const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 6), darkMetal);
              leg.position.set(tank.position.x + lx, roofY + 0.55, tank.position.z);
              this.scene.add(leg);
            }
          }
          if (floors >= 12) {
            const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.14, 7.5, 6), darkMetal);
            mast.position.set(ph.position.x, roofY + 6.5, ph.position.z);
            this.scene.add(mast);
            const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), beaconMat);
            beacon.position.set(ph.position.x, roofY + 10.3, ph.position.z);
            this.scene.add(beacon);
            this.beaconMeshes.push(beacon);
          }

          // Register exact solid building AABB & minimap footprint
          const col = { minX: p.x - p.w / 2, maxX: p.x + p.w / 2, minZ: p.z - p.d / 2, maxZ: p.z + p.d / 2, height: totalH, kind: 'building' };
          this.colliders.push(col);
          this.minimapBlocks.push(col);
        }
      }
    }
  }

  _buildDistantSkyline(worldSpan, rng) {
    // Tiered atmospheric skyscraper silhouette ring blending naturally into dusk horizon fog
    const mat = new THREE.MeshStandardMaterial({ color: '#1b222c', roughness: 0.95, metalness: 0.05 });
    const count = 48;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.08;
      const dist = worldSpan * 0.96 + rng() * 65;
      const w = 14 + rng() * 20;
      const h = 32 + rng() * 82;
      const grp = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat);
      base.position.y = h / 2 - 2;
      grp.add(base);
      const top = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, h * 0.22, w * 0.62), mat);
      top.position.y = h + h * 0.08 - 2;
      grp.add(top);
      if (rng() > 0.45) {
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.55, 14, 6), mat);
        spire.position.y = h + h * 0.19 + 5;
        grp.add(spire);
      }
      grp.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
      grp.rotation.y = rng() * Math.PI;
      this.scene.add(grp);
    }
  }

  _makeInstancedFromGLB(modelKey, transforms, colors = null, castShadow = false) {
    const gltf = this.models[modelKey];
    if (!gltf || !transforms.length) return;
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();

    gltf.scene.traverse((child) => {
      if (!child.isMesh) return;
      const mat = child.material.clone();
      if (colors) mat.color.set('#ffffff');
      const im = new THREE.InstancedMesh(child.geometry, mat, transforms.length);
      im.castShadow = castShadow && this.quality.shadows;
      im.receiveShadow = true;
      im.frustumCulled = false;
      transforms.forEach((tr, idx) => {
        dummy.position.set(tr.x, tr.y ?? 0, tr.z);
        dummy.rotation.set(0, tr.rotY ?? 0, 0);
        const s = tr.scale ?? 1;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        im.setMatrixAt(idx, dummy.matrix);
        if (colors) {
          tmpColor.set(colors[idx]);
          im.setColorAt(idx, tmpColor);
        }
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      this.scene.add(im);
    });
  }

  _populateCarsAndProps(worldSpan, rng) {
    const cfg = WORLD_CONFIG;
    const pitch = cfg.cellPitch;
    const half = worldSpan / 2;
    const paints = ['#3c4b5e', '#5d2626', '#40483a', '#8c9094', '#b8b2a6', '#9b7b2b', '#26292e', '#2d4e5a'];

    const sedans = [], sedanCols = [];
    const suvs = [], suvCols = [];
    const wrecks = [];
    const lamps = [];
    const trafficLights = [];
    const dumpsters = [];
    const barriers = [];
    const benches = [];
    const hydrants = [];
    const shelters = [];
    const bollards = [];
    const trees = [];

    const poolTex = makeRoadDecalTex('lightpool');
    const poolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const carBoxes = [];
    const canPlaceCar = (x, z, r = 2.65) => {
      for (const b of carBoxes) {
        if (Math.hypot(b.x - x, b.z - z) < r * 2.0) return false;
      }
      // Also avoid player center spawn road intersection
      if (Math.hypot(x, z) < 9.5) return false;
      return true;
    };

    // Place parked cars strictly in parking strips right along kerbs!
    const carsPerSeg = this.quality.carsPerRoad;
    for (let i = 0; i <= cfg.blocksX; i++) {
      const rx = -half + cfg.roadWidth / 2 + i * pitch;
      for (let j = 0; j < cfg.blocksZ; j++) {
        const zStart = -half + cfg.roadWidth + j * pitch + 4.8;
        const zEnd = zStart + cfg.blockSize + cfg.sidewalkWidth * 2 - 9.6;

        // North-South curb parking strips at rx +/- (roadWidth/2 - 1.25)
        for (const side of [-1, 1]) {
          const px = rx + side * (cfg.roadWidth / 2 - 1.22);
          for (let c = 0; c < carsPerSeg; c++) {
            if (rng() < 0.28) continue;
            const pz = zStart + ((c + 0.5) / carsPerSeg) * (zEnd - zStart) + (rng() - 0.5) * 0.9;
            if (!canPlaceCar(px, pz)) continue;
            carBoxes.push({ x: px, z: pz });
            const rotY = side > 0 ? 0 : Math.PI;
            const roll = rng();
            if (roll < 0.14) {
              wrecks.push({ x: px, y: 0, z: pz, rotY: rotY + (rng() - 0.5) * 0.35 });
            } else if (roll < 0.52) {
              suvs.push({ x: px, y: 0, z: pz, rotY });
              suvCols.push(paints[Math.floor(rng() * paints.length)]);
            } else {
              sedans.push({ x: px, y: 0, z: pz, rotY });
              sedanCols.push(paints[Math.floor(rng() * paints.length)]);
            }
            const col = { minX: px - 1.0, maxX: px + 1.0, minZ: pz - 2.45, maxZ: pz + 2.45, height: 1.55, kind: 'car' };
            this.colliders.push(col);
            this.minimapCars.push(col);
          }
        }

        // Streetlights, trees, benches, hydrants, bus shelters on sidewalks!
        const swEdgeLeft = rx - cfg.roadWidth / 2 - 0.55;
        const swEdgeRight = rx + cfg.roadWidth / 2 + 0.55;
        for (let k = 0; k < 2; k++) {
          const lz = zStart + k * 14 + 2;
          const side = (k + i) % 2 === 0 ? -1 : 1;
          const lx = side < 0 ? swEdgeLeft : swEdgeRight;
          const lRot = side < 0 ? Math.PI / 2 : -Math.PI / 2;
          lamps.push({ x: lx, y: cfg.kerbHeight, z: lz, rotY: lRot });
          const headX = lx + (side < 0 ? 2.0 : -2.0);
          this.roadLights.push(new THREE.Vector3(headX, 6.9, lz));
          const pool = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 11.5), poolMat);
          pool.rotation.x = -Math.PI / 2;
          pool.position.set(headX, 0.025, lz);
          this.scene.add(pool);
        }
        // Fire hydrant near corner, bench & bus shelter mid-block, tree on opposite sidewalk
        if (i < cfg.blocksX) {
          hydrants.push({ x: swEdgeRight, y: cfg.kerbHeight, z: zStart - 1.5, rotY: 0 });
          if (rng() > 0.35) {
            const bx = swEdgeLeft - 0.5;
            const bz = zStart + 8;
            benches.push({ x: bx, y: cfg.kerbHeight, z: bz, rotY: Math.PI / 2 });
          }
          if (rng() > 0.55) {
            shelters.push({ x: swEdgeRight + 0.25, y: cfg.kerbHeight, z: zStart + 12, rotY: -Math.PI / 2 });
            this.colliders.push({ minX: swEdgeRight - 0.4, maxX: swEdgeRight + 0.9, minZ: zStart + 10.2, maxZ: zStart + 13.8, height: 2.3, kind: 'prop' });
          }
          if (rng() > 0.30) {
            trees.push({ x: swEdgeLeft - 0.45, y: cfg.kerbHeight, z: zStart + 18, rotY: rng() * Math.PI * 2, scale: 0.9 + rng() * 0.35 });
          }
          // Dumpster tucked near alley edge
          const dx = swEdgeRight + 1.0;
          const dz = zStart + 21;
          dumpsters.push({ x: dx, y: cfg.kerbHeight, z: dz, rotY: Math.PI / 2 });
          this.colliders.push({ minX: dx - 0.75, maxX: dx + 0.75, minZ: dz - 1.15, maxZ: dz + 1.15, height: 1.45, kind: 'dumpster' });

          // Pickup spawn spot on clean street/sidewalk
          this.pickupSpots.push(new THREE.Vector3(rx + (rng() - 0.5) * 4.5, 0, zStart + 9 + rng() * 8));
        }
      }

      // Intersection traffic lights & concrete jersey barriers creating tactical choke points
      for (let j = 0; j <= cfg.blocksZ; j++) {
        const iz = -half + cfg.roadWidth / 2 + j * pitch;
        if (i > 0 && i < cfg.blocksX && j > 0 && j < cfg.blocksZ) {
          trafficLights.push({ x: rx + cfg.roadWidth / 2 + 0.4, y: cfg.kerbHeight, z: iz + cfg.roadWidth / 2 + 0.4, rotY: Math.PI });
          bollards.push({ x: rx - cfg.roadWidth / 2 - 0.4, y: cfg.kerbHeight, z: iz - cfg.roadWidth / 2 - 0.4, rotY: 0 });
          bollards.push({ x: rx - cfg.roadWidth / 2 - 0.4, y: cfg.kerbHeight, z: iz - cfg.roadWidth / 2 + 0.8, rotY: 0 });
          if (rng() > 0.35) {
            const brx = rx + (rng() > 0.5 ? 2.4 : -2.4);
            const brz = iz + 6.4;
            barriers.push({ x: brx, y: 0, z: brz, rotY: (rng() - 0.5) * 0.25 });
            this.colliders.push({ minX: brx - 1.1, maxX: brx + 1.1, minZ: brz - 0.38, maxZ: brz + 0.38, height: 0.94, kind: 'barrier' });
          }
        }
      }
    }

    // Batch-instance every single real GLB model!
    this._makeInstancedFromGLB('sedan', sedans, sedanCols, true);
    this._makeInstancedFromGLB('suv', suvs, suvCols, true);
    this._makeInstancedFromGLB('wreck', wrecks, null, true);
    this._makeInstancedFromGLB('streetlight', lamps, null, false);
    this._makeInstancedFromGLB('traffic_light', trafficLights, null, false);
    this._makeInstancedFromGLB('dumpster', dumpsters, null, true);
    this._makeInstancedFromGLB('barrier', barriers, null, true);
    this._makeInstancedFromGLB('bench', benches, null, false);
    this._makeInstancedFromGLB('hydrant', hydrants, null, false);
    this._makeInstancedFromGLB('bus_shelter', shelters, null, false);
    this._makeInstancedFromGLB('bollard', bollards, null, false);
    this._makeInstancedFromGLB('tree', trees, null, true);
  }

  _buildNavGrid(worldSpan) {
    this.navOrigin = -worldSpan / 2;
    this.navSize = Math.ceil(worldSpan / this.navStep);
    this.navBlocked = new Uint8Array(this.navSize * this.navSize);
    for (let gz = 0; gz < this.navSize; gz++) {
      for (let gx = 0; gx < this.navSize; gx++) {
        const wx = this.navOrigin + (gx + 0.5) * this.navStep;
        const wz = this.navOrigin + (gz + 0.5) * this.navStep;
        for (const c of this.colliders) {
          if (c.kind === 'building' || c.kind === 'wall' || c.kind === 'car' || c.kind === 'dumpster') {
            if (wx > c.minX - 0.6 && wx < c.maxX + 0.6 && wz > c.minZ - 0.6 && wz < c.maxZ + 0.6) {
              this.navBlocked[gz * this.navSize + gx] = 1;
              break;
            }
          }
        }
      }
    }
  }

  // BFS shortest-path next step around city buildings & parked cars!
  findDirection(sx, sz, tx, tz) {
    const N = this.navSize;
    const toCell = (w) => Math.max(0, Math.min(N - 1, Math.floor((w - this.navOrigin) / this.navStep)));
    const sgx = toCell(sx), sgz = toCell(sz);
    const tgx = toCell(tx), tgz = toCell(tz);
    if (Math.hypot(tx - sx, tz - sz) < 6.5 && !this.hasObstacleBetween(sx, sz, tx, tz)) {
      const len = Math.hypot(tx - sx, tz - sz) || 1;
      return { x: (tx - sx) / len, z: (tz - sz) / len };
    }
    const targetIdx = tgz * N + tgx;
    const startIdx = sgz * N + sgx;
    if (targetIdx === startIdx) {
      const len = Math.hypot(tx - sx, tz - sz) || 1;
      return { x: (tx - sx) / len, z: (tz - sz) / len };
    }
    // BFS backwards from player to zombie (capped search radius for guaranteed 60fps!)
    const parent = new Int32Array(N * N).fill(-1);
    const q = new Int32Array(N * N);
    let qh = 0, qt = 0;
    q[qt++] = targetIdx;
    parent[targetIdx] = targetIdx;
    let found = false;
    const dirs = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, -1, 1, 1, -1, -1, -1];
    while (qh < qt && qh < 1800) {
      const cur = q[qh++];
      if (cur === startIdx) { found = true; break; }
      const cx = cur % N;
      const cz = (cur / N) | 0;
      for (let d = 0; d < 16; d += 2) {
        const nx = cx + dirs[d];
        const nz = cz + dirs[d + 1];
        if (nx < 0 || nyOut(nz, N)) continue;
        const ni = nz * N + nx;
        if (parent[ni] !== -1) continue;
        if (this.navBlocked[ni] && ni !== startIdx) continue;
        parent[ni] = cur;
        q[qt++] = ni;
      }
    }
    if (found) {
      const next = parent[startIdx];
      const nwx = this.navOrigin + ((next % N) + 0.5) * this.navStep;
      const nwz = this.navOrigin + (((next / N) | 0) + 0.5) * this.navStep;
      const dx = nwx - sx, dz = nwz - sz;
      const len = Math.hypot(dx, dz) || 1;
      return { x: dx / len, z: dz / len };
    }
    const len = Math.hypot(tx - sx, tz - sz) || 1;
    return { x: (tx - sx) / len, z: (tz - sz) / len };
  }

  hasObstacleBetween(ax, az, bx, bz) {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = ax + (bx - ax) * t;
      const pz = az + (bz - az) * t;
      for (const c of this.colliders) {
        if (c.kind === 'building' && px > c.minX && px < c.maxX && pz > c.minZ && pz < c.maxZ) return true;
      }
    }
    return false;
  }

  _buildBirds(worldSpan) {
    const geo = new THREE.BufferGeometry();
    const verts = new Float32Array([
      0, 0, 0.14,  -0.45, 0.08, -0.1,  0, 0, -0.12,
      0, 0, 0.14,   0, 0, -0.12,       0.45, 0.08, -0.1,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ color: '#14171c', side: THREE.DoubleSide });
    for (let i = 0; i < this.quality.birds; i++) {
      const m = new THREE.Mesh(geo, mat);
      const radius = 24 + (i % 5) * 16;
      const speed = 0.12 + (i % 4) * 0.04;
      const angle = (i / this.quality.birds) * Math.PI * 2;
      const alt = 38 + (i % 6) * 5;
      this.scene.add(m);
      this.birds.push({ mesh: m, radius, speed, angle, alt, phase: i * 1.3, cx: (i % 3 - 1) * 18, cz: ((i / 3 | 0) % 3 - 1) * 18 });
    }
    void worldSpan;
  }

  getGroundInfo(x, z) {
    for (const s of this.sidewalks) {
      if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) {
        return { y: WORLD_CONFIG.kerbHeight, surface: 'concrete' };
      }
    }
    return { y: 0, surface: 'asphalt' };
  }

  resolveCircle(pos, radius, feetY = 0) {
    // Clamp world perimeter
    pos.x = Math.max(-this.bounds, Math.min(this.bounds, pos.x));
    pos.z = Math.max(-this.bounds, Math.min(this.bounds, pos.z));
    for (const c of this.colliders) {
      if (feetY > c.height + 0.05) continue;
      const nearX = Math.max(c.minX, Math.min(pos.x, c.maxX));
      const nearZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
      const dx = pos.x - nearX;
      const dz = pos.z - nearZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        const d = Math.sqrt(d2);
        if (d > 0.0001) {
          const push = radius - d;
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        } else {
          // Inside box fallback: eject along shortest axis
          const dl = Math.abs(pos.x - c.minX);
          const dr = Math.abs(c.maxX - pos.x);
          const dt = Math.abs(pos.z - c.minZ);
          const db = Math.abs(c.maxZ - pos.z);
          const minD = Math.min(dl, dr, dt, db);
          if (minD === dl) pos.x = c.minX - radius;
          else if (minD === dr) pos.x = c.maxX + radius;
          else if (minD === dt) pos.z = c.minZ - radius;
          else pos.z = c.maxZ + radius;
        }
      }
    }
  }

  getSafePlayerSpawn() {
    // Choose central street intersection clear of any collider
    const cfg = WORLD_CONFIG;
    const half = (cfg.blocksX * cfg.cellPitch + cfg.roadWidth) / 2;
    const rx = -half + cfg.roadWidth / 2 + 2 * cfg.cellPitch;
    const rz = -half + cfg.roadWidth / 2 + 2 * cfg.cellPitch;
    return new THREE.Vector3(rx, 0, rz);
  }

  update(dt, elapsed, playerPos) {
    if (this.skyUniforms) this.skyUniforms.uTime.value = elapsed;

    // Blinking rooftop aircraft obstruction beacons
    const blink = Math.sin(elapsed * 2.8) > 0.3;
    for (const b of this.beaconMeshes) b.visible = blink;

    // Orbiting birds with subtle wing flap
    for (const b of this.birds) {
      b.angle += b.speed * dt;
      b.mesh.position.set(
        b.cx + Math.cos(b.angle) * b.radius,
        b.alt + Math.sin(elapsed * 0.6 + b.phase) * 1.4,
        b.cz + Math.sin(b.angle) * b.radius,
      );
      b.mesh.rotation.y = -b.angle;
      b.mesh.scale.y = 0.4 + Math.abs(Math.sin(elapsed * 6.5 + b.phase)) * 1.2;
    }

    // Reassign pooled warm PointLights to streetlights closest to player (keeps lighting rich + fast!)
    if (this.lampPool.length && this.roadLights.length && playerPos) {
      const sorted = this.roadLights
        .map((p) => ({ p, d2: p.distanceToSquared(playerPos) }))
        .sort((a, b) => a.d2 - b.d2);
      for (let i = 0; i < this.lampPool.length; i++) {
        const pl = this.lampPool[i];
        const entry = sorted[i];
        if (entry && entry.d2 < 3600) {
          pl.position.copy(entry.p);
          pl.intensity = 18.0;
        } else {
          pl.intensity = 0;
        }
      }
    }
  }
}

function nyOut(z, N) { return z < 0 || z >= N; }
