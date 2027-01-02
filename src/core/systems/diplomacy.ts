import { writeLog } from './gameLog.js';
import { allTiles } from '../hex/tileList.js';
import { removeUnit } from './unitLoss.js';
import {frontReadiness} from './frontManager.js';
import { bordersProvince, transferCityWithRegion, settlePeaceBorders } from './provinces.js';
export { getCityProvinceTileKeys, transferCityWithRegion } from './provinces.js';
import {
  CasusBelliId,
  City,
  DiplomaticFactor,
  DiplomaticRelation,
  GameState,
  PeaceDemand,
  Unit,
  WarJoinKind,
} from '../types.js';
import { NATIONS, RELIGION_LABELS } from '../../data/nations.js';
import { ECONOMY_V4 } from '../../data/balanceV4.js';
import { FOOD_V5, HOMELAND_DEFENSE_V5 } from '../../data/balanceV5.js';
import { UNIT_TYPES } from '../../data/units.js';
import { hexDistance, hexKey, hexNeighbors } from '../hex/coords.js';
import { betweenHumans, HUMAN_DECIDES, isHuman } from './players.js';
import { evaluateGrandStrategyForAlliance, getSharedSpheres } from './grandStrategy.js';

export const MAX_TRADE_PACTS = 4;
export const MAX_GUARANTEES = 2;

/** Avrupa dışı / Anadolu-Kuzey Afrika şehirleri kıtasal Avrupa hegemonyasına düşük ağırlıkla (0.35x) girer */
const EXTRA_CONTINENTAL_CITIES = new Set(['algiers', 'tunis', 'ankara', 'konya', 'trabzon', 'izmir']);

export const CASUS_BELLI_META: Record<
  CasusBelliId,
  { label: string; threat: number; repDelta: number }
> = {
  defensive_ally: { label: 'Müttefiki Savunma', threat: 0, repDelta: 3 },
  guarantee_defense: { label: 'Garanti Edilen Devleti Koruma', threat: 2, repDelta: 2 },
  vassal_obligation: { label: 'Himaye Yükümlülüğü', threat: 0, repDelta: 0 },
  independence: { label: 'Bağımsızlık Savaşı', threat: 2, repDelta: 0 },
  core_recovery: { label: 'Çekirdek Toprak Geri Alma', threat: 4, repDelta: 0 },
  coalition: { label: 'Avrupa Koalisyonu Savaşı', threat: 4, repDelta: 0 },
  treaty_breach: { label: 'Antlaşma İhlaline Karşılık', threat: 6, repDelta: 0 },
  trade_dispute: { label: 'Ticari Anlaşmazlık', threat: 8, repDelta: -2 },
  sphere_clash: { label: 'Nüfuz Alanı Mücadelesi', threat: 10, repDelta: -3 },
  unprovoked: { label: 'Sebepsiz Saldırı', threat: 18, repDelta: -10 },
  ally_betrayal: { label: 'İttifak İhaneti', threat: 35, repDelta: -30 },
};

// Bu anahtar tur başına yüz binlerce kez istenir, her seferinde yeni metin kurmak pahalıdır
const relationKeys = new Map<string, Map<string, string>>();

export function relationKey(a: string, b: string): string {
  let row = relationKeys.get(a);
  if (!row) relationKeys.set(a, (row = new Map()));
  let key = row.get(b);
  if (key === undefined) row.set(b, (key = a < b ? `${a}:${b}` : `${b}:${a}`));
  return key;
}

export function getRelation(state: GameState, a: string, b: string): DiplomaticRelation | undefined {
  return state.relations[relationKey(a, b)];
}

export function areAtWar(state: GameState, a: string, b: string): boolean {
  if (a === b) return false;
  return getRelation(state, a, b)?.atWar ?? false;
}

export function getActiveWars(state: GameState, nationId: string): string[] {
  return state.turnOrder.filter((o) => o !== nationId && areAtWar(state, nationId, o));
}

export function isVassalOf(state: GameState, vassalId: string, overlordId: string): boolean {
  return state.nations[vassalId]?.overlordId === overlordId;
}

/**
 * Vasal bir devlet, hamisi hâlâ aynı düşmanla savaştayken ayrı barış yapamaz;
 * barış kararı hamisi üzerinden verilir (bağımsızlık savaşı hariç).
 */
export function getPeaceBlockedByOverlord(
  state: GameState,
  a: string,
  b: string
): { vassalId: string; overlordId: string } | null {
  const ovA = state.nations[a]?.overlordId;
  if (ovA && ovA !== b && state.nations[ovA] && areAtWar(state, ovA, b)) {
    return { vassalId: a, overlordId: ovA };
  }
  const ovB = state.nations[b]?.overlordId;
  if (ovB && ovB !== a && state.nations[ovB] && areAtWar(state, ovB, a)) {
    return { vassalId: b, overlordId: ovB };
  }
  return null;
}

/**
 * İki devlet arasında ikmal ortaklığı var mı?
 * Kendi şehirleri, müttefikler, vasallar, hamisi ve aynı haminin diğer vasalları (savaşta olmadıkça) ikmal üssü sayılır.
 */
export function isSupplyPartner(state: GameState, nationId: string, otherId: string): boolean {
  if (!otherId) return false;
  if (nationId === otherId) return true;
  if (areAtWar(state, nationId, otherId)) return false;
  if (getRelation(state, nationId, otherId)?.allied) return true;
  const myOverlord = state.nations[nationId]?.overlordId;
  const otherOverlord = state.nations[otherId]?.overlordId;
  if (otherOverlord === nationId || myOverlord === otherId) return true;
  if (myOverlord && myOverlord === otherOverlord) return true;
  return false;
}

/** Bağımsız ittifak sayısı (himaye bağları ve geçici koalisyon üyeliği hariç!) */
export function countIndependentAllies(state: GameState, nationId: string, excludeId?: string): number {
  let count = 0;
  for (const other of state.turnOrder) {
    if (other === nationId || other === excludeId) continue;
    const rel = getRelation(state, nationId, other);
    if (rel?.allied && !isVassalOf(state, other, nationId) && !isVassalOf(state, nationId, other)) {
      count++;
    }
  }
  return count;
}

/** Büyük Güç Bağımsızlık Garantisi yardımcıları (2/2 ittifak kapasitesinden ayrı!) */
export function getGuaranteesFor(state: GameState, targetId: string): string[] {
  return (state.guarantees ?? []).filter((g) => g.targetId === targetId).map((g) => g.guarantorId);
}

export function getGuaranteesBy(state: GameState, guarantorId: string): string[] {
  return (state.guarantees ?? []).filter((g) => g.guarantorId === guarantorId).map((g) => g.targetId);
}

export function isGuaranteedBy(state: GameState, targetId: string, guarantorId: string): boolean {
  return (state.guarantees ?? []).some((g) => g.guarantorId === guarantorId && g.targetId === targetId);
}

export function canGuarantee(state: GameState, guarantorId: string, targetId: string): { ok: boolean; reason: string } {
  if (guarantorId === targetId) return { ok: false, reason: 'Kendi kendine garanti verilemez' };
  const rel = getRelation(state, guarantorId, targetId);
  if (!rel || rel.atWar) return { ok: false, reason: 'Savaş hâlinde garanti verilemez' };
  if (state.nations[targetId]?.overlordId) return { ok: false, reason: 'Himaye altındaki devlete garanti verilemez' };
  if (isGuaranteedBy(state, targetId, guarantorId)) return { ok: true, reason: 'Garanti aktif (iptal edilebilir)' };
  if (getGuaranteesBy(state, guarantorId).length >= MAX_GUARANTEES) {
    return { ok: false, reason: `Garanti kapasitesi dolu (${MAX_GUARANTEES}/${MAX_GUARANTEES})` };
  }
  const targetCities = Object.values(state.cities).filter((c) => c.nationId === targetId).length;
  if (targetCities === 0 || targetCities > 8) {
    return { ok: false, reason: 'Yalnızca küçük/orta devletlere (≤8 şehir) garanti verilir' };
  }
  const myPow = getNationPower(state, guarantorId);
  const tPow = getNationPower(state, targetId);
  if (myPow < tPow * 1.2) {
    return { ok: false, reason: 'Garanti için belirgin güç üstünlüğü gerekir (≥1.2x)' };
  }
  return { ok: true, reason: 'Bağımsızlık garantisi verilebilir (saldırı hâlinde koruma CB)' };
}

export function toggleGuaranteeBetween(
  state: GameState,
  guarantorId: string,
  targetId: string
): { ok: boolean; log?: string } {
  if (!state.guarantees) state.guarantees = [];
  const idx = state.guarantees.findIndex((g) => g.guarantorId === guarantorId && g.targetId === targetId);
  if (idx >= 0) {
    state.guarantees.splice(idx, 1);
    const rel = getRelation(state, guarantorId, targetId);
    if (rel) adjustTrust(rel, -6);
    return {
      ok: true,
      log: `📜 ${NATIONS[guarantorId].name}, ${NATIONS[targetId].name} bağımsızlık garantisini kaldırdı.`,
    };
  }
  if (hasActedDiplomaticallyThisTurn(state, guarantorId, targetId)) return { ok: false };
  const check = canGuarantee(state, guarantorId, targetId);
  if (!check.ok) return { ok: false };
  state.guarantees.push({ guarantorId, targetId, createdTurn: state.turn });
  const rel = getRelation(state, guarantorId, targetId);
  if (rel) {
    rel.lastActionTurn = state.turn;
    adjustTrust(rel, 5);
  }
  return {
    ok: true,
    log: `🛡 BAĞIMSIZLIK GARANTİSİ: ${NATIONS[guarantorId].name}, ${NATIONS[targetId].name} topraklarını garanti altına aldı!`,
  };
}

function tradeConflict(state:GameState,a:string,b:string) {
  for (const [id,enemy] of [[a,b],[b,a]]) {
    const partner=state.turnOrder.find(p=>p!==id && p!==enemy &&
      (getRelation(state,id,p)?.allied || state.nations[id]?.overlordId===p || state.nations[p]?.overlordId===id)
      && areAtWar(state,p,enemy));
    if (partner) return {id,enemy,partner};
  }
}

export function tradeBlockReason(state:GameState,a:string,b:string):string {
  if (areAtWar(state,a,b)) return 'Savaş hâlinde imzalanamaz';
  const conflict=tradeConflict(state,a,b);
  if (conflict) return conflict.id===a ? 'Müttefikiniz bu devletle savaşta' : 'Bu devletin müttefikiyle savaştasınız';
  if (state.nations[a]?.embargoedNations?.includes(b) || state.nations[b]?.embargoedNations?.includes(a)) return 'Ticaret ambargosu yürürlükte';
  return '';
}

export function enforceTradeEmbargoes(state:GameState) {
  for (const rel of Object.values(state.relations)) {
    if (!rel.tradePact) continue;
    const conflict=tradeConflict(state,rel.nationA,rel.nationB);
    if (!conflict) continue;
    rel.tradePact=false;
    const {id,enemy,partner}=conflict;
    const link=state.nations[id].overlordId===partner?'hamisi':state.nations[partner].overlordId===id?'vasalı':'müttefiki';
    writeLog(state, '⚓ Ticaret Ambargosu: '+NATIONS[id].name+', '+link+' '+NATIONS[partner].name+' ile savaşan '+NATIONS[enemy].name+' ile ticareti kesti!');
  }
}

export function countTradePacts(state: GameState, nationId: string): number {
  let count = 0;
  for (const other of state.turnOrder) {
    if (other === nationId) continue;
    const rel = getRelation(state, nationId, other);
    if (rel?.tradePact && !tradeBlockReason(state,nationId,other)) count++;
  }
  return count;
}

/** Kara birliğinin başka bir ülkenin toprağına girme izni (Savaş, İttifak, Himaye veya Askerî Geçiş) */
export function canEnterTerritory(state: GameState, unitNationId: string, ownerNationId: string | null): boolean {
  if (!ownerNationId || ownerNationId === unitNationId) return true;
  if (areAtWar(state, unitNationId, ownerNationId)) return true;
  if (isVassalOf(state, unitNationId, ownerNationId) || isVassalOf(state, ownerNationId, unitNationId)) return true;
  const rel = getRelation(state, unitNationId, ownerNationId);
  return Boolean(rel?.allied || rel?.militaryAccess);
}

export function getReputation(state: GameState, nationId: string): number {
  return state.nations[nationId]?.reputation ?? 75;
}

export function adjustReputation(state: GameState, nationId: string, delta: number): void {
  const n = state.nations[nationId];
  if (!n) return;
  n.reputation = Math.max(0, Math.min(100, (n.reputation ?? 75) + delta));
}

export function getTrust(rel: DiplomaticRelation): number {
  return rel.trust ?? (rel.allied ? 70 : rel.atWar ? 30 : 52);
}

export function adjustTrust(rel: DiplomaticRelation, delta: number): void {
  rel.trust = Math.max(0, Math.min(100, getTrust(rel) + delta));
}

export function hasActedDiplomaticallyThisTurn(state: GameState, a: string, b: string): boolean {
  const rel = getRelation(state, a, b);
  return rel?.lastActionTurn === state.turn;
}

export function getThreatToward(state: GameState, observerId: string, subjectId: string): number {
  const rel = getRelation(state, observerId, subjectId);
  if (!rel) return 0;
  return rel.nationA === subjectId ? (rel.threatAB ?? 0) : (rel.threatBA ?? 0);
}

export function addThreatToward(state: GameState, observerId: string, subjectId: string, delta: number): void {
  const rel = getRelation(state, observerId, subjectId);
  if (!rel) return;
  if (rel.nationA === subjectId) {
    rel.threatAB = Math.max(0, Math.min(100, (rel.threatAB ?? 0) + delta));
  } else {
    rel.threatBA = Math.max(0, Math.min(100, (rel.threatBA ?? 0) + delta));
  }
}

const cachedBorderRef: WeakMap<GameState, { turn: number; owners: string[]; pairs: Set<string> }> = new WeakMap();

export function sharesLandBorder(state: GameState, nationA: string, nationB: string): boolean {
  if (nationA === nationB) return false;
  // Sınırlar tur değişince veya bir şehrin sahibi değişince yeniden hesaplanır
  let entry = cachedBorderRef.get(state);
  let fresh = entry?.turn === state.turn;
  let cityCount = 0;
  if (entry && fresh) {
    for (const id in state.cities) {
      if (entry.owners[cityCount++] !== state.cities[id].nationId[0]) {
        fresh = false;
        break;
      }
    }
  }
  if (!entry || !fresh || cityCount !== entry.owners.length) {
    const pairs = new Set<string>();
    for (const tile of allTiles(state)) {
      const a = tile.ownerNationId;
      if (!a) continue;
      for (const n of hexNeighbors(tile.coord)) {
        const b = state.tiles[hexKey(n)]?.ownerNationId;
        if (b && b !== a) {
          pairs.add(relationKey(a, b));
        }
      }
    }
    entry = { turn: state.turn, owners: Object.values(state.cities).map((c) => c.nationId[0]), pairs };
    cachedBorderRef.set(state, entry);
  }
  return entry.pairs.has(relationKey(nationA, nationB));
}

/**
 * Geliştirilmiş Gerçekçi Güç Hesabı:
 * Birlik gücü HP ile doğrudan orantılı (%10 HP birlik %55 sayılmaz!), moral, teknoloji çağı,
 * insan gücü rezervi ve ekonomik tabanı kapsar.
 */
export function getNationPower(state: GameState, nationId: string): number {
  const known = state.publicPowers?.[nationId];
  if (known !== undefined) return known;
  let power = 0;
  for (const u of Object.values(state.units)) {
    if (u.nationId !== nationId) continue;
    const def = UNIT_TYPES[u.typeId];
    const hpRatio = Math.max(0, u.hp / Math.max(1, u.maxHp));
    const morFactor = 0.72 + 0.28 * (u.morale / Math.max(1, u.maxMorale));
    const supplyFactor = u.supplyStatus === 'red' ? 0.75 : 1.0;
    const tierMult = def ? 1 + ((def.tier ?? 1) - 1) * 0.25 : 1;
    const classMult = u.isHomelandMilitia
      ? 0.5
      : def?.unitClass === 'naval'
        ? 1.15
        : 1.0;
    power += (hpRatio * 24 * tierMult * classMult + (u.generalId ? 6 * hpRatio : 0)) * morFactor * supplyFactor;
  }
  const n = state.nations[nationId];
  // V5 Yedek Ordu caydırıcılık katkısı (0.35x)
  if (n?.reserves && n.reserves.length > 0) {
    for (const r of n.reserves) {
      const def = UNIT_TYPES[r.typeId];
      const tierMult = def ? 1 + ((def.tier ?? 1) - 1) * 0.25 : 1;
      power += Math.max(0, r.hpRatio) * 24 * tierMult * 0.35;
    }
  }
  for (const c of Object.values(state.cities)) {
    if (c.nationId === nationId) {
      power += c.level * 12 + (c.isCapital ? 14 : 0) + (c.isPort ? 3 : 0);
    }
  }
  if (n) {
    power += (n.era - 1) * 18;
    power += Math.min(35, n.manpower / 25);
    power += Math.min(25, Math.max(0, n.gold / 35));
  }
  return Math.round(power);
}

