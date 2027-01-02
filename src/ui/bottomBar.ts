import type { GameState, Unit } from '../core/types.js';
import { areAtWar } from '../core/systems/diplomacy.js';
import { d2Icon, ensureDivanSprite } from './divanSprite.js';
import { forgetHtml, setHtml } from './html.js';

export interface BarView {
  /** "Bu tur beklesin" denen birlikler */
  held: ReadonlySet<string>;
  /** Birlikler yürüyor veya ateş ediyor */
  busy: boolean;
  /** Online maçta şu an oynayamıyorsam nedeni */
  wait: string | null;
  /** Seçilebilecek araştırma var ve boşta */
  canResearch: boolean;
  /** Ordu beklerken Turu Bitir'e bir kez basıldı */
  warned: boolean;
  logOpen: boolean;
}

export interface BarCallbacks {
  onCouncil: () => void;
  onTech: () => void;
  onDiplomacy: () => void;
  onLog: () => void;
  onNextUnit: () => void;
  onEndTurn: () => void;
}

/** Bu tur hâlâ yürüyebilen ve emir bekleyen birlik mi */
export function needsOrder(state: GameState, u: Unit): boolean {
  return (
    u.nationId === state.playerNationId &&
    u.mpLeft >= 1 &&
    !u.hasAttacked &&
    u.routedTurns === 0 &&
    !u.upgradingTo &&
    !u.autoMarchTarget
  );
}

export function idleUnits(state: GameState, held: ReadonlySet<string>): Unit[] {
  return Object.values(state.units).filter((u) => needsOrder(state, u) && !held.has(u.id));
}

/** Tur şu an neden bitirilemiyor. Bitirilebiliyorsa null. */
export function endTurnBlock(state: GameState, view: Pick<BarView, 'busy' | 'wait'>): string | null {
  if (state.winnerNationId) return 'Oyun bitti';
  if (view.wait) return view.wait;
  if (state.activeEvent) return 'Önce kararını ver';
  if (state.pendingCrisis) return 'Önce krize karar ver';
  if (state.pendingOffer) return 'Önce teklifi yanıtla';
  if (view.busy) return 'Birlikler yürüyor';
  return null;
}

export interface NextAction {
  kind: 'crisis' | 'offer' | 'tech' | 'unit' | 'end';
  icon: string;
  title: string;
  sub: string;
}

/** Sağ alttaki büyük düğmenin gösterdiği en önemli iş */
export function nextAction(state: GameState, view: BarView): NextAction {
  const end: NextAction = { kind: 'end', icon: 'circle-check', title: 'Turu Bitir', sub: 'Bütün işler tamam' };
  if (state.winnerNationId || view.wait) return end;
  if (state.pendingCrisis) return { kind: 'crisis', icon: 'triangle-alert', title: 'Krize karar ver', sub: 'Devlet seni bekliyor' };
  if (state.pendingOffer) return { kind: 'offer', icon: 'mail', title: 'Teklifi yanıtla', sub: 'Elçi cevap bekliyor' };
  if (view.canResearch) return { kind: 'tech', icon: 'flask-conical', title: 'Araştırma seç', sub: 'Bilim boşa gidiyor' };
  const idle = idleUnits(state, view.held).length;
  if (idle > 0) return { kind: 'unit', icon: 'swords', title: `${idle} ordu bekliyor`, sub: 'Sıradakini göster' };
  return end;
}

/** Düğmeler her çizimde yenilenmez, bu yüzden güncel geri çağrıları buradan okur */
let live: BarCallbacks;

export function renderBottomBar(state: GameState, view: BarView, cb: BarCallbacks): void {
  live = cb;
  ensureDivanSprite();
  const bar = document.getElementById('bottom-bar')!;
  const wars = state.turnOrder.filter((id) => id !== state.playerNationId && areAtWar(state, state.playerNationId, id)).length;
  const next = nextAction(state, view);
  const block = endTurnBlock(state, view);
  const tab = (id: string, icon: string, name: string, badge = '', extra = '') =>
    `<button id="${id}" ${extra}>${d2Icon(icon, 19)}<span>${name}</span>${badge ? `<b class="bar-badge">${badge}</b>` : ''}</button>`;
  const endLabel = block ?? (view.warned ? 'Yine de bitir' : 'Turu Bitir');
  const endTip = block ?? 'Turu bitir (Boşluk tuşu)';

  const changed = setHtml(bar, `
    <nav class="bar-nav">
      ${tab('council-open', 'landmark', 'Devlet', state.pendingCrisis ? 'Kriz' : '')}
      ${tab('btn-tech', 'flask-conical', 'Teknoloji', '', view.canResearch ? 'class="research-idle"' : '')}
      ${tab('btn-diplomacy', 'handshake', 'Diplomasi', state.pendingOffer ? 'Teklif' : wars ? `${wars} savaş` : '')}
      ${tab('btn-log', 'scroll-text', 'Günlük', '', `aria-pressed="${view.logOpen}"`)}
    </nav>
    <div class="bar-act">
      ${
        next.kind === 'end'
          ? `<button id="btn-end-turn" class="smart-next-btn kind-end" title="${endTip}" ${block ? 'disabled' : ''}>
              <span class="sn-icon">${d2Icon(block ? 'hourglass' : next.icon, 20)}</span>
              <span class="sn-text"><strong class="end-label">${endLabel}</strong>${block ? '' : `<small>${next.sub}</small>`}</span>
            </button>`
          : `<button id="btn-end-turn" class="end-small ${view.warned ? 'warned' : ''}" title="${endTip}" ${block ? 'disabled' : ''}><span class="end-label">${endLabel}</span></button>
            <button id="btn-smart-next" class="smart-next-btn kind-${next.kind}">
              <span class="sn-icon">${d2Icon(next.icon, 20)}</span>
              <span class="sn-text"><strong>${next.title}</strong><small>${next.sub}</small></span>
            </button>`
      }
    </div>`);
  if (!changed) return;

  const on = (id: string, name: keyof BarCallbacks) => bar.querySelector(`#${id}`)?.addEventListener('click', () => live[name]());
  on('council-open', 'onCouncil');
  on('btn-tech', 'onTech');
  on('btn-diplomacy', 'onDiplomacy');
  on('btn-log', 'onLog');
  on('btn-end-turn', 'onEndTurn');
  on('btn-smart-next', ({ crisis: 'onCouncil', offer: 'onDiplomacy', tech: 'onTech', unit: 'onNextUnit', end: 'onEndTurn' } as const)[next.kind]);
}

/** Yapay zekâ oynarken ekran yeniden çizilmez, düğmenin yazısı burada değişir. Sonraki çizim eskisine döndürür. */
export function showTurnRunning(): void {
  const end = document.querySelector<HTMLButtonElement>('#btn-end-turn');
  if (!end) return;
  end.disabled = true;
  end.querySelector('.end-label')!.textContent = 'Rakipler oynuyor';
  forgetHtml(document.getElementById('bottom-bar')!);
}
