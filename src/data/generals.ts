import { GameState, GeneralRuntimeState, UnitClass } from '../core/types.js';
import { hasAnyTech } from '../core/systems/tech.js';

export type GeneralTier = 'legendary' | 'elite' | 'commander';

export type ActiveGeneralSkillId =
  | 'forced_march'
  | 'last_stand'
  | 'grand_barrage'
  | 'rally_banner'
  | 'cavalry_charge'
  | 'field_hospital';

export interface ActiveGeneralSkillDef {
  id: ActiveGeneralSkillId;
  icon: string;
  name: string;
  cooldown: number;
  summary: string;
}

export const ACTIVE_GENERAL_SKILLS: Record<ActiveGeneralSkillId, ActiveGeneralSkillDef> = {
  forced_march: {
    id: 'forced_march',
    icon: '🥾',
    name: 'Zorunlu Yürüyüş',
    cooldown: 5,
    summary: 'Bu tur +2 Hareket Puanı kazandırır.',
  },
  last_stand: {
    id: 'last_stand',
    icon: '🛡',
    name: 'Son Direniş',
    cooldown: 6,
    summary: '1 tur bozgun bağışıklığı ve +%15 savunma sağlar.',
  },
  grand_barrage: {
    id: 'grand_barrage',
    icon: '💣',
    name: 'Büyük Batarya',
    cooldown: 5,
    summary: 'Bu tur topçu/donanma saldırısı +%25 ve kale hasarı +%30 artar.',
  },
  rally_banner: {
    id: 'rally_banner',
    icon: '🚩',
    name: 'Sancak Altında',
    cooldown: 4,
    summary: 'Birliğe ve 1 kare çevredeki tüm dost birliklere +20 Moral verir.',
  },
  cavalry_charge: {
    id: 'cavalry_charge',
    icon: '⚡',
    name: 'Süvari Hücumu',
    cooldown: 5,
    summary: 'Tek saldırılık +%28 hücum bonusu sağlar.',
  },
  field_hospital: {
    id: 'field_hospital',
    icon: '✚',
    name: 'Sahra Hastanesi',
    cooldown: 6,
    summary: 'Birliğe ve komşu dost birliklere +15 HP sahra iyileştirmesi sağlar.',
  },
};

export const GENERAL_RANKS = [
  { level: 1 as const, minXp: 0, title: 'Tuğgeneral', bonusDesc: 'Başlangıç özellikleri' },
  { level: 2 as const, minXp: 50, title: 'Tümgeneral', bonusDesc: '+8 Moral bonusu' },
  { level: 3 as const, minXp: 120, title: 'Korgeneral', bonusDesc: 'Ek pasif yetenek açılır' },
  { level: 4 as const, minXp: 220, title: 'Orgeneral', bonusDesc: 'Komuta aurası +%4 güçlenir' },
  { level: 5 as const, minXp: 350, title: 'Mareşal', bonusDesc: '+%8 tüm sınıf ustalığı & -1 CD' },
] as const;

export const GENERAL_ACTIVE_SKILL_MAP: Record<string, { active: ActiveGeneralSkillId; lv3Skill: GeneralSkillId }> = {
  napoleon: { active: 'grand_barrage', lv3Skill: 'staff_precision' },
  davout: { active: 'last_stand', lv3Skill: 'unbreakable' },
  murat: { active: 'cavalry_charge', lv3Skill: 'imperial_aura' },
  blucher: { active: 'cavalry_charge', lv3Skill: 'imperial_aura' },
  scharnhorst: { active: 'forced_march', lv3Skill: 'iron_square' },
  moltke: { active: 'grand_barrage', lv3Skill: 'siege_master' },
  wellington: { active: 'last_stand', lv3Skill: 'imperial_aura' },
  nelson: { active: 'grand_barrage', lv3Skill: 'staff_precision' },
  uxbridge: { active: 'cavalry_charge', lv3Skill: 'inspiring_march' },
  alemdar: { active: 'rally_banner', lv3Skill: 'iron_square' },
  tepedelenli: { active: 'forced_march', lv3Skill: 'unbreakable' },
  cezzar: { active: 'grand_barrage', lv3Skill: 'iron_square' },
  archduke_charles: { active: 'rally_banner', lv3Skill: 'unbreakable' },
  radetzky: { active: 'forced_march', lv3Skill: 'iron_square' },
  kutuzov: { active: 'field_hospital', lv3Skill: 'imperial_aura' },
  bagration: { active: 'cavalry_charge', lv3Skill: 'staff_precision' },
  castanos: { active: 'last_stand', lv3Skill: 'unbreakable' },
  eugene: { active: 'cavalry_charge', lv3Skill: 'staff_precision' },
  wrede: { active: 'rally_banner', lv3Skill: 'iron_square' },
  bernadotte: { active: 'forced_march', lv3Skill: 'imperial_aura' },
  massena: { active: 'forced_march', lv3Skill: 'staff_precision' },
  ney: { active: 'cavalry_charge', lv3Skill: 'staff_precision' },
  lannes: { active: 'forced_march', lv3Skill: 'staff_precision' },
  collingwood: { active: 'grand_barrage', lv3Skill: 'staff_precision' },
  moore: { active: 'forced_march', lv3Skill: 'staff_precision' },
  picton: { active: 'last_stand', lv3Skill: 'staff_precision' },
  gneisenau: { active: 'forced_march', lv3Skill: 'imperial_aura' },
  yorck: { active: 'last_stand', lv3Skill: 'staff_precision' },
  omer_lutfi: { active: 'rally_banner', lv3Skill: 'imperial_aura' },
  gazi_osman: { active: 'last_stand', lv3Skill: 'staff_precision' },
  kucuk_huseyin: { active: 'grand_barrage', lv3Skill: 'staff_precision' },
  schwarzenberg: { active: 'rally_banner', lv3Skill: 'imperial_aura' },
  jellacic: { active: 'cavalry_charge', lv3Skill: 'staff_precision' },
  tegetthoff: { active: 'grand_barrage', lv3Skill: 'staff_precision' },
  barclay: { active: 'field_hospital', lv3Skill: 'imperial_aura' },
  platov: { active: 'cavalry_charge', lv3Skill: 'staff_precision' },
  nakhimov: { active: 'grand_barrage', lv3Skill: 'staff_precision' },
  palafox: { active: 'last_stand', lv3Skill: 'staff_precision' },
  gravina: { active: 'grand_barrage', lv3Skill: 'staff_precision' },
  garibaldi: { active: 'rally_banner', lv3Skill: 'staff_precision' },
  la_marmora: { active: 'grand_barrage', lv3Skill: 'staff_precision' },
  deroy: { active: 'last_stand', lv3Skill: 'staff_precision' },
  thielmann: { active: 'cavalry_charge', lv3Skill: 'staff_precision' },
  adlercreutz: { active: 'forced_march', lv3Skill: 'staff_precision' },
  bille: { active: 'grand_barrage', lv3Skill: 'staff_precision' },
  karadjordje: { active: 'rally_banner', lv3Skill: 'iron_square' },
};

