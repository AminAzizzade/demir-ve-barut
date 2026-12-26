import { initialize1806Tech } from './startingTech1806.js';
import {
  ArtilleryFacility,
  City,
  Difficulty,
  DiplomaticRelation,
  EraNumber,
  GameState,
  HexTile,
  NationRuntime,
  TerrainType,
  Unit,
} from '../../core/types.js';
import { hexKey, hexNeighbors, offsetToAxial } from '../../core/hex/coords.js';
import { UNIT_TYPES } from '../units.js';
import { TECHNOLOGIES } from '../technologies.js';
import { GENERALS } from '../generals.js';
import { ARTILLERY_FACILITY_TIERS, getCityMaxSlotsForLevel } from '../balanceV4.js';
import { NATIONS, PlayableNationId } from '../nations.js';
import { relationKey } from '../../core/systems/diplomacy.js';

function getPreUnlockedTechsForEra(nationId: string, era: EraNumber): string[] {
  if (era <= 1) return [];
  return Object.values(TECHNOLOGIES)
    .filter((t) => t.era < era && (!t.nationId || t.nationId === nationId))
    .map((t) => t.id);
}

function getTierUnitForEra(baseClass: 'inf' | 'skirm' | 'lcav' | 'hcav' | 'art', era: EraNumber): string {
  const map: Record<typeof baseClass, [string, string, string, string]> = {
    inf: ['line_infantry', 'trained_infantry', 'rifled_infantry', 'guard_infantry'],
    skirm: ['skirmisher', 'trained_marksman', 'sharpshooter', 'elite_jaeger'],
    lcav: ['light_cavalry', 'hussar', 'lancer', 'elite_cavalry'],
    hcav: ['heavy_cavalry', 'armored_cavalry', 'cuirassier', 'imperial_cavalry'],
    art: ['light_artillery', 'field_artillery', 'rifled_artillery', 'steel_artillery'],
  };
  return map[baseClass][Math.max(0, Math.min(3, era - 1))];
}

/**
 * V5 §14.1: HIZLI MUHAREBE (8–15 Tur)
 * - Seçilebilir Çağ I–IV (Çağa uygun teknolojiler ve birlik kademeleri hazır başlar!)
 * - Kompakt 16×11 cephe haritası, 2 ana rakip, 15 tur sınırı, anında aksiyon!
 */
