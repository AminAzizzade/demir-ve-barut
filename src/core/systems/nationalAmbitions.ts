import {frontReadiness} from './frontManager.js';
import { transferCityWithRegion } from './provinces.js';
import {
  AmbitionType,
  CrisisKind,
  CrisisResponseChoice,
  DiplomaticCrisis,
  GameState,
  NationalAmbition,
} from '../types.js';
import { AMBITION_WAR_WEIGHTS_V5 } from '../../data/balanceV5.js';
import { NATIONS } from '../../data/nations.js';
import {
  declareWarBetween,
  getActiveWars,
  getBlocPower,
  getContinentalHegemon,
  getNationPower,
  getRelation,
  addRegionalThreat,
  adjustReputation,
  sharesLandBorder,
} from './diplomacy.js';
import { computeNationFoodReport } from './food.js';

interface AmbitionTemplate {
  key: string;
  title: string;
  description: string;
  type: AmbitionType;
  regionId: string;
  cityIds: string[];
  preferredTargets: string[];
  basePriority: number;
  isImperial?: boolean;
}

const NATION_AMBITION_TEMPLATES: Record<string, AmbitionTemplate[]> = {
  ottoman: [
    {
      key: 'ot_balkans',
      title: 'Balkan & Tuna Hâkimiyeti',
      description: 'Belgrad, Saraybosna, Sofya ve Bükreş hattını koruyup Orta Tuna’ya uzanmak.',
      type: 'territorial_expansion',
      regionId: 'balkans',
      cityIds: ['belgrade', 'sarajevo', 'sofia', 'bucharest', 'iasi', 'budapest', 'zagreb'],
      preferredTargets: ['austria', 'russia'],
      basePriority: 86,
    },
    {
      key: 'ot_blacksea',
      title: 'Kırım ve Karadeniz Dengesi',
      description: 'Rusya’nın Karadeniz kıyılarındaki genişlemesini durdurup Kırım’da hak iddia etmek.',
      type: 'contain_rival',
      regionId: 'black_sea',
      cityIds: ['sevastopol', 'odessa', 'rostov', 'trabzon'],
      preferredTargets: ['russia'],
      basePriority: 82,
    },
    {
      key: 'ot_med',
      title: 'Doğu Akdeniz Deniz Gücü',
      description: 'Ege, Yunanistan ve Kuzey Afrika limanlarında ticaret ve donanma üstünlüğü kurmak.',
      type: 'naval_dominance',
      regionId: 'east_med',
      cityIds: ['istanbul', 'selanik', 'athens', 'izmir', 'tunis', 'algiers'],
      preferredTargets: ['britain', 'italy', 'france'],
      basePriority: 70,
    },
    {
      key: 'ot_imperial',
      title: 'Devlet-i Aliyye’nin Yeniden Yükselişi',
      description: 'Balkanlar, Tuna ve Karadeniz’de sarsılmaz büyük güç konumunu pekiştirmek.',
      type: 'regional_dominance',
      regionId: 'empire',
      cityIds: ['istanbul', 'belgrade', 'bucharest', 'budapest', 'sevastopol', 'athens'],
      preferredTargets: ['austria', 'russia'],
      basePriority: 78,
      isImperial: true,
    },
  ],
  austria: [
    {
      key: 'au_balkans',
      title: 'Balkanlar ve Belgrad Seferi',
      description: 'Belgrad, Saraybosna ve Eflak hattında Habsburg nüfuzunu genişletmek.',
      type: 'territorial_expansion',
      regionId: 'balkans',
      cityIds: ['belgrade', 'sarajevo', 'bucharest', 'sofia'],
      preferredTargets: ['ottoman'],
      basePriority: 88,
    },
    {
      key: 'au_italy',
      title: 'Kuzey İtalya ve Adriyatik Nüfuzu',
      description: 'Venedik ve Milano üzerinden Kuzey İtalya’da Habsburg üstünlüğü kurmak.',
      type: 'regional_dominance',
      regionId: 'italy',
      cityIds: ['venice', 'milano', 'florence', 'turin'],
      preferredTargets: ['italy', 'france'],
      basePriority: 84,
    },
    {
      key: 'au_germany',
      title: 'Alman Konfederasyonu Liderliği',
      description: 'Prusya’nın Almanya’yı birleştirmesini engelleyip Güney Almanya’yı elde tutmak.',
      type: 'contain_rival',
      regionId: 'germany',
      cityIds: ['munich', 'dresden', 'breslau', 'frankfurt'],
      preferredTargets: ['prussia', 'rhine'],
      basePriority: 80,
    },
    {
      key: 'au_imperial',
      title: 'Orta Avrupa İmparatorluk Liderliği',
      description: 'Viyana, Budapeşte, Prag, Belgrad, Venedik ve Münih eksenine hâkim olmak.',
      type: 'regional_dominance',
      regionId: 'central_europe',
      cityIds: ['vienna', 'budapest', 'prague', 'belgrade', 'venice', 'munich'],
      preferredTargets: ['ottoman', 'prussia', 'italy'],
      basePriority: 76,
      isImperial: true,
    },
  ],
  russia: [
    {
      key: 'ru_blacksea',
      title: 'Karadeniz ve Boğazlar Baskısı',
      description: 'Yaş, Bükreş ve Balkan koridoru üzerinden Boğazlar üzerinde baskı kurmak.',
      type: 'territorial_expansion',
      regionId: 'black_sea',
      cityIds: ['iasi', 'bucharest', 'sofia', 'istanbul', 'odessa', 'sevastopol'],
      preferredTargets: ['ottoman'],
      basePriority: 88,
    },
    {
      key: 'ru_baltic',
      title: 'Baltık Deniz Hâkimiyeti',
      description: 'Finlandiya ve Baltık limanlarında kesin üstünlük sağlamak.',
      type: 'regional_dominance',
      regionId: 'baltic',
      cityIds: ['helsinki', 'stockholm', 'riga', 'konigsberg', 'stpetersburg'],
      preferredTargets: ['sweden', 'prussia'],
      basePriority: 82,
    },
    {
      key: 'ru_poland',
      title: 'Galiçya ve Polonya Sınırı',
      description: 'Doğu Avrupa sınırını Lemberg, Krakow ve Posen hattına genişletmek.',
      type: 'territorial_expansion',
      regionId: 'poland',
      cityIds: ['lemberg', 'krakow', 'posen', 'danzig'],
      preferredTargets: ['austria', 'prussia'],
      basePriority: 76,
    },
    {
      key: 'ru_imperial',
      title: 'Doğu Avrupa’nın Mutlak Gücü',
      description: 'Baltık’tan Karadeniz’e uzanan kesintisiz Çarlık egemenliği kurmak.',
      type: 'regional_dominance',
      regionId: 'eastern_europe',
      cityIds: ['moscow', 'stpetersburg', 'kiev', 'sevastopol', 'helsinki', 'bucharest'],
      preferredTargets: ['ottoman', 'sweden', 'austria'],
      basePriority: 78,
      isImperial: true,
    },
  ],
  france: [
    {
      key: 'fr_rhine',
      title: 'Ren Bölgesi ve Alman Hâkimiyeti',
      description: 'Amsterdam, Frankfurt ve Münih üzerinden Ren ve Alman devletlerini denetlemek.',
      type: 'territorial_expansion',
      regionId: 'rhine',
      cityIds: ['amsterdam', 'frankfurt', 'munich', 'hanover', 'strasbourg', 'brussels'],
      preferredTargets: ['rhine', 'prussia', 'austria'],
      basePriority: 88,
    },
    {
      key: 'fr_italy',
      title: 'Kuzey İtalya İmparatorluk Nüfuzu',
      description: 'Torino, Milano ve Venedik hattında Fransız egemenliğini genişletmek.',
      type: 'regional_dominance',
      regionId: 'italy',
      cityIds: ['turin', 'milano', 'venice', 'florence', 'rome'],
      preferredTargets: ['italy', 'austria'],
      basePriority: 80,
    },
    {
      key: 'fr_iberia',
      title: 'İberya Etki Alanı',
      description: 'Barselona ve Madrid üzerinde Fransız nüfuzu kurarak güney kanadını güvenceye almak.',
      type: 'economic_influence',
      regionId: 'iberia',
      cityIds: ['barcelona', 'madrid', 'valencia'],
      preferredTargets: ['spain'],
      basePriority: 74,
    },
    {
      key: 'fr_imperial',
      title: 'Kıta Avrupası Büyük İmparatorluğu',
      description: 'Paris’ten Ren’e, Milano’dan Barselona’ya kıtasal liderlik kurmak.',
      type: 'regional_dominance',
      regionId: 'western_europe',
      cityIds: ['paris', 'brussels', 'amsterdam', 'frankfurt', 'milano', 'barcelona'],
      preferredTargets: ['austria', 'prussia', 'britain'],
      basePriority: 82,
      isImperial: true,
    },
  ],
  prussia: [
    {
      key: 'pr_unification',
      title: 'Alman Devletlerinin Birleşmesi',
      description: 'Hannover, Frankfurt, Dresden ve Münih’i Prusya liderliğinde birleştirmek.',
      type: 'national_unification',
      regionId: 'germany',
      cityIds: ['hanover', 'frankfurt', 'dresden', 'munich', 'amsterdam'],
      preferredTargets: ['rhine', 'france'],
      basePriority: 90,
    },
    {
      key: 'pr_bohemia',
      title: 'Orta Avrupa Rekabeti (Avusturya’yı Dengele)',
      description: 'Prag ve Brno hattında Avusturya’nın Alman bölgelerindeki nüfuzunu kırmak.',
      type: 'contain_rival',
      regionId: 'bohemia',
      cityIds: ['prague', 'brno', 'krakow'],
      preferredTargets: ['austria'],
      basePriority: 82,
    },
    {
      key: 'pr_west',
      title: 'Ren ve Batı Sınırı Güvencesi',
      description: 'Strazburg ve Brüksel hattında Fransa’ya karşı stratejik derinlik kazanmak.',
      type: 'territorial_expansion',
      regionId: 'rhine',
      cityIds: ['strasbourg', 'brussels', 'frankfurt'],
      preferredTargets: ['france'],
      basePriority: 76,
    },
    {
      key: 'pr_imperial',
      title: 'Alman İmparatorluğu’nun Kuruluşu',
      description: 'Berlin merkezli birleşik ve sanayileşmiş Alman büyük gücünü kurmak.',
      type: 'national_unification',
      regionId: 'germany',
      cityIds: ['berlin', 'hanover', 'frankfurt', 'dresden', 'munich', 'prague'],
      preferredTargets: ['rhine', 'austria', 'france'],
      basePriority: 84,
      isImperial: true,
    },
  ],
  britain: [
    {
      key: 'uk_naval',
      title: 'Deniz Üstünlüğü ve Stratejik Limanlar',
      description: 'Kraliyet Donanması ile Kuzey Denizi ve Atlas ticaret limanlarını elde tutmak.',
      type: 'naval_dominance',
      regionId: 'atlantic',
      cityIds: ['london', 'portsmouth', 'edinburgh', 'dublin', 'lisbon', 'copenhagen', 'amsterdam'],
      preferredTargets: ['france', 'spain', 'sweden'],
      basePriority: 84,
    },
    {
      key: 'uk_balance',
      title: 'Kıtasal Hegemonu Dengeleme',
      description: 'Avrupa’da tek bir devletin mutlak hâkimiyet kurmasını koalisyon ve baskıyla engellemek.',
      type: 'contain_rival',
      regionId: 'europe',
      cityIds: ['calais', 'brussels', 'amsterdam', 'brest'],
      preferredTargets: ['france', 'russia'],
      basePriority: 86,
    },
    {
      key: 'uk_med',
      title: 'Akdeniz ve İberya Ticaret Yolları',
      description: 'Lizbon, Napoli ve Akdeniz limanlarında Britanya ticari nüfuzunu genişletmek.',
      type: 'economic_influence',
      regionId: 'mediterranean',
      cityIds: ['lisbon', 'seville', 'naples', 'algiers', 'tunis'],
      preferredTargets: ['spain', 'france', 'ottoman'],
      basePriority: 74,
    },
    {
      key: 'uk_imperial',
      title: 'Dalgaların ve Ticaretin Hâkimi',
      description: 'Büyük savaş donanması ve stratejik kıyı üsleriyle Avrupa dengesini yönetmek.',
      type: 'naval_dominance',
      regionId: 'seas',
      cityIds: ['london', 'portsmouth', 'dublin', 'lisbon', 'amsterdam', 'calais'],
      preferredTargets: ['france'],
      basePriority: 80,
      isImperial: true,
    },
  ],
  spain: [
    {
      key: 'sp_iberia',
      title: 'İberya Güvenliği ve Pireneler',
      description: 'Madrid, Lizbon ve Barselona’yı koruyup Güney Fransa sınırını güvenceye almak.',
      type: 'regional_dominance',
      regionId: 'iberia',
      cityIds: ['madrid', 'lisbon', 'barcelona', 'valencia', 'seville', 'toulouse', 'bordeaux'],
      preferredTargets: ['france', 'britain'],
      basePriority: 84,
    },
    {
      key: 'sp_med',
      title: 'Batı Akdeniz Nüfuzu',
      description: 'Cezayir, Tunus ve Napoli limanlarında İspanyol etkisini artırmak.',
      type: 'territorial_expansion',
      regionId: 'west_med',
      cityIds: ['algiers', 'tunis', 'naples'],
      preferredTargets: ['ottoman', 'italy'],
      basePriority: 74,
    },
    {
      key: 'sp_eco',
      title: 'Atlas Ticaret Ağı',
      description: 'İberya limanlarını büyütüp ekonomik özerklik kazanmak.',
      type: 'economic_influence',
      regionId: 'iberia',
      cityIds: ['lisbon', 'barcelona', 'valencia'],
      preferredTargets: ['britain'],
      basePriority: 68,
    },
    {
      key: 'sp_imperial',
      title: 'İberya & Batı Akdeniz Birliği',
      description: 'Bütün İberya ve Batı Akdeniz kapılarında liderlik kurmak.',
      type: 'regional_dominance',
      regionId: 'iberia',
      cityIds: ['madrid', 'lisbon', 'barcelona', 'algiers', 'naples'],
      preferredTargets: ['france', 'ottoman'],
      basePriority: 75,
      isImperial: true,
    },
  ],
  sweden: [
    {
      key: 'sw_baltic',
      title: 'Baltık Hâkimiyeti',
      description: 'Stockholm, Kopenhag, Oslo, Helsinki ve Riga hattında kuzey üstünlüğü kurmak.',
      type: 'regional_dominance',
      regionId: 'baltic',
      cityIds: ['stockholm', 'copenhagen', 'oslo', 'helsinki', 'riga', 'danzig'],
      preferredTargets: ['russia', 'prussia'],
      basePriority: 86,
    },
    {
      key: 'sw_contain_ru',
      title: 'Rusya’yı Kuzeyde Dengeleme',
      description: 'St. Petersburg ve Finlandiya sınırında Rus yayılmasını durdurmak.',
      type: 'contain_rival',
      regionId: 'north',
      cityIds: ['helsinki', 'stpetersburg', 'riga'],
      preferredTargets: ['russia'],
      basePriority: 80,
    },
    {
      key: 'sw_pom',
      title: 'Güney Baltık Kıyı Ticareti',
      description: 'Stettin ve Danzig limanlarında İskandinav nüfuzu kurmak.',
      type: 'economic_influence',
      regionId: 'baltic',
      cityIds: ['stettin', 'danzig'],
      preferredTargets: ['prussia'],
      basePriority: 70,
    },
    {
      key: 'sw_imperial',
      title: 'Büyük Kuzey Birliği',
      description: 'İskandinavya ve Baltık’ın tartışmasız lideri olmak.',
      type: 'regional_dominance',
      regionId: 'baltic',
      cityIds: ['stockholm', 'copenhagen', 'oslo', 'helsinki', 'riga'],
      preferredTargets: ['russia'],
      basePriority: 76,
      isImperial: true,
    },
  ],
  rhine: [
    {
      key: 'rh_indep',
      title: 'Bağımsızlık ve Ren Savunması',
      description: 'Münih, Frankfurt, Hannover ve Dresden’i büyük güçlere karşı korumak.',
      type: 'independence',
      regionId: 'germany',
      cityIds: ['munich', 'frankfurt', 'hanover', 'dresden', 'amsterdam'],
      preferredTargets: ['prussia', 'france', 'austria'],
      basePriority: 86,
    },
    {
      key: 'rh_expand',
      title: 'Alman Topraklarında Genişleme',
      description: 'Magdeburg, Strazburg ve Innsbruck yönünde Alman birliğini güçlendirmek.',
      type: 'territorial_expansion',
      regionId: 'germany',
      cityIds: ['magdeburg', 'strasbourg', 'innsbruck', 'prague'],
      preferredTargets: ['prussia', 'france', 'austria'],
      basePriority: 78,
    },
    {
      key: 'rh_trade',
      title: 'Ren-Amsterdam Ticaret Koridoru',
      description: 'Brüksel ve Amsterdam arasında güçlü sanayi ve ticaret kuşağı kurmak.',
      type: 'economic_influence',
      regionId: 'lowlands',
      cityIds: ['amsterdam', 'brussels', 'frankfurt'],
      preferredTargets: ['france'],
      basePriority: 72,
    },
    {
      key: 'rh_imperial',
      title: 'Üçüncü Almanya Federasyonu',
      description: 'Bağımsız ve güçlü bir Orta Alman federasyonu oluşturmak.',
      type: 'national_unification',
      regionId: 'germany',
      cityIds: ['munich', 'frankfurt', 'hanover', 'dresden', 'amsterdam', 'strasbourg'],
      preferredTargets: ['prussia', 'france'],
      basePriority: 75,
      isImperial: true,
    },
  ],
  italy: [
    {
      key: 'it_unify',
      title: 'İtalyan Topraklarının Birleşmesi (Risorgimento)',
      description: 'Torino, Milano, Venedik, Floransa, Roma ve Napoli’yi tek bayrakta toplamak.',
      type: 'national_unification',
      regionId: 'italy',
      cityIds: ['turin', 'milano', 'venice', 'florence', 'rome', 'naples'],
      preferredTargets: ['france', 'austria'],
      basePriority: 90,
    },
    {
      key: 'it_adriatic',
      title: 'Adriyatik ve Dalmaçya Nüfuzu',
      description: 'Zagreb ve Adriyatik kıyılarında Avusturya etkisini dengelemek.',
      type: 'territorial_expansion',
      regionId: 'adriatic',
      cityIds: ['venice', 'zagreb', 'innsbruck'],
      preferredTargets: ['austria'],
      basePriority: 76,
    },
    {
      key: 'it_med',
      title: 'Orta Akdeniz Ticaret Hâkimiyeti',
      description: 'Tunus ve Marsilya rotasında deniz ticaretini büyütmek.',
      type: 'economic_influence',
      regionId: 'mediterranean',
      cityIds: ['tunis', 'marseille', 'naples'],
      preferredTargets: ['ottoman', 'france'],
      basePriority: 70,
    },
    {
      key: 'it_imperial',
      title: 'Birleşik İtalya Krallığı',
      description: 'Alpler’den Akdeniz’e güçlü birleşik İtalya devletini kurmak.',
      type: 'national_unification',
      regionId: 'italy',
      cityIds: ['turin', 'milano', 'venice', 'florence', 'rome', 'naples', 'zagreb'],
      preferredTargets: ['france', 'austria'],
      basePriority: 80,
      isImperial: true,
    },
  ],
};