export type GeneralSkillId =
  | 'grand_battery'
  | 'siege_master'
  | 'iron_square'
  | 'blitz_charge'
  | 'imperial_aura'
  | 'unbreakable'
  | 'winter_logistics'
  | 'naval_supremacy'
  | 'ambush_tactics'
  | 'staff_precision'
  | 'inspiring_march';

export interface GeneralSkillDef {
  id: GeneralSkillId;
  icon: string;
  name: string;
  summary: string;
}

export const GENERAL_SKILLS: Record<GeneralSkillId, GeneralSkillDef> = {
  grand_battery: {
    id: 'grand_battery',
    icon: '💣',
    name: 'İmparatorluk Bataryası',
    summary: 'Topçu saldırısı +%18, düşman moraline +%25 ekstra darbe',
  },
  siege_master: {
    id: 'siege_master',
    icon: '🏰',
    name: 'Kuşatma Ustası',
    summary: 'Şehir & Yıldız Kale savunmasının %35’ini deler, şehre +%20 hasar',
  },
  iron_square: {
    id: 'iron_square',
    icon: '🛡',
    name: 'Demir Kare',
    summary: 'Savunma +%22; düşman süvari hücumundan -%40 daha az hasar',
  },
  blitz_charge: {
    id: 'blitz_charge',
    icon: '⚡',
    name: 'Yıldırım Hücumu',
    summary: 'Taarruzda +%20 hasar; düşman karşı ateşini -%35 kırar',
  },
  imperial_aura: {
    id: 'imperial_aura',
    icon: '👑',
    name: 'İmparatorluk Aurası',
    summary: '1 kare çevredeki tüm dost birliklere +%12 saldırı/savunma & +5 moral/tur',
  },
  unbreakable: {
    id: 'unbreakable',
    icon: '🔥',
    name: 'Kırılmaz İrade',
    summary: 'Asla bozguna uğramaz, -%45 moral kaybı, her tur +12 moral yeniler',
  },
  winter_logistics: {
    id: 'winter_logistics',
    icon: '❄',
    name: 'Derin Lojistik',
    summary: 'Savunma +%15; ikmal kesilse bile yıpranma yarı yarıya düşer',
  },
  naval_supremacy: {
    id: 'naval_supremacy',
    icon: '⚓',
    name: 'Deniz Hâkimiyeti',
    summary: 'Donanma saldırısı +%25, kıyı bombardımanı +%20',
  },
  ambush_tactics: {
    id: 'ambush_tactics',
    icon: '🌲',
    name: 'Dağ & Orman Pususu',
    summary: 'Orman ve tepe arazisinde +%22 saldırı ve savunma',
  },
  staff_precision: {
    id: 'staff_precision',
    icon: '📐',
    name: 'Genelkurmay Disiplini',
    summary: 'Tüm sınıflarda +%10 saldırı/savunma, karşı ateş +%20',
  },
  inspiring_march: {
    id: 'inspiring_march',
    icon: '🥾',
    name: 'Zorlu Yürüyüş',
    summary: 'Yürüyüş düzenindeki savunma cezasını yarıya indirir, hızlı manevra',
  },
};

export interface GeneralRatings {
  infantry: number; // 0..5 (Asker)
  cavalry: number; // 0..5 (At / Süvari)
  artillery: number; // 0..5 (Top)
  naval: number; // 0..5 (Deniz)
}

export interface GeneralDef {
  id: string;
  name: string;
  shortName: string;
  title: string;
  nationId: string;
  tier: GeneralTier;
  stars: 2 | 3 | 4 | 5;
  isGenerated?: boolean;
  primaryBranch?: OfficerBranch;
  maxPotentialStars?: 3 | 4 | 5;
  ratings: GeneralRatings;
  hpBonus: number;
  mpBonus: number;
  auraBonus: number;
  skills: GeneralSkillId[];
  goldCost: number;
  bio: string;
}