/** Bütün devletlerin `getNationPower` değeri. Birlikleri devlet sayısı kadar değil, bir kez dolaşır. */
export function getAllNationPowers(state: GameState): Map<string, number> {
  const split = new Map<string, { units: Record<string, Unit>; cities: Record<string, City> }>();
  for (const id of state.turnOrder) split.set(id, { units: {}, cities: {} });
  for (const u of Object.values(state.units)) {
    const own = split.get(u.nationId);
    if (own) own.units[u.id] = u;
  }
  for (const c of Object.values(state.cities)) {
    const own = split.get(c.nationId);
    if (own) own.cities[c.id] = c;
  }
  const powers = new Map<string, number>();
  for (const [id, own] of split) powers.set(id, getNationPower({ ...state, ...own }, id));
  return powers;
}

/** Devletin kendi gücü + aktif müttefik, himaye ve bağımsızlık garantörlerinin caydırıcılık gücü */
export function getBlocPower(state: GameState, nationId: string, powers?: Map<string, number>): number {
  const power = (id: string): number => powers?.get(id) ?? getNationPower(state, id);
  let total = power(nationId);
  const counted = new Set<string>([nationId]);
  for (const other of state.turnOrder) {
    if (other === nationId) continue;
    const rel = getRelation(state, nationId, other);
    const vassalLink = isVassalOf(state, other, nationId) || isVassalOf(state, nationId, other);
    if ((rel?.allied && !rel.atWar) || vassalLink) {
      total += Math.round(power(other) * 0.65);
      counted.add(other);
    }
  }
  for (const guarantorId of getGuaranteesFor(state, nationId)) {
    if (counted.has(guarantorId) || areAtWar(state, guarantorId, nationId)) continue;
    total += Math.round(power(guarantorId) * 0.55);
    counted.add(guarantorId);
  }
  return total;
}

export interface HegemonRankingEntry {
  nationId: string;
  index: number; // 0..100 ağırlıklı Avrupa Hegemonya payı
  europeanCities: number;
  militaryShare: number;
  economyShare: number;
  cityDevShare: number;
}

/**
 * V3 Kıtasal Hegemonya Endeksi (%100 ağırlıklı):
 * - %30 Kıtasal askerî güç (Britanya anakarada >=5 şehri yoksa ada ağırlığı 0.30x)
 * - %25 Ekonomik üretim (altın + 2×sanayi geliri)
 * - %20 Avrupa şehir gelişmişliği (Kuzey Afrika/Anadolu dışı şehirler 0.35x ağırlıklı)
 * - %10 Himaye devletlerinin gücü
 * - %10 Son genişleme (fethedilen yabancı şehirler + yakın dönem fetih skoru)
 * - %5  Teknolojik üstünlük
 */
export function getHegemonRankings(state: GameState): HegemonRankingEntry[] {
  if (state.publicRankings) return Object.values(state.publicRankings).sort((a, b) => b.index - a.index);
  const britMainlandCities = Object.values(state.cities).filter(
    (c) => c.nationId === 'britain' && c.coreNationId !== 'britain'
  ).length;
  const britContinentalActive = britMainlandCities >= 5;

  const unitsOf = new Map<string, Unit[]>();
  for (const u of Object.values(state.units)) {
    const list = unitsOf.get(u.nationId);
    if (list) list.push(u);
    else unitsOf.set(u.nationId, [u]);
  }

  const raw = state.turnOrder.map((id) => {
    const n = state.nations[id];
    const ownedCities = Object.values(state.cities).filter((c) => c.nationId === id);
    if (ownedCities.length === 0 || !n) {
      return { id, mil: 0, eco: 0, dev: 0, vas: 0, exp: 0, tech: 0, euroCities: 0 };
    }

    const britFactor = id === 'britain' && !britContinentalActive ? 0.3 : 1.0;

    let mil = 0;
    for (const u of unitsOf.get(id) ?? []) {
      const hpRatio = Math.max(0, u.hp / Math.max(1, u.maxHp));
      const morFactor = 0.75 + 0.25 * (u.morale / Math.max(1, u.maxMorale));
      mil += (hpRatio * 24 + (u.generalId ? 6 * hpRatio : 0)) * morFactor;
    }
    mil *= britFactor;

    let dev = 0;
    let euroCities = 0;
    let foreignCities = 0;
    for (const c of ownedCities) {
      let w = 1.0;
      if (EXTRA_CONTINENTAL_CITIES.has(c.id)) w = 0.35;
      else if (c.coreNationId === 'britain' && !britContinentalActive) w = 0.3;
      else euroCities++;

      dev += (c.level * 10 + (c.isCapital ? 8 : 0) + (c.isPort ? 3 : 0) + c.buildings.length * 2) * w;
      if (c.coreNationId !== id) {
        foreignCities += EXTRA_CONTINENTAL_CITIES.has(c.id) ? 0.5 : 1.0;
      }
    }

    const ecoBase = Math.max(0, n.lastSummary.goldIncome + n.lastSummary.industryIncome * 2);
    const eco = ecoBase * (ownedCities.length > 0 ? Math.min(1, dev / Math.max(1, ownedCities.length * 20)) * 0.5 + 0.5 : 1) * britFactor;

    let vas = 0;
    for (const other of state.turnOrder) {
      if (isVassalOf(state, other, id)) {
        vas += getNationPower(state, other);
      }
    }

    const exp = (n.recentExpansionScore ?? 0) + foreignCities * 2.0;
    const tech = ((n.era - 1) * 14 + n.unlockedTechs.length * 3) * britFactor;

    return { id, mil, eco, dev, vas, exp, tech, euroCities };
  });

  const sumMil = raw.reduce((a, r) => a + r.mil, 0);
  const sumEco = raw.reduce((a, r) => a + r.eco, 0);
  const sumDev = raw.reduce((a, r) => a + r.dev, 0);
  const sumVas = raw.reduce((a, r) => a + r.vas, 0);
  const sumExp = raw.reduce((a, r) => a + r.exp, 0);
  const sumTech = raw.reduce((a, r) => a + r.tech, 0);

  // Aktif bileşenlerin toplam ağırlığına göre normalize et (0 olan bileşen eşiği bozmasın)
  const activeWeight =
    (sumMil > 0 ? 30 : 0) +
    (sumEco > 0 ? 25 : 0) +
    (sumDev > 0 ? 20 : 0) +
    (sumVas > 0 ? 10 : 0) +
    (sumExp > 0 ? 10 : 0) +
    (sumTech > 0 ? 5 : 0);

  return raw
    .map((r) => {
      const mS = sumMil > 0 ? r.mil / sumMil : 0;
      const eS = sumEco > 0 ? r.eco / sumEco : 0;
      const dS = sumDev > 0 ? r.dev / sumDev : 0;
      const vS = sumVas > 0 ? r.vas / Math.max(sumVas, 1000) : 0;
      const xS = sumExp > 0 ? r.exp / sumExp : 0;
      const tS = sumTech > 0 ? r.tech / sumTech : 0;
      const weighted = mS * 30 + eS * 25 + dS * 20 + vS * 10 + xS * 10 + tS * 5;
      const index = activeWeight > 0 ? Math.round((weighted / activeWeight) * 1000) / 10 : 0;
      return {
        nationId: r.id,
        index,
        europeanCities: r.euroCities,
        militaryShare: Math.round(mS * 100),
        economyShare: Math.round(eS * 100),
        cityDevShare: Math.round(dS * 100),
      };
    })
    .sort((a, b) => b.index - a.index);
}

/**
 * Kıtasal Hegemon Tespiti:
 * - Avrupa Hegemonya Endeksi >= %25 VE 2. devletten >= %25 daha yüksek olmalı.
 * - Normalde bu üstünlüğü 3 ardışık tur koruması gerekir (hegemonTracker);
 *   ancak ezici farkta (>= %25 ve 2. sıranın >= 1.50 katı) anında hegemon ilan edilir!
 */
export function updateHegemonTracker(state: GameState): void {
  const ranks = getHegemonRankings(state);
  if (ranks.length < 2) {
    state.hegemonTracker = { candidateId: null, streak: 0, confirmedHegemonId: null };
    return;
  }
  const top = ranks[0];
  const second = ranks[1];
  const qualifies = top.index >= 25 && second.index > 0 && top.index >= second.index * 1.25;
  const overwhelming = top.index >= 25 && second.index > 0 && top.index >= second.index * 1.5;

  const prev = state.hegemonTracker ?? { candidateId: null, streak: 0, confirmedHegemonId: null };
  if (!qualifies) {
    state.hegemonTracker = { candidateId: null, streak: 0, confirmedHegemonId: null };
    return;
  }
  const streak = prev.candidateId === top.nationId ? prev.streak + 1 : 1;
  state.hegemonTracker = {
    candidateId: top.nationId,
    streak,
    confirmedHegemonId: streak >= 3 || overwhelming ? top.nationId : null,
  };
}

export function getContinentalHegemon(state: GameState): string | null {
  const ranks = getHegemonRankings(state);
  if (ranks.length < 2) return null;
  const top = ranks[0];
  const second = ranks[1];
  const qualifies = top.index >= 25 && second.index > 0 && top.index >= second.index * 1.25;
  if (!qualifies) return null;

  // Ezici kıtasal üstünlükte (>=%25 ve 2. sıranın >=1.5x'i) anında tespit edilir
  if (top.index >= second.index * 1.5) return top.nationId;

  // Normal durumda 3 tur ardışık üstünlük gerekir
  if (state.hegemonTracker?.confirmedHegemonId === top.nationId) {
    return top.nationId;
  }
  return null;
}

export function addRegionalThreat(
  state: GameState,
  aggressorId: string,
  baseAmount: number,
  victimId?: string
): void {
  if (baseAmount <= 0) return;
  for (const obsId of state.turnOrder) {
    if (obsId === aggressorId) continue;
    const rel = getRelation(state, obsId, aggressorId);
    if (!rel) continue;
    const doc = NATIONS[obsId]?.doctrine;
    const sens = doc?.threatSensitivity ?? 0.7;

    let mult = 0.45;
    if (obsId === victimId) {
      mult = 1.0;
    } else if (rel.allied || isVassalOf(state, obsId, aggressorId)) {
      mult = 0.2;
    } else if (sharesLandBorder(state, obsId, aggressorId) || doc?.historicRivals.includes(aggressorId)) {
      mult = 0.85;
    }

    const gain = Math.round(baseAmount * mult * (0.65 + sens * 0.55));
    if (gain > 0) {
      addThreatToward(state, obsId, aggressorId, gain);
    }
  }
}

/** Koalisyon savaş katkısı ekle (Ortak Koalisyon Barış Konferansı payları için) */
export function addCoalitionContribution(state: GameState, nationId: string, amount: number): void {
  if (!state.coalition || amount <= 0) return;
  if (!state.coalition.memberIds.includes(nationId)) return;
  if (!state.coalition.warContribution) state.coalition.warContribution = {};
  state.coalition.warContribution[nationId] = (state.coalition.warContribution[nationId] ?? 0) + amount;
}

/** Resmî Avrupa Koalisyonu kurulumu / güncellemesi / dağılması */
export function refreshEuropeanCoalition(state: GameState): string | null {
  const confirmedHegemon = getContinentalHegemon(state);
  // Mevcut koalisyon hâlâ geçerli mi?
  if (state.coalition) {
    const tId = state.coalition.targetId;
    const grace = state.turn < state.coalition.formedTurn + 3;
    const targetCities = Object.values(state.cities).filter((c) => c.nationId === tId).length;
    if (!state.coalition.warContribution) state.coalition.warContribution = {};
    state.coalition.memberIds = state.coalition.memberIds.filter((mid) => {
      const hasCities = Object.values(state.cities).some((c) => c.nationId === mid);
      const ae = getThreatToward(state, mid, tId);
      const threatened = grace || ae >= 35 || areAtWar(state, mid, tId) ||
        (confirmedHegemon === tId && (NATIONS[mid]?.doctrine.id === 'balance_of_power' ||
          (ae >= 20 && sharesLandBorder(state, mid, tId))));
      return hasCities && threatened && mid !== tId;
    });
    if (targetCities === 0 || state.coalition.memberIds.length < 2) {
      const oldTarget = NATIONS[tId]?.name ?? tId;
      state.coalition = null;
      return `🕊 ${oldTarget} karşıtı Avrupa Koalisyonu dağıldı.`;
    }
    if (!state.coalition.memberIds.includes(state.coalition.leaderId)) {
      state.coalition.leaderId = state.coalition.memberIds[0];
    }
    return null;
  }

  // Yeni koalisyon kurulmalı mı? (Yüksek AE >= 54 VEYA Onaylı Kıtasal Hegemon karşısında Britanya/komşular birleşir!)
  const cityOwners = new Set(Object.values(state.cities).map((c) => c.nationId));
  for (const candTarget of state.turnOrder) {
    const members = state.turnOrder.filter((mid) => {
      if (mid === candTarget) return false;
      const rel = getRelation(state, mid, candTarget);
      if (rel?.allied || isVassalOf(state, mid, candTarget)) return false;
      const alive = cityOwners.has(mid);
      if (!alive) return false;
      const ae = getThreatToward(state, mid, candTarget);
      if (ae >= 54) return true;
      if (
        candTarget === confirmedHegemon &&
        (NATIONS[mid]?.doctrine.id === 'balance_of_power' || (ae >= 24 && sharesLandBorder(state, mid, candTarget)))
      ) {
        return true;
      }
      return false;
    });
    if (members.length >= 2) {
      const sorted = [...members].sort((a, b) => {
        const bonusA = a === 'britain' || a === 'austria' ? 120 : 0;
        const bonusB = b === 'britain' || b === 'austria' ? 120 : 0;
        return getNationPower(state, b) + bonusB - (getNationPower(state, a) + bonusA);
      });
      const initContrib: Record<string, number> = {};
      for (const m of sorted) initContrib[m] = 10;
      state.coalition = {
        id: `coal_${candTarget}_${state.turn}`,
        targetId: candTarget,
        leaderId: sorted[0],
        memberIds: sorted,
        formedTurn: state.turn,
        warContribution: initContrib,
      };
      return `🔥 AVRUPA KOALİSYONU KURULDU! Lider ${NATIONS[sorted[0]].name} önderliğinde ${sorted.map((id) => NATIONS[id].name).join(', ')}, ${NATIONS[candTarget].name} tehdidine karşı birleşti!`;
    }
  }
  return null;
}

/** Savaş Gerekçesi (Casus Belli) otomatik tespiti (Koşullu olay bazlı — rakip istismarı yok!) */
export function detectCasusBelli(state: GameState, attackerId: string, targetId: string): CasusBelliId {
  const rel = getRelation(state, attackerId, targetId);
  if (rel?.allied) return 'ally_betrayal';
  if (isVassalOf(state, attackerId, targetId)) return 'independence';

  const defendingAlly = state.turnOrder.some((allyId) => {
    if (allyId === attackerId || allyId === targetId) return false;
    const aRel = getRelation(state, attackerId, allyId);
    const eRel = getRelation(state, allyId, targetId);
    return Boolean(aRel?.allied && eRel?.atWar && eRel.warInitiatorId !== allyId);
  });
  if (defendingAlly) return 'defensive_ally';

  const defendingGuaranteed = getGuaranteesBy(state, attackerId).some((protectedId) => {
    const eRel = getRelation(state, protectedId, targetId);
    return Boolean(eRel?.atWar && eRel.warInitiatorId !== protectedId);
  });
  if (defendingGuaranteed) return 'guarantee_defense';

  if (state.coalition && state.coalition.targetId === targetId && state.coalition.memberIds.includes(attackerId)) {
    return 'coalition';
  }

  const holdsCore = Object.values(state.cities).some(
    (c) => c.nationId === targetId && c.coreNationId === attackerId
  );
  if (holdsCore) return 'core_recovery';

  // Antlaşma ihlali (ittifak feshi / ihanet sonrası 10 tur geçerli)
  if (rel) {
    const targetBreachedUntil = rel.nationA === targetId ? (rel.breachByAUntil ?? 0) : (rel.breachByBUntil ?? 0);
    if (targetBreachedUntil >= state.turn) return 'treaty_breach';

    const targetTradeDisputeUntil =
      rel.nationA === targetId ? (rel.tradeDisputeByAUntil ?? 0) : (rel.tradeDisputeByBUntil ?? 0);
    if (targetTradeDisputeUntil >= state.turn) return 'trade_dispute';
  }

  // Nüfuz Alanı Mücadelesi — OTOMATİK DEĞİL! Yalnızca ortak nüfuz alanında somut genişleme/himaye/tehdit varsa:
  const sharedSpheres = getSharedSpheres(attackerId, targetId);
  if (sharedSpheres.length > 0) {
    const targetExpandedIntoThird = Object.values(state.cities).some(
      (c) =>
        c.nationId === targetId &&
        c.coreNationId !== targetId &&
        c.coreNationId !== attackerId &&
        getSharedSpheres(attackerId, c.coreNationId).length > 0
    );
    const targetVassalizedInSphere = state.turnOrder.some(
      (vId) =>
        isVassalOf(state, vId, targetId) &&
        getSharedSpheres(attackerId, vId).length > 0 &&
        getThreatToward(state, attackerId, targetId) >= 18
    );
    const highThreatInSphere = getThreatToward(state, attackerId, targetId) >= 28;
    if (targetExpandedIntoThird || targetVassalizedInSphere || highThreatInSphere) {
      return 'sphere_clash';
    }
  }

  return 'unprovoked';
}