function resolveTargetNationForCities(
  state: GameState,
  nationId: string,
  cityIds: string[],
  preferredTargets: string[]
): string | null {
  const counts: Record<string, number> = {};
  for (const cid of cityIds) {
    const c = state.cities[cid];
    if (c && c.nationId !== nationId) {
      counts[c.nationId] = (counts[c.nationId] ?? 0) + 1;
    }
  }
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (ranked.length > 0) return ranked[0][0];
  for (const pref of preferredTargets) {
    if (pref !== nationId && state.nations[pref] && Object.values(state.cities).some((c) => c.nationId === pref)) {
      return pref;
    }
  }
  return null;
}

/**
 * V5 §9: Her devlet için haritadaki gerçek şehirlere bağlı 1 Ana + 2 İkincil + 1 İmparatorluk hedefini günceller.
 * 5–10 turda bir (varsayılan 6 tur) veya acil olayda yeniden değerlendirilir.
 */
export function refreshNationalAmbitions(
  state: GameState,
  nationId: string,
  force = false
): NationalAmbition[] {
  const nation = state.nations[nationId];
  if (!nation) return [];

  const existing = nation.ambitions ?? [];
  const lastEval = existing[0]?.createdTurn ?? -99;
  const lostCores = Object.values(state.cities).filter(
    (c) => c.coreNationId === nationId && c.nationId !== nationId
  );
  const needsCoreRecoveryUrgent =
    lostCores.length > 0 && !existing.some((a) => a.type === 'recover_core' && !a.completed);

  if (!force && existing.length >= 4 && state.turn - lastEval < 6 && !needsCoreRecoveryUrgent) {
    // Yine de ilerleme yüzdesini ve pasiflik aciliyetini hafifçe tazele
    for (const amb of existing) {
      const valid = amb.targetCityIds.filter((cid) => Boolean(state.cities[cid]));
      if (valid.length > 0) {
        const owned = valid.filter((cid) => state.cities[cid].nationId === nationId).length;
        amb.progress = Math.round((owned / valid.length) * 100);
        amb.completed = owned >= valid.length;
      }
    }
    return existing;
  }

  const templates = NATION_AMBITION_TEMPLATES[nationId] ?? [];
  const hegemon = getContinentalHegemon(state);
  const idleTurns = state.turn - (nation.lastMajorActionTurn ?? 0);
  const activeWars = getActiveWars(state, nationId);
  const passiveBoost =
    activeWars.length === 0 && idleTurns >= 15 && nation.gold >= 500 && (nation.hunger ?? 0) < 20
      ? 25
      : activeWars.length === 0 && idleTurns >= 10 && nation.gold >= 400
        ? 12
        : 0;

  const nonImperial: NationalAmbition[] = [];

  // Kaybedilmiş çekirdek şehir varsa en yüksek öncelikli hedef olarak başa ekle!
  if (lostCores.length > 0) {
    const holderId = lostCores[0].nationId;
    nonImperial.push({
      id: `${nationId}_recover_core`,
      nationId,
      tier: 'primary',
      title: `Çekirdek Toprakları Geri Alma (${lostCores.map((c) => c.name).slice(0, 2).join(', ')})`,
      description: `${NATIONS[holderId]?.name ?? holderId} elindeki anavatan şehirlerini kurtarmak.`,
      targetNationId: holderId,
      targetCityIds: lostCores.map((c) => c.id),
      targetRegionId: 'homeland',
      type: 'recover_core',
      priority: 96,
      progress: 0,
      urgency: Math.min(100, 82 + passiveBoost),
      createdTurn: state.turn,
      completed: false,
    });
  }

  // Mevcut haritada var olan şehirlere bağlı şablonları değerlendir
  for (const tpl of templates) {
    if (tpl.isImperial) continue;
    const mapCities = tpl.cityIds.filter((cid) => Boolean(state.cities[cid]));
    const ownedCount = mapCities.filter((cid) => state.cities[cid].nationId === nationId).length;
    const progress = mapCities.length > 0 ? Math.round((ownedCount / mapCities.length) * 100) : 0;
    const completed = mapCities.length > 0 && ownedCount >= mapCities.length;

    let targetNationId = resolveTargetNationForCities(state, nationId, mapCities, tpl.preferredTargets);
    if (tpl.type === 'contain_rival' && hegemon && hegemon !== nationId) {
      targetNationId = hegemon;
    }

    // Hedef komşuysa ve tamamlanmadıysa önceliği yükselir
    let priority = tpl.basePriority;
    if (completed) priority -= 35;
    if (targetNationId && sharesLandBorder(state, nationId, targetNationId)) priority += 8;
    // Müttefikle veya ateşkesli hedefle çatışan hedefin aciliyeti düşer (Check #14)
    const tRel = targetNationId ? getRelation(state, nationId, targetNationId) : undefined;
    if (tRel && (tRel.allied || tRel.truceTurns > 0 || (tRel.nonAggressionTurns ?? 0) > 0)) {
      priority -= 22;
    }

    nonImperial.push({
      id: tpl.key,
      nationId,
      tier: 'secondary',
      title: tpl.title,
      description: tpl.description,
      targetNationId,
      targetCityIds: mapCities,
      targetRegionId: tpl.regionId,
      type: tpl.type,
      priority,
      progress,
      urgency: Math.max(15, Math.min(100, Math.round(priority * 0.8 + passiveBoost))),
      createdTurn: state.turn,
      completed,
    });
  }

  // Sırala: 1 Ana + 2 İkincil
  nonImperial.sort((a, b) => b.priority - a.priority);
  const picked = nonImperial.slice(0, 3);
  if (picked[0]) picked[0].tier = 'primary';
  if (picked[1]) picked[1].tier = 'secondary';
  if (picked[2]) picked[2].tier = 'secondary';

  // 1 Uzun Vadeli İmparatorluk Hedefi
  const impTpl = templates.find((t) => t.isImperial);
  if (impTpl) {
    const mapCities = impTpl.cityIds.filter((cid) => Boolean(state.cities[cid]));
    const ownedCount = mapCities.filter((cid) => state.cities[cid].nationId === nationId).length;
    const progress = mapCities.length > 0 ? Math.round((ownedCount / mapCities.length) * 100) : 0;
    picked.push({
      id: impTpl.key,
      nationId,
      tier: 'imperial',
      title: impTpl.title,
      description: impTpl.description,
      targetNationId: resolveTargetNationForCities(state, nationId, mapCities, impTpl.preferredTargets),
      targetCityIds: mapCities,
      targetRegionId: impTpl.regionId,
      type: impTpl.type,
      priority: impTpl.basePriority,
      progress,
      urgency: Math.min(95, 55 + Math.round(passiveBoost * 0.6)),
      createdTurn: state.turn,
      completed: mapCities.length > 0 && ownedCount >= mapCities.length,
    });
  }

  nation.ambitions = picked;
  return picked;
}