export const GENERALS: Record<string, GeneralDef> = {
  // ===== FRANSA =====
  napoleon: {
    id: 'napoleon',
    name: 'Napolyon Bonapart',
    shortName: 'Napolyon',
    title: 'İmparator & Başkomutan',
    nationId: 'france',
    tier: 'legendary',
    stars: 5,
    ratings: { infantry: 4, cavalry: 3, artillery: 5, naval: 1 },
    hpBonus: 90,
    mpBonus: 2,
    auraBonus: 0.12,
    skills: ['grand_battery', 'imperial_aura', 'siege_master'],
    goldCost: 240,
    bio: 'Grande Armée başkomutanı. Topçu ve büyük meydan muharebelerinde rakipsizdir.',
  },
  davout: {
    id: 'davout',
    name: 'Louis-Nicolas Davout',
    shortName: 'Davout',
    title: 'Demir Mareşal',
    nationId: 'france',
    tier: 'elite',
    stars: 4,
    ratings: { infantry: 5, cavalry: 2, artillery: 3, naval: 0 },
    hpBonus: 65,
    mpBonus: 0,
    auraBonus: 0.06,
    skills: ['iron_square', 'staff_precision'],
    goldCost: 170,
    bio: 'Auerstedt galibi. Hiç yenilmemiş disiplinli piyade komutanı.',
  },
  murat: {
    id: 'murat',
    name: 'Joachim Murat',
    shortName: 'Murat',
    title: 'Süvari Mareşali',
    nationId: 'france',
    tier: 'elite',
    stars: 4,
    ratings: { infantry: 2, cavalry: 5, artillery: 1, naval: 0 },
    hpBonus: 65,
    mpBonus: 1,
    auraBonus: 0,
    skills: ['blitz_charge', 'inspiring_march'],
    goldCost: 165,
    bio: 'Yıldırım süvari hücumlarıyla düşman hatlarını yarar.',
  },

  // ===== PRUSYA =====
  blucher: {
    id: 'blucher',
    name: 'Gebhard von Blücher',
    shortName: 'Blücher',
    title: 'Mareşal Vorwärts',
    nationId: 'prussia',
    tier: 'legendary',
    stars: 5,
    ratings: { infantry: 4, cavalry: 5, artillery: 2, naval: 0 },
    hpBonus: 90,
    mpBonus: 1,
    auraBonus: 0.1,
    skills: ['blitz_charge', 'unbreakable', 'inspiring_march'],
    goldCost: 225,
    bio: 'Durmaksızın ileri taarruz eden efsanevi Prusya mareşali.',
  },
  scharnhorst: {
    id: 'scharnhorst',
    name: 'Gerhard von Scharnhorst',
    shortName: 'Scharnhorst',
    title: 'Genelkurmay Mimarı',
    nationId: 'prussia',
    tier: 'elite',
    stars: 4,
    ratings: { infantry: 4, cavalry: 2, artillery: 4, naval: 0 },
    hpBonus: 65,
    mpBonus: 0,
    auraBonus: 0.08,
    skills: ['staff_precision', 'imperial_aura'],
    goldCost: 175,
    bio: 'Prusya ordusunu modernleştiren kurmay deha.',
  },
  moltke: {
    id: 'moltke',
    name: 'Helmuth von Moltke',
    shortName: 'Moltke',
    title: 'Strateji Üstadı',
    nationId: 'prussia',
    tier: 'elite',
    stars: 4,
    ratings: { infantry: 4, cavalry: 2, artillery: 5, naval: 0 },
    hpBonus: 65,
    mpBonus: 1,
    auraBonus: 0.06,
    skills: ['grand_battery', 'staff_precision'],
    goldCost: 185,
    bio: 'Topçu ve demiryolu koordinasyonunda öncü kurmay.',
  },

  // ===== BÜYÜK BRİTANYA =====
  wellington: {
    id: 'wellington',
    name: 'Wellington Dükü',
    shortName: 'Wellington',
    title: 'Demir Dük',
    nationId: 'britain',
    tier: 'legendary',
    stars: 5,
    ratings: { infantry: 5, cavalry: 3, artillery: 3, naval: 2 },
    hpBonus: 90,
    mpBonus: 0,
    auraBonus: 0.1,
    skills: ['iron_square', 'unbreakable', 'staff_precision'],
    goldCost: 230,
    bio: 'Kare düzeni ve tepe savunmasının efsanevi ustası.',
  },
  nelson: {
    id: 'nelson',
    name: 'Amiral Horatio Nelson',
    shortName: 'Nelson',
    title: 'Kraliyet Amirali',
    nationId: 'britain',
    tier: 'legendary',
    stars: 5,
    ratings: { infantry: 1, cavalry: 0, artillery: 4, naval: 5 },
    hpBonus: 90,
    mpBonus: 1,
    auraBonus: 0.12,
    skills: ['naval_supremacy', 'imperial_aura', 'unbreakable'],
    goldCost: 220,
    bio: 'Trafalgar kahramanı. Denizlerde mutlak üstünlük sağlar.',
  },
  uxbridge: {
    id: 'uxbridge',
    name: 'Lord Uxbridge',
    shortName: 'Uxbridge',
    title: 'Süvari Komutanı',
    nationId: 'britain',
    tier: 'commander',
    stars: 3,
    ratings: { infantry: 2, cavalry: 4, artillery: 1, naval: 0 },
    hpBonus: 45,
    mpBonus: 1,
    auraBonus: 0,
    skills: ['blitz_charge'],
    goldCost: 130,
    bio: 'İngiliz ağır süvari hücumlarının gözü pek lideri.',
  },

  // ===== OSMANLI İMPARATORLUĞU =====
  alemdar: {
    id: 'alemdar',
    name: 'Alemdar Mustafa Paşa',
    shortName: 'Alemdar Paşa',
    title: 'Serdar-ı Ekrem',
    nationId: 'ottoman',
    tier: 'legendary',
    stars: 5,
    ratings: { infantry: 5, cavalry: 3, artillery: 4, naval: 1 },
    hpBonus: 90,
    mpBonus: 0,
    auraBonus: 0.12,
    skills: ['unbreakable', 'siege_master', 'imperial_aura'],
    goldCost: 225,
    bio: 'Nizam-ı Cedid savunucusu, Tuna cephesinin sarsılmaz başkomutanı.',
  },
  tepedelenli: {
    id: 'tepedelenli',
    name: 'Tepedelenli Ali Paşa',
    shortName: 'Ali Paşa',
    title: 'Yanya Aslanı',
    nationId: 'ottoman',
    tier: 'elite',
    stars: 4,
    ratings: { infantry: 4, cavalry: 4, artillery: 2, naval: 1 },
    hpBonus: 65,
    mpBonus: 1,
    auraBonus: 0,
    skills: ['ambush_tactics', 'blitz_charge'],
    goldCost: 165,
    bio: 'Balkan dağlarında hızlı manevra ve pusu ustası.',
  },
  cezzar: {
    id: 'cezzar',
    name: 'Kaptan-ı Derya Hüseyin Paşa',
    shortName: 'Hüseyin Paşa',
    title: 'Kaptan-ı Derya',
    nationId: 'ottoman',
    tier: 'elite',
    stars: 4,
    ratings: { infantry: 2, cavalry: 0, artillery: 3, naval: 5 },
    hpBonus: 65,
    mpBonus: 1,
    auraBonus: 0.06,
    skills: ['naval_supremacy', 'siege_master'],
    goldCost: 170,
    bio: 'Osmanlı donanmasını modernize eden Doğu Akdeniz amirali.',
  },

  // ===== AVUSTURYA =====
  archduke_charles: {
    id: 'archduke_charles',
    name: 'Arşidük Karl',
    shortName: 'Arşidük Karl',
    title: 'Habsburg Başkomutanı',
    nationId: 'austria',
    tier: 'legendary',
    stars: 5,
    ratings: { infantry: 5, cavalry: 3, artillery: 4, naval: 0 },
    hpBonus: 90,
    mpBonus: 0,
    auraBonus: 0.12,
    skills: ['iron_square', 'staff_precision', 'imperial_aura'],
    goldCost: 225,
    bio: 'Aspern-Essling’de Napolyon’u durduran disiplinli mareşal.',
  },
  radetzky: {
    id: 'radetzky',
    name: 'Josef Radetzky',
    shortName: 'Radetzky',
    title: 'İmparatorluk Mareşali',
    nationId: 'austria',
    tier: 'elite',
    stars: 4,
    ratings: { infantry: 3, cavalry: 4, artillery: 3, naval: 0 },
    hpBonus: 65,
    mpBonus: 1,
    auraBonus: 0.06,
    skills: ['blitz_charge', 'staff_precision'],
    goldCost: 170,
    bio: 'Yüksek manevra kabiliyeti ve kurmay zekâsıyla tanınır.',
  },

  // ===== RUSYA =====
  kutuzov: {
    id: 'kutuzov',
    name: 'Mihail Kutuzov',
    shortName: 'Kutuzov',
    title: 'Rusya Mareşali',
    nationId: 'russia',
    tier: 'legendary',
    stars: 5,
    ratings: { infantry: 5, cavalry: 2, artillery: 4, naval: 0 },
    hpBonus: 90,
    mpBonus: 0,
    auraBonus: 0.1,
    skills: ['winter_logistics', 'iron_square', 'unbreakable'],
    goldCost: 225,
    bio: 'Derin savunma ve yıpratma stratejisinin usta başkomutanı.',
  },
  bagration: {
    id: 'bagration',
    name: 'Pyotr Bagration',
    shortName: 'Bagration',
    title: 'Taarruz Prensi',
    nationId: 'russia',
    tier: 'elite',
    stars: 4,
    ratings: { infantry: 4, cavalry: 4, artillery: 2, naval: 0 },
    hpBonus: 65,
    mpBonus: 1,
    auraBonus: 0,
    skills: ['blitz_charge', 'unbreakable'],
    goldCost: 165,
    bio: 'Öncü hücumları ve kırılmaz cesaretiyle düşmanı sarsar.',
  },

  // ===== BÖLGESEL DEVLETLER =====
  castanos: {
    id: 'castanos',
    name: 'Francisco Castaños',
    shortName: 'Castaños',
    title: 'İspanya Generali',
    nationId: 'spain',
    tier: 'commander',
    stars: 3,
    ratings: { infantry: 4, cavalry: 2, artillery: 2, naval: 1 },
    hpBonus: 45,
    mpBonus: 0,
    auraBonus: 0,
    skills: ['ambush_tactics'],
    goldCost: 130,
    bio: 'Bailén galibi İspanyol komutan.',
  },
  eugene: {
    id: 'eugene',
    name: 'Eugène de Beauharnais',
    shortName: 'Beauharnais',
    title: 'İtalya Genel Valisi',
    nationId: 'italy',
    tier: 'elite',
    stars: 4,
    ratings: { infantry: 3, cavalry: 4, artillery: 3, naval: 1 },
    hpBonus: 65,
    mpBonus: 1,
    auraBonus: 0,
    skills: ['blitz_charge', 'inspiring_march'],
    goldCost: 155,
    bio: 'İtalya Krallığı ordularının genç ve dinamik komutanı.',
  },
  wrede: {
    id: 'wrede',
    name: 'Karl von Wrede',
    shortName: 'Wrede',
    title: 'Bavyera Mareşali',
    nationId: 'rhine',
    tier: 'commander',
    stars: 3,
    ratings: { infantry: 4, cavalry: 2, artillery: 3, naval: 0 },
    hpBonus: 45,
    mpBonus: 0,
    auraBonus: 0,
    skills: ['staff_precision'],
    goldCost: 130,
    bio: 'Ren Konfederasyonu birliklerinin tecrübeli komutanı.',
  },
  bernadotte: {
    id: 'bernadotte',
    name: 'Jean-Baptiste Bernadotte',
    shortName: 'Bernadotte',
    title: 'Kuzey Mareşali',
    nationId: 'sweden',
    tier: 'elite',
    stars: 4,
    ratings: { infantry: 4, cavalry: 3, artillery: 3, naval: 2 },
    hpBonus: 65,
    mpBonus: 0,
    auraBonus: 0.06,
    skills: ['staff_precision', 'ambush_tactics'],
    goldCost: 160,
    bio: 'Kuzey Avrupa cephesinin dengeli ve kurnaz komutanı.',
  },
  massena: {
    id: 'massena', nationId: 'france', name: 'André Masséna', shortName: 'Masséna',
    title: 'General', tier: 'elite', stars: 4,
    ratings: { infantry: 4, cavalry: 3, artillery: 2, naval: 1 },
    hpBonus: 65, mpBonus: 0, auraBonus: 0.06, goldCost: 160,
    skills: ['ambush_tactics'], bio: GENERAL_SKILLS.ambush_tactics.summary,
  },
  ney: {
    id: 'ney', nationId: 'france', name: 'Michel Ney', shortName: 'Ney',
    title: 'General', tier: 'elite', stars: 4,
    ratings: { infantry: 4, cavalry: 4, artillery: 2, naval: 1 },
    hpBonus: 65, mpBonus: 0, auraBonus: 0.06, goldCost: 160,
    skills: ['unbreakable', 'blitz_charge'], bio: GENERAL_SKILLS.unbreakable.summary,
  },
  lannes: {
    id: 'lannes', nationId: 'france', name: 'Jean Lannes', shortName: 'Lannes',
    title: 'General', tier: 'elite', stars: 4,
    ratings: { infantry: 4, cavalry: 3, artillery: 4, naval: 1 },
    hpBonus: 65, mpBonus: 0, auraBonus: 0.06, goldCost: 160,
    skills: ['siege_master', 'inspiring_march'], bio: GENERAL_SKILLS.siege_master.summary,
  },
  collingwood: {
    id: 'collingwood', nationId: 'britain', name: 'Cuthbert Collingwood', shortName: 'Collingwood',
    title: 'Amiral', tier: 'elite', stars: 4,
    ratings: { infantry: 2, cavalry: 1, artillery: 3, naval: 5 },
    hpBonus: 65, mpBonus: 0, auraBonus: 0.06, goldCost: 160,
    skills: ['naval_supremacy'], bio: GENERAL_SKILLS.naval_supremacy.summary,
  },
  moore: {
    id: 'moore', nationId: 'britain', name: 'Sir John Moore', shortName: 'Moore',
    title: 'General', tier: 'elite', stars: 4,
    ratings: { infantry: 5, cavalry: 2, artillery: 2, naval: 1 },
    hpBonus: 65, mpBonus: 0, auraBonus: 0.06, goldCost: 160,
    skills: ['ambush_tactics'], bio: GENERAL_SKILLS.ambush_tactics.summary,
  },
  picton: {
    id: 'picton', nationId: 'britain', name: 'Sir Thomas Picton', shortName: 'Picton',
    title: 'General', tier: 'commander', stars: 3,
    ratings: { infantry: 4, cavalry: 2, artillery: 1, naval: 0 },
    hpBonus: 45, mpBonus: 0, auraBonus: 0.04, goldCost: 100,
    skills: ['unbreakable'], bio: GENERAL_SKILLS.unbreakable.summary,
  },
  gneisenau: {
    id: 'gneisenau', nationId: 'prussia', name: 'August von Gneisenau', shortName: 'Gneisenau',
    title: 'General', tier: 'elite', stars: 4,
    ratings: { infantry: 4, cavalry: 3, artillery: 4, naval: 1 },
    hpBonus: 65, mpBonus: 0, auraBonus: 0.06, goldCost: 160,
    skills: ['staff_precision', 'inspiring_march'], bio: GENERAL_SKILLS.staff_precision.summary,
  },
  yorck: {
    id: 'yorck', nationId: 'prussia', name: 'Ludwig Yorck', shortName: 'Yorck',
    title: 'General', tier: 'commander', stars: 3,
    ratings: { infantry: 4, cavalry: 2, artillery: 2, naval: 0 },
    hpBonus: 45, mpBonus: 0, auraBonus: 0.04, goldCost: 100,
    skills: ['iron_square'], bio: GENERAL_SKILLS.iron_square.summary,
  },
  omer_lutfi: {
    id: 'omer_lutfi', nationId: 'ottoman', name: 'Ömer Lütfi Paşa', shortName: 'Ömer Lütfi',
    title: 'General', tier: 'elite', stars: 4,
    ratings: { infantry: 4, cavalry: 3, artillery: 3, naval: 1 },
    hpBonus: 65, mpBonus: 0, auraBonus: 0.06, goldCost: 160,
    skills: ['staff_precision'], bio: GENERAL_SKILLS.staff_precision.summary,
  },
  gazi_osman: {
    id: 'gazi_osman', nationId: 'ottoman', name: 'Gazi Osman Paşa', shortName: 'Gazi Osman',
    title: 'General', tier: 'elite', stars: 4,
    ratings: { infantry: 4, cavalry: 2, artillery: 3, naval: 1 },
    hpBonus: 65, mpBonus: 0, auraBonus: 0.06, goldCost: 160,
    skills: ['iron_square', 'unbreakable'], bio: GENERAL_SKILLS.iron_square.summary,
  },
  kucuk_huseyin: {
    id: 'kucuk_huseyin', nationId: 'ottoman', name: 'Küçük Hüseyin Paşa', shortName: 'Küçük Hüseyin',
    title: 'Amiral', tier: 'commander', stars: 3,
    ratings: { infantry: 1, cavalry: 1, artillery: 2, naval: 4 },
    hpBonus: 45, mpBonus: 0, auraBonus: 0.04, goldCost: 100,
    skills: ['naval_supremacy'], bio: GENERAL_SKILLS.naval_supremacy.summary,
  },
  schwarzenberg: {
    id: 'schwarzenberg', nationId: 'austria', name: 'Karl von Schwarzenberg', shortName: 'Schwarzenberg',
    title: 'General', tier: 'elite', stars: 4,
    ratings: { infantry: 4, cavalry: 4, artillery: 3, naval: 1 },
    hpBonus: 65, mpBonus: 0, auraBonus: 0.06, goldCost: 160,
    skills: ['imperial_aura', 'staff_precision'], bio: GENERAL_SKILLS.imperial_aura.summary,
  },
  jellacic: {
    id: 'jellacic', nationId: 'austria', name: 'Josip Jelačić', shortName: 'Jelačić',
    title: 'Süvari Generali', tier: 'commander', stars: 3,
    ratings: { infantry: 2, cavalry: 4, artillery: 1, naval: 0 },
    hpBonus: 45, mpBonus: 0, auraBonus: 0.04, goldCost: 100,
    skills: ['ambush_tactics'], bio: GENERAL_SKILLS.ambush_tactics.summary,
  },
  tegetthoff: {
    id: 'tegetthoff', nationId: 'austria', name: 'Wilhelm von Tegetthoff', shortName: 'Tegetthoff',
    title: 'Amiral', tier: 'elite', stars: 4,
    ratings: { infantry: 2, cavalry: 1, artillery: 3, naval: 5 },
    hpBonus: 65, mpBonus: 0, auraBonus: 0.06, goldCost: 160,
    skills: ['naval_supremacy'], bio: GENERAL_SKILLS.naval_supremacy.summary,
  },
  barclay: {
    id: 'barclay', nationId: 'russia', name: 'Barclay de Tolly', shortName: 'Tolly',
    title: 'General', tier: 'elite', stars: 4,
    ratings: { infantry: 4, cavalry: 3, artillery: 3, naval: 1 },
    hpBonus: 65, mpBonus: 0, auraBonus: 0.06, goldCost: 160,
    skills: ['winter_logistics', 'staff_precision'], bio: GENERAL_SKILLS.winter_logistics.summary,
  },
  platov: {
    id: 'platov', nationId: 'russia', name: 'Matvey Platov', shortName: 'Platov',
    title: 'Süvari Generali', tier: 'elite', stars: 4,
    ratings: { infantry: 2, cavalry: 5, artillery: 1, naval: 1 },
    hpBonus: 65, mpBonus: 0, auraBonus: 0.06, goldCost: 160,
    skills: ['blitz_charge'], bio: GENERAL_SKILLS.blitz_charge.summary,
  },
  nakhimov: {
    id: 'nakhimov', nationId: 'russia', name: 'Pavel Nakhimov', shortName: 'Nakhimov',
    title: 'Amiral', tier: 'commander', stars: 3,
    ratings: { infantry: 1, cavalry: 1, artillery: 2, naval: 4 },
    hpBonus: 45, mpBonus: 0, auraBonus: 0.04, goldCost: 100,
    skills: ['naval_supremacy'], bio: GENERAL_SKILLS.naval_supremacy.summary,
  },
  palafox: {
    id: 'palafox', nationId: 'spain', name: 'José de Palafox', shortName: 'Palafox',
    title: 'General', tier: 'commander', stars: 3,
    ratings: { infantry: 4, cavalry: 1, artillery: 2, naval: 0 },
    hpBonus: 45, mpBonus: 0, auraBonus: 0.04, goldCost: 100,
    skills: ['unbreakable'], bio: GENERAL_SKILLS.unbreakable.summary,
  },
  gravina: {
    id: 'gravina', nationId: 'spain', name: 'Federico Gravina', shortName: 'Gravina',
    title: 'Amiral', tier: 'commander', stars: 3,
    ratings: { infantry: 1, cavalry: 1, artillery: 2, naval: 4 },
    hpBonus: 45, mpBonus: 0, auraBonus: 0.04, goldCost: 100,
    skills: ['naval_supremacy'], bio: GENERAL_SKILLS.naval_supremacy.summary,
  },
  garibaldi: {
    id: 'garibaldi', nationId: 'italy', name: 'Giuseppe Garibaldi', shortName: 'Garibaldi',
    title: 'General', tier: 'elite', stars: 4,
    ratings: { infantry: 4, cavalry: 3, artillery: 2, naval: 2 },
    hpBonus: 65, mpBonus: 0, auraBonus: 0.06, goldCost: 160,
    skills: ['ambush_tactics', 'unbreakable'], bio: GENERAL_SKILLS.ambush_tactics.summary,
  },
  la_marmora: {
    id: 'la_marmora', nationId: 'italy', name: 'Alfonso La Marmora', shortName: 'Marmora',
    title: 'General', tier: 'commander', stars: 3,
    ratings: { infantry: 4, cavalry: 1, artillery: 3, naval: 0 },
    hpBonus: 45, mpBonus: 0, auraBonus: 0.04, goldCost: 100,
    skills: ['grand_battery'], bio: GENERAL_SKILLS.grand_battery.summary,
  },
  deroy: {
    id: 'deroy', nationId: 'rhine', name: 'Bernhard von Deroy', shortName: 'Deroy',
    title: 'General', tier: 'commander', stars: 3,
    ratings: { infantry: 4, cavalry: 2, artillery: 2, naval: 0 },
    hpBonus: 45, mpBonus: 0, auraBonus: 0.04, goldCost: 100,
    skills: ['iron_square'], bio: GENERAL_SKILLS.iron_square.summary,
  },
  thielmann: {
    id: 'thielmann', nationId: 'rhine', name: 'Johann von Thielmann', shortName: 'Thielmann',
    title: 'Süvari Generali', tier: 'commander', stars: 3,
    ratings: { infantry: 2, cavalry: 4, artillery: 1, naval: 0 },
    hpBonus: 45, mpBonus: 0, auraBonus: 0.04, goldCost: 100,
    skills: ['blitz_charge'], bio: GENERAL_SKILLS.blitz_charge.summary,
  },
  adlercreutz: {
    id: 'adlercreutz', nationId: 'sweden', name: 'Carl Johan Adlercreutz', shortName: 'Adlercreutz',
    title: 'General', tier: 'commander', stars: 3,
    ratings: { infantry: 4, cavalry: 2, artillery: 2, naval: 0 },
    hpBonus: 45, mpBonus: 0, auraBonus: 0.04, goldCost: 100,
    skills: ['winter_logistics'], bio: GENERAL_SKILLS.winter_logistics.summary,
  },
  bille: {
    id: 'bille', nationId: 'sweden', name: 'Steen Andersen Bille', shortName: 'Bille',
    title: 'Amiral', tier: 'commander', stars: 3,
    ratings: { infantry: 1, cavalry: 1, artillery: 2, naval: 4 },
    hpBonus: 45, mpBonus: 0, auraBonus: 0.04, goldCost: 100,
    skills: ['naval_supremacy'], bio: GENERAL_SKILLS.naval_supremacy.summary,
  },
  karadjordje: {
    id: 'karadjordje', nationId: 'serbia', name: 'Karađorđe Petrović', shortName: 'Karayorgi',
    title: 'Başvoyvoda', tier: 'elite', stars: 4,
    ratings: { infantry: 5, cavalry: 3, artillery: 2, naval: 0 },
    hpBonus: 65, mpBonus: 0, auraBonus: 0.07, goldCost: 140,
    skills: ['iron_square', 'inspiring_march'], bio: 'Birinci Sırp İsyanı lideri; Balkan dağ ve şehir savunmasında amansız komutan.',
  },
};

