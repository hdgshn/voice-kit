// Central tuning constants, quality presets, weapon definitions, zombie types, and Egyptian Arabic lines.

export const WORLD_CONFIG = {
  blocksX: 4,
  blocksZ: 4,
  blockSize: 28,      // Building parcel footprint (m)
  sidewalkWidth: 1.6, // Real spec: 1.6m sidewalk
  kerbHeight: 0.15,   // Real spec: 0.15m kerb
  laneWidth: 3.5,     // Real spec: 3.5m per lane
  roadWidth: 12.2,    // 2x3.5m lanes + 2x2.6m parking strips
  floorHeight: 3.0,   // Real spec: 3.0m floor-to-floor
  doorHeight: 2.1,    // Real spec: 2.1m doors
  eyeHeight: 1.7,     // Real spec: 1.7m standing eye height
  crouchEye: 1.08,
  playerRadius: 0.36,
  playerHeight: 1.82,
  stepHeight: 0.24,   // Smooth kerb & low-ledge step up
};
WORLD_CONFIG.cellPitch = WORLD_CONFIG.blockSize + WORLD_CONFIG.sidewalkWidth * 2 + WORLD_CONFIG.roadWidth;

export const QUALITY_PRESETS = {
  low: {
    pixelRatioCap: 1.0,
    shadows: false,
    shadowSize: 512,
    fogDensity: 0.0155,
    maxParticles: 40,
    maxShells: 12,
    carsPerRoad: 2,
    pointLights: 4,
    puddles: false,
    birds: 6,
  },
  medium: {
    pixelRatioCap: 1.35,
    shadows: true,
    shadowSize: 1024,
    fogDensity: 0.0125,
    maxParticles: 80,
    maxShells: 20,
    carsPerRoad: 3,
    pointLights: 8,
    puddles: true,
    birds: 10,
  },
  high: {
    pixelRatioCap: 1.85,
    shadows: true,
    shadowSize: 2048,
    fogDensity: 0.0108,
    maxParticles: 140,
    maxShells: 32,
    carsPerRoad: 4,
    pointLights: 12,
    puddles: true,
    birds: 14,
  },
  ultra: {
    pixelRatioCap: 2.25,
    shadows: true,
    shadowSize: 2048,
    fogDensity: 0.0092,
    maxParticles: 220,
    maxShells: 48,
    carsPerRoad: 5,
    pointLights: 16,
    puddles: true,
    birds: 20,
  },
};

export function detectBestQuality() {
  const saved = localStorage.getItem('nf_quality');
  if (saved && QUALITY_PRESETS[saved]) return saved;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  const isMobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (!isMobile) return cores >= 6 && mem >= 8 ? 'ultra' : 'high';
  if (cores >= 8 && mem >= 6) return 'high';
  if (cores >= 6 && mem >= 4) return 'medium';
  return 'low';
}