/**
 * V5 §9.1: Millî Hedeflerin ve Erzak Hazırlığının savaş faydasına katkısı.
 * Check #12: evaluateWarUtility'deki mevcut çekirdek (+36) ve tarihî rakip (+8) bonuslarını ÇİFTE SAYMAZ!
 */
export function evaluateAmbitionWarModifier(
  state: GameState,
  attackerId: string,
  targetId: string,
  alreadyHasCoreBonus: boolean,
  alreadyHasRivalBonus: boolean
): { delta: number; reasons: string[] } {
  const nation = state.nations[attackerId];
  if (!nation) return { delta: 0, reasons: [] };
  const ambitions = nation.ambitions ?? refreshNationalAmbitions(state, attackerId);
  let delta = 0;
  const reasons: string[] = [];

  const primary = ambitions.find((a) => a.tier === 'primary' && !a.completed);
  const secondaries = ambitions.filter((a) => a.tier === 'secondary' && !a.completed);

  const holdsPrimaryCity = Boolean(
    primary?.targetCityIds.some((cid) => state.cities[cid]?.nationId === targetId)
  );
  const holdsSecondaryCity = secondaries.some((a) =>
    a.targetCityIds.some((cid) => state.cities[cid]?.nationId === targetId)
  );

  if (holdsPrimaryCity) {
    // Çekirdek geri alma zaten +36 verdiyse sadece artımlı +6 ekle (çifte sayım engeli!)
    const bonus = primary?.type === 'recover_core' && alreadyHasCoreBonus ? 6 : AMBITION_WAR_WEIGHTS_V5.primaryTargetBonus;
    delta += bonus;
    reasons.push(`Ana Millî Hedef (${primary?.title ?? 'Hedef'}) (+${bonus})`);
  } else if (holdsSecondaryCity) {
    delta += AMBITION_WAR_WEIGHTS_V5.secondaryTargetBonus;
    reasons.push(`İkincil Millî Hedef (+${AMBITION_WAR_WEIGHTS_V5.secondaryTargetBonus})`);
  }

  const isAmbitionRival =
    primary?.targetNationId === targetId || secondaries.some((a) => a.targetNationId === targetId);
  if (isAmbitionRival && !alreadyHasRivalBonus) {
    delta += AMBITION_WAR_WEIGHTS_V5.contestedExpansionBonus;
    reasons.push(`Stratejik hedef rakibi (+${AMBITION_WAR_WEIGHTS_V5.contestedExpansionBonus})`);
  }

  // Uzun süre pasif kalmış güçlü devletin (örn. Avusturya) aktif hedef dürtüsü (§9.2)
  if (primary && (primary.targetNationId === targetId || holdsPrimaryCity) && primary.urgency >= 75) {
    const idleTurns = state.turn - (nation.lastMajorActionTurn ?? 0);
    if (idleTurns >= 15) {
      delta += 14;
      reasons.push('Uzun barış sonrası millî hedef baskısı (+14)');
    }
  }

  // Erzak hazırlığı ve açlık etkisi (§9.1)
  const foodRep = computeNationFoodReport(state, attackerId);
  const hunger = nation.hunger ?? 0;
  if (hunger >= 25) {
    delta += AMBITION_WAR_WEIGHTS_V5.seriousHungerPenalty;
    reasons.push(`Aktif açlık krizi (${AMBITION_WAR_WEIGHTS_V5.seriousHungerPenalty})`);
  } else if (foodRep.runwayTurns !== null && foodRep.runwayTurns < 4) {
    delta += AMBITION_WAR_WEIGHTS_V5.lowFoodReservePenalty;
    reasons.push(`Düşük erzak rezervi (${AMBITION_WAR_WEIGHTS_V5.lowFoodReservePenalty})`);
  } else if ((foodRep.runwayTurns === null || foodRep.runwayTurns >= 10) && hunger === 0) {
    delta += AMBITION_WAR_WEIGHTS_V5.economicAdvantageBonus;
    reasons.push(`Yüksek erzak rezervi (+${AMBITION_WAR_WEIGHTS_V5.economicAdvantageBonus})`);
  }

  return { delta, reasons };
}

