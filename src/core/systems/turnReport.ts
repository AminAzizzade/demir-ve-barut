import { BUILDINGS } from '../../data/buildings.js';
import { NATIONS } from '../../data/nations.js';
import { TECHNOLOGIES } from '../../data/technologies.js';
import { UNIT_TYPES } from '../../data/units.js';
import type { VisualActionEvent } from '../engine.js';
import { hexDistance } from '../hex/coords.js';
import type { GameState, HexCoord } from '../types.js';
import { areAtWar } from './diplomacy.js';

/** Önemlisi önce: özet bu sırayla yazılır */
const KINDS = ['city_lost', 'unit_lost', 'war', 'city_hit', 'unit_hit', 'peace', 'tech', 'building', 'unit_new'] as const;
export type FactKind = (typeof KINDS)[number];

export interface TurnFact {
  kind: FactKind;
  /** Birlik, şehir, teknoloji veya karşı ülke */
  id: string;
  name: string;
  coord?: HexCoord;
  /** Saldıran, alan veya ilişkisi değişen ülke */
  nationId?: string;
}

export interface TurnReport {
  turn: number;
  facts: TurnFact[];
  /** Benim hamlelerim dışında hazineye ve depoya giren veya çıkan */
  gold: number;
  food: number;
}

interface Snapshot {
  gold: number;
  food: number;
  techs: Set<string>;
  wars: Set<string>;
  units: Map<string, { name: string; coord: HexCoord; militia: boolean }>;
  cities: Map<string, { name: string; coord: HexCoord; level: number; shipyard: number; buildings: Map<string, number> }>;
  /** Bütün birliklerin ülkesi: saldıran, tur içinde yok olmuş olabilir */
  owners: Map<string, string>;
}

function takeSnapshot(state: GameState): Snapshot {
  const me = state.playerNationId;
  const n = state.nations[me];
  const snap: Snapshot = {
    gold: n?.gold ?? 0,
    food: n?.food ?? 0,
    techs: new Set(n?.unlockedTechs),
    wars: new Set(state.turnOrder.filter((id) => areAtWar(state, me, id))),
    units: new Map(),
    cities: new Map(),
    owners: new Map(),
  };
  for (const u of Object.values(state.units)) {
    snap.owners.set(u.id, u.nationId);
    if (u.nationId === me) snap.units.set(u.id, { name: u.customName || UNIT_TYPES[u.typeId].name, coord: { ...u.coord }, militia: Boolean(u.isHomelandMilitia) });
  }
  for (const c of Object.values(state.cities)) {
    if (c.nationId !== me) continue;
    snap.cities.set(c.id, {
      name: c.name,
      coord: { ...c.coord },
      level: c.level,
      shipyard: c.shipyardLevel ?? 0,
      buildings: new Map(c.buildings.map((b) => [b, c.buildingLevels?.[b] ?? 1])),
    });
  }
  return snap;
}

function nearestCity(state: GameState, coord: HexCoord): string {
  let name = '';
  let best = Infinity;
  for (const c of Object.values(state.cities)) {
    const d = hexDistance(c.coord, coord);
    if (d < best) [best, name] = [d, c.name];
  }
  return name;
}

/**
 * Ben oynamazken olanları biriktirir ve yeni turumda özetler. Yalnızca oyuncunun ekranındaki durumu karşılaştırır:
 * online maçta o durumda rakibin gizli bilgisi zaten yoktur.
 */
export class TurnWatch {
  private prev: Snapshot | null = null;
  private facts = new Map<string, TurnFact>();
  private gold = 0;
  private food = 0;

  /** Yeni oyun, kayıt yükleme veya maça giriş */
  reset(state: GameState): void {
    this.prev = takeSnapshot(state);
    this.facts.clear();
    this.gold = this.food = 0;
  }

  /** Değişikliği ben yaptım: haber değil */
  touch(state: GameState): void {
    this.prev = takeSnapshot(state);
  }