export function createQuickBattleScenario(
  playerNationId: PlayableNationId = 'prussia',
  era: EraNumber = 1,
  difficulty: Difficulty = 'normal'
): GameState {
  const cols = 16;
  const rows = 11;
  const rivalMap: Record<PlayableNationId, PlayableNationId> = {
    france: 'prussia',
    prussia: 'france',
    austria: 'ottoman',
    ottoman: 'russia',
    russia: 'ottoman',
    britain: 'france',
  };
  const rivalId = rivalMap[playerNationId] ?? 'france';
  const westId = playerNationId;
  const eastId = rivalId;

  const tiles: Record<string, HexTile> = {};
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const coord = offsetToAxial(col, row);
      let terrain: TerrainType = 'plains';
      if ((col === 7 || col === 8) && (row === 3 || row === 7)) terrain = 'hill';
      else if ((col === 6 && row === 5) || (col === 9 && row === 5) || (col === 7 && row === 1)) terrain = 'forest';
      else if ((col === 8 && row === 0) || (col === 7 && row === 10)) terrain = 'mountain';
      const ownerNationId = col < 8 ? westId : eastId;
      tiles[hexKey(coord)] = {
        coord,
        terrain,
        riverEdges: col === 7 && row >= 2 && row <= 8 ? [0] : [],
        ownerNationId,
        cityId: null,
        hasRailroad: era >= 3 && row === 5 && col >= 2 && col <= 13,
      };
    }
  }

  const cityDefs = [
    { id: 'qb_west_cap', name: `${NATIONS[westId].name} Karargâhı`, nationId: westId, col: 2, row: 5, level: 3, isCapital: true },
    { id: 'qb_west_north', name: 'Batı Tabyası', nationId: westId, col: 4, row: 2, level: 2, isCapital: false },
    { id: 'qb_west_south', name: 'Güney Kalesi', nationId: westId, col: 4, row: 8, level: 2, isCapital: false },
    { id: 'qb_east_cap', name: `${NATIONS[eastId].name} Karargâhı`, nationId: eastId, col: 13, row: 5, level: 3, isCapital: true },
    { id: 'qb_east_north', name: 'Doğu Tabyası', nationId: eastId, col: 11, row: 2, level: 2, isCapital: false },
    { id: 'qb_east_south', name: 'Tepe Hisarı', nationId: eastId, col: 11, row: 8, level: 2, isCapital: false },
  ];

  const cities: Record<string, City> = {};
  for (const s of cityDefs) {
    const coord = offsetToAxial(s.col, s.row);
    const k = hexKey(coord);
    tiles[k].terrain = 'plains';
    tiles[k].cityId = s.id;
    tiles[k].ownerNationId = s.nationId;
    cities[s.id] = {
      id: s.id,
      name: s.name,
      nationId: s.nationId,
      coreNationId: s.nationId,
      coord,
      level: s.level,
      isPort: false,
      isCapital: s.isCapital,
      buildings: s.isCapital
        ? ['barracks', 'cavalry_academy', 'market', 'farm', 'granary']
        : ['barracks', 'farm'],
      maxSlots: getCityMaxSlotsForLevel(s.level,s.isCapital),
      taxLevel: 'balanced',
      satisfaction: 80,
      occupationTurns: 0,
      construction: null,
      population: s.isCapital ? 72000 : 42000,
    };
  }

  const facilities: Record<string, ArtilleryFacility> = {};
  const facLvl = Math.max(1, Math.min(4, era)) as 1 | 2 | 3 | 4;
  const tierDef = ARTILLERY_FACILITY_TIERS[facLvl];
  for (const [nid, col, row] of [
    [westId, 2, 4],
    [eastId, 13, 4],
  ] as const) {
    const coord = offsetToAxial(col, row);
    facilities[`fac_qb_${nid}`] = {
      id: `fac_qb_${nid}`,
      name: tierDef.name,
      nationId: nid,
      coord,
      level: facLvl,
      hp: tierDef.maxHp,
      maxHp: tierDef.maxHp,
      construction: null,
      queue: [],
      readyUnitTypeId: null,
    };
  }

  const units: Record<string, Unit> = {};
  const hiredByNation: Record<string, string[]> = { [westId]: [], [eastId]: [] };
  const pickGen = (nid: string): string | undefined =>
    Object.values(GENERALS).find((g) => g.nationId === nid && g.ratings.infantry >= g.ratings.naval)?.id;

  const spawnArmy = (nid: string, side: 'west' | 'east'): void => {
    const genId = pickGen(nid);
    if (genId) hiredByNation[nid].push(genId);
    const colsMap = side === 'west' ? [5, 5, 6, 5, 4, 4] : [10, 10, 9, 10, 11, 11];
    const rowsMap = [4, 6, 5, 2, 5, 7];
    const types = [
      getTierUnitForEra('inf', era),
      getTierUnitForEra('inf', era),
      getTierUnitForEra('skirm', era),
      getTierUnitForEra('lcav', era),
      getTierUnitForEra('art', era),
      getTierUnitForEra('hcav', era),
    ];
    types.forEach((tid, idx) => {
      const def = UNIT_TYPES[tid];
      const gen = idx === 0 && genId ? GENERALS[genId] : null;
      const uid = `qb_${side}_${idx}`;
      units[uid] = {
        id: uid,
        typeId: tid,
        nationId: nid,
        coord: offsetToAxial(colsMap[idx], rowsMap[idx]),
        hp: def.maxHp + (gen?.hpBonus ?? 0),
        maxHp: def.maxHp + (gen?.hpBonus ?? 0),
        morale: def.maxMorale,
        maxMorale: def.maxMorale,
        mpLeft: def.maxMp + (gen?.mpBonus ?? 0),
        maxMp: def.maxMp + (gen?.mpBonus ?? 0),
        hasAttacked: false,
        stance: 'line',
        supplyStock: 3,
        supplyStatus: 'green',
        supplyPath: [],
        routedTurns: 0,
        xp: era >= 3 ? 40 : 0,
        generalId: gen?.id ?? null,
      };
    });
  };
  spawnArmy(westId, 'west');
  spawnArmy(eastId, 'east');

  const mkNation = (id: PlayableNationId): NationRuntime => ({
    id,
    gold: 500 + era * 120,
    manpower: 550,
    industry: 140 + era * 40,
    science: 80,
    food: 160,
    hunger: 0,
    isAI: id !== playerNationId,
    era,
    unlockedTechs: getPreUnlockedTechsForEra(id, era),
    activeResearch: null,
    warSupport: 85,
    revanchismPotential: 0,
    revanchismTurns: 0,
    homelandDefenseTurns: 0,
    homelandDefenseUsed: false,
    reparationsPayingTurns: 0,
    reparationsTargetId: null,
    hiredGenerals: hiredByNation[id],
    lastSummary: { goldIncome: 0, upkeep: 0, netGold: 0, manpowerIncome: 0, industryIncome: 0, scienceIncome: 0 },
  });

  const rk = relationKey(westId, eastId);
  const yearByEra: Record<EraNumber, number> = { 1: 1806, 2: 1825, 3: 1852, 4: 1868 };

  return initialize1806Tech({
    turn: 1,
    year: yearByEra[era],
    season: 'spring',
    difficulty,
    activeNationId: playerNationId,
    playerNationId,
    turnOrder: [westId, eastId],
    winnerNationId: null,
    cols,
    rows,
    scenarioScale: 'short',
    scenarioMode: 'quick_battle',
    maxTurns: 15,
    tiles,
    cities,
    facilities,
    units,
    nations: {
      [westId]: mkNation(westId),
      [eastId]: mkNation(eastId),
    },
    relations: {
      [rk]: {
        nationA: westId < eastId ? westId : eastId,
        nationB: westId < eastId ? eastId : westId,
        score: -70,
        atWar: true,
        warInitiatorId: eastId,
        warJoinKind: 'primary',
        lastCityCaptureTurn: 1,
        truceTurns: 0,
        tradePact: false,
        nonAggressionTurns: 0,
        allied: false,
        warTurns: 1,
        warScore: 0,
      },
    },
    activeEvent: null,
    triggeredEventIds: [],
    logs: [
      `⚔ HIZLI MUHAREBE (Çağ ${era} • 15 Tur): ${NATIONS[westId].name} vs ${NATIONS[eastId].name}!`,
      'Hedef: 15 tur içinde düşman karargâhını ele geçir veya stratejik puan üstünlüğünü koru!',
    ],
  });
}

