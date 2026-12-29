import { initialize1806Tech } from './startingTech1806.js';
import {
  ArtilleryFacility,
  City,
  Difficulty,
  DiplomaticRelation,
  GameState,
  HexTile,
  NationRuntime,
  Unit,
} from '../../core/types.js';
import { HEX_DIRECTIONS, hexDistance, hexKey, hexNeighbors, offsetToAxial } from '../../core/hex/coords.js';
import { UNIT_TYPES } from '../units.js';
import { GENERALS } from '../generals.js';
import { ARTILLERY_FACILITY_TIERS, getCityMaxSlotsForLevel } from '../balanceV4.js';
import { ALL_EUROPE_NATION_IDS, EuropeNationId, NATIONS, PlayableNationId } from '../nations.js';
import { relationKey } from '../../core/systems/diplomacy.js';
import {
  doesRiverCrossBetween,
  gridToLonLat,
  lonLatToGrid,
  sampleEuropeTile,
  STRAIT_SEA_LINKS,
} from './europeGeo.js';

interface GeoCitySeed {
  id: string;
  name: string;
  nationId: EuropeNationId;
  lon: number;
  lat: number;
  level: number;
  isPort: boolean;
  isCapital: boolean;
}

interface GeoUnitSeed {
  cityId?: string;
  id: string;
  typeId: string;
  nationId: EuropeNationId;
  lon: number;
  lat: number;
  generalId?: string;
}

/**
 * 1806 Referans Haritasına Göre 80x52 (4.160 Hex) Büyük Avrupa Haritası
 * 6 Ana Büyük Güç + 4 Bölgesel Güç (İspanya, Ren Konfederasyonu, İtalya & Napoli, İsveç & Danimarka)
 * Toplam 77 Tarihi Avrupa & Akdeniz Şehri + Tarihi Generaller.
 */