export function getEnvoyCooldown(state: GameState, fromId: string, toId: string): number {
  const rel = getRelation(state, fromId, toId);
  if (!rel || rel.lastEnvoyTurn === undefined) return 0;
  return Math.max(0, 2 - (state.turn - rel.lastEnvoyTurn));
}

export function getSubsidyCooldown(state: GameState, fromId: string, toId: string): number {
  const rel = getRelation(state, fromId, toId);
  if (!rel || rel.lastSubsidyTurn === undefined) return 0;
  return Math.max(0, 2 - (state.turn - rel.lastSubsidyTurn));
}

export function getWarScoreFor(state: GameState, nationId: string, opponentId: string): number {
  const rel = getRelation(state, nationId, opponentId);
  if (!rel || !rel.atWar) return 0;
  const raw = rel.nationA === nationId ? rel.warScore : -rel.warScore;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function addWarScore(
  state: GameState,
  winnerId: string,
  loserId: string,
  amount: number,
  source: 'battle' | 'city' = 'city'
): void {
  const rel = getRelation(state, winnerId, loserId);
  if (!rel || !rel.atWar) return;
  const sign = rel.nationA === winnerId ? 1 : -1;
  const curWinnerScore = rel.warScore * sign;
  let nextWinnerScore = curWinnerScore + amount;
  // V14: Hiç düşman şehri işgal edilmeden yalnızca muharebelerle net savaş skoru farkı en fazla 40'a çıkabilir!
  if (source === 'battle' && amount > 0) {
    const occupiesEnemyCity = Object.values(state.cities).some((c) => {
      const legal = c.legalOwnerId ?? c.coreNationId;
      return legal === loserId && (c.nationId === winnerId || state.nations[c.nationId]?.overlordId === winnerId);
    });
    if (!occupiesEnemyCity && nextWinnerScore > 40) {
      nextWinnerScore = Math.max(curWinnerScore, 40);
    }
  }
  rel.warScore = Math.max(-100, Math.min(100, nextWinnerScore * sign));
}

/**
 * V14 Himaye (Vasallık) Çift Şartı:
 * - En fazla 3 aktif vasal sınırı,
 * - Hedefin kendi topraklarından fiilî şehir işgali (≥1; 6+ şehirli büyük güçte ≥2 veya başkent),
 * - Hedefin kara ordusunun gerçekten kırılmış olması (kazananın %60'ından azı veya şehir başına ≤0.8 birlik).
 */
export function canVassalizeTarget(
  state: GameState,
  proposerId: string,
  targetId: string
): { ok: boolean; reason: string } {
  const currentVassals = state.turnOrder.filter(
    (vId) => vId !== proposerId && state.nations[vId]?.overlordId === proposerId
  ).length;
  if (currentVassals >= 3) {
    return { ok: false, reason: 'En fazla 3 aktif vasal devlet tutulabilir' };
  }
  const targetLegalCities = Object.values(state.cities).filter(
    (c) => (c.legalOwnerId ?? c.coreNationId) === targetId
  );
  const occupiedByWinner = targetLegalCities.filter(
    (c) => c.nationId === proposerId || state.nations[c.nationId]?.overlordId === proposerId
  );
  const capitalOccupied = occupiedByWinner.some((c) => c.isCapital);
  const reqOccupied = targetLegalCities.length >= 6 ? 2 : 1;
  if (occupiedByWinner.length < reqOccupied && !capitalOccupied) {
    return {
      ok: false,
      reason: `Himaye için ${targetLegalCities.length >= 6 ? 'en az 2 şehir veya başkent' : 'en az 1 şehir'} fiilen işgal edilmeli`,
    };
  }
  const countCombatLand = (nid: string) =>
    Object.values(state.units).filter((u) => {
      if (u.nationId !== nid || u.isHomelandMilitia || u.routedTurns > 0) return false;
      const cls = UNIT_TYPES[u.typeId]?.unitClass;
      return Boolean(cls && cls !== 'naval' && cls !== 'depot');
    }).length;
  const winnerLand = countCombatLand(proposerId);
  const targetLand = countCombatLand(targetId);
  const armyBroken =
    targetLand <= Math.max(3, Math.floor(winnerLand * 0.6)) ||
    targetLand <= Math.max(3, Math.floor(targetLegalCities.length * 0.8));
  if (!armyBroken) {
    return {
      ok: false,
      reason: `Hedefin ordusu henüz mağlup değil (${targetLand} birlik ayakta)`,
    };
  }
  return { ok: true, reason: 'Himaye şartları sağlandı' };
}

/** 4 Kademeli Hiyerarşik Barış Masası Talepleri */
export function getAvailablePeaceDemands(
  state: GameState,
  proposerId: string,
  targetId: string
): PeaceDemand[] {
  const demands: PeaceDemand[] = [
    {
      id: 'loot',
      tier: 1,
      label: `Tek Seferlik Savaş Ganimeti (+${ECONOMY_V4.peaceLootGold} Altın)`,
      cost: 15,
      kind: 'loot',
    },
    {
      id: 'reparations',
      tier: 2,
      label: `Savaş Tazminatı (10 tur, max ${ECONOMY_V4.reparationsMaxPerTurn} altın/tur)`,
      cost: 22,
      kind: 'reparations',
    },
  ];

  for (const city of Object.values(state.cities)) {
    const legal = city.legalOwnerId ?? city.coreNationId;
    const border = city.nationId === targetId && legal === targetId && bordersProvince(state, city.id, proposerId);
    // İşgal edilmemiş bir başkent asla "sınır talebi" ile masada alınamaz!
    if (border && city.isCapital) continue;
    if (border || (city.nationId === proposerId && legal === targetId)) {
      // Askerî olarak zaten işgal edilmiş şehirler barış masasında belirgin biçimde daha az kredi ister.
      // İşgal edilmemiş sınır talepleri ise çok daha pahalıdır (masada kolayca 4 şehir koparılamasın).
      const coreCost = border
        ? (city.isPort ? 78 : 68)
        : (city.isCapital ? 55 : city.isPort ? 38 : 29);
      demands.push({
        id: `annex_${city.id}`,
        tier: 3,
        label: `${border ? 'Sınır bölgesi (+Yüksek bedel)' : 'İşgal altı ilhak'} · ${city.name} ve bölgesi${city.isPort ? ' (Liman)' : ''}${city.coreNationId === targetId ? ' [Anavatan]' : ''}`,
        cost: coreCost,
        kind: 'annex_city',
        cityId: city.id,
      });
    }
  }

  const targetCities = Object.values(state.cities).filter((c) => c.nationId === targetId).length;
  const targetHasActiveOverlord = Boolean(
    state.nations[targetId]?.overlordId &&
      state.nations[state.nations[targetId].overlordId!] &&
      state.nations[targetId].overlordId !== proposerId
  );
  if (
    !isHuman(state, targetId) &&
    targetCities <= 9 &&
    !isVassalOf(state, targetId, proposerId) &&
    !targetHasActiveOverlord
  ) {
    demands.push({
      id: 'vassalize',
      tier: 4,
      label: `Himaye / Uydu Devlet Yap (%25 haraç + geçiş + 10 tur kilit)`,
      cost: 65,
      kind: 'vassalize',
    });
  }

  // Kaybeden hamî devletin aktif vasallarını barış masasında himayeden çıkarma maddesi
  for (const vId of state.turnOrder) {
    if (vId === proposerId || vId === targetId) continue;
    if (state.nations[vId]?.overlordId !== targetId) continue;
    if (!Object.values(state.cities).some((c) => c.nationId === vId)) continue;
    demands.push({
      id: `liberate_vassal_${vId}`,
      tier: 3,
      label: `Himayeden Çıkar · ${NATIONS[vId]?.name ?? vId} (Bağımsızlık)`,
      cost: 45,
      kind: 'liberate_vassal',
      vassalId: vId,
    });
  }

  demands.push({
    id: 'regime_pressure',
    tier: 4,
    label: `Ağır Barış / Ordu Sınırlaması (12 tur ateşkes + ${ECONOMY_V4.peaceHeavyLootGold} Altın)`,
    cost: 70,
    kind: 'regime_pressure',
  });

  return demands;
}

export interface PeaceAcceptanceEvaluation {
  accepted: boolean;
  score: number;
  reason: string;
  factors: DiplomaticFactor[];
}

export interface PeaceCounterOffer {
  demandIds: string[];
  totalCost: number;
  score: number;
  explanation: string;
}

/** Bir şehrin hedef devlet gözündeki stratejik değeri (Barış direnci ve Karşı Teklif önceliği için) */
export function getCityStrategicValue(
  state: GameState,
  cityId: string,
  targetId: string
): { value: number; tags: string[] } {
  const city = state.cities[cityId];
  if (!city) return { value: 0, tags: [] };
  let value = 0;
  const tags: string[] = [];
  if (city.isCapital) {
    value += 32;
    tags.push('Başkent');
  }
  if (city.coreNationId === targetId) {
    value += 14;
    tags.push('Çekirdek');
  }
  if (city.isPort) {
    const remainingTargetPorts = Object.values(state.cities).filter(
      (c) => c.nationId === targetId && c.isPort && c.id !== cityId
    ).length;
    value += remainingTargetPorts === 0 ? 20 : 8;
    tags.push(remainingTargetPorts === 0 ? 'Son Liman' : 'Stratejik Liman');
  }
  if (city.level >= 3 || city.buildings.length >= 2) {
    value += 8;
    tags.push('Ekonomi Merkezi');
  }
  return { value, tags };
}

/** İşgal edilmemiş bir sınır şehrini masada zorla alma şartı: kazanan >= 2,5× güçlü VE kaybedenin ayakta kara ordusu <= 2 */
export function canForceUnoccupiedBorderCity(state: GameState, proposerId: string, targetId: string): boolean {
  const propPow = getNationPower(state, proposerId);
  const targetPow = getNationPower(state, targetId);
  const targetLandUnits = Object.values(state.units).filter((u) => {
    if (u.nationId !== targetId || u.routedTurns > 0) return false;
    const def = UNIT_TYPES[u.typeId];
    return Boolean(def && def.unitClass !== 'naval' && def.unitClass !== 'depot' && def.attack > 0);
  }).length;
  return targetLandUnits <= 2 && propPow >= Math.max(1, targetPow) * 2.5;
}

/**
 * V3 Yapay Zekâ Barış Kabul Sistemi (Keskin eşiksiz kademeli eğri + Şehir Stratejik Direnci):
 * Barış Kredisi (warScore) talep bütçesini belirler; bu fonksiyon ise hedef devletin
 * ordusu, başkenti, kademeli ekonomik baskısı, müttefikleri ve şehir stratejik değerine göre karar verir!
 */
export function evaluatePeaceAcceptance(
  state: GameState,
  proposerId: string,
  targetId: string,
  selectedDemandIds: string[]
): PeaceAcceptanceEvaluation {
  const rel = getRelation(state, proposerId, targetId);
  if (!rel || !rel.atWar) {
    return { accepted: false, score: -100, reason: 'Aktif savaş yok', factors: [] };
  }

  const blocked = getPeaceBlockedByOverlord(state, proposerId, targetId);
  if (blocked) {
    const ovName = NATIONS[blocked.overlordId]?.name ?? blocked.overlordId;
    const vasName = NATIONS[blocked.vassalId]?.name ?? blocked.vassalId;
    return {
      accepted: false,
      score: -100,
      reason: `${vasName} vasal olduğu için ayrı barış yapamaz — önce hamisi ${ovName} ile anlaşılmalı`,
      factors: [{ label: `Hami Kararı Gerekli (${ovName})`, value: -100 }],
    };
  }

  const warScore = getWarScoreFor(state, proposerId, targetId);
  const allDemands = getAvailablePeaceDemands(state, proposerId, targetId);
  const chosen = allDemands.filter((d) => selectedDemandIds.includes(d.id));
  const totalCost = chosen.reduce((acc, d) => acc + d.cost, 0);

  // İşgal edilmemiş sınır şehri talebi: Ordusu ayakta olan (>2 kara birliği) veya 2,5× ezilmemiş devlet masada şehir vermez!
  const unoccupiedCityDemand = chosen.find(
    (d) => d.kind === 'annex_city' && d.cityId && state.cities[d.cityId]?.nationId === targetId
  );
  if (unoccupiedCityDemand && !canForceUnoccupiedBorderCity(state, proposerId, targetId)) {
    const cName = state.cities[unoccupiedCityDemand.cityId!]?.name ?? 'Şehir';
    return {
      accepted: false,
      score: -100,
      reason: `${cName} işgal edilmedi; ordusu ayakta olan ve 2,5× ezilmemiş devlet şehrini masada vermez`,
      factors: [{ label: `${cName} İşgal Edilmedi (Ordu Ayakta / Güç Yetersiz)`, value: -100 }],
    };
  }

  // V14: Himaye (vassalize) talebi için hem fiilî işgal hem de düşman ordusunun kırılması şarttır!
  if (chosen.some((d) => d.kind === 'vassalize')) {
    const vasCheck = canVassalizeTarget(state, proposerId, targetId);
    if (!vasCheck.ok) {
      return {
        accepted: false,
        score: -100,
        reason: vasCheck.reason,
        factors: [{ label: vasCheck.reason, value: -100 }],
      };
    }
  }

  if (totalCost > warScore) {
    return {
      accepted: false,
      score: warScore - totalCost,
      reason: `Barış Kredisi yetersiz (${totalCost} / ${warScore})`,
      factors: [{ label: 'Kredi Bütçesi Aşıldı', value: warScore - totalCost }],
    };
  }

  if (betweenHumans(state, proposerId, targetId)) {
    return { accepted: true, score: 0, reason: HUMAN_DECIDES, factors: [] };
  }

  const target = state.nations[targetId];
  const doc = NATIONS[targetId]?.doctrine;
  const factors: DiplomaticFactor[] = [];

  // 1) Savaş Skoru Baskısı
  if (warScore > 0) {
    factors.push({ label: `Savaş Skoru Baskısı (${warScore})`, value: Math.round(warScore * 0.65) });
  }

  // 2) Başkent İşgal Altında mı?
  const capitalOccupied = Object.values(state.cities).some(
    (c) => c.coreNationId === targetId && c.isCapital && c.nationId !== targetId
  );
  if (capitalOccupied) {
    factors.push({ label: 'Başkent İşgal Altında', value: 30 });
  }

  // 3) Ordu Durumu (Ağır Kayıp vs. Hâlâ Güçlü)
  const targetUnits = Object.values(state.units).filter((u) => u.nationId === targetId);
  const avgHp =
    targetUnits.length > 0
      ? targetUnits.reduce((acc, u) => acc + u.hp / Math.max(1, u.maxHp), 0) / targetUnits.length
      : 0;
  const targetPow = getNationPower(state, targetId);
  const propPow = getNationPower(state, proposerId);

  if (warScore > 0 && (targetUnits.length <= 2 || avgHp < 0.55)) {
    factors.push({ label: 'Ordu Ağır Kayıp Verdi', value: 25 });
  } else if (targetPow >= propPow * 0.9 && targetUnits.length >= 4 && !capitalOccupied) {
    factors.push({ label: 'Ordu Hâlâ Güçlü', value: -25 });
  }

  // 4) Kademeli Savaş Desteği & Pürüzsüz Ekonomik Baskı (59g/60g uçurumu yok!)
  if (target.warSupport < 60) {
    const wsPressure = Math.min(28, Math.round((60 - target.warSupport) * 0.55));
    if (wsPressure > 0) {
      factors.push({ label: `Düşük savaş desteği (${target.warSupport})`, value: wsPressure });
    }
  } else if (target.warSupport >= 72 && totalCost > 0) {
    const wsWill = -Math.min(14, Math.round((target.warSupport - 70) * 0.45));
    if (wsWill < 0) {
      factors.push({ label: `Yüksek Savaş İradesi (${target.warSupport})`, value: wsWill });
    }
  }

  const goldPressure = target.gold >= 150 ? 0 : Math.round(((150 - Math.max(0, target.gold)) / 150) * 16);
  const mpPressure = target.manpower >= 180 ? 0 : Math.round(((180 - Math.max(0, target.manpower)) / 180) * 10);
  const deficitPressure =
    target.lastSummary.netGold < 0 ? Math.min(8, Math.round(-target.lastSummary.netGold / 15)) : 0;
  const ecoPressure = target.masked ? 0 : Math.min(22, goldPressure + mpPressure + deficitPressure); // Hazinesi gizliyse tahmine girmez
  if (ecoPressure >= 3) {
    factors.push({ label: `Ekonomik Baskı (${Math.round(target.gold)} altın)`, value: ecoPressure });
  }

  // 5) Çok Cepheli Savaş & Güçlü Müttefik Yardımı
  const targetActiveWars = state.turnOrder.filter((o) => o !== targetId && areAtWar(state, targetId, o)).length;
  if (targetActiveWars >= 2) {
    factors.push({ label: `Çok Cepheli Savaş (${targetActiveWars})`, value: 15 });
  }
  const hasStrongActiveAlly = state.turnOrder.some((aId) => {
    if (aId === targetId || aId === proposerId) return false;
    const aRel = getRelation(state, targetId, aId);
    return Boolean(aRel?.allied && areAtWar(state, aId, proposerId) && getNationPower(state, aId) >= propPow * 0.5);
  });
  if (hasStrongActiveAlly && !capitalOccupied) {
    factors.push({ label: 'Güçlü Müttefik Cephede', value: -18 });
  }

  // 6) Uzayan Savaş & Doktrin Barış Direnci
  if (warScore > 0 && rel.warTurns >= 6) {
    factors.push({ label: `Uzayan Savaş (${rel.warTurns} tur)`, value: Math.min(20, (rel.warTurns - 4) * 3) });
  }
  const reluctancePen = -Math.round(((doc?.peaceReluctance ?? 0.55) - 0.45) * 28);
  if (reluctancePen !== 0 && totalCost > 0) {
    factors.push({ label: `Doktrin Direnci (${doc?.name ?? ''})`, value: reluctancePen });
  }

  // 7) Talep Ağırlığı + Şehir Stratejik Değer Direnci (Başkent / Çekirdek / Son Liman / Ekonomi)
  if (totalCost > 0) {
    factors.push({ label: `Talep Ağırlığı (${totalCost} Kr)`, value: -Math.round(totalCost * 0.6) });
    for (const d of chosen) {
      if (d.kind === 'annex_city' && d.cityId) {
        const strat = getCityStrategicValue(state, d.cityId, targetId);
        const pen = -Math.round(strat.value * 0.65);
        if (pen < 0) {
          const cName = state.cities[d.cityId]?.name ?? d.cityId;
          factors.push({
            label: `${cName} Stratejik Direnci (${strat.tags.slice(0, 2).join('/')})`,
            value: pen,
          });
        }
      }
      if (d.kind === 'vassalize') {
        factors.push({ label: 'Bağımsızlık / Himaye Direnci', value: -35 });
      }
    }
  } else {
    const targetWarScore = getWarScoreFor(state, targetId, proposerId);
    if (targetWarScore >= 25) {
      factors.push({ label: 'Rakip Üstün (Beyaz Barış İstemez)', value: -28 });
    } else {
      factors.push({ label: 'Beyaz Barış Esnekliği', value: 14 });
    }
  }

  const total = factors.reduce((acc, f) => acc + f.value, 0);
  const accepted = total >= 0;
  const top = [...factors]
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .slice(0, 3)
    .map((f) => `${f.label} (${f.value >= 0 ? '+' : ''}${f.value})`);

  return {
    accepted,
    score: total,
    reason: top.join(' • '),
    factors,
  };
}

/**
 * V3 Barış Masası AI Karşı Teklifi (Counter-Offer):
 * Oyuncunun seçtiği şartlar reddedildiğinde AI, şehir stratejik değerini gözeterek kabul edebileceği
 * en kapsamlı alternatif paketi hesaplar ve gerekçesiyle sunar!
 */
export function generatePeaceCounterOffer(
  state: GameState,
  proposerId: string,
  targetId: string,
  rejectedDemandIds: string[]
): PeaceCounterOffer | null {
  const rel = getRelation(state, proposerId, targetId);
  if (!rel || !rel.atWar) return null;

  const warScore = getWarScoreFor(state, proposerId, targetId);
  const allDemands = getAvailablePeaceDemands(state, proposerId, targetId);

  // Önce en az dirençli / ekonomik tavizleri ve çevre şehirleri sırala
  const scored = allDemands.map((d) => {
    let resist = d.cost;
    if (d.kind === 'loot') resist = 10;
    else if (d.kind === 'reparations') resist = 18;
    else if (d.kind === 'annex_city' && d.cityId) {
      resist = 28 + getCityStrategicValue(state, d.cityId, targetId).value * 2;
    } else if (d.kind === 'regime_pressure') resist = 120;
    else if (d.kind === 'vassalize') resist = 150;
    return { demand: d, resist };
  });
  scored.sort((a, b) => a.resist - b.resist);

  const picked: PeaceDemand[] = [];
  let spent = 0;
  for (const item of scored) {
    if (spent + item.demand.cost > warScore) continue;
    const trialIds = [...picked.map((p) => p.id), item.demand.id];
    const ev = evaluatePeaceAcceptance(state, proposerId, targetId, trialIds);
    if (ev.accepted) {
      picked.push(item.demand);
      spent += item.demand.cost;
    }
  }

  const finalIds = picked.map((p) => p.id);
  const finalEval = evaluatePeaceAcceptance(state, proposerId, targetId, finalIds);
  if (!finalEval.accepted) return null;

  // Reddedilen en stratejik şehri / talebi bulup gerekçe oluştur
  const rejectedChosen = allDemands.filter((d) => rejectedDemandIds.includes(d.id) && !finalIds.includes(d.id));
  const keyRejectedCity = rejectedChosen.find((d) => d.kind === 'annex_city' && d.cityId);
  const targetName = NATIONS[targetId]?.name ?? targetId;

  let refusedText = 'Bu ağır şartları mevcut cephe durumunda kabul etmiyoruz.';
  if (keyRejectedCity?.cityId) {
    const city = state.cities[keyRejectedCity.cityId];
    const strat = getCityStrategicValue(state, keyRejectedCity.cityId, targetId);
    const tagStr = strat.tags.length > 0 ? ` (${strat.tags.slice(0, 2).join(', ')})` : '';
    refusedText = `${city?.name ?? 'Bu şehir'}${tagStr} bizim için hayati önemde — devrini reddediyoruz.`;
  } else if (rejectedChosen.some((d) => d.kind === 'vassalize')) {
    refusedText = `${targetName} bağımsızlığından vazgeçmez; himaye talebini kesinlikle reddediyoruz.`;
  }

  const offerText =
    picked.length > 0
      ? `Bunun yerine şu paketi öneriyoruz: ${picked.map((p) => p.label).join(' + ')}.`
      : `Bunun yerine yalnızca Beyaz Barış (sınırların savaş öncesine dönmesi) öneriyoruz.`;

  return {
    demandIds: finalIds,
    totalCost: spent,
    score: finalEval.score,
    explanation: `${refusedText} ${offerText}`,
  };
}

export interface CoalitionConferencePreview {
  canConvene: boolean;
  reason: string;
  targetId: string;
  leaderId: string;
  combinedWarScore: number;
  memberShares: Array<{
    nationId: string;
    contribution: number;
    sharePct: number;
    occupiedCityNames: string[];
  }>;
}

/** Ortak Koalisyon Barış Konferansı önizlemesi */
export function previewCoalitionPeaceConference(state: GameState): CoalitionConferencePreview | null {
  const coal = state.coalition;
  if (!coal) return null;
  const targetId = coal.targetId;
  const activeFighters = coal.memberIds.filter((mid) => areAtWar(state, mid, targetId));
  if (activeFighters.length === 0) return null;

  const contribMap = coal.warContribution ?? {};
  const totalContrib = Math.max(
    1,
    activeFighters.reduce((acc, mid) => acc + Math.max(1, contribMap[mid] ?? 10), 0)
  );
  let combinedWarScore = 0;
  for (const mid of activeFighters) {
    combinedWarScore += getWarScoreFor(state, mid, targetId);
  }
  combinedWarScore = Math.min(100, combinedWarScore);

  const targetCapitalFallen = Object.values(state.cities).some(
    (c) => c.coreNationId === targetId && c.isCapital && activeFighters.includes(c.nationId)
  );
  const targetCollapsed = (state.nations[targetId]?.warSupport ?? 100) < 30;
  const maxWarTurns = Math.max(
    0,
    ...activeFighters.map((mid) => getRelation(state, mid, targetId)?.warTurns ?? 0)
  );

  const memberShares = activeFighters
    .map((mid) => {
      const c = Math.max(1, contribMap[mid] ?? 10);
      const occ = Object.values(state.cities)
        .filter((city) => city.nationId === mid && city.coreNationId === targetId)
        .map((city) => city.name);
      return {
        nationId: mid,
        contribution: c,
        sharePct: Math.round((c / totalContrib) * 100),
        occupiedCityNames: occ,
      };
    })
    .sort((a, b) => b.contribution - a.contribution);

  const canConvene =
    activeFighters.length >= 2 &&
    (combinedWarScore >= 60 || targetCapitalFallen || (targetCollapsed && maxWarTurns >= 6));

  return {
    canConvene,
    reason: canConvene
      ? `Koalisyon kesin üstünlükte (Birleşik Skor ${combinedWarScore}) — Ortak Barış Konferansı toplanabilir!`
      : `Konferans için birleşik koalisyon skoru ≥60 (${combinedWarScore}) veya hedef başkentin düşmesi gerekir.`,
    targetId,
    leaderId: coal.leaderId,
    combinedWarScore,
    memberShares,
  };
}

/**
 * V3 Ortak Koalisyon Barış Konferansı (Viyana Kongresi mekaniği):
 * - Tüm koalisyon üyelerinin hedefle savaşını TEK bir ortak antlaşmayla bitirir (ayrı barış cezası yok!).
 * - İşgal edilen şehirleri ve tazminatı savaş katkısı payına göre dağıtır.
 * - >=%20 katkı verip hiç ödül alamayan üyenin lidere güveni -10 düşer (savaş sonrası diplomatik gerilim!).
 */
export function executeCoalitionPeaceConference(
  state: GameState,
  convenorId: string
): { ok: boolean; log?: string } {
  const prev = previewCoalitionPeaceConference(state);
  if (!prev || !prev.canConvene || !state.coalition) return { ok: false };
  if (convenorId !== state.coalition.leaderId) return { ok: false };

  const targetId = prev.targetId;
  const target = state.nations[targetId];
  const rewardedMembers = new Set<string>();
  const awardedLabels: string[] = [];

  // 1) İşgal edilen şehirleri katkı sırasına göre (başkent hariç, en fazla 3 şehir) üyeler arasında paylaştır
  let annexLeft = prev.combinedWarScore >= 80 ? 3 : 2;
  const keptCityIds = new Set<string>();
  for (const ms of prev.memberShares) {
    if (annexLeft <= 0) break;
    const myOccupied = Object.values(state.cities)
      .filter((c) => c.nationId === ms.nationId && (c.legalOwnerId ?? c.coreNationId) === targetId && !c.isCapital)
      .sort((a, b) => b.level - a.level);
    if (myOccupied.length > 0) {
      const prize = myOccupied[0];
      keptCityIds.add(prize.id);
      prize.legalOwnerId = ms.nationId;
      prize.occupationTurns = 0;
      annexLeft--;
      rewardedMembers.add(ms.nationId);
      const winnerNation = state.nations[ms.nationId];
      if (winnerNation) winnerNation.recentExpansionScore = (winnerNation.recentExpansionScore ?? 0) + 1.5;
      awardedLabels.push(`${NATIONS[ms.nationId].name}: ${prize.name}`);
    }
  }

  // 2) Kalan işgal şehirlerini iade et, koalisyon üyelerinin kaybettiği şehirleri geri ver
  for (const city of Object.values(state.cities)) {
    const legal = city.legalOwnerId ?? city.coreNationId;
    if (legal === targetId && prev.memberShares.some((m) => m.nationId === city.nationId)) {
      if (!keptCityIds.has(city.id)) {
        transferCityWithRegion(state, city.id, targetId);
      }
    } else if (city.nationId === targetId && prev.memberShares.some((m) => m.nationId === legal)) {
      transferCityWithRegion(state, city.id, legal);
    }
  }

  // 3) Hazine tazminatını en büyük katkıyı yapan üyelere paylaştır
  const totalLoot = Math.min(target.gold, 220);
  if (totalLoot > 0) {
    target.gold -= totalLoot;
    for (const ms of prev.memberShares) {
      const cut = Math.round((totalLoot * ms.sharePct) / 100);
      if (cut > 0) {
        state.nations[ms.nationId].gold += cut;
        if (cut >= 40) rewardedMembers.add(ms.nationId);
      }
    }
    awardedLabels.push(`${totalLoot} altın Koalisyon Tazminatı`);
  }

  // 4) Ödül alamayan büyük katkı sahiplerinde lider kırgınlığı (-10 Güven)
  for (const ms of prev.memberShares) {
    if (ms.nationId !== prev.leaderId && ms.sharePct >= 20 && !rewardedMembers.has(ms.nationId)) {
      const lRel = getRelation(state, prev.leaderId, ms.nationId);
      if (lRel) adjustTrust(lRel, -10);
    }
  }

  // 5) Tüm koalisyon üyeleriyle hedef arasındaki savaşı tek seferde temizce kapat (ayrı barış cezası yok!)
  for (const ms of prev.memberShares) {
    const rel = getRelation(state, ms.nationId, targetId);
    if (!rel) continue;
    rel.atWar = false;
    rel.warTurns = 0;
    rel.warScore = 0;
    rel.warInitiatorId = null;
    rel.casusBelli = null;
    rel.warJoinKind = null;
    rel.truceTurns = 10;
    rel.warScar = Math.max(rel.warScar ?? 0, keptCityIds.size > 0 ? 36 : 20);
    rel.lastActionTurn = state.turn;
    const mn = state.nations[ms.nationId];
    if (mn) {
      mn.warSupport = Math.min(100, Math.max(mn.warSupport, 74));
      cleanupExpiredHomelandMilitias(state, ms.nationId, false);
    }
  }

  // Hedefin bölgesel tehdidi ciddi biçimde düşer (koalisyon amacına ulaştı!)
  for (const obsId of state.turnOrder) {
    if (obsId === targetId) continue;
    addThreatToward(state, obsId, targetId, -30);
  }
  target.warSupport = Math.max(55, target.warSupport);
  cleanupExpiredHomelandMilitias(state, targetId, false);
  target.revanchismPotential = Math.min(100, target.revanchismPotential + 30);

  state.coalition = null;
  const summary = awardedLabels.length > 0 ? awardedLabels.join(', ') : 'Statüko ve 10 tur Avrupa Barışı';
  return {
    ok: true,
    log: `🏛 KOALİSYON BARIŞ KONFERANSI! ${NATIONS[prev.leaderId].name} önderliğindeki koalisyon ${NATIONS[targetId].name} ile ortak barış imzaladı (10 tur ateşkes). Kararlar: ${summary}`,
  };
}

export function signPeaceTreaty(
  state: GameState,
  proposerId: string,
  targetId: string,
  selectedDemandIds: string[],
  bypassAcceptance = false
): { ok: boolean; log?: string } {
  const rel = getRelation(state, proposerId, targetId);
  if (!rel || !rel.atWar) return { ok: false };

  const blocked = getPeaceBlockedByOverlord(state, proposerId, targetId);
  if (blocked) {
    const ovName = NATIONS[blocked.overlordId]?.name ?? blocked.overlordId;
    return {
      ok: false,
      log: `Vasal devlet hamisi (${ovName}) hâlâ savaştayken ayrı barış yapamaz — önce hamisiyle anlaşılmalı.`,
    };
  }

  const availableCredit = getWarScoreFor(state, proposerId, targetId);
  const allDemands = getAvailablePeaceDemands(state, proposerId, targetId);
  const chosen = allDemands.filter((d) => selectedDemandIds.includes(d.id));
  const totalCost = chosen.reduce((acc, d) => acc + d.cost, 0);

  if (chosen.length !== selectedDemandIds.length || totalCost > availableCredit) return { ok: false };

  // Oyuncu → AI barış tekliflerinde AI Barış Kabul Sistemi devrede!
  if (!bypassAcceptance && state.nations[targetId]?.isAI && proposerId === state.playerNationId) {
    const acc = evaluatePeaceAcceptance(state, proposerId, targetId, selectedDemandIds);
    if (!acc.accepted) return { ok: false };
  }

  const proposer = state.nations[proposerId];
  const target = state.nations[targetId];
  const annexedCityIds = new Set<string>();
  const liberatedVassalIds = new Set<string>();
  let revanchismGain = 0;
  let threatGain = 0;
  let vassalized = false;
  let maxWarScar = 12; // Beyaz barış: 12

  for (const d of chosen) {
    if (d.kind === 'loot') {
      const transfer = Math.min(target.gold, ECONOMY_V4.peaceLootGold);
      target.gold -= transfer;
      proposer.gold += transfer;
      maxWarScar = Math.max(maxWarScar, 18);
    } else if (d.kind === 'reparations') {
      target.reparationsPayingTurns = 10;
      target.reparationsTargetId = proposerId;
      revanchismGain += 20;
      threatGain += 8;
      maxWarScar = Math.max(maxWarScar, 24);
    } else if (d.kind === 'annex_city' && d.cityId) {
      annexedCityIds.add(d.cityId);
      const city = state.cities[d.cityId];
      if (city) {
        transferCityWithRegion(state, city.id, proposerId, true);
        city.legalOwnerId = proposerId;
        proposer.recentExpansionScore = (proposer.recentExpansionScore ?? 0) + (city.isCapital ? 3 : 1.5);
        revanchismGain += 35;
        threatGain += city.isCapital ? 30 : 18;
        maxWarScar = Math.max(maxWarScar, city.isCapital ? 48 : 36);
      }
    } else if (d.kind === 'vassalize') {
      target.overlordId = proposerId;
      target.vassalizedTurn = state.turn;
      target.vassalMissedTributeTurns = 0;
      target.vassalBreachAgainst = null;
      vassalized = true;
      proposer.recentExpansionScore = (proposer.recentExpansionScore ?? 0) + 2;
      revanchismGain += 25;
      threatGain += 24;
      maxWarScar = Math.max(maxWarScar, 22);
    } else if (d.kind === 'liberate_vassal' && d.vassalId && state.nations[d.vassalId]) {
      const vNation = state.nations[d.vassalId];
      if (vNation.overlordId === targetId) {
        liberatedVassalIds.add(d.vassalId);
        vNation.overlordId = null;
        vNation.vassalMissedTributeTurns = 0;
        const vOvRel = getRelation(state, d.vassalId, targetId);
        if (vOvRel) {
          vOvRel.allied = false;
          vOvRel.militaryAccess = false;
        }
        revanchismGain += 18;
        threatGain += 8;
        maxWarScar = Math.max(maxWarScar, 28);
      }
    } else if (d.kind === 'regime_pressure') {
      const transfer = Math.min(target.gold, ECONOMY_V4.peaceHeavyLootGold);
      target.gold -= transfer;
      proposer.gold += transfer;
      revanchismGain += 35;
      threatGain += 22;
      maxWarScar = Math.max(maxWarScar, 55);
    }
  }

  for (const city of Object.values(state.cities)) {
    const legal = city.legalOwnerId ?? city.coreNationId;
    if (city.nationId === proposerId && legal === targetId && !annexedCityIds.has(city.id)) {
      transferCityWithRegion(state, city.id, targetId, true);
    } else if (city.nationId === targetId && legal === proposerId) {
      transferCityWithRegion(state, city.id, proposerId, true);
    }
  }

  // Koalisyon Ayrı Barış Bedeli (Tilsit etkisi): Koalisyon üyesi diğer üyeler hâlâ savaşırken ayrı barış yaparsa!
  let separatePeaceNote = '';
  if (state.coalition && state.coalition.targetId === targetId && state.coalition.memberIds.includes(proposerId)) {
    const othersStillFighting = state.coalition.memberIds.filter(
      (m) => m !== proposerId && areAtWar(state, m, targetId)
    );
    if (othersStillFighting.length > 0) {
      adjustReputation(state, proposerId, -10);
      for (const m of othersStillFighting) {
        const mRel = getRelation(state, proposerId, m);
        if (mRel) adjustTrust(mRel, -12);
      }
      separatePeaceNote = ' [Koalisyondan Ayrı Barış: -10 İtibar]';
    }
  }

  rel.atWar = false;
  rel.warTurns = 0;
  rel.warScore = 0;
  rel.warInitiatorId = null;
  rel.casusBelli = null;
  rel.warJoinKind = null;
  rel.truceTurns = Math.min(12, 6 + Math.floor(totalCost / 15));
  rel.lastActionTurn = state.turn;
  rel.warScar = maxWarScar;
  rel.score = Math.min(100, rel.score + (totalCost === 0 ? 8 : 0));
  if (vassalized) {
    rel.allied = true;
    enforceTradeEmbargoes(state);
    rel.militaryAccess = true;
  }
  if (threatGain > 0) {
    addRegionalThreat(state, proposerId, threatGain, targetId);
  }

  proposer.warSupport = Math.min(100, Math.max(proposer.warSupport, 70));
  target.warSupport = Math.min(100, Math.max(target.warSupport, 62));
  cleanupExpiredHomelandMilitias(state, proposerId, false);
  cleanupExpiredHomelandMilitias(state, targetId, false);
  if (revanchismGain > 0) {
    target.revanchismPotential = Math.min(100, target.revanchismPotential + revanchismGain);
  }

  refreshEuropeanCoalition(state);

  // V14: Barışta vasallar hakim devlete (hami) göre karar alır — hami barış yapınca vasalları da aynı düşmanla barışa geçer!
  let vassalPeaceNote = '';
  for (const [ov, enemy] of [[proposerId, targetId], [targetId, proposerId]] as const) {
    for (const vId of state.turnOrder) {
      if (vId === enemy || vId === ov) continue;
      if ((state.nations[vId]?.overlordId === ov || (ov === targetId && liberatedVassalIds.has(vId))) && areAtWar(state, vId, enemy)) {
        const vRel = getRelation(state, vId, enemy);
        if (vRel && vRel.atWar) {
          for (const city of Object.values(state.cities)) {
            const legal = city.legalOwnerId ?? city.coreNationId;
            if (city.nationId === vId && legal === enemy && !annexedCityIds.has(city.id)) {
              transferCityWithRegion(state, city.id, enemy, true);
            } else if (city.nationId === enemy && legal === vId && !annexedCityIds.has(city.id)) {
              transferCityWithRegion(state, city.id, vId, true);
            }
          }
          vRel.atWar = false;
          vRel.warTurns = 0;
          vRel.warScore = 0;
          vRel.warInitiatorId = null;
          vRel.casusBelli = null;
          vRel.warJoinKind = null;
          vRel.truceTurns = Math.max(vRel.truceTurns, rel.truceTurns);
          vRel.lastActionTurn = state.turn;
          cleanupExpiredHomelandMilitias(state, vId, false);
          settlePeaceBorders(state, vId, enemy, !!vRel.militaryAccess);
          vassalPeaceNote += ` [🕊 Vasal ${NATIONS[vId].name} da hamisi ${NATIONS[ov].name} ile barışa geçti]`;
        }
      }
    }
  }

  const withdrawn = settlePeaceBorders(state, proposerId, targetId, !!rel.militaryAccess);
  // 3. taraf işgali temizliği: barışan taraflardan birinin elinde, savaşta olmadığı 3. bir devletin meşru şehri kalmışsa sahibine iade et
  for (const city of Object.values(state.cities)) {
    const legal = city.legalOwnerId ?? city.coreNationId;
    if (
      (city.nationId === proposerId || city.nationId === targetId) &&
      legal &&
      legal !== proposerId &&
      legal !== targetId &&
      state.nations[legal] &&
      !areAtWar(state, city.nationId, legal)
    ) {
      transferCityWithRegion(state, city.id, legal);
      city.occupationTurns = 0;
    }
  }
  const withdrawalNote = withdrawn ? ' 🕊 Barış sonrası '+withdrawn+' birlik kendi sınırlarına çekildi.' : '';
  const termsLabel = chosen.length > 0 ? chosen.map((c) => c.label).join(', ') : 'Beyaz Barış';
  return {
    ok: true,
    log: `🕊 BARIŞ ANTLAŞMASI: ${NATIONS[proposerId].name} ve ${NATIONS[targetId].name} barış imzaladı (${rel.truceTurns} tur ateşkes). Maddeler: ${termsLabel}${separatePeaceNote}${vassalPeaceNote}${withdrawalNote}`,
  };
}

export function damagedWalls(city: GameState['cities'][string]) {
  return city.fortHp !== undefined && city.fortHp < (city.fortMaxHp ?? 20 + 10 * city.level);
}

export function canOpenVoluntaryFront(state: GameState, id: string, target: string) {
  // V14: Vasal devlet hamisinden bağımsız olarak 3. bir devlete savaş açamaz (yalnızca hamisine karşı bağımsızlık savaşı veya haminin savaşına katılım)
  const myOv = state.nations[id]?.overlordId;
  if (myOv && state.nations[myOv] && target !== myOv && !areAtWar(state, myOv, target)) {
    return false;
  }
  const wars = state.turnOrder.filter(n => n !== id && areAtWar(state,id,n));
  if (wars.length >= 2) return false;
  if (!wars.some(n => sharesLandBorder(state,id,n))) return true;
  if (getNationPower(state,id) < 2.2 * getNationPower(state,target)) return false;
  const enemies = Object.values(state.units).filter(u => wars.includes(u.nationId));
  return !Object.values(state.cities).some(c => c.nationId === id &&
    (damagedWalls(c) || enemies.some(u => hexDistance(c.coord,u.coord) <= 8)));
}

export function declareWarBetween(
  state: GameState,
  a: string,
  b: string,
  forcedCB?: CasusBelliId,
  options?: { originalAggressorId?: string; joinKind?: WarJoinKind; ignoreTruce?: boolean }
): { ok: boolean; log?: string } {
  const rel = getRelation(state, a, b);
  if (!rel || rel.atWar || (!options?.ignoreTruce && (rel.truceTurns > 0 || (rel.nonAggressionTurns ?? 0) > 0))) return { ok: false };
  if (options?.ignoreTruce) {
    rel.truceTurns = 0;
    rel.nonAggressionTurns = 0;
  }
  // Vasallığın ilk 10 turunda vasal devlet hamîsine karşı bağımsızlık savaşı açamaz!
  const aNation = state.nations[a];
  if (aNation?.overlordId === b && aNation.vassalizedTurn !== undefined && state.turn < aNation.vassalizedTurn + 10) {
    return { ok: false };
  }

  const cbId = forcedCB ?? detectCasusBelli(state, a, b);
  const joinKind =
    options?.joinKind ??
    (cbId === 'coalition'
      ? 'coalition'
      : cbId === 'defensive_ally'
        ? 'ally'
        : cbId === 'guarantee_defense'
          ? 'guarantee'
          : 'primary');
  const voluntary = joinKind==='primary' || joinKind==='ultimatum';
  if (voluntary && state.nations[a]?.isAI && !canOpenVoluntaryFront(state,a,b)) return {ok:false};
  const prepared = voluntary ? frontReadiness(state,a,b).ready : undefined;
  if (state.nations[a]?.isAI && prepared===false) return {ok:false};
  rel.readyAtDeclaration=prepared;
  const cbMeta = CASUS_BELLI_META[cbId];

  if (state.nations[a]?.overlordId === b) state.nations[a].overlordId = null;
  if (state.nations[b]?.overlordId === a) state.nations[b].overlordId = null;

  // Garanti ilişkisi varsa savaşla birlikte kalkar
  if (state.guarantees) {
    state.guarantees = state.guarantees.filter(
      (g) => !((g.guarantorId === a && g.targetId === b) || (g.guarantorId === b && g.targetId === a))
    );
  }

  // İttifak ihaneti durumunda mağdur taraf için 10 tur Antlaşma İhlali hafızası
  if (cbId === 'ally_betrayal') {
    if (rel.nationA === a) rel.breachByAUntil = state.turn + 10;
    else rel.breachByBUntil = state.turn + 10;
  }

  const wasAAtWar = getActiveWars(state, a).length > 0;
  const wasBAtWar = getActiveWars(state, b).length > 0;
  if (!wasAAtWar) {
    state.nations[a].warStartPower = { current: getRegularMilitaryPower(state, a) };
    state.nations[a].homelandDefenseUsed = false;
    state.nations[a].homelandDefenseWarKey = null;
  }
  if (!wasBAtWar) {
    state.nations[b].warStartPower = { current: getRegularMilitaryPower(state, b) };
    state.nations[b].homelandDefenseUsed = false;
    state.nations[b].homelandDefenseWarKey = null;
  }
  state.nations[a].lastMajorActionTurn = state.turn;

  rel.atWar = true;
  // KRİTİK DÜZELTME (§7.7): Savunma müttefiki/garantör katılınca asıl saldırgan (originalAggressorId) korunur!
  rel.warInitiatorId =
    options?.originalAggressorId ??
    (cbId === 'defensive_ally' || cbId === 'guarantee_defense' ? b : a);
  rel.casusBelli = cbId;
  rel.warJoinKind = joinKind;
  rel.lastCityCaptureTurn = state.turn;
  rel.tradePact = false;
  rel.militaryAccess = false;
  rel.militaryAccessTurns = 0;
  rel.allied = false;
  rel.warTurns = 1;
  rel.warScore = 0;
  rel.score = Math.max(-100, rel.score - 40);
  adjustTrust(rel, cbId === 'ally_betrayal' ? -35 : -15);
  adjustReputation(state, a, cbMeta.repDelta);
  addRegionalThreat(state, a, cbMeta.threat, b);

  // Yeni bir cephe açılması mevcut desteği düşürmez.
  state.nations[a].warSupport = Math.max(state.nations[a].warSupport, 75 + (state.nations[a].revanchismTurns > 0 ? 15 : 0));
  state.nations[b].warSupport = Math.max(state.nations[b].warSupport, 85);
  refreshEuropeanCoalition(state);

  enforceTradeEmbargoes(state);
  let extraLog = '';
  // V14: Vasal bir devlete saldırıldığında hamisi ateşkes/saldırmazlık beklemeden doğrudan savunmaya girer!
  const ovId = state.nations[b]?.overlordId;
  if (
    ovId &&
    ovId !== a &&
    !areAtWar(state, ovId, a) &&
    Object.values(state.cities).some((c) => c.nationId === ovId)
  ) {
    const ovRes = declareWarBetween(state, ovId, a, 'defensive_ally', {
      originalAggressorId: a,
      joinKind: 'ally',
      ignoreTruce: true,
    });
    if (ovRes.ok) {
      extraLog += ` 🛡 Hamisi ${NATIONS[ovId].name}, ${NATIONS[b].name} savunması için doğrudan savaşa girdi!`;
      // Aynı haminin diğer vasalları da savunmaya katılır
      for (const sibId of state.turnOrder) {
        if (sibId === ovId || sibId === b || sibId === a) continue;
        if (state.nations[sibId]?.overlordId !== ovId || areAtWar(state, sibId, a)) continue;
        if (!Object.values(state.cities).some((c) => c.nationId === sibId)) continue;
        declareWarBetween(state, sibId, a, 'defensive_ally', {
          originalAggressorId: a,
          joinKind: 'ally',
          ignoreTruce: true,
        });
      }
    }
  }
  // V14: Hamî devlete saldırıldığında (savunma) tüm aktif vasalları da tereddütsüz savaşa katılır!
  for (const vId of state.turnOrder) {
    if (vId === b || vId === a) continue;
    if (state.nations[vId]?.overlordId !== b) continue;
    if (areAtWar(state, vId, a)) continue;
    if (!Object.values(state.cities).some((c) => c.nationId === vId)) continue;
    const vRes = declareWarBetween(state, vId, a, 'defensive_ally', {
      originalAggressorId: a,
      joinKind: 'ally',
      ignoreTruce: true,
    });
    if (vRes.ok) {
      extraLog += ` ⚔ Vasal ${NATIONS[vId].name}, hamisi ${NATIONS[b].name} savunması için savaşa katıldı!`;
    }
  }
  return {
    ok: true,
    log: `⚔ SAVAŞ İLANI (${cbMeta.label}): ${NATIONS[a].name}, ${NATIONS[b].name} devletine savaş açtı!${cbMeta.threat > 0 ? ` (tehdit +${cbMeta.threat})` : ''}${extraLog}`,
  };
}

export interface ProposalEvaluation {
  accepted: boolean;
  score: number;
  threshold: number;
  reason: string;
  factors: DiplomaticFactor[];
}

/**
 * Şeffaf Realpolitik Teklif Değerlendirmesi (Kesin Vetolar + Çifte Sayım Engeli + Çağ Bazlı Din Dengesi):
 */
export function evaluateDiplomaticProposal(
  state: GameState,
  fromId: string,
  toId: string,
  kind: 'trade' | 'non_aggression' | 'military_access' | 'alliance'
): ProposalEvaluation {
  const rel = getRelation(state, fromId, toId);
  if (!rel || rel.atWar) {
    return {
      accepted: false,
      score: -100,
      threshold: 0,
      reason: 'Savaş hâlinde imzalanamaz',
      factors: [{ label: 'Aktif Savaş', value: -100 }],
    };
  }

  // Ticaret anlaşması kapasite kilidi (en fazla 4 aktif ticaret!)
  if (kind === 'trade') {
    const reason=tradeBlockReason(state,fromId,toId);
    if (reason) return {accepted:false,score:-100,threshold:0,reason,factors:[{label:reason,value:-100}]};
    if (countTradePacts(state, fromId) >= MAX_TRADE_PACTS) {
      return {
        accepted: false,
        score: -50,
        threshold: 0,
        reason: `Ticaret kapasitesi dolu (${MAX_TRADE_PACTS}/${MAX_TRADE_PACTS})`,
        factors: [{ label: `Ticaret Kapasitesi (${MAX_TRADE_PACTS}/${MAX_TRADE_PACTS})`, value: -50 }],
      };
    }
    if (countTradePacts(state, toId) >= MAX_TRADE_PACTS) {
      return {
        accepted: false,
        score: -50,
        threshold: 0,
        reason: `${NATIONS[toId].name} ticaret kapasitesi dolu (${MAX_TRADE_PACTS}/${MAX_TRADE_PACTS})`,
        factors: [{ label: 'Hedef Ticaret Kapasitesi Dolu', value: -50 }],
      };
    }
  }

  const factors: DiplomaticFactor[] = [];
  const fromDef = NATIONS[fromId];
  const toDef = NATIONS[toId];
  const toDoc = toDef?.doctrine;
  const era = state.nations[toId]?.era ?? 1;

  const sharedEnemies = state.turnOrder.filter(
    (other) => other !== fromId && other !== toId && areAtWar(state, fromId, other) && areAtWar(state, toId, other)
  );
  const hasSharedWar = sharedEnemies.length > 0;
  const commonThreat = !hasSharedWar
    ? state.turnOrder.find(
        (third) =>
          third !== fromId &&
          third !== toId &&
          getThreatToward(state, fromId, third) >= 45 &&
          getThreatToward(state, toId, third) >= 45
      )
    : undefined;

  // 0) İttifak için KESİN SERT KİLİTLER: Ateşkes / Taze Savaş Yarası + Devlet Üst Aklı Vetoları
  const warScar = rel.warScar ?? 0;
  if (kind === 'alliance' && !hasSharedWar && (rel.truceTurns > 0 || warScar > 16)) {
    factors.push({ label: 'VETO: Taze Savaş Yarası / Ateşkes', value: -100 });
    return {
      accepted: false,
      score: -100,
      threshold: 45,
      reason: 'Taze savaş yarası ve ateşkes sürerken ittifak kurulamaz (ancak ortak savaş varsa).',
      factors,
    };
  }

  if (betweenHumans(state, fromId, toId)) {
    return { accepted: true, score: 0, threshold: 0, reason: HUMAN_DECIDES, factors: [] };
  }

  // 1) İkili İlişki
  factors.push({ label: 'İkili İlişki', value: Math.round(rel.score) });

  // 2) Taze Savaş Yarası
  if (warScar > 0) {
    const scarPen = -Math.round(warScar * (kind === 'trade' ? 0.45 : 0.85));
    factors.push({ label: `Savaş Yarası (${warScar})`, value: scarPen });
  }

  // 3) Güven & İttifak Güven Eşiği (65+)
  const trust = getTrust(rel);
  const trustMod = Math.round((trust - 50) * 0.45);
  if (trustMod !== 0) {
    factors.push({ label: `Güven (${trust})`, value: trustMod });
  }
  if (kind === 'alliance' && !hasSharedWar && trust < 65) {
    factors.push({ label: 'Güven Yetersiz (<65)', value: -28 });
  }

  // 4) Avrupa Geneli İtibar
  const rep = getReputation(state, fromId);
  const repMod = Math.round((rep - 60) * 0.3);
  if (repMod !== 0) {
    factors.push({ label: `İtibar (${rep})`, value: repMod });
  }

  // 5) Çağ Bazlı Din / Medeniyet Farkı (1789→1870 laikleşen diplomasi: -9 / -6 / -3)
  if (fromDef && toDef) {
    if (fromDef.religion === toDef.religion) {
      factors.push({ label: `Ortak Din (${RELIGION_LABELS[toDef.religion]})`, value: 4 });
    } else {
      const oneIslam = fromDef.religion === 'islam' || toDef.religion === 'islam';
      if (oneIslam) {
        const eraPen = era === 1 ? -9 : era === 2 ? -6 : -3;
        const relPen = kind === 'alliance' ? eraPen : kind === 'trade' ? -1 : Math.round(eraPen * 0.5);
        factors.push({ label: 'Din / Medeniyet Farkı', value: relPen });
      } else if (kind === 'alliance') {
        factors.push({ label: 'Mezhep Farkı', value: era === 1 ? -3 : -1 });
      }
    }
  }

  // 6) Sınır Komşusu Rekabeti / Sınır Güvenliği
  const isBorderNeighbor = sharesLandBorder(state, fromId, toId);
  const isClient = toDoc?.id === 'survival_client';
  if (isBorderNeighbor && !isClient && !hasSharedWar) {
    if (kind === 'alliance') {
      factors.push({ label: 'Sınır Komşusu Rekabeti', value: -9 });
    } else if (kind === 'military_access') {
      factors.push({ label: 'Sınır Gerilimi', value: -4 });
    } else if (kind === 'non_aggression') {
      if (rel.score >= -15) {
        factors.push({ label: 'Sınır Güvenliği', value: 6 });
      } else {
        factors.push({ label: 'Sınır Gerilimi', value: -4 });
      }
    }
  }

  // 7) Çekirdek Toprak Anlaşmazlığı
  const holdsTheirCore = Object.values(state.cities).some(
    (c) => c.nationId === fromId && c.coreNationId === toId
  );
  if (holdsTheirCore) {
    factors.push({ label: 'Çekirdek Toprak Talebi', value: kind === 'trade' ? -12 : -40 });
  }

  // 8) Genişleme Tehdidi (AE)
  const threat = getThreatToward(state, toId, fromId);
  if (threat > 0) {
    const threatPenalty = -Math.round(threat * (kind === 'alliance' ? 0.85 : 0.45));
    factors.push({ label: `Genişleme Tehdidi (${threat})`, value: threatPenalty });
  }

  // 9) Ortak Düşman / Tehdit (Çifte sayım yok: ittifakta Üst Akıl ile koordine, tek tavan!)
  if (hasSharedWar) {
    factors.push({
      label: `Ortak Savaş Düşmanı (${sharedEnemies.map((id) => NATIONS[id]?.name).join(', ')})`,
      value: kind === 'alliance' ? 45 : 28,
    });
  } else if (commonThreat && kind !== 'alliance') {
    factors.push({ label: `Ortak Tehdit (${NATIONS[commonThreat]?.name})`, value: 20 });
  }

  // 10) Mevcut Bağlar
  if (rel.tradePact && kind !== 'trade') {
    factors.push({ label: 'Aktif Ticaret Bağı', value: 6 });
  }
  if ((rel.nonAggressionTurns ?? 0) > 0 && kind === 'alliance') {
    factors.push({ label: 'Aktif Saldırmazlık', value: 8 });
  }

  // 11) Ezeli Düşman, Doğal Müttefik, Tarihsel Rakip & Denge Siyaseti
  const fromDoc = NATIONS[fromId]?.doctrine;
  const isPermanentRival =
    toDoc?.permanentRivals?.includes(fromId) || fromDoc?.permanentRivals?.includes(toId);
  const isNaturalAlly =
    toDoc?.naturalAllies?.includes(fromId) || fromDoc?.naturalAllies?.includes(toId);
  let hardVeto: string | null = null;
  if (isPermanentRival && !hasSharedWar) {
    if (kind === 'alliance') {
      factors.push({ label: 'Ezeli Düşman (Kesin Veto)', value: -45 });
      hardVeto = `${NATIONS[toId].name} ile ezeli düşmanlık nedeniyle ortak savaş olmadan ittifak kurulamaz`;
    } else {
      factors.push({ label: 'Ezeli Düşmanlık', value: -15 });
    }
  } else if (toDoc?.historicRivals.includes(fromId) && !hasSharedWar) {
    factors.push({ label: 'Tarihsel Rakip', value: kind === 'alliance' ? -13 : -5 });
  }
  if (isNaturalAlly && !isPermanentRival) {
    factors.push({ label: 'Doğal Tarihsel Müttefik', value: kind === 'alliance' ? 18 : 10 });
  }
  const hegemon = getContinentalHegemon(state);
  if (toDoc?.id === 'balance_of_power' && hegemon === fromId && kind === 'alliance') {
    factors.push({ label: 'Denge Siyaseti (Hegemonya Karşıtı)', value: -30 });
  }

  // 12) DEVLET ÜST AKLI (Staatsräson) — KESİN VETO DESTEKLİ!
  if (kind === 'alliance') {
    const gsEval = evaluateGrandStrategyForAlliance(state, fromId, toId, hasSharedWar, Boolean(commonThreat), hegemon);
    for (const f of gsEval.factors) {
      factors.push(f);
    }
    if (!hardVeto) hardVeto = gsEval.hardVeto;
  }

  // 12b) STRATEJİK SALDIRMAZLIK PAKTI ALTYAPISI (İki cepheli savaştan kaçınma / arka cephe güvenliği)
  if (kind === 'non_aggression') {
    const fromNation = state.nations[fromId];
    const toNation = state.nations[toId];
    const toPlan = toNation?.currentPlan;
    const fromPlan = fromNation?.currentPlan;

    // Hedef ülke zaten bize saldırmayı planlıyorsa saldırmazlık imzalamaz (kesin veto)
    if (toPlan && (toPlan.type === 'prepare_war' || toPlan.type === 'restore_core') && toPlan.targetId === fromId) {
      factors.push({ label: 'Savaş Hazırlığı (Hedef)', value: -35 });
      if (!hardVeto) hardVeto = `${NATIONS[toId].name} size karşı savaş hazırlığında`;
    }

    // Teklif edenin aktif savaş düşmanları veya hedeflediği düşman
    const fromWars = state.turnOrder.filter((o) => o !== fromId && o !== toId && areAtWar(state, fromId, o));
    const fromPlannedTarget =
      fromPlan && (fromPlan.type === 'prepare_war' || fromPlan.type === 'restore_core') && fromPlan.targetId !== toId
        ? fromPlan.targetId
        : null;
    const fromFrontTargets = [...new Set([...fromWars, ...(fromPlannedTarget ? [fromPlannedTarget] : [])])];

    const threatensToAlly = fromFrontTargets.some((t) => getRelation(state, toId, t)?.allied);
    if (threatensToAlly) {
      factors.push({ label: 'Müttefikine Yönelik Savaş', value: -30 });
    } else if (fromFrontTargets.length > 0) {
      factors.push({ label: 'Başka Cephede Meşgul (Arka Güvenlik)', value: 14 });
    }

    // Hedef ülke de başka bir savaşta veya başka hedefe hazırlanıyorsa iki cepheden kaçınmak ister
    const toOtherWars = state.turnOrder.filter((o) => o !== toId && o !== fromId && areAtWar(state, toId, o));
    const toOtherPlan =
      toPlan && (toPlan.type === 'prepare_war' || toPlan.type === 'restore_core') && toPlan.targetId !== fromId;
    if (toOtherWars.length > 0 || toOtherPlan) {
      factors.push({ label: 'İki Cepheli Savaştan Kaçınma', value: 14 });
    }
  }

  const total = factors.reduce((acc, f) => acc + f.value, 0);
  const threshold =
    kind === 'trade' ? 5 : kind === 'non_aggression' ? 12 : kind === 'military_access' ? 18 : 45;
  const delta = hardVeto ? Math.min(-1, total - threshold) : total - threshold;
  const accepted = !hardVeto && delta >= 0;

  const topReasons = hardVeto
    ? [hardVeto]
    : [...factors]
        .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
        .slice(0, 3)
        .map((f) => `${f.label} (${f.value >= 0 ? '+' : ''}${f.value})`);

  return {
    accepted,
    score: delta,
    threshold,
    reason: topReasons.join(' • '),
    factors,
  };
}

export function toggleTradePactBetween(state: GameState, a: string, b: string): { ok: boolean; log?: string } {
  const rel = getRelation(state, a, b);
  if (!rel || rel.atWar) return { ok: false };
  if (!rel.tradePact) {
    const reason=tradeBlockReason(state,a,b);
    if (reason) return {ok:false,log:reason};
    if (hasActedDiplomaticallyThisTurn(state, a, b)) return { ok: false };
    const evalRes = evaluateDiplomaticProposal(state, a, b, 'trade');
    if (!evalRes.accepted) return { ok: false };
    rel.tradePact = true;
    rel.lastActionTurn = state.turn;
    return {
      ok: true,
      log: `🤝 ${NATIONS[a].name} ve ${NATIONS[b].name} Ticaret Anlaşması imzaladı (zamanla +1 İlişki/+1 Güven).`,
    };
  }
  rel.tradePact = false;
  adjustTrust(rel, -5);
  if (rel.nationA === a) rel.tradeDisputeByAUntil = state.turn + 8;
  else rel.tradeDisputeByBUntil = state.turn + 8;
  return { ok: true, log: `📜 ${NATIONS[a].name} ticaret anlaşmasını sonlandırdı (Ticari Anlaşmazlık CB 8 tur).` };
}

export function signNonAggressionPact(
  state: GameState,
  a: string,
  b: string,
  duration = 10,
  context?: string
): { ok: boolean; log?: string } {
  const rel = getRelation(state, a, b);
  if (!rel || rel.atWar || (rel.nonAggressionTurns ?? 0) > 0) return { ok: false };
  if (hasActedDiplomaticallyThisTurn(state, a, b)) return { ok: false };
  if (!evaluateDiplomaticProposal(state, a, b, 'non_aggression').accepted) return { ok: false };
  rel.nonAggressionTurns = duration;
  rel.lastActionTurn = state.turn;
  adjustTrust(rel, 3);
  return {
    ok: true,
    log: context
      ? `🛡 STRATEJİK SALDIRMAZLIK: ${NATIONS[a].name}, ${context} ${NATIONS[b].name} ile ${duration} turluk Saldırmazlık Paktı imzaladı.`
      : `🛡 ${NATIONS[a].name} ve ${NATIONS[b].name} ${duration} turluk Saldırmazlık Paktı imzaladı.`,
  };
}

export function toggleMilitaryAccessBetween(state: GameState, a: string, b: string): { ok: boolean; log?: string } {
  const rel = getRelation(state, a, b);
  if (!rel || rel.atWar) return { ok: false };
  if (!rel.militaryAccess) {
    if (hasActedDiplomaticallyThisTurn(state, a, b)) return { ok: false };
    if (!evaluateDiplomaticProposal(state, a, b, 'military_access').accepted) return { ok: false };
    rel.militaryAccess = true;
    rel.lastActionTurn = state.turn;
    return {
      ok: true,
      log: `🚩 ${NATIONS[a].name} ve ${NATIONS[b].name} Askerî Geçiş Hakkı imzaladı.`,
    };
  }
  rel.militaryAccess = false;
  return { ok: true, log: `📜 ${NATIONS[a].name} askerî geçiş hakkını iptal etti.` };
}

export function toggleAllianceBetween(state: GameState, a: string, b: string): { ok: boolean; log?: string } {
  const rel = getRelation(state, a, b);
  if (!rel || rel.atWar) return { ok: false };
  if (!rel.allied) {
    if (hasActedDiplomaticallyThisTurn(state, a, b)) return { ok: false };
    if (!evaluateDiplomaticProposal(state, a, b, 'alliance').accepted) return { ok: false };
    rel.allied = true;
    enforceTradeEmbargoes(state);
    rel.militaryAccess = true;
    rel.lastActionTurn = state.turn;
    return {
      ok: true,
      log: `⭐ İTTİFAK KURULDU: ${NATIONS[a].name} ve ${NATIONS[b].name} Savunma İttifakı imzaladı!`,
    };
  }
  rel.allied = false;
  rel.score = Math.max(-100, rel.score - 25);
  adjustTrust(rel, -18);
  adjustReputation(state, a, -12);
  if (rel.nationA === a) rel.breachByAUntil = state.turn + 10;
  else rel.breachByBUntil = state.turn + 10;
  return {
    ok: true,
    log: `📜 ${NATIONS[a].name}, ${NATIONS[b].name} ile ittifakı feshetti (-18 Güven, -12 İtibar).`,
  };
}

export function evaluateUltimatum(
  state: GameState,
  fromId: string,
  toId: string,
  demand: 'tribute' | 'vassalize'
): { willYield: boolean; ratio: number; reason: string } {
  const myBloc = getBlocPower(state, fromId);
  const targetBloc = getBlocPower(state, toId);
  const ratio = targetBloc > 0 ? myBloc / targetBloc : 3;
  const targetCities = Object.values(state.cities).filter((c) => c.nationId === toId).length;
  const threshold = demand === 'vassalize' ? 1.85 : 1.45;
  const doc = NATIONS[toId]?.doctrine;
  const prideMod = doc?.id === 'survival_client' ? -0.2 : doc?.peaceReluctance ? (doc.peaceReluctance - 0.5) * 0.4 : 0;
  const needed = threshold + prideMod;

  if (demand === 'vassalize' && targetCities > 8) {
    return { willYield: false, ratio, reason: 'Büyük imparatorluk ültimatomla himayeye girmez (>8 şehir)' };
  }
  const willYield = ratio >= needed;
  if (betweenHumans(state, fromId, toId)) return { willYield, ratio, reason: HUMAN_DECIDES };
  return {
    willYield,
    ratio,
    reason: willYield
      ? `Ezici güç farkı (${ratio.toFixed(2)}x ≥ ${needed.toFixed(2)}x) — boyun eğmesi muhtemel`
      : `Güç farkı yetersiz (${ratio.toFixed(2)}x < ${needed.toFixed(2)}x) — reddedip savaş açar`,
  };
}

export function sendUltimatumBetween(
  state: GameState,
  fromId: string,
  toId: string,
  demand: 'tribute' | 'vassalize',
  /** Online oyunda karşı oyuncunun verdiği yanıt. Verilmezse kararı motor hesaplar */
  answer?: boolean
): { ok: boolean; yielded: boolean; log?: string } {
  const rel = getRelation(state, fromId, toId);
  if (!rel || rel.atWar || rel.truceTurns > 0 || (rel.nonAggressionTurns ?? 0) > 0 || rel.allied) {
    return { ok: false, yielded: false };
  }
  if (answer === undefined && hasActedDiplomaticallyThisTurn(state, fromId, toId)) return { ok: false, yielded: false };

  const willYield = answer ?? evaluateUltimatum(state, fromId, toId, demand).willYield;
  rel.lastActionTurn = state.turn;
  rel.score = Math.max(-100, rel.score - 25);
  adjustTrust(rel, -12);

  if (willYield) {
    if (demand === 'tribute') {
      const gold = Math.min(state.nations[toId].gold, ECONOMY_V4.ultimatumTributeGold);
      state.nations[toId].gold -= gold;
      state.nations[fromId].gold += gold;
      rel.truceTurns = 6;
      addRegionalThreat(state, fromId, 14, toId);
      refreshEuropeanCoalition(state);
      return {
        ok: true,
        yielded: true,
        log: `⚡ ÜLTİMATOM KABUL EDİLDİ: ${NATIONS[toId].name}, ${NATIONS[fromId].name} tehdidine boyun eğip ${gold} Altın haraç ödedi (tehdit +14)!`,
      };
    }
    state.nations[toId].overlordId = fromId;
    state.nations[toId].vassalizedTurn = state.turn;
    state.nations[toId].vassalMissedTributeTurns = 0;
    enforceTradeEmbargoes(state);
    state.nations[toId].vassalBreachAgainst = null;
    rel.allied = true;
    rel.militaryAccess = true;
    rel.truceTurns = 8;
    addRegionalThreat(state, fromId, 26, toId);
    refreshEuropeanCoalition(state);
    return {
      ok: true,
      yielded: true,
      log: `👑 KANSIZ HİMAYE: ${NATIONS[toId].name}, ${NATIONS[fromId].name} ültimatomu karşısında himaye altına girdi (tehdit +26)!`,
    };
  }

  const war=declareWarBetween(state, fromId, toId, undefined, { originalAggressorId: fromId, joinKind: 'ultimatum' });
  if(!war.ok) return {ok:true,yielded:false,log:'Ültimatom reddedildi. Savaş ilan edilmedi.'};
  return {
    ok: true,
    yielded: false,
    log: `🔥 ÜLTİMATOM REDDEDİLDİ! ${NATIONS[toId].name} boyun eğmedi — ${NATIONS[fromId].name} ile SAVAŞ BAŞLADI!`,
  };
}

/**
 * Gerçekçi Savaşa Çağırma (Savunma vs. Saldırı Savaşı Ayrımı!):
 * - Savunma savaşında (+28) müttefik yüksek sadakatle gelir.
 * - Saldırı savaşında (-22) müttefik kendi çıkarına, cephe yüküne, sınırına ve ekonomisine bakar!
 */
export function evaluateCallToArms(
  state: GameState,
  callerId: string,
  allyId: string,
  enemyId: string
): { accepted: boolean; score: number; reason: string; isDefensive: boolean } {
  const allyRel = getRelation(state, callerId, allyId);
  const warRel = getRelation(state, callerId, enemyId);
  const enemyRel = getRelation(state, allyId, enemyId);
  if (!allyRel?.allied || !warRel?.atWar || !enemyRel || enemyRel.atWar) {
    return { accepted: false, score: -100, reason: 'Uygun değil', isDefensive: false };
  }
  const isDefensive = Boolean(warRel.warInitiatorId && warRel.warInitiatorId !== callerId);
  if (enemyRel.truceTurns > 0 || (enemyRel.nonAggressionTurns ?? 0) > 0 || enemyRel.allied) {
    return { accepted: false, score: -100, reason: 'Düşmanla ateşkes, ittifak veya saldırmazlık var', isDefensive };
  }

  const trust = getTrust(allyRel);
  const loyalty = NATIONS[allyId]?.doctrine.allyLoyalty ?? 0.65;
  const allyNation = state.nations[allyId];
  const allyActiveWars = state.turnOrder.filter((o) => o !== allyId && areAtWar(state, allyId, o)).length;
  const threat = getThreatToward(state, allyId, enemyId);
  const hasBorder = sharesLandBorder(state, allyId, enemyId);
  const isEnemyPrimaryThreat = allyNation.grandStrategy?.primaryThreatId === enemyId;

  let score = trust * 0.45 + loyalty * 28 + (allyNation.warSupport - 55) * 0.5 + threat * 0.45;
  score += isDefensive ? 28 : -22;
  if (isEnemyPrimaryThreat) score += 20;
  const cities=Object.values(state.cities);
  const hasPort=(id:string)=>cities.some(c=>c.nationId===id && c.isPort);
  const accessible=hasBorder || (hasPort(allyId) && hasPort(enemyId));
  const threatened=cities.some(c=>c.nationId===allyId && (damagedWalls(c) ||
    Object.values(state.units).some(u=>u.nationId!==allyId && areAtWar(state,allyId,u.nationId) &&
      hexDistance(c.coord,u.coord)<=(c.isCapital?7:5))));
  if (!accessible) score-=45;
  if (!isDefensive && !hasBorder && allyId !== 'britain') score-=35;
  score-=Math.min(2,allyActiveWars)*30;
  if ((allyNation.bankruptcyTurns??0)>0 || threatened) score-=35;
  if (!allyNation.masked && (allyNation.gold < 90 || allyNation.manpower < 120)) score -= 15;

  const veto = !isDefensive && !accessible ? 'Kara sınırı veya deniz erişimi yok' :
    allyActiveWars>=2 && !(isDefensive && trust>=85 && threat>=70) ? 'İki veya daha fazla savaşta' :
    !isDefensive && allyActiveWars>0 && !canOpenVoluntaryFront(state,allyId,enemyId) ? 'Yeni cephe açmak istemiyor' : '';
  const accepted = !veto && score>=55;
  const reason = veto || (accepted ? 'Katılması muhtemel' : !accessible ? 'Erişim yok' :
    threatened ? 'Kendi şehirleri tehdit altında' : allyActiveWars ? 'Başka savaşta' : 'Destek yetersiz');
  return { accepted, score:Math.round(score), isDefensive, reason:reason+' ('+Math.round(score)+'/55)' };
}

export function declineAllyCall(state:GameState,caller:string,ally:string,defensive:boolean,rng=Math.random) {
  const rel=getRelation(state,caller,ally)!;
  rel.score=Math.max(-100,rel.score-30);
  adjustTrust(rel,-25);
  if (defensive || getTrust(rel)<40 || rng()<0.45) {
    rel.allied=false;
    rel.militaryAccess=false;
    rel.militaryAccessTurns=0;
    if (defensive) adjustReputation(state,ally,-20);
    return '💔 '+NATIONS[ally].name+' savaş çağrısını reddetti; '+NATIONS[caller].name+' ittifakı bozdu!';
  }
  return '📜 '+NATIONS[ally].name+' çağrıyı reddetti (-30 ilişki, -25 güven). İttifak sürüyor.';
}

export function callAllyToWar(
  state: GameState,
  callerId: string,
  allyId: string,
  enemyId: string
): { ok: boolean; joined: boolean; log?: string } {
  const allyRel = getRelation(state, callerId, allyId);
  if (!allyRel?.allied || !areAtWar(state, callerId, enemyId) || areAtWar(state, allyId, enemyId)) {
    return { ok: false, joined: false };
  }
  const ev = evaluateCallToArms(state, callerId, allyId, enemyId);
  if (ev.accepted) {
    const warRel = getRelation(state, callerId, enemyId);
    const originalAgg = warRel?.warInitiatorId ?? (ev.isDefensive ? enemyId : callerId);
    const isVassal = isVassalOf(state, allyId, callerId);
    const cb: CasusBelliId = isVassal
      ? 'vassal_obligation'
      : ev.isDefensive
        ? 'defensive_ally'
        : detectCasusBelli(state, allyId, enemyId);
    const joined=declareWarBetween(state, allyId, enemyId, cb, {
      originalAggressorId: originalAgg,
      joinKind: isVassal ? 'vassal' : 'ally',
    });
    if (!joined.ok) return {ok:false,joined:false};
    adjustTrust(allyRel, 8);
    return {
      ok: true,
      joined: true,
      log: `📯 SAVAŞA ÇAĞRI KABUL: ${NATIONS[allyId].name}, müttefiki ${NATIONS[callerId].name} yanında ${NATIONS[enemyId].name} savaşına katıldı!`,
    };
  }
  return {ok:true,joined:false,log:declineAllyCall(state,callerId,allyId,ev.isDefensive)};
}

export function sendSubsidyGift(state: GameState, fromId: string, toId: string): { ok: boolean; log?: string } {
  const rel = getRelation(state, fromId, toId);
  const from = state.nations[fromId];
  const to = state.nations[toId];
  const cost = ECONOMY_V4.subsidyCost;
  if (!rel || !from || !to || rel.atWar || from.gold < cost) return { ok: false };
  if (hasActedDiplomaticallyThisTurn(state, fromId, toId)) return { ok: false };
  if (getSubsidyCooldown(state, fromId, toId) > 0) return { ok: false };

  from.gold -= cost;
  to.gold += cost;
  rel.lastSubsidyTurn = state.turn;
  rel.lastActionTurn = state.turn;
  rel.score = Math.min(100, rel.score + 16);
  adjustTrust(rel, 5);
  if (state.coalition && state.coalition.memberIds.includes(fromId) && areAtWar(state, toId, state.coalition.targetId)) {
    addCoalitionContribution(state, fromId, 10);
  }
  return {
    ok: true,
    log: `💰 ${NATIONS[fromId].name}, ${NATIONS[toId].name} hazinesine ${cost} Altın sübvansiyon gönderdi (+16 İlişki, +5 Güven).`,
  };
}

export function getNationIntel(state: GameState, nationId: string): {
  cityCount: number;
  unitCount: number;
  power: number;
  blocPower: number;
  warsWith: string[];
} {
  const cityCount = Object.values(state.cities).filter((c) => c.nationId === nationId).length;
  const unitCount = Object.values(state.units).filter((u) => u.nationId === nationId).length;
  const warsWith = state.turnOrder.filter((other) => other !== nationId && areAtWar(state, nationId, other));
  return {
    cityCount,
    unitCount,
    power: getNationPower(state, nationId),
    blocPower: getBlocPower(state, nationId),
    warsWith,
  };
}

export function sendDiplomaticEnvoy(state: GameState, fromId: string, toId: string): { ok: boolean; log?: string } {
  const rel = getRelation(state, fromId, toId);
  const nation = state.nations[fromId];
  const cost = ECONOMY_V4.envoyCost;
  if (!rel || !nation || rel.atWar || nation.gold < cost) return { ok: false };
  if (hasActedDiplomaticallyThisTurn(state, fromId, toId)) return { ok: false };
  if (getEnvoyCooldown(state, fromId, toId) > 0) return { ok: false };

  const uses = rel.envoyUses ?? 0;
  const gain = Math.max(4, 12 - uses * 2);
  nation.gold -= cost;
  rel.lastEnvoyTurn = state.turn;
  rel.lastActionTurn = state.turn;
  rel.envoyUses = uses + 1;
  rel.score = Math.min(100, rel.score + gain);
  adjustTrust(rel, 4);
  return {
    ok: true,
    log: `✉ ${NATIONS[fromId].name}, ${NATIONS[toId].name} başkentine elçi gönderdi (-${cost} Altın, +${gain} İlişki, +4 Güven).`,
  };
}

/** Sadece düzenli birliklerin (Vatan Savunması milisleri hariç) askerî gücü */
export function getRegularMilitaryPower(state: GameState, nationId: string): number {
  let power = 0;
  for (const u of Object.values(state.units)) {
    if (u.nationId !== nationId || u.isHomelandMilitia) continue;
    const def = UNIT_TYPES[u.typeId];
    const hpRatio = Math.max(0, u.hp / Math.max(1, u.maxHp));
    const tierMult = def ? 1 + ((def.tier ?? 1) - 1) * 0.25 : 1;
    power += hpRatio * 24 * tierMult;
  }
  return Math.round(power);
}

/** Ana savaş anahtarı: aynı ana savaşta müttefik girişleriyle ikinci kez Vatan Savunması açılmasını önler */
export function getPrimaryWarKey(state: GameState, nationId: string): string | null {
  const wars = getActiveWars(state, nationId);
  if (wars.length === 0) return null;
  // En uzun süredir devam eden (ana) savaşı temel al
  let primary = wars[0];
  let bestTurns = -1;
  for (const enemyId of wars) {
    const rel = getRelation(state, nationId, enemyId);
    const wt = rel?.warTurns ?? 0;
    if (wt > bestTurns) {
      bestTurns = wt;
      primary = enemyId;
    }
  }
  const rel = getRelation(state, nationId, primary);
  const startTurn = Math.max(1, state.turn - (rel?.warTurns ?? 0));
  return `${rel?.warInitiatorId ?? primary}:t${Math.floor(startTurn / 3)}`;
}

/** Süresi dolan veya barışla boşa çıkan Vatan Savunması Milislerini temizler */
export function cleanupExpiredHomelandMilitias(
  state: GameState,
  nationId: string,
  forceAll = false
): number {
  const inWar = getActiveWars(state, nationId).length > 0;
  const n = state.nations[nationId];
  let removed = 0;
  for (const u of Object.values(state.units)) {
    if (u.nationId !== nationId || !u.isHomelandMilitia) continue;
    const expired = (u.expiresOnTurn ?? 9999) <= state.turn;
    if (forceAll || !inWar || expired) {
      removeUnit(state, u.id);
      removed++;
    }
  }
  if (!inWar && n) {
    n.homelandDefenseTurns = 0;
    n.homelandDefenseUsed = false;
    n.homelandDefenseWarKey = null;
    n.warStartPower = undefined;
  }
  return removed;
}

function isEnemyOnHomeland(state: GameState, nationId: string): boolean {
  for (const u of Object.values(state.units)) {
    if (u.nationId === nationId || !areAtWar(state, nationId, u.nationId)) continue;
    const tile = state.tiles[hexKey(u.coord)];
    if (!tile) continue;
    if (tile.ownerNationId === nationId) return true;
    for (const c of Object.values(state.cities)) {
      if (c.coreNationId === nationId && hexDistance(u.coord, c.coord) <= 2) {
        return true;
      }
    }
  }
  return false;
}

export function canActivateHomelandDefense(state: GameState, nationId: string): {
  can: boolean;
  reason: string;
  occupiedRatio: number;
  avgSatisfaction: number;
  hasOccupiedReq: boolean;
  hasSatisfactionReq: boolean;
  triggerLabel?: string;
} {
  const nation = state.nations[nationId];
  const coreCities = Object.values(state.cities).filter((c) => c.coreNationId === nationId);
  const occupiedCore = coreCities.filter((c) => c.nationId !== nationId).length;
  const occupiedRatio = coreCities.length > 0 ? occupiedCore / coreCities.length : 0;

  const ownedCities = Object.values(state.cities).filter((c) => c.nationId === nationId);
  const avgSatisfaction =
    ownedCities.length > 0
      ? ownedCities.reduce((acc, c) => acc + c.satisfaction, 0) / ownedCities.length
      : 0;

  const activeWars = getActiveWars(state, nationId);
  const hasOccupiedReq = occupiedRatio >= HOMELAND_DEFENSE_V5.coreOccupiedThreshold;
  const hasSatisfactionReq = avgSatisfaction >= 35;

  if (!nation || ownedCities.length === 0) {
    return {
      can: false,
      reason: 'Devlet ayakta değil.',
      occupiedRatio,
      avgSatisfaction,
      hasOccupiedReq,
      hasSatisfactionReq,
    };
  }
  if (activeWars.length === 0) {
    return {
      can: false,
      reason: 'Yalnızca aktif savunma savaşında ilan edilebilir.',
      occupiedRatio,
      avgSatisfaction,
      hasOccupiedReq,
      hasSatisfactionReq,
    };
  }
  const warKey = getPrimaryWarKey(state, nationId);
  if (nation.homelandDefenseUsed || nation.homelandDefenseTurns > 0 || (warKey && nation.homelandDefenseWarKey === warKey)) {
    return {
      can: false,
      reason: 'Bu ana savaşta Vatan Savunması zaten kullanıldı.',
      occupiedRatio,
      avgSatisfaction,
      hasOccupiedReq,
      hasSatisfactionReq,
    };
  }

  // 4 V5 Tetikleyicisi (§5.1): Tek başına erzak kıtlığı KESİNLİKLE tetiklemez!
  const enemyInHomeland = isEnemyOnHomeland(state, nationId);
  const capital = coreCities.find((c) => c.isCapital);
  const capitalThreatened = Boolean(
    capital &&
      (capital.nationId !== nationId ||
        Object.values(state.units).some(
          (u) =>
            areAtWar(state, nationId, u.nationId) &&
            hexDistance(u.coord, capital.coord) <= HOMELAND_DEFENSE_V5.capitalThreatRadius
        ))
  );
  const curRegPower = getRegularMilitaryPower(state, nationId);
  const startRegPower = nation.warStartPower?.current ?? curRegPower;
  const armyHalfLost =
    startRegPower >= 40 &&
    curRegPower <= startRegPower * (1 - HOMELAND_DEFENSE_V5.armyLossThreshold) &&
    enemyInHomeland;
  const criticalHungerInvasion =
    (nation.hunger ?? 0) >= FOOD_V5.criticalHungerThreshold && enemyInHomeland;

  let triggerLabel = '';
  if (hasOccupiedReq) triggerLabel = 'Çekirdek toprakların %25+ işgal altında';
  else if (capitalThreatened) triggerLabel = 'Başkent doğrudan tehdit altında';
  else if (armyHalfLost) triggerLabel = 'Düzenli ordu %50+ kayıp verdi ve düşman anavatanda';
  else if (criticalHungerInvasion) triggerLabel = 'Kritik erzak krizi ve anavatan işgali';

  if (!triggerLabel) {
    return {
      can: false,
      reason: 'Vatan Savunması şartı yok (Çekirdek %25 işgal, başkent tehdidi veya anavatan istilası gerekir).',
      occupiedRatio,
      avgSatisfaction,
      hasOccupiedReq,
      hasSatisfactionReq,
    };
  }
  if (!hasSatisfactionReq) {
    return {
      can: false,
      reason: `Halk memnuniyeti çok düşük (${Math.round(avgSatisfaction)}% < 35%).`,
      occupiedRatio,
      avgSatisfaction,
      hasOccupiedReq,
      hasSatisfactionReq,
      triggerLabel,
    };
  }
  return {
    can: true,
    reason: `${triggerLabel} — 5 tur ücretsiz Halk Milisleri, +12 Savaş Desteği (-%25 Altın/Sanayi bedeli).`,
    occupiedRatio,
    avgSatisfaction,
    hasOccupiedReq: true,
    hasSatisfactionReq,
    triggerLabel,
  };
}

export function activateHomelandDefense(state: GameState, nationId: string): string | null {
  const check = canActivateHomelandDefense(state, nationId);
  if (!check.can) return null;
  const n = state.nations[nationId];
  n.homelandDefenseUsed = true;
  n.homelandDefenseWarKey = getPrimaryWarKey(state, nationId);
  n.homelandDefenseTurns = HOMELAND_DEFENSE_V5.durationTurns;
  n.warSupport = Math.min(100, n.warSupport + 12);

  // Mevcut Vatan Savunması milis sayısı (tavan 4)
  const existingMilitias = Object.values(state.units).filter(
    (u) => u.nationId === nationId && u.isHomelandMilitia
  ).length;
  const satLimit =
    check.avgSatisfaction >= 65
      ? HOMELAND_DEFENSE_V5.maxMilitiaPerNation
      : check.avgSatisfaction >= 45
        ? 3
        : 2;
  const toSpawn = Math.max(0, satLimit - existingMilitias);

  // Tehdit altındaki (düşmana en yakın) dost şehirlerden başla, şehir başına en fazla 1 milis!
  const enemies = Object.values(state.units).filter((u) => areAtWar(state, nationId, u.nationId));
  const ownedCities = Object.values(state.cities)
    .filter((c) => c.nationId === nationId)
    .sort((a, b) => {
      const distA = enemies.length > 0 ? Math.min(...enemies.map((e) => hexDistance(a.coord, e.coord))) : 99;
      const distB = enemies.length > 0 ? Math.min(...enemies.map((e) => hexDistance(b.coord, e.coord))) : 99;
      if (a.isCapital && distA <= 4 && !b.isCapital) return -1;
      if (b.isCapital && distB <= 4 && !a.isCapital) return 1;
      return distA - distB;
    });

  const mDef = UNIT_TYPES.homeland_militia;
  let spawned = 0;
  for (const city of ownedCities) {
    if (spawned >= toSpawn) break;
    const occupiedKeys = new Set(Object.values(state.units).map((u) => hexKey(u.coord)));
    const candidates = [city.coord, ...hexNeighbors(city.coord)];
    const spot = candidates.find((c) => {
      const k = hexKey(c);
      const t = state.tiles[k];
      return t && t.terrain !== 'water' && !occupiedKeys.has(k);
    });
    if (!spot) continue;
    const uid = `hm_${nationId}_${state.turn}_${spawned}_${Math.floor(Math.random() * 10000)}`;
    state.units[uid] = {
      id: uid,
      typeId: 'homeland_militia',
      nationId,
      coord: { ...spot },
      hp: mDef.maxHp,
      maxHp: mDef.maxHp,
      morale: mDef.maxMorale,
      maxMorale: mDef.maxMorale,
      mpLeft: mDef.maxMp,
      maxMp: mDef.maxMp,
      hasAttacked: false,
      stance: 'line',
      supplyStock: 3,
      supplyStatus: 'green',
      supplyPath: [],
      routedTurns: 0,
      xp: 0,
      generalId: null,
      isHomelandMilitia: true,
      expiresOnTurn: state.turn + HOMELAND_DEFENSE_V5.durationTurns,
      homeCityId: city.id,
      customName: `${city.name} Halk Milisi`,
    };
    spawned++;
  }

  if (n.v5Stats) {
    n.v5Stats.homelandTriggeredCount += 1;
    n.v5Stats.militiaSpawnedCount += spawned;
  }

  return `🛡 VATAN SAVUNMASI İLAN EDİLDİ! (${NATIONS[nationId].name}: ${spawned} ücretsiz Halk Milisi seferber oldu, 5 tur savunma; -%25 Altın/Sanayi)`;
}

export function processTurnDiplomacy(state: GameState, nationId: string): string[] {
  const logs: string[] = [];
  const nation = state.nations[nationId];

  enforceTradeEmbargoes(state);
  // Her tam tur döngüsünde Kıtasal Hegemonya Endeksi takipçisini 1 kez güncelle
  if (nationId === state.turnOrder[0]) {
    updateHegemonTracker(state);
  }

  // Tur başı savaş desteği kazanım tavanı sıfırlanır; yakın dönem genişleme ivmesi yavaşça erir
  nation.warSupportGainThisTurn = 0;
  if ((nation.recentExpansionScore ?? 0) > 0) {
    nation.recentExpansionScore = Math.max(0, Math.round(((nation.recentExpansionScore ?? 0) - 0.2) * 100) / 100);
  }

  if (nation.homelandDefenseTurns > 0) {
    nation.homelandDefenseTurns -= 1;
    if (nation.homelandDefenseTurns === 0) {
      logs.push(`🛡 ${NATIONS[nationId].name} Vatan Savunması sona erdi.`);
    }
  }
  const expiredMilitias = cleanupExpiredHomelandMilitias(state, nationId, false);
  if (expiredMilitias > 0) {
    logs.push(`🛡 ${NATIONS[nationId].name}: ${expiredMilitias} Vatan Savunması Milisi terhis olup evine döndü.`);
  }
  if (nation.revanchismTurns > 0) {
    nation.revanchismTurns -= 1;
  }

  // Büyük Güç Bağımsızlık Garantileri: ölen/himaye olan hedefleri temizle, aktif garantilerde güven artır
  if (state.guarantees && state.guarantees.length > 0) {
    state.guarantees = state.guarantees.filter((g) => {
      const gAlive = Object.values(state.cities).some((c) => c.nationId === g.guarantorId);
      const tAlive = Object.values(state.cities).some((c) => c.nationId === g.targetId);
      const tFree = !state.nations[g.targetId]?.overlordId;
      return gAlive && tAlive && tFree && !areAtWar(state, g.guarantorId, g.targetId);
    });
    for (const g of state.guarantees) {
      if (g.guarantorId === nationId) {
        const gRel = getRelation(state, g.guarantorId, g.targetId);
        if (gRel && !gRel.atWar) {
          gRel.score = Math.min(100, gRel.score + 1);
          adjustTrust(gRel, 1);
        }
      }
    }
  }

  // Himaye devlet haracı (Ağır vasallık: gelirin %25'i, tur başı max 120 Altın) + daimî askerî geçiş hakkı
  if (nation.overlordId && state.nations[nation.overlordId]) {
    const ovId = nation.overlordId;
    const ovRel = getRelation(state, nationId, ovId);
    if (ovRel && !ovRel.atWar) {
      ovRel.militaryAccess = true;
    }
    const tribute = Math.min(
      ECONOMY_V4.vassalTributeMaxPerTurn,
      Math.max(0, Math.round(nation.lastSummary.goldIncome * ECONOMY_V4.vassalTributeShare))
    );
    if (tribute > 0 && nation.gold >= tribute) {
      nation.gold -= tribute;
      state.nations[ovId].gold += tribute;
      nation.vassalMissedTributeTurns = 0;
    } else if (tribute > 0) {
      // Vasal haracı ödeyemedi / kesti!
      nation.vassalMissedTributeTurns = (nation.vassalMissedTributeTurns ?? 0) + 1;
      if (ovRel) {
        ovRel.score = Math.max(-100, ovRel.score - 12);
        adjustTrust(ovRel, -12);
      }
      if (nation.vassalMissedTributeTurns >= 2) {
        nation.overlordId = null;
        nation.vassalMissedTributeTurns = 0;
        nation.vassalBreachAgainst = ovId;
        if (ovRel) {
          ovRel.allied = false;
          ovRel.militaryAccess = false;
          ovRel.truceTurns = 0;
        }
        logs.push(`🔥 HARAÇ İHLALİ: ${NATIONS[nationId].name} haracını ödemeyi kesti! ${NATIONS[ovId].name} himayesi bozuldu — üzerine yürüyebilir!`);
      }
    }
  }

  const anyWar = state.turnOrder.some((o) => o !== nationId && areAtWar(state, nationId, o));
  if (!anyWar) {
    if (getReputation(state, nationId) < 75) {
      adjustReputation(state, nationId, 1);
    }
    const targetCap = nation.revanchismPotential >= 30 ? 92 : 85;
    if (nation.warSupport < targetCap) {
      nation.warSupport = Math.min(targetCap, nation.warSupport + (nation.revanchismPotential >= 30 ? 4 : 3));
    }
  } else {
    // Birlik ve şehir kayıpları gerçekleştiği anda motorda bir kez uygulanır.

    // Anavatanı işgal edilen devletlere koşullu savunma direnci (+1/tur, memnuniyet >=45 ise)
    const coreCities = Object.values(state.cities).filter((c) => c.coreNationId === nationId);
    const occupiedCore = coreCities.filter((c) => c.nationId !== nationId).length;
    if (coreCities.length > 0 && occupiedCore / coreCities.length >= 0.25) {
      const owned = Object.values(state.cities).filter((c) => c.nationId === nationId);
      const avgSat = owned.length > 0 ? owned.reduce((a, c) => a + c.satisfaction, 0) / owned.length : 0;
      if (avgSat >= 45 && nation.warSupport < 75) {
        nation.warSupport = Math.min(75, nation.warSupport + 1);
      }
    }
  }

  for (const rel of Object.values(state.relations)) {
    if (rel.nationA !== nationId && rel.nationB !== nationId) continue;

    if (rel.nationA === nationId) {
      if (rel.truceTurns > 0) {
        rel.truceTurns -= 1;
        if (rel.truceTurns === 0) {
          logs.push(`⏳ ${NATIONS[rel.nationA].name}–${NATIONS[rel.nationB].name} ateşkes süresi doldu.`);
        }
      }
      if ((rel.nonAggressionTurns ?? 0) > 0) {
        rel.nonAggressionTurns -= 1;
        if (rel.nonAggressionTurns === 0) {
          logs.push(`🛡 ${NATIONS[rel.nationA].name}–${NATIONS[rel.nationB].name} Saldırmazlık Paktı sona erdi.`);
        }
      }
      if ((rel.militaryAccessTurns ?? 0) > 0) {
        rel.militaryAccessTurns = (rel.militaryAccessTurns ?? 0) - 1;
        if (rel.militaryAccessTurns === 0 && !rel.allied) {
          rel.militaryAccess = false;
          logs.push(`🚩 ${NATIONS[rel.nationA].name}–${NATIONS[rel.nationB].name} süreli Askerî Geçiş anlaşması sona erdi.`);
        }
      }

      if (!rel.atWar) {
        if ((rel.warScar ?? 0) > 0) rel.warScar = Math.max(0, (rel.warScar ?? 0) - 4);
        if ((rel.threatAB ?? 0) > 0) rel.threatAB = Math.max(0, (rel.threatAB ?? 0) - 2);
        if ((rel.threatBA ?? 0) > 0) rel.threatBA = Math.max(0, (rel.threatBA ?? 0) - 2);
        if (rel.tradePact) {
          rel.score = Math.min(100, rel.score + 1);
          adjustTrust(rel, 1);
        }
        if ((rel.nonAggressionTurns ?? 0) > 0) {
          rel.score = Math.min(100, rel.score + 1);
          adjustTrust(rel, 2);
        }
        if (rel.militaryAccess) {
          adjustTrust(rel, 1);
        }
        if (rel.allied) {
          rel.score = Math.min(100, rel.score + 1);
          adjustTrust(rel, 2);
        }

        if (!rel.allied) {
          const a = rel.nationA;
          const b = rel.nationB;
          const coreDispute = Object.values(state.cities).some(
            (c) => (c.nationId === a && c.coreNationId === b) || (c.nationId === b && c.coreNationId === a)
          );
          const permRival =
            NATIONS[a]?.doctrine.permanentRivals?.includes(b) || NATIONS[b]?.doctrine.permanentRivals?.includes(a);
          const natAlly =
            NATIONS[a]?.doctrine.naturalAllies?.includes(b) || NATIONS[b]?.doctrine.naturalAllies?.includes(a);
          const rivals =
            NATIONS[a]?.doctrine.historicRivals.includes(b) || NATIONS[b]?.doctrine.historicRivals.includes(a);
          const sharedSphere = getSharedSpheres(a, b).length > 0;

          if (coreDispute) {
            rel.score = Math.max(-100, rel.score - 2);
          } else if (permRival && rel.score > -45 && state.turn % 2 === 0) {
            rel.score = Math.max(-100, rel.score - 1);
          } else if (natAlly && !permRival && rel.score < 35 && state.turn % 2 === 0) {
            rel.score = Math.min(100, rel.score + 1);
          } else if ((rivals || sharedSphere) && !rel.tradePact && (rel.nonAggressionTurns ?? 0) === 0 && rel.score > -25) {
            rel.score = Math.max(-100, rel.score - 1);
          }
        }
      }
    }

    if (rel.atWar) {
      if (rel.nationA === nationId) rel.warTurns += 1;
      // Koalisyon savaşı katkı sayacı
      const opponent = rel.nationA === nationId ? rel.nationB : rel.nationA;
      if (state.coalition && state.coalition.targetId === opponent && state.coalition.memberIds.includes(nationId)) {
        addCoalitionContribution(state, nationId, 3);
      }
    }
  }

  const coalLog = refreshEuropeanCoalition(state);
  if (coalLog) logs.push(coalLog);

  return logs;
}
