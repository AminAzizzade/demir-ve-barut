import { GameState } from '../types.js';
import { EVENT_TEMPLATES, toActiveEvent } from '../../data/events.js';

export function maybeTriggerPlayerEvent(state: GameState): void {
  if (state.activeEvent) return;
  const playerId = state.playerNationId;

  for (const tpl of EVENT_TEMPLATES) {
    if (state.triggeredEventIds.includes(tpl.id)) continue;
    if (tpl.canTrigger(state, playerId)) {
      state.activeEvent = toActiveEvent(tpl);
      state.triggeredEventIds.push(tpl.id);
      return;
    }
  }
}

export function resolveEventChoice(state: GameState, choiceId: string): string | null {
  if (!state.activeEvent) return null;
  const tpl = EVENT_TEMPLATES.find((t) => t.id === state.activeEvent?.id);
  const choice = tpl?.choices.find((c) => c.id === choiceId);
  if (!choice) return null;

  const log = choice.apply(state, state.playerNationId);
  state.activeEvent = null;
  return log;
}