  /** Başkaları oynadı veya tur işlendi */
  pass(state: GameState, events: readonly VisualActionEvent[]): void {
    const prev = this.prev;
    const next = takeSnapshot(state);
    this.prev = next;
    if (!prev) return;
    const me = state.playerNationId;
    const add = (key: string, fact: TurnFact): void => void this.facts.set(key, fact);
    this.gold += next.gold - prev.gold;
    this.food += next.food - prev.food;

    const hitBy = new Map<string, string>();
    for (const e of events) {
      if (e.kind !== 'combat') continue;
      const by = prev.owners.get(e.attackerId) ?? next.owners.get(e.attackerId);
      if (by && by !== me) hitBy.set(e.defenderId, by);
    }

    for (const [id, u] of prev.units) {
      const nationId = hitBy.get(id);
      const now = next.units.get(id);
      // Süresi dolan vatan milisi dağılır, kayıp değildir
      if (!now && (nationId || !u.militia)) add(`unit:${id}`, { kind: 'unit_lost', id, name: u.name, coord: u.coord, nationId });
      else if (now && nationId) add(`unit:${id}`, { kind: 'unit_hit', id, name: now.name, coord: now.coord, nationId });
    }
    for (const [id, u] of next.units) {
      if (!prev.owners.has(id) && !u.militia) add(`unit:${id}`, { kind: 'unit_new', id, name: `${u.name} (${nearestCity(state, u.coord)})`, coord: u.coord });
    }

    for (const [id, c] of prev.cities) {
      const now = next.cities.get(id);
      const nationId = hitBy.get(id);
      if (!now) {
        add(`city:${id}`, { kind: 'city_lost', id, name: c.name, coord: c.coord, nationId: state.cities[id]?.nationId });
        continue;
      }
      if (nationId) add(`city:${id}`, { kind: 'city_hit', id, name: c.name, coord: c.coord, nationId });
      const built = (what: string, key: string): void => add(`built:${id}:${key}`, { kind: 'building', id, name: `${what} (${c.name})`, coord: c.coord });
      if (now.level > c.level) built(`Şehir seviyesi ${now.level}`, 'level');
      if (now.shipyard > c.shipyard) built(`Tersane seviyesi ${now.shipyard}`, 'shipyard');
      for (const [b, level] of now.buildings) {
        if (level <= (c.buildings.get(b) ?? 0)) continue;
        const name = BUILDINGS[b as keyof typeof BUILDINGS]?.name ?? b;
        built(level > 1 ? `${name} seviye ${level}` : name, b);
      }
    }

    for (const id of next.techs) if (!prev.techs.has(id)) add(`tech:${id}`, { kind: 'tech', id, name: TECHNOLOGIES[id]?.name ?? id });
    for (const id of state.turnOrder) {
      if (id === me || prev.wars.has(id) === next.wars.has(id)) continue;
      // Yıkılan ülkeyle savaşın düşmesi barış değildir
      if (next.wars.has(id)) add(`war:${id}`, { kind: 'war', id, name: NATIONS[id].name, nationId: id });
      else if (Object.values(state.cities).some((c) => c.nationId === id)) add(`war:${id}`, { kind: 'peace', id, name: NATIONS[id].name, nationId: id });
    }
  }

  /** Yeni turum başladı: birikenleri önem sırasıyla verir ve boşaltır */
  finish(state: GameState): TurnReport {
    const facts = [...this.facts.values()].sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
    const report = { turn: state.turn, facts, gold: Math.round(this.gold), food: Math.round(this.food) };
    this.facts.clear();
    this.gold = this.food = 0;
    return report;
  }
}

export interface ReportRow {
  kind: FactKind;
  text: string;
  /** Tek satırlık özet için */
  short: string;
  /** Satıra bastıkça sırayla gidilen yerler */
  facts: TurnFact[];
}

export const MAX_ROWS = 5;

const names = (facts: TurnFact[], by = false): string => {
  const list = facts.slice(0, 3).map((f) => (by && f.nationId ? `${f.name} (${NATIONS[f.nationId]?.name ?? f.nationId})` : f.name));
  return list.join(', ') + (facts.length > 3 ? ` +${facts.length - 3}` : '');
};

/** Aynı türden olayları tek satırda toplar. En çok beş satır. */
export function reportRows(report: TurnReport): ReportRow[] {
  const rows: ReportRow[] = [];
  for (const kind of KINDS) {
    const facts = report.facts.filter((f) => f.kind === kind);
    const n = facts.length;
    if (!n) continue;
    const [text, short] = {
      city_lost: [`${n > 1 ? `${n} şehir kaybettin` : 'Şehir kaybettin'}: ${names(facts, true)}`, n > 1 ? `${n} şehir kaybettin` : `${facts[0].name} düştü`],
      unit_lost: [`${n > 1 ? `${n} ordu kaybettin` : 'Ordu kaybettin'}: ${names(facts, true)}`, n > 1 ? `${n} ordu kaybettin` : 'Ordu kaybettin'],
      war: [`Yeni savaş: ${names(facts)}`, n > 1 ? `${n} yeni savaş` : `${facts[0].name} ile savaş`],
      city_hit: [`${n > 1 ? `${n} şehrin` : 'Şehrin'} saldırıya uğradı: ${names(facts, true)}`, `${n > 1 ? `${n} şehrin` : facts[0].name} saldırıya uğradı`],
      unit_hit: [`${n > 1 ? `${n} ordun` : 'Ordun'} saldırıya uğradı: ${names(facts, true)}`, `${n > 1 ? `${n} ordun` : 'Ordun'} saldırıya uğradı`],
      peace: [`Barış yapıldı: ${names(facts)}`, n > 1 ? `${n} barış` : `${facts[0].name} ile barış`],
      tech: [`Araştırma bitti: ${names(facts)}`, 'Araştırma bitti'],
      building: [`İnşaat bitti: ${names(facts)}`, n > 1 ? `${n} inşaat bitti` : 'İnşaat bitti'],
      unit_new: [`Asker hazır: ${names(facts)}`, n > 1 ? `${n} birlik hazır` : 'Asker hazır'],
    }[kind];
    rows.push({ kind, text, short, facts });
  }
  return rows.slice(0, MAX_ROWS);
}

/** Oyuncu hamle yapınca değişen sayı dizisi. Başkasının saldırısı bunu değiştirmez. */
export function moveMark(state: GameState): string {
  const me = state.playerNationId;
  const n = state.nations[me];
  let used = 0;
  for (const u of Object.values(state.units)) if (u.nationId === me) used += u.maxMp - u.mpLeft + Number(u.hasAttacked) * 100;
  return [n?.gold, n?.manpower, n?.industry, n?.food, n?.activeResearch?.techId, used.toFixed(1)].join('|');
}