export type OfficerBranch = keyof GeneralRatings;
export const officerBranches = ['infantry','cavalry','artillery','naval'] as const;
export const officerCost = 170;

/** V14: Tüm tarihî generallerin göreve gelme yılları (başlangıçta 1806'da sahada olmayanlar kendi yıllarında açılır) */
export const GENERAL_ARRIVAL_YEAR: Record<string, number> = {
  // Fransa (1806: Napolyon, Davout, Murat)
  lannes: 1807,
  massena: 1809,
  ney: 1812,
  // Büyük Britanya (1806: Wellington, Nelson)
  collingwood: 1807,
  moore: 1808,
  picton: 1811,
  uxbridge: 1815,
  // Prusya (1806: Scharnhorst, Blücher)
  gneisenau: 1809,
  yorck: 1812,
  moltke: 1828,
  // Avusturya (1806: Arşidük Karl, Radetzky)
  schwarzenberg: 1811,
  jellacic: 1824,
  tegetthoff: 1836,
  // Osmanlı (1806: Alemdar, Tepedelenli, Cezzar)
  kucuk_huseyin: 1808,
  omer_lutfi: 1826,
  gazi_osman: 1838,
  // Rusya (1806: Kutuzov, Bagration)
  barclay: 1810,
  platov: 1812,
  nakhimov: 1824,
  // İspanya (1806: Castaños)
  palafox: 1808,
  gravina: 1810,
  // İtalya & Napoli (1806: Beauharnais)
  garibaldi: 1826,
  la_marmora: 1828,
  // Ren Konfederasyonu (1806: Wrede)
  deroy: 1809,
  thielmann: 1812,
  // İsveç & Danimarka (1806: Bernadotte)
  adlercreutz: 1809,
  bille: 1820,
};