/** V5 §10: Ticari Ambargo aç/kapa */
export function toggleEmbargoBetween(
  state: GameState,
  fromId: string,
  targetId: string
): { ok: boolean; active: boolean; log?: string } {
  const nation = state.nations[fromId];
  const rel = getRelation(state, fromId, targetId);
  if (!nation || !rel || fromId === targetId) return { ok: false, active: false };
  if (!nation.embargoedNations) nation.embargoedNations = [];
  const idx = nation.embargoedNations.indexOf(targetId);
  if (idx >= 0) {
    nation.embargoedNations.splice(idx, 1);
    rel.score = Math.min(100, rel.score + 6);
    return {
      ok: true,
      active: false,
      log: `⚓ ${NATIONS[fromId].name}, ${NATIONS[targetId].name} üzerindeki ticari ambargoyu kaldırdı.`,
    };
  }
  nation.embargoedNations.push(targetId);
  rel.tradePact = false;
  rel.score = Math.max(-100, rel.score - 15);
  nation.lastMajorActionTurn = state.turn;
  return {
    ok: true,
    active: true,
    log: `🚫 ${NATIONS[fromId].name}, ${NATIONS[targetId].name} devletine TİCARİ AMBARGO ilan etti!`,
  };
}

export const CRISIS_KIND_LABELS: Record<CrisisKind, string> = {
  city_claim: 'Toprak ve Şehir Talebi',
  core_claim: 'Çekirdek Şehir İadesi',
  sphere_withdrawal: 'Nüfuz Alanından Çekilme',
  stop_aggression: 'Saldırganlığı Durdurma Talebi',
  release_vassal: 'Himaye Bağımsızlığı Talebi',
  trade_embargo: 'Ticari Baskı ve Ambargo Krizi',
};

