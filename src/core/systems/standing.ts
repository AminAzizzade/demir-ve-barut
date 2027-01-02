import type { GameState } from '../types.js';

/** Bir ülkenin puanı ve puanın neyden geldiği */
export interface Score {
  cities: number;
  capitals: number;
  units: number;
  gold: number;
  total: number;
}

export interface Standing extends Score {
  rank: number;
  of: number;
}

export const SCORE_RULES = { cityLevel: 25, capital: 60, healthyUnit: 20, goldPerPoint: 50 } as const;

/** Tur sınırı dolunca kazananı belirleyen puan. Ekranda da bu gösterilir. */
export function nationScore(state: GameState, nationId: string): Score {
  const s: Score = { cities: 0, capitals: 0, units: 0, gold: Math.round((state.nations[nationId]?.gold ?? 0) / SCORE_RULES.goldPerPoint), total: 0 };
  for (const c of Object.values(state.cities)) {
    if (c.nationId !== nationId) continue;
    s.cities += c.level * SCORE_RULES.cityLevel;
    if (c.isCapital) s.capitals += SCORE_RULES.capital;
  }
  for (const u of Object.values(state.units)) {
    if (u.nationId === nationId) s.units += Math.round((u.hp / Math.max(1, u.maxHp)) * SCORE_RULES.healthyUnit);
  }
  s.total = s.cities + s.capitals + s.units + s.gold;
  return s;
}

/** En yüksek puanlı ülke. Eşitlikte sırası önce olan öndedir. */
export function scoreLeader(state: GameState): string {
  let best = state.turnOrder[0];
  let bestScore = -1;
  for (const id of state.turnOrder) {
    const { total } = nationScore(state, id);
    if (total > bestScore) {
      bestScore = total;
      best = id;
    }
  }
  return best;
}

export function computeStanding(state: GameState, nationId: string): Standing {
  const mine = nationScore(state, nationId);
  const at = state.turnOrder.indexOf(nationId);
  const ahead = state.turnOrder.filter((id, i) => {
    if (id === nationId) return false;
    const { total } = nationScore(state, id);
    return total > mine.total || (total === mine.total && i < at);
  });
  return { ...mine, rank: ahead.length + 1, of: state.turnOrder.length };
}

/** Online maçta rakibin altını gizlidir ve 0 görünür: sırayı sunucu hesaplar ve hazır gönderir. */
export function playerStanding(state: GameState): Standing {
  return state.standing ?? computeStanding(state, state.playerNationId);
}