export function getGeneralArrivalYear(id: string): number {
  return GENERAL_ARRIVAL_YEAR[id] ?? 1806;
}
const names: Record<string,[string,string]> = {
  france:['Louis Henri Émile Paul','Morel Bernard Lefèvre Laurent'],
  britain:['George Charles William Edward','Bennett Spencer Clarke Thornton'],
  prussia:['Friedrich Karl Heinrich Otto','Weber Hartmann Richter Keller'],
  austria:['Franz Leopold Josef Anton','Bauer Steiner Hofer Gruber'],
  russia:['Ivan Alexei Mikhail Nikolai','Orlov Sokolov Petrov Volkov'],
  ottoman:['Mehmed Ahmed Mustafa Hüseyin','Şakir Rıza Nuri Kemal'],
  italy:['Carlo Marco Luigi Enrico','Rossi Ferri Conti Romano'],
  spain:['José Manuel Carlos Diego','Ruiz García Molina Herrera'],
  rhine:['Johann Ludwig Wilhelm Georg','Braun Fischer Hoffmann Haas'],
  sweden:['Erik Johan Gustav Lars','Lindström Bergström Dahl Lund'],
  serbia:['Miloš Petar Jovan Nikola','Obrenović Petrović Nenadović Sinđelić'],
};
const passives: Record<OfficerBranch,GeneralSkillId[]> = {
  infantry:['iron_square','staff_precision'], cavalry:['blitz_charge','inspiring_march'],
  artillery:['grand_battery','siege_master'], naval:['naval_supremacy','staff_precision'],
};
export function getGeneralDef(state:GameState,id:string):GeneralDef|undefined {
  return GENERALS[id] ?? state.customGenerals?.[id];
}
export function officerOdds(state:GameState,id:string) {
  const academy=Object.values(state.cities).some(c=>c.nationId===id && c.buildings.includes('war_academy'));
  const techs=new Set(state.nations[id].unlockedTechs.filter(t=>[
    'cmd_war_academy','cmd_general_staff','cmd_professional_officers','fr_napoleon_academy',
    'pr_kriegsakademie','uk_royal_naval_academy','au_habsburg_academy','au_hungarian_cav_academy'
  ].includes(t)));
  const extra=Math.min(6,techs.size*2);
  const living=Object.values(state.customGenerals??{}).filter(g=>g.nationId===id && !state.nations[id].generalStates?.[g.id]?.fallen).length;
  return {two:(academy?52:70)-extra-(id==='prussia'?5:0),three:(academy?35:25)+(id==='prussia'?3:0),four:(academy?13:5)+extra+(id==='prussia'?2:0),academy,living};
}