/**
 * V5 §10.1 & Check #14: Diplomatik kriz başlatma şartları.
 * Ateşkes, Saldırmazlık Paktı ve İttifak bağları kesinlikle ihlal edilmez!
 */
export function canInitiateCrisis(
  state: GameState,
  initiatorId: string,
  targetId: string,
  kind: CrisisKind,
  targetCityId?: string
): { ok: boolean; reason: string } {
  if (initiatorId === targetId) return { ok: false, reason: 'Geçersiz hedef.' };
  const init = state.nations[initiatorId];
  const rel = getRelation(state, initiatorId, targetId);
  if (!init || !rel) return { ok: false, reason: 'Diplomatik ilişki yok.' };
  if (rel.atWar) return { ok: false, reason: 'Zaten savaş hâlindesiniz.' };
  if (rel.truceTurns > 0) return { ok: false, reason: `Ateşkes sürüyor (${rel.truceTurns} tur).` };
  if ((rel.nonAggressionTurns ?? 0) > 0) {
    return { ok: false, reason: `Saldırmazlık Paktı aktif (${rel.nonAggressionTurns} tur).` };
  }
  if (rel.allied) return { ok: false, reason: 'Müttefik devlete karşı kriz başlatılamaz.' };
  if ((init.bankruptcyTurns ?? 0) >= 4) return { ok: false, reason: 'Ağır iflas nedeniyle kriz başlatılamaz.' };

  const active = state.activeCrises ?? [];
  if (
    active.some(
      (c) =>
        (c.initiatorId === initiatorId && c.targetId === targetId) ||
        (c.initiatorId === targetId && c.targetId === initiatorId)
    )
  ) {
    return { ok: false, reason: 'Bu iki devlet arasında zaten aktif bir diplomatik kriz var.' };
  }

  if (kind === 'city_claim' || kind === 'core_claim') {
    const city = targetCityId ? state.cities[targetCityId] : undefined;
    if (!city || city.nationId !== targetId) {
      return { ok: false, reason: 'Hedef devletin elinde geçerli bir şehir seçilmelidir.' };
    }
    if (city.isCapital) {
      return { ok: false, reason: 'Başkentler diplomatik krizle doğrudan talep edilemez.' };
    }
    if (kind === 'core_claim' && city.coreNationId !== initiatorId) {
      return { ok: false, reason: 'Bu şehir sizin çekirdek toprağınız değil.' };
    }
  }
  if (kind === 'release_vassal') {
    const hasVassal = state.turnOrder.some((o) => state.nations[o]?.overlordId === targetId);
    if (!hasVassal) return { ok: false, reason: 'Hedef devletin himaye altında devleti yok.' };
  }
  return { ok: true, reason: 'Diplomatik kriz başlatılabilir.' };
}