export function createGrandEuropeScenario(
  playerNationId: PlayableNationId = 'ottoman',
  difficulty: Difficulty = 'normal'
): GameState {
  const cols = 80;
  const rows = 52;
  const tiles: Record<string, HexTile> = {};

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const sampled = sampleEuropeTile(col, row, cols, rows);
      const coord = offsetToAxial(col, row);
      tiles[hexKey(coord)] = {
        coord,
        terrain: sampled.terrain,
        riverEdges: [],
        ownerNationId: sampled.ownerNationId,
        cityId: null,
        hasRailroad: false,
      };
    }
  }

  // İstanbul ve Çanakkale Boğazları: kullanıcının işaretlediği tam kara kareleri ve 1 kenarlık nehir sınırları
  const setOttomanLand = (col: number, row: number): void => {
    const t = tiles[hexKey(offsetToAxial(col, row))];
    if (t) {
      t.terrain = 'plains';
      t.ownerNationId = 'ottoman';
    }
  };
  const setRiverEdgeBetween = (colA: number, rowA: number, colB: number, rowB: number): void => {
    const cA = offsetToAxial(colA, rowA);
    const cB = offsetToAxial(colB, rowB);
    const tA = tiles[hexKey(cA)];
    const tB = tiles[hexKey(cB)];
    if (!tA || !tB) return;
    const dq = cB.q - cA.q;
    const dr = cB.r - cA.r;
    const dirAB = HEX_DIRECTIONS.findIndex((d) => d.q === dq && d.r === dr);
    if (dirAB >= 0) {
      const dirBA = (dirAB + 3) % 6;
      if (!tA.riverEdges.includes(dirAB)) tA.riverEdges.push(dirAB);
      if (!tB.riverEdges.includes(dirBA)) tB.riverEdges.push(dirBA);
    }
  };

  // Güney İngiltere içindeki 1 karelik iç su çukurunu kapat
  const england = lonLatToGrid(-2.2, 51.55, cols, rows);
  const englandFill = tiles[hexKey(offsetToAxial(england.col, england.row))];
  if (englandFill) {
    englandFill.terrain = 'plains';
    englandFill.ownerNationId = 'britain';
  }

  const setSeaTile = (col: number, row: number): void => {
    const t = tiles[hexKey(offsetToAxial(col, row))];
    if (t && !t.cityId) {
      t.terrain = 'water';
      t.ownerNationId = null;
    }
  };

  // Kullanıcı kıyı düzeltmeleri (İstanbul Boğazı, Halkidiki, Gelibolu/Çanakkale girişi)
  const bos = lonLatToGrid(29, 41, cols, rows);
  const dar = lonLatToGrid(26.3, 40.2, cols, rows);
  setOttomanLand(bos.col, bos.row);
  setOttomanLand(bos.col + 1, bos.row);
  setOttomanLand(64, 36); // İstanbul Boğazı kara köprüsü (yeşil işaret)
  setOttomanLand(56, 38); // Selanik güneydoğusu / Halkidiki yarımadası (yeşil işaret)
  setOttomanLand(dar.col, dar.row);
  setOttomanLand(dar.col + 1, dar.row - 1);
  setOttomanLand(bos.col + 2, bos.row + 1);
  setSeaTile(60, 38); // Çanakkale / Gelibolu önü Ege girişi (mavi işaret)
  setRiverEdgeBetween(bos.col, bos.row, bos.col + 1, bos.row);
  setRiverEdgeBetween(dar.col, dar.row, dar.col + (dar.row % 2), dar.row + 1);

  // Dar boğaz nehirlerinden karşı denize doğrudan gemi geçiş bağlantıları (kara karesine basmadan!)
  const findNearestWaterKey = (lon: number, lat: number): string | null => {
    const { col, row } = lonLatToGrid(lon, lat, cols, rows);
    const start = offsetToAxial(col, row);
    const sk = hexKey(start);
    if (tiles[sk]?.terrain === 'water') return sk;
    for (const n of hexNeighbors(start)) {
      const nk = hexKey(n);
      if (tiles[nk]?.terrain === 'water') return nk;
    }
    return null;
  };
  for (const [ptA, ptB] of STRAIT_SEA_LINKS) {
    const keyA = findNearestWaterKey(ptA[0], ptA[1]);
    const keyB = findNearestWaterKey(ptB[0], ptB[1]);
    if (keyA && keyB && keyA !== keyB) {
      const tA = tiles[keyA];
      const tB = tiles[keyB];
      if (!tA.navalStraitLinks) tA.navalStraitLinks = [];
      if (!tB.navalStraitLinks) tB.navalStraitLinks = [];
      if (!tA.navalStraitLinks.includes(keyB)) tA.navalStraitLinks.push(keyB);
      if (!tB.navalStraitLinks.includes(keyA)) tB.navalStraitLinks.push(keyA);
    }
  }

  // Boş/sahipsiz kara karesi kalmasın: herhangi bir kara karesi poligon dışında kaldıysa en yakın kara komşusunun ülkesine bağla
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    for (const tile of Object.values(tiles)) {
      if (tile.terrain === 'water' || tile.ownerNationId) continue;
      for (const n of hexNeighbors(tile.coord)) {
        const nt = tiles[hexKey(n)];
        if (nt && nt.terrain !== 'water' && nt.ownerNationId) {
          tile.ownerNationId = nt.ownerNationId;
          changed = true;
          break;
        }
      }
    }
    if (!changed) break;
  }

  // Gerçek Avrupa nehirlerini altıgen kenarlarına (riverEdges) oturt
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const coordA = offsetToAxial(col, row);
      const tileA = tiles[hexKey(coordA)];
      if (!tileA || tileA.terrain === 'water') continue;
      const llA = gridToLonLat(col, row, cols, rows);

      for (let dirIdx = 0; dirIdx < 6; dirIdx++) {
        const d = HEX_DIRECTIONS[dirIdx];
        const coordB = { q: coordA.q + d.q, r: coordA.r + d.r };
        const tileB = tiles[hexKey(coordB)];
        if (!tileB || tileB.terrain === 'water') continue;

        const colB = coordB.q + ((coordB.r - (coordB.r & 1)) >> 1);
        const rowB = coordB.r;
        const llB = gridToLonLat(colB, rowB, cols, rows);

        if (doesRiverCrossBetween(llA, llB)) {
          if (!tileA.riverEdges.includes(dirIdx)) {
            tileA.riverEdges.push(dirIdx);
          }
        }
      }
    }
  }

  // 72 Tarihi Şehir — 1806 referans haritasındaki tüm eyalet ve bölgelerle!
  const citySeeds: GeoCitySeed[] = [
    // Büyük Britanya (7)
    { id: 'london', name: 'Londra', nationId: 'britain', lon: 0.2, lat: 51.4, level: 3, isPort: true, isCapital: true },
    { id: 'portsmouth', name: 'Portsmouth', nationId: 'britain', lon: -1.4, lat: 50.8, level: 2, isPort: true, isCapital: false },
    { id: 'bristol', name: 'Bristol', nationId: 'britain', lon: -3.4, lat: 51.3, level: 2, isPort: true, isCapital: false },
    { id: 'manchester', name: 'Manchester', nationId: 'britain', lon: -2.2, lat: 53.5, level: 2, isPort: false, isCapital: false },
    { id: 'york', name: 'York', nationId: 'britain', lon: -1.1, lat: 54.0, level: 2, isPort: false, isCapital: false },
    { id: 'edinburgh', name: 'Edinburg', nationId: 'britain', lon: -3.2, lat: 55.9, level: 2, isPort: true, isCapital: false },
    { id: 'dublin', name: 'Dublin', nationId: 'britain', lon: -6.4, lat: 53.3, level: 2, isPort: true, isCapital: false },

    // Fransa İmparatorluğu — 1806 sınırları: Belçika, Ren Sol Yakası, Piedmont & Liguria dahil (10)
    { id: 'paris', name: 'Paris', nationId: 'france', lon: 2.3, lat: 48.9, level: 3, isPort: false, isCapital: true },
    { id: 'calais', name: 'Calais', nationId: 'france', lon: 2.4, lat: 50.5, level: 2, isPort: true, isCapital: false },
    { id: 'brussels', name: 'Brüksel', nationId: 'france', lon: 4.4, lat: 50.8, level: 2, isPort: false, isCapital: false },
    { id: 'brest', name: 'Brest', nationId: 'france', lon: -4.2, lat: 48.3, level: 2, isPort: true, isCapital: false },
    { id: 'bordeaux', name: 'Bordeaux', nationId: 'france', lon: -0.6, lat: 44.8, level: 2, isPort: true, isCapital: false },
    { id: 'toulouse', name: 'Toulouse', nationId: 'france', lon: 1.4, lat: 43.6, level: 2, isPort: false, isCapital: false },
    { id: 'lyon', name: 'Lyon', nationId: 'france', lon: 4.8, lat: 45.8, level: 2, isPort: false, isCapital: false },
    { id: 'marseille', name: 'Marsilya', nationId: 'france', lon: 5.4, lat: 43.3, level: 2, isPort: true, isCapital: false },
    { id: 'strasbourg', name: 'Strazburg', nationId: 'france', lon: 7.5, lat: 48.6, level: 2, isPort: false, isCapital: false },
    { id: 'turin', name: 'Torino', nationId: 'france', lon: 7.7, lat: 45.1, level: 2, isPort: false, isCapital: false },

    // Prusya — Brandenburg, Pomeranya, Silezya, Posenland, Doğu Prusya (7)
    { id: 'berlin', name: 'Berlin', nationId: 'prussia', lon: 13.4, lat: 52.5, level: 3, isPort: false, isCapital: true },
    { id: 'magdeburg', name: 'Magdeburg', nationId: 'prussia', lon: 11.7, lat: 52.1, level: 2, isPort: false, isCapital: false },
    { id: 'stettin', name: 'Stettin', nationId: 'prussia', lon: 14.6, lat: 53.5, level: 2, isPort: true, isCapital: false },
    { id: 'breslau', name: 'Breslau', nationId: 'prussia', lon: 17.0, lat: 51.1, level: 2, isPort: false, isCapital: false },
    { id: 'posen', name: 'Posen', nationId: 'prussia', lon: 17.0, lat: 52.4, level: 2, isPort: false, isCapital: false },
    { id: 'danzig', name: 'Danzig', nationId: 'prussia', lon: 18.6, lat: 54.3, level: 2, isPort: true, isCapital: false },
    { id: 'konigsberg', name: 'Königsberg', nationId: 'prussia', lon: 20.6, lat: 54.8, level: 2, isPort: true, isCapital: false },

    // Habsburg / Avusturya İmparatorluğu (9)
    { id: 'vienna', name: 'Viyana', nationId: 'austria', lon: 16.4, lat: 48.2, level: 3, isPort: false, isCapital: true },
    { id: 'prague', name: 'Prag', nationId: 'austria', lon: 14.4, lat: 50.0, level: 2, isPort: false, isCapital: false },
    { id: 'brno', name: 'Brno', nationId: 'austria', lon: 16.6, lat: 49.2, level: 2, isPort: false, isCapital: false },
    { id: 'krakow', name: 'Krakow', nationId: 'austria', lon: 19.9, lat: 50.0, level: 2, isPort: false, isCapital: false },
    { id: 'lemberg', name: 'Lemberg', nationId: 'austria', lon: 24.0, lat: 49.8, level: 2, isPort: false, isCapital: false },
    { id: 'budapest', name: 'Budapeşte', nationId: 'austria', lon: 19.1, lat: 47.5, level: 3, isPort: false, isCapital: false },
    { id: 'kolozsvar', name: 'Koloşvar', nationId: 'austria', lon: 23.6, lat: 46.8, level: 2, isPort: false, isCapital: false },
    { id: 'zagreb', name: 'Zagreb', nationId: 'austria', lon: 16.0, lat: 45.8, level: 2, isPort: false, isCapital: false },
    { id: 'innsbruck', name: 'Innsbruck', nationId: 'austria', lon: 11.4, lat: 47.2, level: 2, isPort: false, isCapital: false },

    // Osmanlı İmparatorluğu — Balkanlar, Eflak/Boğdan, Yunanistan, Anadolu & Tunus (12)
    { id: 'istanbul', name: 'İstanbul', nationId: 'ottoman', lon: 28.1, lat: 41.5, level: 3, isPort: true, isCapital: true },
    { id: 'sofia', name: 'Sofya', nationId: 'ottoman', lon: 23.3, lat: 42.7, level: 2, isPort: false, isCapital: false },
    // Sırbistan (1806 Birinci Sırp İsyanı — Rusya himayesinde tek şehir)
    { id: 'belgrade', name: 'Belgrad', nationId: 'serbia', lon: 20.5, lat: 44.5, level: 2, isPort: false, isCapital: true },
    { id: 'sarajevo', name: 'Saraybosna', nationId: 'ottoman', lon: 18.4, lat: 43.8, level: 2, isPort: false, isCapital: false },
    { id: 'bucharest', name: 'Bükreş', nationId: 'ottoman', lon: 26.1, lat: 44.4, level: 2, isPort: false, isCapital: false },
    { id: 'iasi', name: 'Yaş', nationId: 'ottoman', lon: 27.6, lat: 47.1, level: 2, isPort: false, isCapital: false },
    { id: 'selanik', name: 'Selanik', nationId: 'ottoman', lon: 22.9, lat: 40.5, level: 2, isPort: true, isCapital: false },
    { id: 'athens', name: 'Atina', nationId: 'ottoman', lon: 23.7, lat: 38.0, level: 2, isPort: true, isCapital: false },
    { id: 'izmir', name: 'İzmir', nationId: 'ottoman', lon: 27.1, lat: 38.4, level: 2, isPort: true, isCapital: false },
    { id: 'ankara', name: 'Ankara', nationId: 'ottoman', lon: 32.9, lat: 39.9, level: 2, isPort: false, isCapital: false },

    // Rusya İmparatorluğu (10)
    { id: 'moscow', name: 'Moskova', nationId: 'russia', lon: 37.6, lat: 55.7, level: 4, isPort: false, isCapital: true },
    { id: 'stpetersburg', name: 'St. Petersburg', nationId: 'russia', lon: 30.2, lat: 59.9, level: 4, isPort: true, isCapital: false },
    { id: 'riga', name: 'Riga', nationId: 'russia', lon: 24.1, lat: 57.0, level: 2, isPort: true, isCapital: false },
    { id: 'vilnius', name: 'Vilnius', nationId: 'russia', lon: 25.3, lat: 54.7, level: 2, isPort: false, isCapital: false },
    { id: 'minsk', name: 'Minsk', nationId: 'russia', lon: 27.6, lat: 53.9, level: 2, isPort: false, isCapital: false },
    { id: 'smolensk', name: 'Smolensk', nationId: 'russia', lon: 32.0, lat: 54.8, level: 2, isPort: false, isCapital: false },
    { id: 'kiev', name: 'Kiev', nationId: 'russia', lon: 30.5, lat: 50.4, level: 2, isPort: false, isCapital: false },
    { id: 'odessa', name: 'Odesa', nationId: 'russia', lon: 30.7, lat: 46.6, level: 2, isPort: true, isCapital: false },
    { id: 'sevastopol', name: 'Sivastopol', nationId: 'russia', lon: 33.9, lat: 45.1, level: 2, isPort: true, isCapital: false },
    { id: 'kharkov', name: 'Harkov', nationId: 'russia', lon: 36.2, lat: 50.0, level: 2, isPort: true, isCapital: false },

    // İspanya & Portekiz (5)
    { id: 'madrid', name: 'Madrid', nationId: 'spain', lon: -3.7, lat: 40.4, level: 3, isPort: false, isCapital: true },
    { id: 'lisbon', name: 'Lizbon', nationId: 'spain', lon: -9.0, lat: 38.7, level: 2, isPort: true, isCapital: false },
    { id: 'seville', name: 'Sevilla', nationId: 'spain', lon: -5.9, lat: 37.4, level: 2, isPort: false, isCapital: false },
    { id: 'valencia', name: 'Valensiya', nationId: 'spain', lon: -1.0, lat: 40.2, level: 2, isPort: true, isCapital: false },
    { id: 'barcelona', name: 'Barselona', nationId: 'spain', lon: 2.4, lat: 41.8, level: 2, isPort: true, isCapital: false },

    // İtalya Krallığı, Papalık & Napoli (5)
    { id: 'milano', name: 'Milano', nationId: 'italy', lon: 9.2, lat: 45.5, level: 3, isPort: false, isCapital: true },
    { id: 'venice', name: 'Venedik', nationId: 'italy', lon: 12.4, lat: 45.4, level: 2, isPort: true, isCapital: false },
    { id: 'florence', name: 'Floransa', nationId: 'italy', lon: 11.3, lat: 43.8, level: 2, isPort: false, isCapital: false },
    { id: 'rome', name: 'Roma', nationId: 'italy', lon: 12.5, lat: 41.9, level: 2, isPort: true, isCapital: false },
    { id: 'naples', name: 'Napoli', nationId: 'italy', lon: 14.8, lat: 40.8, level: 2, isPort: true, isCapital: false },

    // Ren Konfederasyonu, Hollanda, Bavyera, Saksonya (5)
    { id: 'munich', name: 'Münih', nationId: 'rhine', lon: 11.6, lat: 48.2, level: 3, isPort: false, isCapital: true },
    { id: 'amsterdam', name: 'Amsterdam', nationId: 'rhine', lon: 5.5, lat: 52.6, level: 2, isPort: true, isCapital: false },
    { id: 'hanover', name: 'Hannover', nationId: 'rhine', lon: 9.7, lat: 52.4, level: 2, isPort: false, isCapital: false },
    { id: 'frankfurt', name: 'Frankfurt', nationId: 'rhine', lon: 8.7, lat: 50.1, level: 2, isPort: false, isCapital: false },
    { id: 'dresden', name: 'Dresden', nationId: 'rhine', lon: 13.7, lat: 51.0, level: 2, isPort: false, isCapital: false },

    // İsveç, Norveç & Danimarka (4)
    { id: 'stockholm', name: 'Stockholm', nationId: 'sweden', lon: 17.5, lat: 59.6, level: 3, isPort: true, isCapital: true },
    { id: 'copenhagen', name: 'Kopenhag', nationId: 'sweden', lon: 10.2, lat: 56.2, level: 2, isPort: true, isCapital: false },
    { id: 'oslo', name: 'Oslo', nationId: 'sweden', lon: 10.7, lat: 59.9, level: 2, isPort: true, isCapital: false },
    { id: 'helsinki', name: 'Helsinki', nationId: 'sweden', lon: 25.8, lat: 60.2, level: 2, isPort: true, isCapital: false },
  ];

  const cities: Record<string, City> = {};
  for (const s of citySeeds) {
    const { col, row } = lonLatToGrid(s.lon, s.lat, cols, rows);
    let coord = offsetToAxial(col, row);
    let key = hexKey(coord);

    // Şehir başka şehirle çakışırsa veya kıyı çizgisinin deniz tarafına düşerse en yakın doğal kara karesine kaydır
    if (tiles[key]?.cityId || tiles[key]?.terrain === 'water') {
      const landNeighbors = hexNeighbors(coord).filter((n) => {
        const t = tiles[hexKey(n)];
        return t && !t.cityId && t.terrain !== 'water';
      });
      const coastalLand = s.isPort
        ? landNeighbors.find((n) => hexNeighbors(n).some((nn) => tiles[hexKey(nn)]?.terrain === 'water'))
        : undefined;
      const freeAdj =
        coastalLand ??
        landNeighbors[0] ??
        hexNeighbors(coord).find((n) => {
          const t = tiles[hexKey(n)];
          return t && !t.cityId;
        });
      if (freeAdj) {
        coord = freeAdj;
        key = hexKey(coord);
      }
    }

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
      satisfaction: 74,
      taxLevel: 'balanced',
      buildings: s.isCapital ? ['market', 'barracks', 'foundry'] : [],
      construction: null,
      maxSlots: getCityMaxSlotsForLevel(s.level,s.isCapital),
      shipyardLevel: s.isPort && (s.isCapital || ['portsmouth', 'brest', 'selanik', 'stpetersburg', 'stettin', 'lisbon', 'venice', 'copenhagen', 'amsterdam'].includes(s.id)) ? 1 : 0,
      shipyardConstruction: null,
      navalQueue: [],
      readyNavalUnitTypeId: null,
    };
    tiles[key].cityId = s.id;
    tiles[key].terrain = 'plains';
    tiles[key].ownerNationId = s.nationId;

    if (s.isPort) {
      const hasWater = hexNeighbors(coord).some((n) => tiles[hexKey(n)]?.terrain === 'water');
      if (!hasWater) {
        // En yakın gerçek denize (2-3 kare menzilde) en yakın komşuyu seç — iç karada sahte göl açma!
        let bestCand: { q: number; r: number } | null = null;
        let bestDist = Infinity;
        for (const n of hexNeighbors(coord)) {
          const nt = tiles[hexKey(n)];
          if (!nt || nt.cityId) continue;
          // Bu komşunun 1-2 adım çevresinde gerçek su var mı?
          for (const n2 of hexNeighbors(n)) {
            if (tiles[hexKey(n2)]?.terrain === 'water') {
              const d = 1;
              if (d < bestDist) {
                bestDist = d;
                bestCand = n;
              }
            } else {
              for (const n3 of hexNeighbors(n2)) {
                if (tiles[hexKey(n3)]?.terrain === 'water' && 2 < bestDist) {
                  bestDist = 2;
                  bestCand = n;
                }
              }
            }
          }
        }
        if (bestCand) {
          tiles[hexKey(bestCand)].terrain = 'water';
          tiles[hexKey(bestCand)].ownerNationId = null;
        }
      }
    }
  }

  const unitSeeds: GeoUnitSeed[] = [
    // Büyük Britanya (5 kara + 6 gemi — Kraliyet Donanması + sefer kolordusu)
    { id: 'uk_inf_1', typeId: 'line_infantry', nationId: 'britain', lon: -1.0, lat: 52.2, generalId: 'wellington' },
    { id: 'uk_inf_2', typeId: 'line_infantry', nationId: 'britain', lon: -2.0, lat: 54.4 },
    { id: 'uk_cav_1', typeId: 'hussar', nationId: 'britain', lon: -0.5, lat: 52.8 },
    { id: 'uk_skir_1', typeId: 'skirmisher', nationId: 'britain', cityId: 'london', lon: -0.1, lat: 51.5 },
    { id: 'uk_art_1', typeId: 'field_artillery', nationId: 'britain', lon: -2.4, lat: 51.4 },
    { id: 'uk_ship_1', typeId: 'ship_of_the_line', nationId: 'britain', lon: -1.5, lat: 49.8, generalId: 'nelson' },
    { id: 'uk_ship_2', typeId: 'frigate', nationId: 'britain', lon: 3.0, lat: 54.5 },
    { id: 'uk_ship_3', typeId: 'frigate', nationId: 'britain', lon: -4.8, lat: 49.6 },
    { id: 'uk_ship_4', typeId: 'ship_of_the_line', nationId: 'britain', lon: -6.5, lat: 48.0 },
    { id: 'uk_ship_5', typeId: 'frigate', nationId: 'britain', lon: -5.6, lat: 35.9 },
    { id: 'uk_ship_6', typeId: 'frigate', nationId: 'britain', lon: -5.5, lat: 54.2 },

    // Fransa (12 kara + 2 gemi — 1806 Grande Armée: Ren, İtalya, Pireneler, Manş)
    { id: 'fr_inf_1', typeId: 'line_infantry', nationId: 'france', lon: 5.5, lat: 48.8, generalId: 'davout' },
    { id: 'fr_inf_2', typeId: 'line_infantry', nationId: 'france', lon: 5.2, lat: 46.2 },
    { id: 'fr_cav_1', typeId: 'cuirassier', nationId: 'france', lon: 6.2, lat: 47.6, generalId: 'murat' },
    { id: 'fr_art_1', typeId: 'field_artillery', nationId: 'france', lon: 4.0, lat: 48.2, generalId: 'napoleon' },
    { id: 'fr_inf_3', typeId: 'line_infantry', nationId: 'france', cityId: 'brest', lon: -4.2, lat: 48.3 },
    { id: 'fr_cav_2', typeId: 'heavy_cavalry', nationId: 'france', cityId: 'paris', lon: 2.35, lat: 48.86 },
    { id: 'fr_art_2', typeId: 'field_artillery', nationId: 'france', cityId: 'strasbourg', lon: 7.5, lat: 48.6 },
    { id: 'fr_inf_4', typeId: 'line_infantry', nationId: 'france', cityId: 'lyon', lon: 4.8, lat: 45.75 },
    { id: 'fr_inf_5', typeId: 'line_infantry', nationId: 'france', cityId: 'bordeaux', lon: -0.6, lat: 44.8 },
    { id: 'fr_skir_1', typeId: 'skirmisher', nationId: 'france', cityId: 'toulouse', lon: 1.4, lat: 43.6 },
    { id: 'fr_inf_6', typeId: 'line_infantry', nationId: 'france', cityId: 'brussels', lon: 4.35, lat: 50.85 },
    { id: 'fr_inf_7', typeId: 'line_infantry', nationId: 'france', cityId: 'turin', lon: 7.68, lat: 45.07 },
    { id: 'fr_ship_1', typeId: 'frigate', nationId: 'france', lon: 5.5, lat: 41.8 },
    { id: 'fr_ship_2', typeId: 'frigate', nationId: 'france', lon: -5.4, lat: 47.4 },

    // Prusya (7 kara + 1 gemi — Berlin, Saksonya/Ren, Silezya, Doğu Prusya)
    { id: 'pr_inf_1', typeId: 'line_infantry', nationId: 'prussia', lon: 12.6, lat: 52.2, generalId: 'scharnhorst' },
    { id: 'pr_inf_2', typeId: 'line_infantry', nationId: 'prussia', lon: 15.8, lat: 51.6 },
    { id: 'pr_cav_1', typeId: 'hussar', nationId: 'prussia', lon: 18.0, lat: 53.0, generalId: 'blucher' },
    { id: 'pr_art_1', typeId: 'field_artillery', nationId: 'prussia', lon: 14.2, lat: 52.0 },
    { id: 'pr_inf_3', typeId: 'line_infantry', nationId: 'prussia', cityId: 'berlin', lon: 13.4, lat: 52.5 },
    { id: 'pr_skir_1', typeId: 'skirmisher', nationId: 'prussia', cityId: 'magdeburg', lon: 11.6, lat: 52.1 },
    { id: 'pr_inf_4', typeId: 'line_infantry', nationId: 'prussia', cityId: 'konigsberg', lon: 20.5, lat: 54.7 },
    { id: 'pr_ship_1', typeId: 'frigate', nationId: 'prussia', lon: 18.8, lat: 55.3 },

    // Avusturya (8 kara + 1 gemi — Viyana, Bohemya, Macaristan, İtalya & Tuna sınırı)
    { id: 'au_inf_1', typeId: 'line_infantry', nationId: 'austria', lon: 14.8, lat: 48.4, generalId: 'archduke_charles' },
    { id: 'au_skirm_1', typeId: 'skirmisher', nationId: 'austria', lon: 13.0, lat: 47.0 },
    { id: 'au_cav_1', typeId: 'hussar', nationId: 'austria', lon: 18.2, lat: 47.0, generalId: 'radetzky' },
    { id: 'au_art_1', typeId: 'field_artillery', nationId: 'austria', lon: 17.5, lat: 48.6 },
    { id: 'au_inf_2', typeId: 'line_infantry', nationId: 'austria', cityId: 'prague', lon: 14.4, lat: 50.08 },
    { id: 'au_inf_3', typeId: 'line_infantry', nationId: 'austria', cityId: 'budapest', lon: 19.04, lat: 47.5 },
    { id: 'au_inf_4', typeId: 'line_infantry', nationId: 'austria', lon: 14.2, lat: 46.2 },
    { id: 'au_cav_2', typeId: 'hussar', nationId: 'austria', lon: 20.2, lat: 46.2 },
    { id: 'au_ship_1', typeId: 'frigate', nationId: 'austria', lon: 14.4, lat: 44.3 },

    // Osmanlı İmparatorluğu (8 kara + 2 gemi — Rumeli/Sırbistan, Tuna, Selanik, Anadolu)
    { id: 'ot_inf_1', typeId: 'line_infantry', nationId: 'ottoman', lon: 22.0, lat: 43.8, generalId: 'alemdar' },
    { id: 'ot_inf_2', typeId: 'line_infantry', nationId: 'ottoman', lon: 26.8, lat: 45.2 },
    { id: 'ot_cav_1', typeId: 'hussar', nationId: 'ottoman', lon: 25.0, lat: 43.4, generalId: 'tepedelenli' },
    { id: 'ot_art_1', typeId: 'field_artillery', nationId: 'ottoman', lon: 30.8, lat: 40.4 },
    { id: 'ot_inf_3', typeId: 'line_infantry', nationId: 'ottoman', cityId: 'istanbul', lon: 28.97, lat: 41.01 },
    { id: 'ot_inf_4', typeId: 'line_infantry', nationId: 'ottoman', cityId: 'selanik', lon: 22.94, lat: 40.64 },
    { id: 'ot_skir_1', typeId: 'skirmisher', nationId: 'ottoman', cityId: 'sarajevo', lon: 18.41, lat: 43.85 },
    { id: 'ot_inf_5', typeId: 'line_infantry', nationId: 'ottoman', cityId: 'ankara', lon: 32.85, lat: 39.93 },
    { id: 'ot_ship_1', typeId: 'frigate', nationId: 'ottoman', lon: 25.0, lat: 38.8, generalId: 'cezzar' },
    { id: 'ot_ship_2', typeId: 'frigate', nationId: 'ottoman', lon: 31.2, lat: 42.4 },

    // Sırbistan (1806 Birinci Sırp İsyanı kuvvetleri — 5 birlik)
    { id: 'sr_inf_1', typeId: 'line_infantry', nationId: 'serbia', lon: 20.5, lat: 44.5, generalId: 'karadjordje' },
    { id: 'sr_skir_1', typeId: 'skirmisher', nationId: 'serbia', lon: 21.2, lat: 43.8 },
    { id: 'sr_inf_2', typeId: 'line_infantry', nationId: 'serbia', lon: 19.9, lat: 43.9 },
    { id: 'sr_cav_1', typeId: 'hussar', nationId: 'serbia', lon: 20.4, lat: 43.2 },
    { id: 'sr_inf_3', typeId: 'line_infantry', nationId: 'serbia', lon: 21.5, lat: 44.2 },

    // Rusya (10 kara + 2 gemi — Polonya, Ukrayna/Balkan, Merkez, Baltık)
    { id: 'ru_inf_1', typeId: 'line_infantry', nationId: 'russia', lon: 27.5, lat: 50.5, generalId: 'kutuzov' },
    { id: 'ru_inf_2', typeId: 'line_infantry', nationId: 'russia', lon: 29.0, lat: 47.8 },
    { id: 'ru_cav_1', typeId: 'hussar', nationId: 'russia', lon: 29.5, lat: 46.5, generalId: 'bagration' },
    { id: 'ru_art_1', typeId: 'field_artillery', nationId: 'russia', lon: 33.5, lat: 52.5 },
    { id: 'ru_inf_3', typeId: 'line_infantry', nationId: 'russia', lon: 30.6, lat: 49.2 },
    { id: 'ru_inf_4', typeId: 'line_infantry', nationId: 'russia', lon: 25.5, lat: 54.3 },
    { id: 'ru_inf_5', typeId: 'line_infantry', nationId: 'russia', cityId: 'moscow', lon: 37.6, lat: 55.75 },
    { id: 'ru_skir_1', typeId: 'skirmisher', nationId: 'russia', cityId: 'kiev', lon: 30.52, lat: 50.45 },
    { id: 'ru_cav_2', typeId: 'hussar', nationId: 'russia', lon: 27.5, lat: 53.2 },
    { id: 'ru_art_2', typeId: 'field_artillery', nationId: 'russia', lon: 24.5, lat: 52.0 },
    { id: 'ru_ship_1', typeId: 'frigate', nationId: 'russia', lon: 32.5, lat: 43.5 },
    { id: 'ru_ship_2', typeId: 'frigate', nationId: 'russia', lon: 22.8, lat: 58.6 },

    // İspanya & Portekiz (5 kara + 2 gemi — Madrid, Pireneler geçitleri, Lizbon, Endülüs)
    { id: 'sp_inf_1', typeId: 'line_infantry', nationId: 'spain', lon: -3.2, lat: 40.9, generalId: 'castanos' },
    { id: 'sp_cav_1', typeId: 'hussar', nationId: 'spain', lon: -1.5, lat: 41.5 },
    { id: 'sp_inf_2', typeId: 'line_infantry', nationId: 'spain', cityId: 'barcelona', lon: 2.17, lat: 41.39 },
    { id: 'sp_skir_1', typeId: 'skirmisher', nationId: 'spain', cityId: 'lisbon', lon: -9.14, lat: 38.72 },
    { id: 'sp_inf_3', typeId: 'line_infantry', nationId: 'spain', cityId: 'seville', lon: -5.98, lat: 37.39 },
    { id: 'sp_ship_1', typeId: 'frigate', nationId: 'spain', lon: -8.5, lat: 36.2 },
    { id: 'sp_ship_2', typeId: 'frigate', nationId: 'spain', lon: 1.4, lat: 39.2 },

    // İtalya & Napoli (4 kara + 1 gemi)
    { id: 'it_inf_1', typeId: 'line_infantry', nationId: 'italy', lon: 10.6, lat: 45.0, generalId: 'eugene' },
    { id: 'it_inf_2', typeId: 'line_infantry', nationId: 'italy', lon: 13.8, lat: 41.4 },
    { id: 'it_inf_3', typeId: 'line_infantry', nationId: 'italy', cityId: 'rome', lon: 12.5, lat: 41.9 },
    { id: 'it_cav_1', typeId: 'hussar', nationId: 'italy', cityId: 'milan', lon: 9.19, lat: 45.46 },
    { id: 'it_ship_1', typeId: 'frigate', nationId: 'italy', lon: 11.8, lat: 40.4 },

    // Ren Konfederasyonu (4 kara)
    { id: 'rh_inf_1', typeId: 'line_infantry', nationId: 'rhine', lon: 10.2, lat: 49.4, generalId: 'wrede' },
    { id: 'rh_inf_2', typeId: 'line_infantry', nationId: 'rhine', lon: 7.2, lat: 52.0 },
    { id: 'rh_inf_3', typeId: 'line_infantry', nationId: 'rhine', cityId: 'munich', lon: 11.58, lat: 48.14 },
    { id: 'rh_cav_1', typeId: 'hussar', nationId: 'rhine', cityId: 'frankfurt', lon: 8.68, lat: 50.11 },

    // İsveç & Danimarka (4 kara + 2 gemi)
    { id: 'sw_inf_1', typeId: 'line_infantry', nationId: 'sweden', lon: 15.5, lat: 58.2, generalId: 'bernadotte' },
    { id: 'sw_inf_2', typeId: 'line_infantry', nationId: 'sweden', cityId: 'copenhagen', lon: 12.57, lat: 55.68 },
    { id: 'sw_skir_1', typeId: 'skirmisher', nationId: 'sweden', cityId: 'oslo', lon: 10.75, lat: 59.91 },
    { id: 'sw_cav_1', typeId: 'hussar', nationId: 'sweden', cityId: 'stockholm', lon: 18.07, lat: 59.33 },
    { id: 'sw_ship_1', typeId: 'frigate', nationId: 'sweden', lon: 17.5, lat: 56.5 },
    { id: 'sw_ship_2', typeId: 'frigate', nationId: 'sweden', lon: 10.8, lat: 57.2 },
  ];

  const units: Record<string, Unit> = {};
  const occupiedUnitHexes = new Set<string>();
  const hiredByNation: Record<string, string[]> = {};
  for (const s of unitSeeds) {
    const def = UNIT_TYPES[s.typeId];
    const { col, row } = lonLatToGrid(s.lon, s.lat, cols, rows);
    let coord = s.cityId && cities[s.cityId] ? { ...cities[s.cityId].coord } : offsetToAxial(col, row);
    // Aynı kareye çakışma olursa en yakın boş komşu kareye kaydır
    if (occupiedUnitHexes.has(hexKey(coord))) {
      for (const n of hexNeighbors(coord)) {
        const nk = hexKey(n);
        const nt = tiles[nk];
        if (!nt || occupiedUnitHexes.has(nk)) continue;
        if (def.unitClass === 'naval' ? nt.terrain === 'water' : nt.terrain !== 'water') {
          coord = { ...n };
          break;
        }
      }
    }
    occupiedUnitHexes.add(hexKey(coord));
    const tile = tiles[hexKey(coord)];
    if (tile) {
      if (def.unitClass === 'naval') {
        tile.terrain = 'water';
        tile.ownerNationId = null;
      } else if (tile.terrain === 'water' || tile.terrain === 'mountain') {
        tile.terrain = 'plains';
        tile.ownerNationId = s.nationId;
      }
    }
    const gen = s.generalId ? GENERALS[s.generalId] : null;
    const genMp = gen?.mpBonus ?? 0;
    const genHp = gen?.hpBonus ?? 0;
    if (s.generalId) {
      if (!hiredByNation[s.nationId]) hiredByNation[s.nationId] = [];
      hiredByNation[s.nationId].push(s.generalId);
    }
    units[s.id] = {
      id: s.id,
      typeId: s.typeId,
      nationId: s.nationId,
      coord,
      hp: def.maxHp + genHp,
      maxHp: def.maxHp + genHp,
      morale: def.maxMorale + (s.nationId==='france'?10:0),
      maxMorale: def.maxMorale + (s.nationId==='france'?10:0),
      mpLeft: def.maxMp + genMp,
      maxMp: def.maxMp + genMp,
      hasAttacked: false,
      stance: 'line',
      supplyStock: 3,
      supplyStatus: 'green',
      supplyPath: [],
      routedTurns: 0,
      xp: 0,
      generalId: s.generalId ?? null,
    };
  }

  const turnOrder: string[] = [
    playerNationId,
    ...ALL_EUROPE_NATION_IDS.filter((id) => id !== playerNationId),
  ];

  const nations: Record<string, NationRuntime> = {};
  for (const id of ALL_EUROPE_NATION_IDS) {
    nations[id] = {
      id,
      gold: id === 'britain' ? 540 : 420,
      manpower: id === 'russia' || id === 'ottoman' ? 640 : id === 'britain' ? 380 : 480,
      industry: id === 'britain' ? 140 : 100,
      science: 70,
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
      overlordId: id === 'rhine' || id === 'italy' ? 'france' : id === 'serbia' ? 'russia' : null,
      hiredGenerals: hiredByNation[id] ?? [],
      lastSummary: { goldIncome: 0, upkeep: 0, netGold: 0, manpowerIncome: 0, industryIncome: 0, scienceIncome: 0 },
    };
  }

  // 1806 Avrupa diplomatik dengesi
  const relations: Record<string, DiplomaticRelation> = {};
  const initialWarInitiators: Record<string, string> = {
    [relationKey('france', 'britain')]: 'france',
    [relationKey('france', 'prussia')]: 'france',
    [relationKey('ottoman', 'russia')]: 'russia',
    [relationKey('ottoman', 'serbia')]: 'serbia',
  };
  const initialWars = new Set<string>(Object.keys(initialWarInitiators));
  const initialAllies = new Set<string>([
    relationKey('france', 'rhine'),
    relationKey('france', 'italy'),
    relationKey('france', 'spain'),
    relationKey('prussia', 'austria'),
    relationKey('britain', 'russia'),
    relationKey('russia', 'serbia'),
  ]);

  for (let i = 0; i < ALL_EUROPE_NATION_IDS.length; i++) {
    for (let j = i + 1; j < ALL_EUROPE_NATION_IDS.length; j++) {
      const a = ALL_EUROPE_NATION_IDS[i];
      const b = ALL_EUROPE_NATION_IDS[j];
      const k = relationKey(a, b);
      const atWar = initialWars.has(k);
      const allied = initialAllies.has(k);
      relations[k] = {
        nationA: a < b ? a : b,
        nationB: a < b ? b : a,
        score: atWar ? -55 : allied ? 65 : 10,
        atWar,
        warInitiatorId: atWar ? initialWarInitiators[k] : null,
        warJoinKind: atWar ? 'primary' : null,
        lastCityCaptureTurn: 1,
        truceTurns: 0,
        tradePact: allied,
        nonAggressionTurns: 0,
        militaryAccess: allied || nations[a]?.overlordId === b || nations[b]?.overlordId === a,
        allied,
        warTurns: atWar ? 1 : 0,
        warScore: 0,
      };
    }
  }

  // V4 §2.1: Her büyük devlet (ve İspanya/İtalya/Ren) başlangıçta başkentinin yakınında 1 Topçu Atölyesine (Sv.1) sahiptir!
  const facilities: Record<string, ArtilleryFacility> = {};
  const facStartNations: EuropeNationId[] = ['britain', 'france', 'prussia', 'austria', 'ottoman', 'russia', 'spain', 'italy', 'rhine'];
  for (const nid of facStartNations) {
    const cap =
      (nid === 'russia' && cities['kiev']?.nationId === 'russia' ? cities['kiev'] : null) ??
      Object.values(cities).find((c) => c.nationId === nid && c.isCapital);
    if (!cap) continue;
    const spot = hexNeighbors(cap.coord).find((n) => {
      const t = tiles[hexKey(n)];
      return t && t.terrain !== 'water' && t.terrain !== 'mountain' && !t.cityId && t.ownerNationId === nid;
    });
    if (spot) {
      const tier1 = ARTILLERY_FACILITY_TIERS[1];
      const fid = `fac_${nid}_start`;
      facilities[fid] = {
        id: fid,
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

  // Başkent dışında 1 çekirdek şehre başlangıç Süvari Akademisi, başkentlere başlangıç Çiftliği ver
  const cavStartCities = ['manchester', 'lyon', 'breslau', 'budapest', 'sofia', 'kharkov', 'seville', 'florence', 'frankfurt'];
  for (const cid of cavStartCities) {
    if (cities[cid] && !cities[cid].buildings.includes('cavalry_academy')) {
      cities[cid].buildings.push('cavalry_academy');
    }
  }
  for (const city of Object.values(cities)) {
    if (city.isCapital && !city.buildings.includes('farm')) {
      city.buildings.push('farm');
    }
  }
  // Rusya'nın başkenti Moskova cepheden çok uzak olduğu için sınır şehri Odesa'ya kışla+çiftlik,
  // imparatorluk limanı ve bilim merkezi St. Petersburg'a pazar+akademi ver (slot sınırlarına uygun).
  if (cities['odessa']) {
    if (!cities['odessa'].buildings.includes('barracks')) cities['odessa'].buildings.push('barracks');
    if (!cities['odessa'].buildings.includes('farm')) cities['odessa'].buildings.push('farm');
  }
  if (cities['stpetersburg']) {
    if (!cities['stpetersburg'].buildings.includes('market')) cities['stpetersburg'].buildings.push('market');
    if (!cities['stpetersburg'].buildings.includes('academy')) cities['stpetersburg'].buildings.push('academy');
  }
  for (const city of [cities.kiev, cities.smolensk]) {
    if (!city.buildings.includes('barracks')) city.buildings.push('barracks');
    if (!city.buildings.includes('farm')) city.buildings.push('farm');
  }
  // Büyük Britanya: Edinburg bilim merkezi (Akademi), Dublin ticaret limanı (Pazar)
  if (cities['edinburgh'] && !cities['edinburgh'].buildings.includes('academy')) {
    cities['edinburgh'].buildings.push('academy');
  }
  if (cities['dublin'] && !cities['dublin'].buildings.includes('market')) {
    cities['dublin'].buildings.push('market');
  }
  // Fransa: École Polytechnique / Aydınlanma bilim öncülüğü için Bordeaux'ya başlangıç Akademisi
  if (cities['bordeaux'] && !cities['bordeaux'].buildings.includes('academy')) {
    cities['bordeaux'].buildings.push('academy');
  }

  const strongholds: [string,string,number,number][] = [
    ['ottoman','Vidin',22.88,44.0],['ottoman','İsmail',28.84,45.35],
    ['france','Metz',6.18,49.12],['prussia','Küstrin',14.65,52.59],
    ['austria','Olmütz',17.25,49.59],['austria','Verona',10.99,45.44],
    ['russia','Bobruysk',29.23,53.14],['spain','Badajoz',-6.97,38.88],
    ['britain','Cebelitarık',-5.35,36.14],
  ];
  const occupied=new Set([...Object.values(facilities),...Object.values(units)].map(v=>hexKey(v.coord)));
  for(const [nationId,name,lon,lat] of strongholds){
    const {col,row}=lonLatToGrid(lon,lat,cols,rows), target=offsetToAxial(col,row);
    const tile=Object.values(tiles).filter(t=>!t.cityId && !t.redoubt && !occupied.has(hexKey(t.coord)) &&
      t.terrain!=='water' && t.terrain!=='mountain' &&
      (nationId==='britain'?t.ownerNationId==='spain' && hexNeighbors(t.coord).some(q=>tiles[hexKey(q)]?.terrain==='water'):t.ownerNationId===nationId))
      .sort((a,b)=>hexDistance(a.coord,target)-hexDistance(b.coord,target))[0];
    if(!tile)throw Error('Kale için yer bulunamadı '+name);
    tile.ownerNationId=nationId;
    tile.redoubt={nationId,name:name+' Kalesi',level:1,hp:100,maxHp:100};
  }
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
    scenarioScale: 'grand',
    scenarioMode: 'grand_europe',
    tiles,
    cities,
    facilities,
    units,
    nations,
    relations,
    activeEvent: null,
    triggeredEventIds: [],
    logs: [
      `1806 İlkbahar — Büyük Avrupa Haritası (80×52, 72 Şehir, 10 Devlet) başladı! ${NATIONS[playerNationId].name} komutasındasınız.`,
      'İpucu: Diplomasi → Avrupa İlişki Ağı sekmesinden 1806 Koalisyon dengelerini tek bakışta görebilirsin.',
    ],
  });
}