function pickAutoOfficerBranch(state: GameState, id: string, rng: () => number): OfficerBranch {
  const hasPort = Object.values(state.cities).some((c) => c.nationId === id && c.isPort);
  const navalWeight = !hasPort ? 0 : id === 'britain' ? 30 : ['spain', 'sweden', 'italy', 'ottoman', 'france'].includes(id) ? 18 : 10;
  const infWeight = 40;
  const cavWeight = 28;
  const artWeight = 22;
  const total = navalWeight + infWeight + cavWeight + artWeight;
  let r = rng() * total;
  if (r < infWeight) return 'infantry';
  r -= infWeight;
  if (r < cavWeight) return 'cavalry';
  r -= cavWeight;
  if (r < artWeight) return 'artillery';
  return 'naval';
}

export function trainOfficer(state:GameState,id:string,branch:OfficerBranch|'auto'='auto',rng=Math.random):string|null {
  const n=state.nations[id];
  const autoMode = branch === 'auto';
  if(!n || state.activeNationId!==id || state.winnerNationId || n.gold<officerCost) return null;
  if(!autoMode && !officerBranches.includes(branch)) return null;
  const odds=officerOdds(state,id);
  if(odds.living>=4)return null;
  const chosenBranch: OfficerBranch = autoMode ? pickAutoOfficerBranch(state, id, rng) : branch;
  const roll=rng()*100;
  const stars=roll<odds.two?2:roll<odds.two+odds.three?3:4;
  const pool=state.customGenerals??={};
  const [first,last]=names[id]??names.france;
  const combinations=first.split(' ').flatMap(f=>last.split(' ').map(l=>f+' '+l));
  let serial=1;
  while(pool['officer_'+id+'_'+serial])serial++;
  const gid='officer_'+id+'_'+serial;
  const suffix=serial>combinations.length?' '+Math.ceil(serial/combinations.length):'';
  const name=combinations[(serial-1)%combinations.length]+suffix;
  const ratings={infantry:1,cavalry:1,artillery:1,naval:1};
  ratings[chosenBranch]=stars;
  // Oyun subayı kendi tasarlarken ikincil bir yan yetenek de kazandırır
  if (autoMode) {
    const landOthers = (['infantry', 'cavalry', 'artillery'] as OfficerBranch[]).filter((b) => b !== chosenBranch);
    const sec = landOthers[Math.floor(rng() * landOthers.length)] ?? 'infantry';
    ratings[sec] = Math.max(2, stars - 1);
  }
  const branchTitle: Record<OfficerBranch, string> = {
    infantry: 'Piyade',
    cavalry: 'Süvari',
    artillery: 'Topçu',
    naval: 'Donanma',
  };
  const title=stars===4?`${branchTitle[chosenBranch]} Dehası`:stars===3?`Yetenekli ${branchTitle[chosenBranch]} Subayı`:`${branchTitle[chosenBranch]} Subayı`;
  pool[gid]={id:gid,nationId:id,name,shortName:name,title,ratings,stars,
    isGenerated:true,primaryBranch:chosenBranch,maxPotentialStars:stars===2?3:stars===3?4:5,
    tier:stars===4?'elite':'commander',hpBonus:stars===2?30:stars===3?45:65,
    goldCost:officerCost,mpBonus:0,auraBonus:0,skills:stars===4?[passives[chosenBranch][0]]:[],
    bio:`Akademiden yetişen ${branchTitle[chosenBranch].toLowerCase()} uzmanı`};
  n.gold-=officerCost;
  (n.hiredGenerals??=[]).push(gid);
  getGeneralRuntime(state,id,gid).xp=odds.academy?20:0;
  return gid;
}