/** V5 §10.1: Çok Turlu Diplomatik Kriz Başlat */
export function initiateDiplomaticCrisis(
  state: GameState,
  initiatorId: string,
  targetId: string,
  kind: CrisisKind,
  targetCityId?: string
): { ok: boolean; crisis?: DiplomaticCrisis; log?: string; reason?: string } {
  const chk = canInitiateCrisis(state, initiatorId, targetId, kind, targetCityId);
  if (!chk.ok) return { ok: false, reason: chk.reason };

  const city = targetCityId ? state.cities[targetCityId] : undefined;
  const initName = NATIONS[initiatorId]?.name ?? initiatorId;
  const targName = NATIONS[targetId]?.name ?? targetId;
  const title = city
    ? `${city.name} Diplomatik Krizi (${initName} → ${targName})`
    : `${CRISIS_KIND_LABELS[kind]} (${initName} → ${targName})`;
  const description = city
    ? `${initName}, ${targName} kontrolündeki ${city.name} şehri üzerinde resmî hak iddia etti ve devrini talep ediyor!`
    : `${initName}, ${targName} karşısında "${CRISIS_KIND_LABELS[kind]}" krizi başlattı!`;

  const crisis: DiplomaticCrisis = {
    id: `crisis_${initiatorId}_${targetId}_${state.turn}`,
    initiatorId,
    targetId,
    kind,
    targetCityId: city?.id,
    title,
    description,
    stage: 'claim',
    turnsRemaining: 3,
    escalation: 45,
    backingAllyIds: [],
    createdTurn: state.turn,
  };

  if (!state.activeCrises) state.activeCrises = [];
  state.activeCrises.push(crisis);

  const rel = getRelation(state, initiatorId, targetId);
  if (rel) {
    rel.score = Math.max(-100, rel.score - 18);
    rel.lastActionTurn = state.turn;
  }
  const initNation = state.nations[initiatorId];
  initNation.lastMajorActionTurn = state.turn;
  if (initNation.v5Stats) initNation.v5Stats.crisesStarted += 1;

  // Hedef oyuncuysa hemen karar ekranını aç!
  if (targetId === state.playerNationId && !state.pendingCrisis) {
    state.pendingCrisis = crisis;
  }

  return {
    ok: true,
    crisis,
    log: `⚡ DİPLOMATİK KRİZ: ${title}!`,
  };
}

