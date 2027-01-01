import type { GameState } from '../types.js';

/** Bir oyuncunun gördüğü kayıt sayısı */
export const LOG_LIMIT = 30;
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
  state.logs.unshift(msg);
  state.logs.length = Math.min(state.logs.length, online ? ONLINE_LOG_LIMIT : LOG_LIMIT);
}
