import { initialize1806Tech } from './startingTech1806.js';
import { ArtilleryFacility, City, Difficulty, GameState, HexTile, TerrainType, Unit } from '../../core/types.js';
import { hexKey, hexNeighbors, offsetToAxial } from '../../core/hex/coords.js';
import { UNIT_TYPES } from '../units.js';
import { NATIONS } from '../nations.js';
import { ARTILLERY_FACILITY_TIERS, getCityMaxSlotsForLevel } from '../balanceV4.js';

interface UnitSeed {
  id: string;
  typeId: string;
  nationId: string;
  col: number;
  row: number;
}

interface CitySeed {
  id: string;
  name: string;
  nationId: string;
  col: number;
  row: number;
  level: number;
  isPort: boolean;
  isCapital: boolean;
}

/**
 * Senaryo: "Ren Sınırı (1806)" — Prusya veya Fransa seçilebilir, 4 AI zorluk seviyesi.
 */
export function createRhineScenario(
  playerNationId: 'prussia' | 'france' = 'prussia',
  difficulty: Difficulty = 'normal'
): GameState {
  const cols = 16;
  const rows = 11;
  const tiles: Record<string, HexTile> = {};

  // Terrain layout (16 cols x 11 rows)
  // W=water, .=plains, F=forest, H=hill, M=mountain, R=river-crossing plains
  const layout = [
    'WWWWWWWWWWWWWWWW',
    'W...F..R..F....W',
    '..H.F..R..H..F..',
    '....H..R.....H..',
    '..F....R..F.....',
    '....H..R..H..F..',
    '..F....R.....H..',
    '....F..R..H.....',
    '..H....R..F..H..',
    '....M..R..M.....',
    '...MM..H..MM....',
  ];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const ch = layout[row][col];
      const coord = offsetToAxial(col, row);
      let terrain: TerrainType = 'plains';
      const riverEdges: number[] = [];
      if (ch === 'W') terrain = 'water';
      else if (ch === 'F') terrain = 'forest';
      else if (ch === 'H') terrain = 'hill';
      else if (ch === 'M') terrain = 'mountain';
      else if (ch === 'R') {
        terrain = 'plains';
        // Ren nehri bu sütunun batı kenarından (dir 3) akar
        riverEdges.push(3);
      }

      const ownerNationId =
        terrain === 'water' || terrain === 'mountain'
          ? null
          : col < 7
            ? 'france'
            : col > 7
              ? 'prussia'
              : null;

      tiles[hexKey(coord)] = {
        coord,
        terrain,
        riverEdges,
        ownerNationId,
        cityId: null,
        hasRailroad: false,
      };
    }
  }

  // Nehir kenarlarını her iki yakaya simetrik işle (dir 3 <-> dir 0)
  for (const tile of Object.values(tiles)) {
    if (tile.riverEdges.includes(3)) {
      const west = tiles[hexKey({ q: tile.coord.q - 1, r: tile.coord.r })];
      if (west && !west.riverEdges.includes(0)) west.riverEdges.push(0);
    }
  }

  const citySeeds: CitySeed[] = [
    { id: 'strasbourg', name: 'Strazburg', nationId: 'france', col: 2, row: 5, level: 3, isPort: false, isCapital: true },
    { id: 'calais_port', name: 'Kuzey Limanı', nationId: 'france', col: 3, row: 1, level: 2, isPort: true, isCapital: false },
    { id: 'mainz', name: 'Mainz', nationId: 'france', col: 5, row: 4, level: 2, isPort: false, isCapital: false },
    { id: 'berlin_west', name: 'Magdeburg', nationId: 'prussia', col: 13, row: 5, level: 3, isPort: false, isCapital: true },
    { id: 'baltic_port', name: 'Baltık Limanı', nationId: 'prussia', col: 12, row: 1, level: 2, isPort: true, isCapital: false },
    { id: 'frankfurt', name: 'Frankfurt', nationId: 'prussia', col: 10, row: 6, level: 2, isPort: false, isCapital: false },
  ];

  const cities: Record<string, City> = {};
  for (const s of citySeeds) {
    const coord = offsetToAxial(s.col, s.row);
    const key = hexKey(coord);
    cities[s.id] = {
      id: s.id,
      name: s.name,
      coord,
      nationId: s.nationId,
      coreNationId: s.nationId,
      level: s.level,
      isPort: s.isPort,
      isCapital: s.isCapital,
      occupationTurns: 0,
      satisfaction: 72,
      taxLevel: 'balanced',
      buildings: s.isCapital ? ['market', 'barracks', 'foundry', 'star_fort'] : s.isPort ? ['market'] : [],
      construction: null,
      maxSlots: getCityMaxSlotsForLevel(s.level,s.isCapital),
      shipyardLevel: s.isPort ? 1 : 0,
      shipyardConstruction: null,
      navalQueue: [],
      readyNavalUnitTypeId: null,
    };
    tiles[key].cityId = s.id;
    tiles[key].terrain = 'plains';
    tiles[key].ownerNationId = s.nationId;
  }

  const unitSeeds: UnitSeed[] = [
    // Prusya (Oyuncu — Doğu kanadı)
    { id: 'pr_inf_1', typeId: 'line_infantry', nationId: 'prussia', col: 9, row: 4 },
    { id: 'pr_inf_2', typeId: 'line_infantry', nationId: 'prussia', col: 9, row: 6 },
    { id: 'pr_skirm_1', typeId: 'skirmisher', nationId: 'prussia', col: 10, row: 2 },
    { id: 'pr_cav_1', typeId: 'light_cavalry', nationId: 'prussia', col: 10, row: 8 },
    { id: 'pr_art_1', typeId: 'light_artillery', nationId: 'prussia', col: 11, row: 5 },
    { id: 'pr_depot_1', typeId: 'supply_depot', nationId: 'prussia', col: 12, row: 5 },
    { id: 'pr_mil_1', typeId: 'militia', nationId: 'prussia', col: 14, row: 3 },

    // Fransa (AI — Batı kanadı)
    { id: 'fr_inf_1', typeId: 'line_infantry', nationId: 'france', col: 6, row: 3 },
    { id: 'fr_inf_2', typeId: 'line_infantry', nationId: 'france', col: 6, row: 6 },
    { id: 'fr_skirm_1', typeId: 'skirmisher', nationId: 'france', col: 5, row: 2 },
    { id: 'fr_cav_1', typeId: 'heavy_cavalry', nationId: 'france', col: 5, row: 7 },
    { id: 'fr_art_1', typeId: 'light_artillery', nationId: 'france', col: 4, row: 5 },
    { id: 'fr_mil_1', typeId: 'militia', nationId: 'france', col: 3, row: 1 },
  ];

  const units: Record<string, Unit> = {};
  for (const s of unitSeeds) {
    const def = UNIT_TYPES[s.typeId];
    const coord = offsetToAxial(s.col, s.row);
    units[s.id] = {
      id: s.id,
      typeId: s.typeId,
      nationId: s.nationId,
      coord,
      hp: def.maxHp,
      maxHp: def.maxHp,
      morale: def.maxMorale,
      maxMorale: def.maxMorale,
      mpLeft: def.maxMp,
      maxMp: def.maxMp,
      hasAttacked: false,
      stance: 'line',
      supplyStock: 3,
      supplyStatus: 'green',
      supplyPath: [],
      routedTurns: 0,
      xp: 0,
    };
  }

  const opponentId = playerNationId === 'prussia' ? 'france' : 'prussia';

  // Başlangıç Süvari Akademisi, Çiftlik ve bağımsız Topçu Atölyeleri (Prusya & Fransa)
  if (cities['frankfurt']) cities['frankfurt'].buildings.push('cavalry_academy', 'farm');
  if (cities['mainz']) cities['mainz'].buildings.push('cavalry_academy', 'farm');

  const facilities: Record<string, ArtilleryFacility> = {};
  for (const nid of ['prussia', 'france'] as const) {
    const cap = Object.values(cities).find((c) => c.nationId === nid && c.isCapital);
    if (!cap) continue;
    const spot = hexNeighbors(cap.coord).find((n) => {
      const t = tiles[hexKey(n)];
      return t && t.terrain !== 'water' && t.terrain !== 'mountain' && !t.cityId && t.ownerNationId === nid;
    });
    if (spot) {
      const tier1 = ARTILLERY_FACILITY_TIERS[1];
      facilities[`fac_${nid}_rhine`] = {
        id: `fac_${nid}_rhine`,
        name: tier1.name,
        nationId: nid,
        coord: { ...spot },
        level: 1,
        hp: tier1.maxHp,
        maxHp: tier1.maxHp,
        construction: null,
        queue: [],
        readyUnitTypeId: null,
      };
    }
  }

  return initialize1806Tech({
    turn: 1,
    year: 1806,
    season: 'spring',
    difficulty,
    activeNationId: playerNationId,
    playerNationId,
    turnOrder: [playerNationId, opponentId],
    winnerNationId: null,
    cols,
    rows,
    scenarioScale: 'short',
    scenarioMode: 'quick_battle',
    maxTurns: 25,
    tiles,
    cities,
    facilities,
    units,
    nations: {
      prussia: {
        id: 'prussia',
        gold: 380,
        manpower: 450,
        industry: 90,
        science: 65,
        isAI: playerNationId !== 'prussia',
        era: 1,
        unlockedTechs: [],
        activeResearch: null,
        warSupport: 78,
        revanchismPotential: 0,
        revanchismTurns: 0,
        homelandDefenseTurns: 0,
        homelandDefenseUsed: false,
        reparationsPayingTurns: 0,
        reparationsTargetId: null,
        lastSummary: { goldIncome: 0, upkeep: 0, netGold: 0, manpowerIncome: 0, industryIncome: 0, scienceIncome: 0 },
      },
      france: {
        id: 'france',
        gold: 380,
        manpower: 450,
        industry: 90,
        science: 65,
        isAI: playerNationId !== 'france',
        era: 1,
        unlockedTechs: [],
        activeResearch: null,
        warSupport: 78,
        revanchismPotential: 0,
        revanchismTurns: 0,
        homelandDefenseTurns: 0,
        homelandDefenseUsed: false,
        reparationsPayingTurns: 0,
        reparationsTargetId: null,
        lastSummary: { goldIncome: 0, upkeep: 0, netGold: 0, manpowerIncome: 0, industryIncome: 0, scienceIncome: 0 },
      },
    },
    relations: {
      'france:prussia': {
        nationA: 'france',
        nationB: 'prussia',
        score: -45,
        atWar: true,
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
      `1806 İlkbahar — Ren Sınırı Harekatı başladı! ${NATIONS[playerNationId].name} (Siz) vs ${NATIONS[opponentId].name} (AI).`,
      'İpucu: Birliğini seçip yürüt, şehirlerinden vergi/bina yönet, Diplomasi ve Teknoloji menülerini kullan.',
    ],
  });
}
