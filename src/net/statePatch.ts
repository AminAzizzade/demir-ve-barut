import type { GameState } from '../core/types.js';

/** Sunucunun gönderdiği fark. Anahtar tek parçaysa üst alan, iki parçaysa onun içindeki bir kayıttır. */
export interface StatePatch {
  /** Odanın ilk farkı bütün durumu içerir */
  full: boolean;
  from: number;
  to: number;
  set: [key: string[], value: unknown][];
  del: string[][];
}

/** Farkı ham duruma yerinde uygular. Boş bir nesneye uygulanan ilk fark tam durumu kurar. */
export function applyStatePatch(raw: Partial<GameState>, patch: StatePatch): void {
  const root = raw as Record<string, any>;
  for (const key of patch.del) {
    if (key.length === 1) delete root[key[0]];
    else if (root[key[0]]) delete root[key[0]][key[1]];
  }
  for (const [key, value] of patch.set) {
    if (key.length === 1) root[key[0]] = value;
    else root[key[0]][key[1]] = value;
  }
}
