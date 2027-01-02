import type { GameState } from '../types.js';

/** Online oyuncuya gönderilen kayıt sayısı */
export const LOG_LIMIT = 30;
// Büyük haritada bir turda 25-30 kayıt yazılır. Günlük'te son birkaç tur görünsün.
const SOLO_LOG_LIMIT = 150;
// Online oyunda listede başka oyuncuların özel kayıtları da durur, herkese kendi payı kalsın
const ONLINE_LOG_LIMIT = 240;

/**
 * Günlüğe kayıt ekler. `owners` verilirse online oyunda kaydı yalnızca o ülkelerin oyuncuları görür.
 * Tek kişilik oyunda sahiplik tutulmaz, bütün kayıtlar görünür.
 */
export function writeLog(state: GameState, msg: string, owners: string[] | null = null): void {
  const online = Boolean(state.humanNationIds);
  if (online) {
    const list = (state.logOwners ??= []);
    while (list.length < state.logs.length) list.push(null); // Eski kayıtlarda sahiplik yoktur
    list.unshift(owners);
    list.length = Math.min(list.length, ONLINE_LOG_LIMIT);
  }
  const turns = (state.logTurns ??= []);
  while (turns.length < state.logs.length) turns.push(logTurn(state, turns.length));
  turns.unshift(state.turn);
  state.logs.unshift(msg);
  state.logs.length = turns.length = Math.min(state.logs.length, online ? ONLINE_LOG_LIMIT : SOLO_LOG_LIMIT);
}

/** Kaydın yazıldığı tur. Turu saklamayan eski kayıtlarda 0. */
export function logTurn(state: GameState, index: number): number {
  return state.logTurns?.[index] ?? (state.turn === 1 ? 1 : 0);
}
