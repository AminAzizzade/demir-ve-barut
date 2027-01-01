import type { DiplomaticCrisis, GameState, PendingDiplomaticOffer } from '../types.js';

/**
 * Oyuncuya sorulan kararlar (teklif, kriz, olay) durumda tek bir yerde durur ve `playerNationId` ülkesine aittir.
 * Online oyunda diğer insan oyuncuların kararları, sıraları gelene kadar `inboxes` içinde bekler.
 */
export function isHuman(state: GameState, nationId: string): boolean {
  return state.humanNationIds ? state.humanNationIds.includes(nationId) : nationId === state.playerNationId;
}

export function humanIds(state: GameState): string[] {
  return state.humanNationIds ?? [state.playerNationId];
}

/** Ülkenin bekleyen başka teklifi veya olayı yoksa yeni teklif gönderilebilir. */
export function canReceiveOffer(state: GameState, nationId: string): boolean {
  if (nationId === state.playerNationId) return !state.pendingOffer && !state.activeEvent;
  const box = state.inboxes?.[nationId];
  return !box?.pendingOffer && !box?.activeEvent;
}

export function deliverOffer(state: GameState, nationId: string, offer: PendingDiplomaticOffer): void {
  if (nationId === state.playerNationId) state.pendingOffer = offer;
  else ((state.inboxes ??= {})[nationId] ??= {}).pendingOffer = offer;
}

/** İki farklı insan oyuncu arasındaki anlaşmada kararı motor değil karşı oyuncu verir. */
export function betweenHumans(state: GameState, a: string, b: string): boolean {
  return a !== b && Boolean(state.humanNationIds?.includes(a) && state.humanNationIds.includes(b));
}
export const HUMAN_DECIDES = 'Kararı karşı oyuncu verir';

/** Aynı oyuncudan aynı türde yanıtlanmamış teklif varsa yenisi gönderilmez. */
export function sendToHuman(state: GameState, nationId: string, offer: PendingDiplomaticOffer): boolean {
  const current = nationId === state.playerNationId ? state.pendingOffer : state.inboxes?.[nationId]?.pendingOffer;
  const queue = ((state.offerQueue ??= {})[nationId] ??= []);
  if ([current, ...queue].some((o) => o?.fromNationId === offer.fromNationId && o.kind === offer.kind)) return false;
  if (canReceiveOffer(state, nationId)) deliverOffer(state, nationId, offer);
  else queue.push(offer);
  return true;
}

/** Karar penceresi boşalınca sıradaki oyuncu teklifini açar. */
export function showNextOffer(state: GameState): void {
  if (state.pendingOffer || state.activeEvent) return;
  const next = state.offerQueue?.[state.playerNationId]?.shift();
  if (next) state.pendingOffer = next;
}

/** Ülke zaten başka bir krizi yanıtlıyorsa bu kriz `activeCrises` içinde sırasını bekler. */
export function deliverCrisis(state: GameState, nationId: string, crisis: DiplomaticCrisis): void {
  if (nationId === state.playerNationId) state.pendingCrisis ??= crisis;
  else ((state.inboxes ??= {})[nationId] ??= {}).pendingCrisis ??= crisis;
}

export function clearCrisis(state: GameState, crisisId: string): void {
  if (state.pendingCrisis?.id === crisisId) state.pendingCrisis = null;
  for (const box of Object.values(state.inboxes ?? {})) {
    if (box.pendingCrisis?.id === crisisId) box.pendingCrisis = null;
  }
}

/** Online oyunda sıra başka bir insana geçerken herkesin kararını kendisinde tutar. */
export function switchPlayer(state: GameState, nationId: string): void {
  if (nationId === state.playerNationId) return;
  const boxes = (state.inboxes ??= {});
  boxes[state.playerNationId] = {
    pendingOffer: state.pendingOffer ?? null,
    pendingCrisis: state.pendingCrisis ?? null,
    activeEvent: state.activeEvent ?? null,
  };
  const next = boxes[nationId];
  delete boxes[nationId];
  state.playerNationId = nationId;
  state.pendingOffer = next?.pendingOffer ?? null;
  state.pendingCrisis = next?.pendingCrisis ?? null;
  state.activeEvent = next?.activeEvent ?? null;
  showNextOffer(state);
}

/** Elenen oyuncuyu yapay zekâya bırakır. Geriye kalan insan sayısını döndürür. */
export function removeHuman(state: GameState, nationId: string): number {
  state.nations[nationId].isAI = true;
  const left = (state.humanNationIds ?? []).filter((id) => id !== nationId);
  state.humanNationIds = left;
  if (nationId === state.playerNationId) {
    if (left.length) switchPlayer(state, left[0]);
    else {
      state.pendingOffer = null;
      state.pendingCrisis = null;
      state.activeEvent = null;
    }
  }
  delete state.inboxes?.[nationId];
  delete state.offerQueue?.[nationId];
  return left.length;
}

/** Yapay zekânın vekâlet ettiği ülkeyi geri dönen oyuncusuna verir. */
export function restoreHuman(state: GameState, nationId: string): void {
  state.nations[nationId].isAI = false;
  state.humanNationIds = state.turnOrder.filter((id) => id === nationId || state.humanNationIds?.includes(id));
}