/**
 * V5 §10.2: Diplomatik Krizde 5 Yanıt Seçeneği
 * 1) accept  2) reject  3) offer_gold  4) counter_region  5) call_ally_support
 */
export function resolveCrisisResponse(
  state: GameState,
  crisisId: string,
  choice: CrisisResponseChoice
): { ok: boolean; log?: string; escalatedToWar?: boolean } {
  const list = state.activeCrises ?? [];
  const idx = list.findIndex((c) => c.id === crisisId);
  if (idx < 0) return { ok: false };
  const crisis = list[idx];
  const init = state.nations[crisis.initiatorId];
  const targ = state.nations[crisis.targetId];
  const rel = getRelation(state, crisis.initiatorId, crisis.targetId);
  if (!init || !targ || !rel) return { ok: false };

  const removeCrisis = (): void => {
    list.splice(idx, 1);
    if (state.pendingCrisis?.id === crisis.id) state.pendingCrisis = null;
  };

  const initName = NATIONS[crisis.initiatorId].name;
  const targName = NATIONS[crisis.targetId].name;

  if (choice === 'accept') {
    let outcome = 'diplomatik taviz verildi';
    if (crisis.targetCityId && state.cities[crisis.targetCityId]?.nationId === crisis.targetId) {
      const city = state.cities[crisis.targetCityId];
      transferCityWithRegion(state, city.id, crisis.initiatorId);
      outcome = `${city.name} şehri ${initName} yönetimine devredildi`;
      addRegionalThreat(state, crisis.initiatorId, 10, crisis.targetId);
    } else if (crisis.kind === 'release_vassal') {
      const vas = state.turnOrder.find((o) => state.nations[o]?.overlordId === crisis.targetId);
      if (vas) {
        state.nations[vas].overlordId = null;
        outcome = `${NATIONS[vas].name} himayeden serbest bırakıldı`;
      }
    } else {
      const pay = Math.min(targ.gold, 140);
      targ.gold -= pay;
      init.gold += pay;
      outcome = `${pay} Altın tazminat ve nüfuz tavizi verildi`;
    }
    rel.truceTurns = Math.max(rel.truceTurns, 8);
    rel.score = Math.max(-100, rel.score - 10);
    if (init.v5Stats) init.v5Stats.crisesResolvedPeacefully = (init.v5Stats.crisesResolvedPeacefully ?? 0) + 1;
    removeCrisis();
    return {
      ok: true,
      escalatedToWar: false,
      log: `🕊 KRİZ ÇÖZÜLDÜ (Taviz): ${targName}, ${initName} talebini kabul etti (${outcome}, 8t ateşkes).`,
    };
  }

  if (choice === 'offer_gold') {
    const pay = Math.min(targ.gold, 220);
    if (pay < 80) {
      // Yeterli altın yoksa reddedilmiş say
      return resolveCrisisResponse(state, crisisId, 'reject');
    }
    targ.gold -= pay;
    init.gold += pay;
    rel.truceTurns = Math.max(rel.truceTurns, 6);
    rel.score = Math.min(100, rel.score + 5);
    if (init.v5Stats) init.v5Stats.crisesResolvedPeacefully = (init.v5Stats.crisesResolvedPeacefully ?? 0) + 1;
    removeCrisis();
    return {
      ok: true,
      escalatedToWar: false,
      log: `💰 KRİZ UZLAŞMASI: ${targName}, ${initName} devletine ${pay} Altın ödeyerek savaşı önledi (6t ateşkes).`,
    };
  }

  if (choice === 'counter_region') {
    crisis.escalation = Math.min(100, crisis.escalation + 20);
    crisis.stage = 'pressure';
    crisis.turnsRemaining = Math.max(1, crisis.turnsRemaining);
    rel.score = Math.max(-100, rel.score - 12);
    if (state.pendingCrisis?.id === crisis.id) state.pendingCrisis = null;
    // Güç dengesi hedef lehineyse kriz soğuyabilir
    if (getNationPower(state, crisis.targetId) >= getNationPower(state, crisis.initiatorId) * 1.15) {
      rel.truceTurns = Math.max(rel.truceTurns, 4);
      if (init.v5Stats) init.v5Stats.crisesResolvedPeacefully = (init.v5Stats.crisesResolvedPeacefully ?? 0) + 1;
      removeCrisis();
      return {
        ok: true,
        escalatedToWar: false,
        log: `⚖ KARŞI BÖLGE TEKLİFİ: ${targName} sert karşı teklif sundu; ${initName} güç dengesi nedeniyle geri adım attı!`,
      };
    }
    return {
      ok: true,
      escalatedToWar: false,
      log: `⚖ KRİZ TIRMANIYOR: ${targName} karşı bölge talebi sundu (Gerginlik ${crisis.escalation}%, ${crisis.turnsRemaining}t kaldı).`,
    };
  }

  if (choice === 'call_ally_support') {
    const initBloc = getBlocPower(state, crisis.initiatorId);
    const targBloc = getBlocPower(state, crisis.targetId);
    if (targBloc >= initBloc * 1.05) {
      adjustReputation(state, crisis.initiatorId, -8);
      rel.truceTurns = Math.max(rel.truceTurns, 6);
      if (init.v5Stats) init.v5Stats.crisesResolvedPeacefully = (init.v5Stats.crisesResolvedPeacefully ?? 0) + 1;
      removeCrisis();
      return {
        ok: true,
        escalatedToWar: false,
        log: `⭐ MÜTTEFİK CAYDIRICILIĞI: ${targName} müttefiklerinin desteğini arkasına aldı; ${initName} krizden geri çekildi (-8 İtibar, 6t ateşkes)!`,
      };
    }
    // Caydırıcılık yetmedi -> savaşa tırman!
    return resolveCrisisResponse(state, crisisId, 'reject');
  }

  // 'reject' -> Kriz savaşa tırmanır (CB haklı sayılır: core_recovery veya sphere_clash!)
  if(init.isAI && !frontReadiness(state,crisis.initiatorId,crisis.targetId,crisis.targetCityId).ready){
    removeCrisis();
    return {ok:true,escalatedToWar:false,log:initName+' sınırda yeterli hazır kuvveti olmadığı için geri çekildi.'};
  }
  const cbId =
    crisis.kind === 'core_claim'
      ? 'core_recovery'
      : crisis.kind === 'trade_embargo'
        ? 'trade_dispute'
        : 'sphere_clash';
  removeCrisis();
  if (!rel.atWar && rel.truceTurns === 0 && (rel.nonAggressionTurns ?? 0) === 0) {
    const warRes = declareWarBetween(state, crisis.initiatorId, crisis.targetId, cbId, {
      originalAggressorId: crisis.initiatorId,
      joinKind: 'primary',
    });
    if (warRes.ok) {
      if (init.v5Stats) init.v5Stats.crisesEscalatedToWar = (init.v5Stats.crisesEscalatedToWar ?? 0) + 1;
      return {
        ok: true,
        escalatedToWar: true,
        log: `🔥 KRİZ SAVAŞA DÖNÜŞTÜ! ${targName} talebi reddetti — ${warRes.log ?? `${initName} savaş ilan etti!`}`,
      };
    }
  }
  return {
    ok: true,
    escalatedToWar: false,
    log: `⚡ ${targName}, ${initName} talebini kesin dille reddetti!`,
  };
}

