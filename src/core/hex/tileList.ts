import type { GameState, HexTile } from '../types.js';

const lists = new WeakMap<GameState['tiles'], HexTile[]>();

/**
 * Haritanın bütün kareleri. Harita maç boyunca büyüyüp küçülmez, yalnızca karelerin içi değişir.
 * Bu yüzden liste bir kez kurulur. Tur başına yüzlerce kez `Object.values` çağırmak pahalıydı.
 */
export function allTiles(state: GameState): HexTile[] {
  let list = lists.get(state.tiles);
  if (!list) lists.set(state.tiles, (list = Object.values(state.tiles)));
  return list;
}