/** V14: Otomatik subay mezuniyet periyodu (Harp Akademisi varsa 2 yılda bir, yoksa 3 yılda bir) */
export function getOfficerGraduationInterval(state: GameState, id: string): number {
  return officerOdds(state, id).academy ? 2 : 3;
}

export function getNextOfficerGraduationYear(state: GameState, id: string): number {
  const step = getOfficerGraduationInterval(state, id);
  const elapsed = Math.max(0, state.year - 1806);
  const nextOffset = Math.floor(elapsed / step + 1) * step;
  return 1806 + nextOffset;
}

/** V14: Kendi yılında otomatik mezun olan, dalı ve özellikleri oyun tarafından rastgele tasarlanan subay */
export function graduateAutomaticOfficer(state: GameState, id: string, rng = Math.random): GeneralDef | null {
  const n = state.nations[id];
  if (!n || state.winnerNationId) return null;
  const odds = officerOdds(state, id);
  if (odds.living >= 4) return null;

  const chosenBranch = pickAutoOfficerBranch(state, id, rng);
  const roll = rng() * 100;
  const stars = roll < odds.two ? 2 : roll < odds.two + odds.three ? 3 : 4;
  const pool = (state.customGenerals ??= {});
  const [first, last] = names[id] ?? names.france;
  const combinations = first.split(' ').flatMap((f) => last.split(' ').map((l) => f + ' ' + l));
  let serial = 1;
  while (pool['officer_' + id + '_' + serial]) serial++;
  const gid = 'officer_' + id + '_' + serial;
  const suffix = serial > combinations.length ? ' ' + Math.ceil(serial / combinations.length) : '';
  const name = combinations[(serial - 1) % combinations.length] + suffix;

  const ratings: GeneralRatings = { infantry: 1, cavalry: 1, artillery: 1, naval: 1 };
  ratings[chosenBranch] = stars;
  const otherBranches = (['infantry', 'cavalry', 'artillery'] as OfficerBranch[]).filter((b) => b !== chosenBranch);
  const sec = otherBranches[Math.floor(rng() * otherBranches.length)] ?? 'infantry';
  ratings[sec] = Math.max(2, stars - 1);

  const branchSkills = passives[chosenBranch];
  const chosenSkills: GeneralSkillId[] = [];
  if (stars >= 3) {
    const picked = branchSkills[Math.floor(rng() * branchSkills.length)];
    if (picked) chosenSkills.push(picked);
  }
  if (stars === 4 && branchSkills.length > 1) {
    const secondSkill = branchSkills.find((sk) => !chosenSkills.includes(sk));
    if (secondSkill && rng() < 0.5) chosenSkills.push(secondSkill);
  }

  const branchTitle: Record<OfficerBranch, string> = {
    infantry: 'Piyade',
    cavalry: 'Süvari',
    artillery: 'Topçu',
    naval: 'Donanma',
  };
  const title =
    stars === 4
      ? `${branchTitle[chosenBranch]} Dehası`
      : stars === 3
        ? `Yetenekli ${branchTitle[chosenBranch]} Subayı`
        : `${branchTitle[chosenBranch]} Subayı`;

  const def: GeneralDef = {
    id: gid,
    nationId: id,
    name,
    shortName: name,
    title,
    ratings,
    stars,
    isGenerated: true,
    primaryBranch: chosenBranch,
    maxPotentialStars: stars === 2 ? 3 : stars === 3 ? 4 : 5,
    tier: stars === 4 ? 'elite' : 'commander',
    hpBonus: stars === 2 ? 30 : stars === 3 ? 45 : 65,
    goldCost: 0,
    mpBonus: 0,
    auraBonus: stars === 4 ? 0.04 : 0,
    skills: chosenSkills,
    bio: `${state.year} yılı Harp Akademisi mezunu · ${branchTitle[chosenBranch]} uzmanı`,
  };
  pool[gid] = def;
  (n.hiredGenerals ??= []).push(gid);
  getGeneralRuntime(state, id, gid).xp = odds.academy ? 20 : 0;
  return def;
}