/**
 * Her tur başında aktif diplomatik krizleri ilerletir; AI hedefleri güç dengesine göre 5 seçenekten birini uygular.
 */
export function processTurnCrises(
  state: GameState,
  nationId: string,
  rng: () => number = Math.random
): string[] {
  const logs: string[] = [];
  const list = state.activeCrises ?? [];
  if (list.length === 0) return logs;

  // Geçersiz (savaşa girmiş veya ateşkes/ittifak olmuş) krizleri temizle
  for (let i = list.length - 1; i >= 0; i--) {
    const c = list[i];
    const rel = getRelation(state, c.initiatorId, c.targetId);
    if (!rel || rel.atWar || rel.allied || rel.truceTurns > 0 || (c.targetCityId && state.cities[c.targetCityId]?.nationId!==c.targetId)) {
      if (state.pendingCrisis?.id === c.id) state.pendingCrisis = null;
      list.splice(i, 1);
    }
  }

  // Hedef bu ülkeyse krizi ilerlet veya çöz
  for (const crisis of [...list]) {
    if (crisis.targetId !== nationId) continue;

    // Oyuncu henüz cevaplamadıysa modalı açık tut
    if (nationId === state.playerNationId) {
      crisis.turnsRemaining -= 1;
      if (crisis.turnsRemaining <= 0) {
        const res = resolveCrisisResponse(state, crisis.id, 'reject');
        if (res.log) logs.push(res.log);
      } else {
        crisis.stage = crisis.turnsRemaining === 1 ? 'ultimatum' : 'pressure';
        if (!state.pendingCrisis) state.pendingCrisis = crisis;
      }
      continue;
    }

    // AI karar süreci
    crisis.turnsRemaining -= 1;
    if (crisis.turnsRemaining > 1) {
      crisis.stage = 'pressure';
      crisis.escalation = Math.min(100, crisis.escalation + 15);
      continue;
    }

    const targ = state.nations[crisis.targetId];
    const initBloc = getBlocPower(state, crisis.initiatorId);
    const targBloc = getBlocPower(state, crisis.targetId);
    const ratio = initBloc / Math.max(1, targBloc);
    const targWars = getActiveWars(state, crisis.targetId).length;

    let choice: CrisisResponseChoice;
    if (ratio < 0.92 && targWars === 0) {
      choice = 'call_ally_support';
    } else if (ratio >= 1.55 || (ratio >= 1.25 && targWars > 0)) {
      if (targ.gold >= 240 && rng() < 0.55) {
        choice = 'offer_gold';
      } else if (ratio >= 1.75 || (targ.warSupport < 45 && rng() < 0.45)) {
        choice = 'accept';
      } else {
        choice = 'reject';
      }
    } else if (targ.gold >= 280 && ratio >= 1.15 && rng() < 0.35) {
      choice = 'offer_gold';
    } else {
      choice = 'reject';
    }

    const res = resolveCrisisResponse(state, crisis.id, choice);
    if (res.log) logs.push(res.log);
  }

  return logs;
}
