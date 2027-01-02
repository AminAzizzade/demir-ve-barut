import { getAllNationPowers, getHegemonRankings } from '../core/systems/diplomacy.js';
import { computeStanding } from '../core/systems/standing.js';
import { LOG_LIMIT, logTurn } from '../core/systems/gameLog.js';
import type { ArtilleryFacility, City, CommandedArmy, GameState, NationRuntime, Unit } from '../core/types.js';
import { TECHNOLOGIES } from '../data/technologies.js';

/**
 * Online oyunda bir oyuncunun neyi görebileceğini belirler. Haritadaki birlikler ve şehirler herkese açıktır.
 * Oyuncu ülkelerinin kaynakları, araştırması, üretimi, yedekleri ve ordu planları yalnızca sahibine gider.
 */

/**
 * Oyuncu ülkelerinin herkese açık alanları. Burada olmayan her alan gizlidir: `NationRuntime` içine eklenen yeni bir
 * alan, buraya yazılmadıkça rakibe gitmez.
 */
const PUBLIC_NATION_FIELDS = [
  'id', 'isAI', 'era', 'goldenAgeTurns', 'reputation', 'overlordId', 'vassalizedTurn', 'vassalBreachAgainst',
  'embargoedNations', 'completedProjects', 'selectedDoctrineId', 'generalStates', 'recentExpansionScore', 'capitalFallenTurns',
  'warSupport', 'revanchismPotential', 'revanchismTurns', 'homelandDefenseTurns', 'homelandDefenseUsed',
  'reparationsPayingTurns', 'reparationsTargetId', 'aiPosture',
] as const satisfies readonly (keyof NationRuntime)[];

const COMBAT_BRANCHES = new Set(['skirmisher', 'infantry', 'cavalry', 'artillery', 'naval', 'command']);
// Ulusal teknolojilerden muharebe hesabına girenler
const COMBAT_NATIONAL_TECHS = new Set([
  'ot_nizam_cedid', 'ot_muhendishane', 'ot_straits_defense', 'ot_sublime_doctrine',
  'pr_kriegsakademie', 'pr_dreyse', 'pr_blood_and_iron', 'pr_general_staff_reform',
  'uk_professional_army', 'uk_royal_naval_gunnery', 'uk_rule_britannia',
  'fr_grande_batterie', 'fr_grande_armee_doctrine', 'fr_corps_doctrine',
  'ru_cossack_traditions', 'ru_homeland_defense_tech', 'ru_motherland_doctrine',
  'au_hungarian_cav_academy', 'au_alpine_defense', 'au_habsburg_army_doctrine',
  'sp_guerrilla_doctrine', 'sp_atlantic_trade', 'sw_baltic_fleet', 'sw_northern_drill',
  'rh_federal_staff', 'it_mediterranean_ports', 'it_piedmont_reform',
]);

/** Tamamlanmış askerî teknolojiler açıktır: saldırı tahmini savunanın teknolojisini de hesaba katar. */
export function isPublicTech(id: string): boolean {
  return COMBAT_BRANCHES.has(TECHNOLOGIES[id]?.branch) || COMBAT_NATIONAL_TECHS.has(id);
}

const NO_INCOME = { goldIncome: 0, upkeep: 0, netGold: 0, manpowerIncome: 0, industryIncome: 0, scienceIncome: 0 };

function maskNation(n: NationRuntime): NationRuntime {
  const open: Record<string, unknown> = {};
  for (const key of PUBLIC_NATION_FIELDS) if (n[key] !== undefined) open[key] = n[key];
  return {
    ...(open as Partial<NationRuntime>),
    masked: true,
    gold: 0,
    manpower: 0,
    industry: 0,
    science: 0,
    unlockedTechs: n.unlockedTechs.filter(isPublicTech),
    activeResearch: null,
    lastSummary: NO_INCOME,
  } as NationRuntime;
}

function maskCity(c: City): City {
  if (!c.construction && !c.navalQueue?.length && !c.readyNavalUnitTypeId && !c.shipyardConstruction && !c.levelUpgrade) return c;
  return { ...c, construction: null, navalQueue: [], readyNavalUnitTypeId: null, shipyardConstruction: null, levelUpgrade: null };
}

function maskUnit(u: Unit): Unit {
  if (!u.autoMarchTarget && !u.landingTargetId && u.manualOverrideTurn === undefined) return u;
  return { ...u, autoMarchTarget: null, landingTargetId: undefined, manualOverrideTurn: undefined };
}

function maskFacility(f: ArtilleryFacility): ArtilleryFacility {
  if (!f.queue.length && !f.readyUnitTypeId && !f.construction) return f;
  return { ...f, queue: [], readyUnitTypeId: null, construction: null };
}