export function getNationGenerals(nationId: string, state?:GameState): GeneralDef[] {
  const year = state?.year ?? 9999;
  const historical = Object.values(GENERALS).filter(
    (g) => g.nationId === nationId && getGeneralArrivalYear(g.id) <= year
  );
  const custom = Object.values(state?.customGenerals ?? {}).filter((g) => g.nationId === nationId);
  return [...historical, ...custom];
}

/** Birliğin sınıfına göre generalin o sınıftaki yıldız puanı (0..5) */
export function getGeneralBranchRating(gen: GeneralDef, unitClass: UnitClass): number {
  switch (unitClass) {
    case 'infantry':
    case 'skirmisher':
      return gen.ratings.infantry;
    case 'cavalry':
      return gen.ratings.cavalry;
    case 'artillery':
      return gen.ratings.artillery;
    case 'naval':
      return gen.ratings.naval;
    default:
      return 1;
  }
}

export function getGeneralRuntime(state: GameState, nationId: string, generalId: string): GeneralRuntimeState {
  const nation = state.nations[nationId];
  if (!nation.generalStates) nation.generalStates = {};
  if (!nation.generalStates[generalId]) {
    nation.generalStates[generalId] = { xp: 0, level: 1, activeSkillCooldown: 0 };
  }
  nation.generalStates[generalId].fallen ??= false;
  return nation.generalStates[generalId];
}

export function getGeneralActiveSkill(generalId: string): ActiveGeneralSkillDef {
  const id = GENERAL_ACTIVE_SKILL_MAP[generalId]?.active ?? 'rally_banner';
  return ACTIVE_GENERAL_SKILLS[id];
}

export function getGeneralEffectiveSkills(state: GameState, nationId: string, generalId: string): GeneralSkillId[] {
  const def = getGeneralDef(state,generalId);
  if (!def) return [];
  const rt = state.nations[nationId]?.generalStates?.[generalId];
  const skills = [...def.skills];
  if (rt && rt.level >= 3) {
    const extra = (rt.bonusSkillId as GeneralSkillId | undefined) ?? GENERAL_ACTIVE_SKILL_MAP[generalId]?.lv3Skill;
    if (extra && !skills.includes(extra)) skills.push(extra);
  }
  return skills;
}

export function awardGeneralXp(
  state: GameState,
  nationId: string,
  generalId: string,
  baseXp: number
): { leveledUp: boolean; newLevel: 1 | 2 | 3 | 4 | 5; rankTitle: string } {
  const rt = getGeneralRuntime(state, nationId, generalId);
  let mult = 1.0;
  if (hasAnyTech(state, nationId, ['cmd_war_academy'])) mult += 0.25;
  if (hasAnyTech(state, nationId, ['fr_napoleon_academy'])) mult += 0.25;
  if (hasAnyTech(state, nationId, ['au_habsburg_academy'])) mult += 0.2;
  const hasWarAcademyCity = Object.values(state.cities).some(
    (c) => c.nationId === nationId && c.buildings.includes('war_academy')
  );
  if (hasWarAcademyCity) mult += 0.2;

  rt.xp += Math.round(baseXp * mult);
  let newLevel: 1 | 2 | 3 | 4 | 5 = 1;
  let rankTitle: string = GENERAL_RANKS[0].title;
  for (const r of GENERAL_RANKS) {
    if (rt.xp >= r.minXp) {
      newLevel = r.level;
      rankTitle = r.title;
    }
  }
  const leveledUp = newLevel > rt.level;
  const gen=state.customGenerals?.[generalId];
  if (gen?.isGenerated && gen.primaryBranch && !rt.fallen && rt.level<4 && newLevel>=4 && gen.stars<(gen.maxPotentialStars??gen.stars)) {
    gen.stars++;
    gen.ratings[gen.primaryBranch]=gen.stars;
    const old=gen.hpBonus;
    gen.hpBonus=gen.stars===5?90:gen.stars===4?65:45;
    gen.tier=gen.stars===5?'legendary':gen.stars===4?'elite':'commander';
    if(gen.stars===5)gen.auraBonus=.08;
    const unit=Object.values(state.units).find(u=>u.generalId===generalId);
    if(unit){
      const ratio=unit.hp/unit.maxHp;
      unit.maxHp+=gen.hpBonus-old;
      unit.hp=Math.round(ratio*unit.maxHp);
    }
  }
  rt.level = newLevel;
  if (newLevel >= 3 && !rt.bonusSkillId) {
    const def=getGeneralDef(state,generalId);
    rt.bonusSkillId = def?.primaryBranch
      ? passives[def.primaryBranch].find(skill=>!def.skills.includes(skill))
      : GENERAL_ACTIVE_SKILL_MAP[generalId]?.lv3Skill ?? 'staff_precision';
  }
  return { leveledUp, newLevel, rankTitle };
}

/** Birliğe atandığında sağlanan efektif saldırı/savunma yüzdesi (V4 General +50% tavanı ve rütbe desteği) */
export function getGeneralEffectiveBonuses(
  gen: GeneralDef,
  unitClass: UnitClass,
  level = 1,
  extraSkills: GeneralSkillId[] = []
): { atkPct: number; defPct: number; branchRating: number } {
  const r = getGeneralBranchRating(gen, unitClass);
  const allSkills = extraSkills.length > 0 ? extraSkills : gen.skills;
  let atkPct = r * 0.07; // 5★ = +35%
  let defPct = r * 0.055; // 5★ = +27.5%

  if (allSkills.includes('staff_precision')) {
    atkPct += 0.08;
    defPct += 0.08;
  }
  if (allSkills.includes('grand_battery') && unitClass === 'artillery') {
    atkPct += 0.14;
  }
  if (allSkills.includes('iron_square')) {
    defPct += 0.16;
  }
  if (allSkills.includes('blitz_charge')) {
    atkPct += 0.14;
  }
  if (allSkills.includes('winter_logistics')) {
    defPct += 0.12;
  }
  if (allSkills.includes('naval_supremacy') && unitClass === 'naval') {
    atkPct += 0.16;
  }
  if (level >= 5) {
    atkPct += 0.08;
    defPct += 0.08;
  }

  // §8.6: General bonusu üst sınırı %50
  return {
    atkPct: Math.min(0.5, Math.round(atkPct * 100) / 100),
    defPct: Math.min(0.5, Math.round(defPct * 100) / 100),
    branchRating: r,
  };
}

export function getTierLabel(tier: GeneralTier): { label: string; cls: string } {
  switch (tier) {
    case 'legendary':
      return { label: '👑 EFSANE', cls: 'tier-legendary' };
    case 'elite':
      return { label: '⭐ SEÇKİN', cls: 'tier-elite' };
    default:
      return { label: '🎖 KOMUTAN', cls: 'tier-commander' };
  }
}