export const WEAPONS = {
  akm: {
    id: 'akm',
    model: 'assets/models/akm.glb',
    magSize: 30,
    reserveMax: 150,
    reserveStart: 120,
    rpm: 600,
    auto: true,
    pellets: 1,
    damage: 34,
    headMult: 2.6,
    range: 130,
    spreadHip: 0.022,
    spreadAds: 0.0045,
    recoilPitch: 0.019,
    recoilYaw: 0.007,
    climbRate: 0.006,
    reloadTime: 2.35,
    adsFov: 44,
    hipPos: [0.22, -0.22, -0.44],
    adsPos: [0.0, -0.074, -0.27],
    muzzleOffset: [0, 0.016, -0.59],
    gripRight: [0.0, -0.068, 0.088],
    gripLeft: [0.0, -0.016, -0.195],
    shellType: 'rifle',
    sounds: ['akm_0', 'akm_1', 'akm_2'],
  },
  shotgun: {
    id: 'shotgun',
    model: 'assets/models/shotgun.glb',
    magSize: 8,
    reserveMax: 40,
    reserveStart: 24,
    rpm: 70, // Pump cycle between shots!
    auto: false,
    pellets: 8,
    damage: 19,
    headMult: 1.8,
    range: 34,
    spreadHip: 0.078,
    spreadAds: 0.048,
    recoilPitch: 0.062,
    recoilYaw: 0.016,
    climbRate: 0.0,
    reloadTime: 2.55,
    adsFov: 52,
    hipPos: [0.23, -0.21, -0.45],
    adsPos: [0.0, -0.050, -0.29],
    muzzleOffset: [0, 0.024, -0.60],
    gripRight: [0.0, -0.052, 0.165],
    gripLeft: [0.0, -0.024, -0.295],
    shellType: 'shotgun',
    sounds: ['shotgun_0'],
    pumpSound: 'shotgun_pump',
  },
  pistol: {
    id: 'pistol',
    model: 'assets/models/pistol.glb',
    magSize: 15,
    reserveMax: 90,
    reserveStart: 60,
    rpm: 380,
    auto: false,
    pellets: 1,
    damage: 25,
    headMult: 2.4,
    range: 75,
    spreadHip: 0.019,
    spreadAds: 0.006,
    recoilPitch: 0.026,
    recoilYaw: 0.006,
    climbRate: 0.0,
    reloadTime: 1.45,
    adsFov: 56,
    hipPos: [0.19, -0.18, -0.34],
    adsPos: [0.0, -0.045, -0.26],
    muzzleOffset: [0, 0.024, -0.12],
    gripRight: [0.0, -0.056, 0.058],
    gripLeft: [-0.012, -0.062, 0.050],
    shellType: 'pistol',
    sounds: ['pistol_0', 'pistol_1'],
  },
};

export const ZOMBIE_TYPES = {
  walker: {
    id: 'walker',
    model: 'assets/models/zombie_walker.glb',
    hp: 95,
    speed: 2.05,
    damage: 14,
    attackRange: 1.55,
    windupTime: 0.42,
    attackCooldown: 1.25,
    radius: 0.36,
    height: 1.88,
    headY: 1.62,
    headR: 0.24,
    score: 100,
  },
  runner: {
    id: 'runner',
    model: 'assets/models/zombie_runner.glb',
    hp: 65,
    speed: 4.55,
    damage: 11,
    attackRange: 1.48,
    windupTime: 0.32,
    attackCooldown: 0.92,
    radius: 0.32,
    height: 1.80,
    headY: 1.54,
    headR: 0.22,
    score: 150,
  },
  brute: {
    id: 'brute',
    model: 'assets/models/zombie_brute.glb',
    hp: 310,
    speed: 1.72,
    damage: 28,
    attackRange: 1.95,
    windupTime: 0.56,
    attackCooldown: 1.65,
    radius: 0.52,
    height: 2.26,
    headY: 1.96,
    headR: 0.28,
    score: 300,
  },
};

// Casual, slightly funny Egyptian Arabic voice lines (player reactions & enemy taunts!)
export const EGYPTIAN_LINES = {
  waveStart: [
    'يا ساتر استر! دول جايين تاني!',
    'يلا يا جدعان، سخنوا البنادق!',
    'إيه الحفلة دي يا عم؟',
  ],
  headshot: [
    'في الدماغ يا معلم!',
    'أحلى طلقة دي ولا إيه؟',
    'خد دي وماتقومش!',
  ],
  reload: [
    'ثواني بعبي السلاح!',
    'استنى يا عم ده أنا فاضي!',
  ],
  lowHp: [
    'يا نهار أبيض! أنا بنزف!',
    'حد يلحقني بشريط بنادول!',
  ],
  grenade: [
    'خد القنبلة دي هدية!',
    'وسّع كده! في حاجة جاية!',
  ],
  zombieTaunt: [
    'تعالى هنا يا كابتن!',
    'هاتلي بس حتة صغيره!',
    'الشارع ده بتاعنا يا باشا!',
    'بتجري ليه بس؟!',
  ],
  pickup: [
    'أيوه كده! ربنا يجبر بخاطرك!',
    'ذخيرة يا سلام!',
  ],
};