/** Ordunun kimlerden oluştuğu haritada görünür ve muharebe hesabına girer. Adı, hedefi ve emirleri gizlidir. */
function maskArmy(a: CommandedArmy): CommandedArmy {
  return {
    ...a, name: 'Ordu', formation: 'balanced', movementMode: 'balanced', controlMode: 'manual',
    frontId: null, targetCityId: null, targetCoord: null, createdTurn: 0, lastProgressTurn: 0,
  };
}

function mapValues<T extends { nationId: string }>(all: Record<string, T> | undefined, secret: ReadonlySet<string>, mask: (v: T) => T): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [id, v] of Object.entries(all ?? {})) out[id] = secret.has(v.nationId) ? mask(v) : v;
  return out;
}

/** Herkese aynı giden durum. `secret`: oyuncuların ülkeleri. Motorun durumunu değiştirmez. */
export function publicState(state: GameState, secret: ReadonlySet<string>): GameState {
  const { inboxes: _inboxes, offerQueue: _offers, logOwners: _owners, decisionLog: _decisions, firstTechDiscoverers: _first, ...open } = state;
  const nations: Record<string, NationRuntime> = {};
  const techSpread: Record<string, number> = {};
  for (const [id, n] of Object.entries(state.nations)) {
    nations[id] = secret.has(id) ? maskNation(n) : n;
    for (const t of n.unlockedTechs) techSpread[t] = (techSpread[t] ?? 0) + 1;
  }
  return {
    ...open,
    nations,
    cities: mapValues(state.cities, secret, maskCity),
    units: mapValues(state.units, secret, maskUnit),
    facilities: mapValues(state.facilities, secret, maskFacility),
    armies: mapValues(state.armies, secret, maskArmy),
    fronts: Object.fromEntries(Object.entries(state.fronts ?? {}).filter(([, f]) => !secret.has(f.nationId))),
    triggeredEventIds: [],
    activeCrises: [],
    logs: [],
    logTurns: [],
    // Ekranda gösterilen bu değerler gizli alanlardan hesaplanır, sonucu hazır gider
    publicPowers: Object.fromEntries(getAllNationPowers(state)),
    publicRankings: Object.fromEntries(getHegemonRankings(state).map((r) => [r.nationId, r])),
    techSpread,
  };
}

/**
 * Oyuncunun ortak durumun üzerine yazılan kendi kayıtları: gizli alanları dolu olan nesnelerinin tam hâli, günlüğü ve
 * taraf olduğu krizler. Anahtar, `statePatch` farklarındaki gibi bir veya iki parçadır.
 */
export function ownEntries(state: GameState, id: string, secret: ReadonlySet<string>): [key: string[], value: unknown][] {
  const shown = visibleLogs(state, id, secret);
  const out: [string[], unknown][] = [
    [['logs'], shown.map((i) => state.logs[i])],
    [['logTurns'], shown.map((i) => logTurn(state, i))],
    [['activeCrises'], (state.activeCrises ?? []).filter((c) => [c.initiatorId, c.targetId].includes(id) || ![c.initiatorId, c.targetId].some((n) => secret.has(n)))],
  ];
  if (!state.nations[id]) return out;
  out.push([['nations', id], state.nations[id]]);
  if (state.maxTurns) out.push([['standing'], computeStanding(state, id)]);
  const add = <T extends { nationId: string }>(field: string, all: Record<string, T> | undefined, mask: (v: T) => T | null): void => {
    for (const [key, v] of Object.entries(all ?? {})) if (v.nationId === id && mask(v) !== v) out.push([[field, key], v]);
  };
  add('cities', state.cities, maskCity);
  add('units', state.units, maskUnit);
  add('facilities', state.facilities, maskFacility);
  add('armies', state.armies, maskArmy);
  add('fronts', state.fronts, () => null);
  return out;
}

/** Oyuncunun görebildiği kayıtların sıra numaraları */
function visibleLogs(state: GameState, id: string, secret: ReadonlySet<string>): number[] {
  const out: number[] = [];
  for (let i = 0; i < state.logs.length && out.length < LOG_LIMIT; i++) {
    const owners = state.logOwners?.[i];
    if (!owners || owners.includes(id) || !owners.some((o) => secret.has(o))) out.push(i);
  }
  return out;
}

/** Oyuncunun gördüğü tam durum */
export function playerState(state: GameState, id: string, secret: ReadonlySet<string>): GameState {
  const view = publicState(state, secret) as unknown as Record<string, any>;
  for (const [key, value] of ownEntries(state, id, secret)) {
    if (key.length === 1) view[key[0]] = value;
    else view[key[0]][key[1]] = value;
  }
  return view as unknown as GameState;
}
