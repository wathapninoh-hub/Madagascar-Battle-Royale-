export type Lang = 'mg' | 'fr' | 'en';
export type Quality = 'low' | 'medium' | 'high' | 'ultra';

export interface Settings {
  lang: Lang;
  quality: Quality;
  fps: number; // 0 = unlimited
  adaptive: boolean;
  autoQuality: boolean;
  sens: number;
  fov: number;
  music: number;
  sfx: number;
  dayCycle: boolean;
}

export const QUALITY: Record<Quality, {
  pr: number; shadow: number; shadowSize: number; shadowRange: number; view: number; grass: number; grassR: number;
  clouds: number; aa: boolean; lod: number; bots: number; terrainDetail: boolean;
}> = {
  low: { pr: 0.75, shadow: 0, shadowSize: 0, shadowRange: 0, view: 260, grass: 0.25, grassR: 38, clouds: 8, aa: false, lod: 70, bots: 19, terrainDetail: false },
  medium: { pr: 1.25, shadow: 1, shadowSize: 1536, shadowRange: 65, view: 450, grass: 0.6, grassR: 65, clouds: 20, aa: false, lod: 140, bots: 29, terrainDetail: true },
  high: { pr: 1.6, shadow: 1, shadowSize: 3072, shadowRange: 85, view: 650, grass: 0.9, grassR: 85, clouds: 30, aa: true, lod: 200, bots: 39, terrainDetail: true },
  ultra: { pr: 2.0, shadow: 1, shadowSize: 4096, shadowRange: 120, view: 950, grass: 1, grassR: 115, clouds: 46, aa: true, lod: 280, bots: 49, terrainDetail: true },
};

const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

export const defaultSettings = (): Settings => ({
  lang: (navigator.language || 'en').startsWith('fr') ? 'fr' : (navigator.language || '').startsWith('mg') ? 'mg' : 'en',
  quality: 'ultra',
  fps: 60,
  adaptive: true,
  autoQuality: true,
  sens: 1,
  fov: 75,
  music: 0.6,
  sfx: 0.8,
  dayCycle: true,
});

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem('mbr3d-settings');
    if (raw) return { ...defaultSettings(), ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return defaultSettings();
}
export function saveSettings(s: Settings) {
  try { localStorage.setItem('mbr3d-settings', JSON.stringify(s)); } catch { /* ignore */ }
}
export const IS_MOBILE = isMobile || (typeof window !== 'undefined' && 'ontouchstart' in window && window.innerWidth < 1100);

