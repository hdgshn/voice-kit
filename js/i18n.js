// Full English & Arabic (RTL) localization system.
// Ammo counters stay strictly LTR with Western digits (0-9).

export const STRINGS = {
  en: {
    title: 'NIGHTFALL',
    subtitle: 'DEAD CITY',
    play: 'DEPLOY',
    online: 'ONLINE SQUAD',
    settings: 'SETTINGS',
    install: 'INSTALL APP',
    installed: 'APP INSTALLED',
    installHint: 'Use your browser menu → "Add to Home Screen" to install.',
    loading: 'LOADING DEAD CITY',
    loadingModels: 'Loading 3D models…',
    loadingCity: 'Constructing city blocks…',
    loadingAudio: 'Calibrating audio…',
    resume: 'RESUME',
    paused: 'PAUSED',
    layoutEditor: 'EDIT CONTROLS',
    quitMenu: 'MAIN MENU',
    restart: 'DEPLOY AGAIN',
    youDied: 'KIA — DOWN',
    wave: 'WAVE',
    kills: 'KILLS',
    headshots: 'HEADSHOTS',
    bestWave: 'BEST',
    hp: 'HP',
    zombiesLeft: 'HOSTILES',
    nextWave: 'WAVE INCOMING',
    pickedAmmo: '+ AMMO',
    pickedMed: '+ HEALTH',
    pickedWeapon: 'SWAPPED:',
    akm: 'AKM',
    shotgun: 'SHOTGUN',
    pistol: 'PISTOL',
    fire: 'FIRE',
    ads: 'ADS',
    reload: 'RLD',
    jump: 'JMP',
    crouch: 'CRH',
    swap: 'WPN',
    grenade: 'FRAG',
    ptt: 'PTT',
    saveLayout: 'SAVE LAYOUT',
    resetLayout: 'RESET',
    layoutHint: 'Drag any button or the stick base to reposition.',
    language: 'LANGUAGE',
    quality: 'GRAPHICS',
    q_low: 'LOW',
    q_medium: 'MEDIUM',
    q_high: 'HIGH',
    q_ultra: 'ULTRA',
    sensitivity: 'LOOK SENSITIVITY',
    masterVol: 'MASTER VOLUME',
    musicVol: 'AMBIENCE / MUSIC',
    sfxVol: 'SFX VOLUME',
    voiceVol: 'VOICE VOLUME',
    back: 'BACK',
    createRoom: 'CREATE ROOM',
    joinRoom: 'JOIN ROOM',
    roomCode: 'ROOM CODE',
    ready: 'READY',
    unready: 'NOT READY',
    startMatch: 'START MATCH',
    leaveRoom: 'LEAVE',
    players: 'SQUAD',
    micOn: 'MIC ON',
    micOff: 'MIC MUTED',
    onlineNote: 'Local multi-tab sync active. Add a WebSocket signalling URL in Settings for internet rooms.',
    serverUrl: 'SIGNALLING URL (OPTIONAL)',
    headshot: 'HEADSHOT!',
    swapPrompt: 'PICK UP',
    desktopHint: 'WASD Move · Mouse Look · LMB Fire · RMB ADS · R Reload · Space Jump · C Crouch · Q/1-3 Weapon · G Frag',
    offlineReady: 'Offline cache ready',
    copyCode: 'CODE COPIED',
    rotateTitle: 'ROTATE TO LANDSCAPE',
    rotateMsg: 'Turn your phone sideways for the best combat view.',
    rotateBtn: 'FULLSCREEN LANDSCAPE',
    rotateSkip: 'Continue vertically',
  },
  ar: {
    title: 'ليلة السقوط',
    subtitle: 'المدينة الميتة',
    play: 'ابدأ اللعب',
    online: 'لعب جماعي',
    settings: 'الإعدادات',
    install: 'تثبيت اللعبة',
    installed: 'تم التثبيت',
    installHint: 'من قائمة المتصفح اختر "إضافة إلى الشاشة الرئيسية".',
    loading: 'جاري تحميل المدينة',
    loadingModels: 'تحميل المجسمات ثلاثية الأبعاد…',
    loadingCity: 'بناء شوارع ومباني المدينة…',
    loadingAudio: 'تجهيز الأصوات…',
    resume: 'استمرار',
    paused: 'إيقاف مؤقت',
    layoutEditor: 'تعديل الأزرار',
    quitMenu: 'القائمة الرئيسية',
    restart: 'العب تاني',
    youDied: 'تم إسقاطك',
    wave: 'موجة',
    kills: 'قتل',
    headshots: 'إصابة رأس',
    bestWave: 'الأفضل',
    hp: 'صحة',
    zombiesLeft: 'الأعداء',
    nextWave: 'موجة جديدة قادمة',
    pickedAmmo: '+ ذخيرة',
    pickedMed: '+ إسعافات',
    pickedWeapon: 'تبديل:',
    akm: 'إيه كيه إم',
    shotgun: 'شوت جن',
    pistol: 'مسدس',
    fire: 'إطلاق',
    ads: 'تصويب',
    reload: 'تعبئة',
    jump: 'قفز',
    crouch: 'انحناء',
    swap: 'سلاح',
    grenade: 'قنبلة',
    ptt: 'تحدث',
    saveLayout: 'حفظ الترتيب',
    resetLayout: 'إعادة ضبط',
    layoutHint: 'اسحب أي زر أو قاعدة العصا لتغيير مكانها.',
    language: 'اللغة',
    quality: 'الجودة',
    q_low: 'منخفضة',
    q_medium: 'متوسطة',
    q_high: 'عالية',
    q_ultra: 'فائقة',
    sensitivity: 'حساسية التصويب',
    masterVol: 'الصوت الرئيسي',
    musicVol: 'الأجواء والموسيقى',
    sfxVol: 'المؤثرات',
    voiceVol: 'الأصوات والحوار',
    back: 'رجوع',
    createRoom: 'إنشاء غرفة',
    joinRoom: 'دخول غرفة',
    roomCode: 'كود الغرفة',
    ready: 'جاهز',
    unready: 'غير جاهز',
    startMatch: 'ابدأ المباراة',
    leaveRoom: 'مغادرة',
    players: 'الفريق',
    micOn: 'المايك شغال',
    micOff: 'المايك مكتوم',
    onlineNote: 'المزامنة المحلية بين النوافذ شغالة. ضيف رابط سيرفر WebSocket في الإعدادات للعب أونلاين.',
    serverUrl: 'رابط السيرفر (اختياري)',
    headshot: 'في الدماغ!',
    swapPrompt: 'التقاط',
    desktopHint: 'WASD حركة · ماوس نظر · يسار إطلاق · يمين تصويب · R تعبئة · مسافة قفز · C انحناء · Q سلاح · G قنبلة',
    offlineReady: 'اللعبة جاهزة بدون إنترنت',
    copyCode: 'تم نسخ الكود',
    rotateTitle: 'لف التليفون بالعرض',
    rotateMsg: 'اللعبة مصممة للعب بالعرض على التليفون لأفضل تحكم ورؤية.',
    rotateBtn: 'تشغيل بالعرض (ملء الشاشة)',
    rotateSkip: 'المتابعة بالطول',
  },
};

let currentLang = localStorage.getItem('nf_lang') || (navigator.language?.startsWith('ar') ? 'ar' : 'en');
const listeners = new Set();

export function getLang() {
  return currentLang;
}

export function t(key) {
  return STRINGS[currentLang]?.[key] ?? STRINGS.en[key] ?? key;
}

export function formatNum(n) {
  // Always return Western digits for ammo counter or crisp tactical numbers
  return String(Math.floor(n));
}

export function applyLanguage(lang) {
  currentLang = lang === 'ar' ? 'ar' : 'en';
  localStorage.setItem('nf_lang', currentLang);
  const html = document.documentElement;
  html.lang = currentLang;
  html.dir = currentLang === 'ar' ? 'rtl' : 'ltr';
  html.setAttribute('translate', 'no');
  document.body.dir = html.dir;
  document.body.classList.toggle('lang-ar', currentLang === 'ar');

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const k = el.getAttribute('data-i18n');
    if (k) el.textContent = t(k);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const k = el.getAttribute('data-i18n-placeholder');
    if (k) el.placeholder = t(k);
  });
  for (const fn of listeners) fn(currentLang);
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
