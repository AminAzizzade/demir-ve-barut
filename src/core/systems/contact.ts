import type { GameState, HexCoord, Unit } from '../types.js';
import { UNIT_TYPES } from '../../data/units.js';
import { hexDistance, hexKey, hexNeighbors } from '../hex/coords.js';
import { areAtWar } from './diplomacy.js';

/**
 * Temas kuralı (yalnızca canlı mod): savaşta olduğu bir düşman kara birliğine bitişik birlik temastadır.
 * Temastaki birlik bir turda en çok 1 kare yürür ve ayrılırken canının %10'unu kaybeder. Saldırmak serbesttir.
 * Canlı modda hamleler anında uygulanır. Bu kural olmasa hızlı davranan oyuncu saldırıdan bedelsiz kaçardı.
 */
const CONTACT_LOSS = 0.1;

const onLand = (u: Unit): boolean => !u.embarked && UNIT_TYPES[u.typeId]?.unitClass !== 'naval';

export function inContact(state: GameState, unit: Unit, unitByHex?: Map<string, Unit>): boolean {
  if (!state.liveMode || !onLand(unit)) return false;
  const threatens = (u: Unit | undefined): boolean => Boolean(u && onLand(u) && areAtWar(state, unit.nationId, u.nationId));
  if (unitByHex) return hexNeighbors(unit.coord).some((n: HexCoord) => threatens(unitByHex.get(hexKey(n))));
  return Object.values(state.units).some((u) => hexDistance(u.coord, unit.coord) === 1 && threatens(u));
}

/** Temastan ayrılan birlik o tur bir daha yürüyemez. */
export function pinnedThisTurn(state: GameState, unit: Unit): boolean {
  return Boolean(state.liveMode && unit.leftContactTurn === state.turn);
}

/** Temastan ayrılmanın can bedeli. Birliği yok etmez. */
export function contactLoss(unit: Unit): number {
  return Math.min(unit.hp - 1, Math.ceil(unit.hp * CONTACT_LOSS));
}

/** Birlik temastan ayrılınca çağrılır. Kaybı döndürür. */
export function payContactLoss(state: GameState, unit: Unit): number {
  const loss = contactLoss(unit);
  unit.hp -= loss;
  unit.mpLeft = 0;
  unit.leftContactTurn = state.turn;
  return loss;
}