type Dict = Record<string, string>;
const en: Dict = {
  title1: 'MADAGASCAR', title2: 'BATTLE ROYALE', tagline: 'Fight for the Red Island',
  loading: 'LOADING', building: 'Building the island…', tapStart: 'TAP TO ENTER', skip: 'SKIP',
  play: 'PLAY', solo: 'SOLO BATTLE ROYALE', soloD: '30 fighters. One survivor. Shrinking zone.',
  training: 'TRAINING', trainingD: 'Free roam at the range with every weapon and infinite ammo.',
  survival: 'SURVIVAL', survivalD: 'Hold out against endless waves of AI soldiers.',
  target: 'TARGET PRACTICE', targetD: '60 seconds. Hit as many targets as you can.',
  settings: 'SETTINGS', language: 'Language', graphics: 'Graphics', fpsLimit: 'FPS limit', unlimited: 'Unlimited',
  adaptive: 'Adaptive resolution', autoQuality: 'Auto quality (smooth)', sens: 'Look sensitivity', fov: 'Field of view', music: 'Music', sfx: 'Effects',
  dayCycle: 'Day / night cycle', back: 'BACK', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra',
  howto: 'HOW TO PLAY', resume: 'RESUME', quit: 'QUIT TO MENU', paused: 'PAUSED',
  alive: 'ALIVE', kills: 'KILLS', health: 'HEALTH', armor: 'ARMOR', inventory: 'INVENTORY', map: 'MAP', close: 'CLOSE',
  victory: 'VICTORY', champion: 'WINNER WINNER — MALAGASY DINNER!', defeat: 'ELIMINATED', placement: 'Placement',
  survived: 'Survived', playAgain: 'PLAY AGAIN', menu: 'MAIN MENU', damage: 'Damage dealt', accuracy: 'Accuracy', headshots: 'Headshots',
  zoneWait: 'Zone closes in', zoneShrink: 'Zone is shrinking', zoneFinal: 'Final zone', outside: 'You are outside the safe zone!',
  pickup: 'Pick up', use: 'USE', reload: 'Reloading…', noAmmo: 'No ammo', ammo: 'Ammo', weapons: 'Weapons', items: 'Items',
  bandage: 'Bandage', medkit: 'Medkit', vest: 'Body armor', helmet: 'Helmet', wave: 'WAVE', score: 'SCORE', time: 'TIME',
  eliminated: 'eliminated', you: 'You', sprint: 'Sprint', ctrlMove: 'WASD – move', ctrlLook: 'Mouse – look / aim', ctrlFire: 'LMB fire · RMB aim',
  ctrlMisc: 'R reload · 1-5 weapons · E pick up · H heal · M map · I inventory · Shift sprint · C crouch · Space jump',
  ctrlTouch: 'Touch: left stick moves, drag right side to look, buttons to fire, aim, jump and more.',
  charName: 'RAKOTO "FOSA"', charRole: 'Ranger · Highland Unit', fullscreen: 'Fullscreen', healing: 'Healing…',
  waveClear: 'Wave cleared!', nextWave: 'Next wave incoming', hits: 'Hits', finalScore: 'Final score', gameOver: 'TIME UP', mission: 'MISSION',
  picked: 'Picked up', fists: 'Knife', dropped: 'Weapon swapped', airdrop: 'Supply drop landed!', zoneSafe: 'Safe zone', start: 'Match starts in',
  go: 'FIGHT!', tapAgain: 'Tap to resume', credits: 'Made with Three.js · Fictional weapons · Tanière Studio',
};
const fr: Dict = {
  ...en,
  tagline: "Bats-toi pour l'Île Rouge", loading: 'CHARGEMENT', building: "Construction de l'île…", tapStart: 'TOUCHER POUR ENTRER', skip: 'PASSER',
  play: 'JOUER', solo: 'BATTLE ROYALE SOLO', soloD: '30 combattants. Un seul survivant. Zone rétrécissante.',
  training: 'ENTRAÎNEMENT', trainingD: "Libre au champ de tir avec toutes les armes et munitions infinies.",
  survival: 'SURVIE', survivalD: "Résiste à des vagues infinies de soldats IA.",
  target: 'TIR SUR CIBLES', targetD: '60 secondes. Touche un maximum de cibles.',
  settings: 'PARAMÈTRES', language: 'Langue', graphics: 'Graphismes', fpsLimit: 'Limite FPS', unlimited: 'Illimité',
  adaptive: 'Résolution adaptative', autoQuality: 'Qualité automatique (fluide)', sens: 'Sensibilité', fov: 'Champ de vision', music: 'Musique', sfx: 'Effets',
  dayCycle: 'Cycle jour / nuit', back: 'RETOUR', low: 'Bas', medium: 'Moyen', high: 'Élevé', ultra: 'Ultra',
  howto: 'COMMENT JOUER', resume: 'REPRENDRE', quit: 'QUITTER AU MENU', paused: 'PAUSE',
  alive: 'EN VIE', kills: 'ÉLIMS', health: 'VIE', armor: 'ARMURE', inventory: 'INVENTAIRE', map: 'CARTE', close: 'FERMER',
  victory: 'VICTOIRE', champion: 'TOP 1 — TU ES LE CHAMPION !', defeat: 'ÉLIMINÉ', placement: 'Classement',
  survived: 'Survécu', playAgain: 'REJOUER', menu: 'MENU PRINCIPAL', damage: 'Dégâts infligés', accuracy: 'Précision', headshots: 'Tirs à la tête',
  zoneWait: 'La zone se ferme dans', zoneShrink: 'La zone rétrécit', zoneFinal: 'Zone finale', outside: 'Tu es hors de la zone sûre !',
  pickup: 'Ramasser', use: 'UTILISER', reload: 'Rechargement…', noAmmo: 'Plus de munitions', ammo: 'Munitions', weapons: 'Armes', items: 'Objets',
  bandage: 'Bandage', medkit: 'Trousse de soin', vest: 'Gilet pare-balles', helmet: 'Casque', wave: 'VAGUE', score: 'SCORE', time: 'TEMPS',
  eliminated: 'a éliminé', you: 'Toi', sprint: 'Sprint', ctrlMove: 'ZQSD / WASD – déplacement', ctrlLook: 'Souris – viser', ctrlFire: 'Clic G tirer · Clic D viser',
  ctrlMisc: 'R recharger · 1-5 armes · E ramasser · H soigner · M carte · I inventaire · Maj sprint · C accroupi · Espace saut',
  ctrlTouch: "Tactile : stick gauche pour bouger, glisse à droite pour viser, boutons pour tirer, sauter, etc.",
  charRole: 'Ranger · Unité des Hautes Terres', fullscreen: 'Plein écran', healing: 'Soin en cours…',
  waveClear: 'Vague terminée !', nextWave: 'Prochaine vague', hits: 'Touches', finalScore: 'Score final', gameOver: 'TEMPS ÉCOULÉ', mission: 'MISSION',
  picked: 'Ramassé', fists: 'Couteau', dropped: 'Arme échangée', airdrop: 'Largage atterri !', zoneSafe: 'Zone sûre', start: 'Le match commence dans', go: 'AU COMBAT !', tapAgain: 'Touche pour reprendre',
};
const mg: Dict = {
  ...en,
  tagline: 'Miady ho an’ny Nosy Mena', loading: 'MANAMBATRA', building: 'Manorina ny nosy…', tapStart: 'ENTANA HIDITRA', skip: 'HADIO',
  play: 'MILALAO', solo: 'BATTLE ROYALE TOKANA', soloD: '30 mpiady. Iray ihany no velona. Faritra mihena.',
  training: 'FANOHANANA', trainingD: 'Malalaka any amin’ny toeram-pitifirana, fiadiana rehetra, bala tsy mety lany.',
  survival: 'FIVELOMANA', survivalD: 'Mahandro amin’ny hamaivanan’ny miaramila AI tsy misy farany.',
  target: 'FITIFIRANA SIBY', targetD: '60 segondra. Kapoka siby betsaka araka izay azo.',
  settings: 'FANDRESENA', language: 'Fiteny', graphics: 'Sary', fpsLimit: 'Fetran’ny FPS', unlimited: 'Tsy voafetra',
  adaptive: 'Famintinana mifanaraka', autoQuality: 'Kalitao mandeha ho azy (tsy mram)', sens: 'Fahatsapana', fov: 'Sehatra fahitana', music: 'Mozika', sfx: 'Feo',
  dayCycle: 'Tsingerin’andro / alina', back: 'HIVERINA', low: 'Ambany', medium: 'Antonony', high: 'Avo', ultra: 'Ultra',
  howto: 'FOMBA FILALAOANA', resume: 'TOHIZINA', quit: 'MIFIDY MENU', paused: 'NAMPIHATSIKA',
  alive: 'VELONA', kills: 'NAFAKA', health: 'ZON’ANDRO', armor: 'ARMURA', inventory: 'FITENENANA', map: 'LAHATSARY', close: 'HAKATONA',
  victory: 'REHEFA NANDRESY', champion: 'TOP 1 — ILAY MPINDRESY!', defeat: 'NAFAKA', placement: 'Laharana',
  survived: 'Velona', playAgain: 'HILALAO FA', menu: 'MENU lehibe', damage: 'Fahavoazana', accuracy: 'Fahamarinana', headshots: 'Tifitra loha',
  zoneWait: 'Hikatona ny faritra afaka', zoneShrink: 'Mihena ny faritra', zoneFinal: 'Faritra farany', outside: 'Any ivelan’ny faritra azo antoka ianao!',
  pickup: 'Alaivo', use: 'ANARAO', reload: 'Mameno…', noAmmo: 'Tsy misy bala', ammo: 'Bala', weapons: 'Fiadiana', items: 'Zavatra',
  bandage: 'Tamba', medkit: 'Kitapo fanafody', vest: 'Akanjo fiarovana', helmet: 'Sorona', wave: 'RIAKA', score: 'FANDALINANA', time: 'ORA',
  eliminated: 'namono', you: 'Ianao', sprint: 'Mihazakazaka', ctrlMove: 'WASD – mandeha', ctrlLook: 'Totozy – mijery', ctrlFire: 'Kitiho havia tifitra · Kitiho havanana tendry',
  charRole: 'Ranger · Vondrom-pahavitana', fullscreen: 'Efijery feno', healing: 'Manasitrana…', waveClear: 'Voafafa ny riaka!', nextWave: 'Ho avy ny riaka manaraka',
  hits: 'Kapoka', finalScore: 'Isa farany', gameOver: 'VITA NY ORA', mission: 'ASA', picked: 'Naka', fists: 'Antsy', dropped: 'Novaina ny fiadiana', start: 'Hanomboka ny lalao afaka', go: 'MIADY!', tapAgain: 'Tehirizo hanohy',
};
const DICTS: Record<Lang, Dict> = { en, fr, mg };
export function tr(lang: Lang, key: string) {
  return DICTS[lang][key] ?? en[key] ?? key;
}