/**
 * V5 §14.2: KISA SEFER — ORTA AVRUPA HESAPLAŞMASI (25–40 Tur)
 * - 28×18 harita, 4 büyük/bölgesel güç (Fransa, Prusya, Avusturya, Ren + oyuncu seçimi), 40 tur sınırı!
 * - Tam diplomasi, erzak, nüfus, 7 seviyeli şehirler, tersane ve topçu tesisleriyle hızlı tam deneyim.
 */
export function createShortCampaignScenario(
  playerNationId: PlayableNationId = 'prussia',
  difficulty: Difficulty = 'normal'
): GameState {
  const cols = 28;
  const rows = 18;
  const cast: string[] = ['france', 'prussia', 'austria', 'rhine'];
  if (!cast.includes(playerNationId)) {
    cast[3] = playerNationId;
  }
  const [nWest, nNorth, nSouthEast, nCenter] = cast;

  const tiles: Record<string, HexTile> = {};
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const coord = offsetToAxial(col, row);
      let terrain: TerrainType = 'plains';
      if (row <= 1 && col >= 3 && col <= 23) terrain = 'water'; // Kuzey / Baltık kıyısı!
      else if (row >= 15 && col >= 8 && col <= 20) terrain = 'mountain'; // Alpler!
      else if ((col === 10 || col === 18) && row >= 6 && row <= 12) terrain = 'forest';
      else if ((col === 14 && row >= 10 && row <= 13) || (col === 21 && row >= 6 && row <= 9)) terrain = 'hill';

      let owner: string | null = null;
      if (terrain !== 'water') {
        if (col <= 7) owner = nWest;
        else if (col <= 14 && row >= 6) owner = nCenter;
        else if (row <= 8) owner = nNorth;
        else owner = nSouthEast;
      }

      tiles[hexKey(coord)] = {
        coord,
        terrain,
        riverEdges: col === 8 && row >= 3 && row <= 14 ? [0] : [],
        ownerNationId: owner,
        cityId: null,
        hasRailroad: false,
      };
    }
  }

  const citySeeds = [
    // Batı (nWest)
    { id: 'sc_paris', name: 'Paris', nationId: nWest, col: 2, row: 9, level: 3, isPort: false, isCapital: true },
    { id: 'sc_calais', name: 'Calais', nationId: nWest, col: 4, row: 2, level: 2, isPort: true, isCapital: false },
    { id: 'sc_strasbourg', name: 'Strazburg', nationId: nWest, col: 7, row: 11, level: 2, isPort: false, isCapital: false },
    { id: 'sc_lyon', name: 'Lyon', nationId: nWest, col: 4, row: 14, level: 2, isPort: false, isCapital: false },
    // Merkez (nCenter)
    { id: 'sc_munich', name: 'Münih', nationId: nCenter, col: 13, row: 12, level: 3, isPort: false, isCapital: true },
    { id: 'sc_frankfurt', name: 'Frankfurt', nationId: nCenter, col: 10, row: 9, level: 2, isPort: false, isCapital: false },
    { id: 'sc_amsterdam', name: 'Amsterdam', nationId: nCenter, col: 10, row: 2, level: 2, isPort: true, isCapital: false },
    // Kuzeydoğu (nNorth)
    { id: 'sc_berlin', name: 'Berlin', nationId: nNorth, col: 19, row: 5, level: 3, isPort: false, isCapital: true },
    { id: 'sc_stettin', name: 'Stettin', nationId: nNorth, col: 19, row: 2, level: 2, isPort: true, isCapital: false },
    { id: 'sc_magdeburg', name: 'Magdeburg', nationId: nNorth, col: 15, row: 6, level: 2, isPort: false, isCapital: false },
    { id: 'sc_breslau', name: 'Breslau', nationId: nNorth, col: 24, row: 6, level: 2, isPort: false, isCapital: false },
    // Güneydoğu (nSouthEast)
    { id: 'sc_vienna', name: 'Viyana', nationId: nSouthEast, col: 22, row: 13, level: 3, isPort: false, isCapital: true },
    { id: 'sc_prague', name: 'Prag', nationId: nSouthEast, col: 19, row: 10, level: 2, isPort: false, isCapital: false },
    { id: 'sc_budapest', name: 'Budapeşte', nationId: nSouthEast, col: 25, row: 14, level: 2, isPort: false, isCapital: false },
    { id: 'sc_innsbruck', name: 'Innsbruck', nationId: nSouthEast, col: 16, row: 14, level: 2, isPort: false, isCapital: false },
  ];

  const cities: Record<string, City> = {};
  for (const s of citySeeds) {
    const coord = offsetToAxial(s.col, s.row);
    const k = hexKey(coord);
    tiles[k].terrain = 'plains';
    tiles[k].cityId = s.id;
    tiles[k].ownerNationId = s.nationId;
    cities[s.id] = {
      id: s.id,
      name: s.name,
      nationId: s.nationId,
      coreNationId: s.nationId,
      coord,
      level: s.level,
      isPort: s.isPort,
      isCapital: s.isCapital,
      shipyardLevel: s.isPort ? 1 : 0,
      buildings: s.isCapital ? ['barracks', 'cavalry_academy', 'market', 'farm'] : ['farm'],
      maxSlots: getCityMaxSlotsForLevel(s.level,s.isCapital),
      taxLevel: 'balanced',
      satisfaction: 78,
      occupationTurns: 0,
      construction: null,
      population: s.isCapital ? 68000 : 38000,
    };
  }

  const facilities: Record<string, ArtilleryFacility> = {};
  const units: Record<string, Unit> = {};
  const hiredByNation: Record<string, string[]> = {};

  for (const nid of cast) {
    hiredByNation[nid] = [];
    const cap = Object.values(cities).find((c) => c.nationId === nid && c.isCapital)!;
    const adjLand = hexNeighbors(cap.coord).filter((c) => {
      const t = tiles[hexKey(c)];
      return t && t.terrain !== 'water' && t.terrain !== 'mountain' && !t.cityId;
    });
    if (adjLand[0]) {
      const t1 = ARTILLERY_FACILITY_TIERS[1];
      facilities[`fac_sc_${nid}`] = {
        id: `fac_sc_${nid}`,
        name: t1.name,
        nationId: nid,
        coord: { ...adjLand[0] },
        level: 1,
        hp: t1.maxHp,
        maxHp: t1.maxHp,
        construction: null,
        queue: [],
        readyUnitTypeId: null,
      };
    }

    const gen = Object.values(GENERALS).find((g) => g.nationId === nid && g.ratings.infantry >= g.ratings.naval);
    if (gen) hiredByNation[nid].push(gen.id);

    const armyTypes = ['line_infantry', 'line_infantry', 'skirmisher', 'light_cavalry', 'light_artillery'];
    const spots = [cap.coord, ...adjLand];
    armyTypes.forEach((tid, idx) => {
      const sp = spots[idx % spots.length];
      if (!sp) return;
      // Çakışma kontrolü
      const taken = new Set(Object.values(units).map((u) => hexKey(u.coord)));
      const freeSpot =
        !taken.has(hexKey(sp))
          ? sp
          : hexNeighbors(cap.coord).find((c) => {
              const t = tiles[hexKey(c)];
              return t && t.terrain !== 'water' && !taken.has(hexKey(c));
            });
      if (!freeSpot) return;
      const def = UNIT_TYPES[tid];
      const useGen = idx === 0 && gen ? gen : null;
      const uid = `sc_${nid}_${idx}`;
      units[uid] = {
        id: uid,
        typeId: tid,
        nationId: nid,
        coord: { ...freeSpot },
        hp: def.maxHp + (useGen?.hpBonus ?? 0),
        maxHp: def.maxHp + (useGen?.hpBonus ?? 0),
        morale: def.maxMorale,
        maxMorale: def.maxMorale,
        mpLeft: def.maxMp + (useGen?.mpBonus ?? 0),
        maxMp: def.maxMp + (useGen?.mpBonus ?? 0),
        hasAttacked: false,
        stance: 'line',
        supplyStock: 3,
        supplyStatus: 'green',
        supplyPath: [],
        routedTurns: 0,
        xp: 0,
        generalId: useGen?.id ?? null,
      };
    });
  }

  const nations: Record<string, NationRuntime> = {};
  for (const id of cast) {
    nations[id] = {
      id,
      gold: 460,
      manpower: 520,
      industry: 120,
      science: 75,
      food: 160,
      hunger: 0,
      isAI: id !== playerNationId,
      era: 1,
      unlockedTechs: [],
      activeResearch: null,
      warSupport: 80,
      revanchismPotential: 0,
      revanchismTurns: 0,
      homelandDefenseTurns: 0,
      homelandDefenseUsed: false,
      reparationsPayingTurns: 0,
      reparationsTargetId: null,
      overlordId: id === 'rhine' ? nWest : null,
      hiredGenerals: hiredByNation[id],
      lastSummary: { goldIncome: 0, upkeep: 0, netGold: 0, manpowerIncome: 0, industryIncome: 0, scienceIncome: 0 },
    };
  }

  const relations: Record<string, DiplomaticRelation> = {};
  for (let i = 0; i < cast.length; i++) {
    for (let j = i + 1; j < cast.length; j++) {
      const a = cast[i];
      const b = cast[j];
      const k = relationKey(a, b);
      const isInitialWar = (a === nWest && b === nNorth) || (a === nNorth && b === nWest);
      const isInitialAlly = (a === nWest && b === nCenter) || (a === nCenter && b === nWest);
      relations[k] = {
        nationA: a < b ? a : b,
        nationB: a < b ? b : a,
        score: isInitialWar ? -55 : isInitialAlly ? 60 : 5,
        atWar: isInitialWar,
        warInitiatorId: isInitialWar ? nWest : null,
        warJoinKind: isInitialWar ? 'primary' : null,
        lastCityCaptureTurn: 1,
        truceTurns: 0,
        tradePact: isInitialAlly,
        nonAggressionTurns: 0,
        allied: isInitialAlly,
        warTurns: isInitialWar ? 1 : 0,
        warScore: 0,
      };
    }
  }

  const turnOrder = [playerNationId, ...cast.filter((id) => id !== playerNationId)];

  return initialize1806Tech({
    turn: 1,
    year: 1806,
    season: 'spring',
    difficulty,
    activeNationId: playerNationId,
    playerNationId,
    turnOrder,
    winnerNationId: null,
    cols,
    rows,
    scenarioScale: 'short',
    scenarioMode: 'short_campaign',
    maxTurns: 40,
    tiles,
    cities,
    facilities,
    units,
    nations,
    relations,
    activeEvent: null,
    triggeredEventIds: [],
    logs: [
      `🗺 KISA SEFER — Orta Avrupa Hesaplaşması (28×18 • 40 Tur): ${NATIONS[playerNationId].name} komutasındasınız!`,
      'Diplomasi, erzak, şehir nüfusu ve büyük projelerle 40 turda Orta Avrupa liderliğini kazan!',
    ],
  });
}
