import type { GameState, HexCoord } from '../core/types.js';
import { hexDistance, hexKey } from '../core/hex/coords.js';
import { getUnitAt } from '../core/hex/pathfinding.js';
import { playerStanding, SCORE_RULES } from '../core/systems/standing.js';
import { UNIT_TYPES } from '../data/units.js';

/** Haritadaki Hedef kutusunun yazısı */
export function goalText(state: GameState): { title: string; line: string } {
  if (state.maxTurns) {
    const s = playerStanding(state);
    return { title: `${state.maxTurns}. turda en yüksek puan`, line: `Sıran ${s.rank}/${s.of} · ${s.total} puan` };
  }
  const capitals = Object.values(state.cities).filter((c) => c.isCapital);
  const mine = capitals.filter((c) => c.nationId === state.playerNationId).length;
  return { title: 'Bütün başkentleri al', line: `Şu an ${mine}/${capitals.length} başkent sende` };
}

let goalOpen = false;

export function renderGoalBox(state: GameState): void {
  const box = document.getElementById('goal-box');
  if (!box) return;
  box.classList.toggle('hidden', Boolean(state.winnerNationId));
  const { title, line } = goalText(state);
  let detail = '';
  if (goalOpen && state.maxTurns) {
    const s = playerStanding(state);
    const row = (name: string, value: number, rule: string) => `<div><span>${name}<small>${rule}</small></span><b>${value}</b></div>`;
    detail = `<div class="goal-detail">
      ${row('Şehirler', s.cities, `seviye başına ${SCORE_RULES.cityLevel}`)}
      ${row('Başkentler', s.capitals, `her biri ${SCORE_RULES.capital}`)}
      ${row('Birlikler', s.units, `canı tam olan ${SCORE_RULES.healthyUnit}`)}
      ${row('Altın', s.gold, `her ${SCORE_RULES.goldPerPoint} altına 1`)}
      <div class="goal-total"><span>Toplam puanın</span><b>${s.total}</b></div>
      <p>Bütün başkentleri alan, turu beklemeden kazanır.</p>
    </div>`;
  } else if (goalOpen) {
    const left = Object.values(state.cities).filter((c) => c.isCapital && c.nationId !== state.playerNationId).map((c) => c.name);
    detail = `<div class="goal-detail"><p>Kalan başkentler: ${left.join(', ')}.</p><p>Başkenti düşen ülke, şehri ve ordusu kaldıkça 3 tur daha direnir.</p></div>`;
  }
  box.innerHTML = `<button id="goal-toggle" aria-expanded="${goalOpen}"><small>Hedef</small><strong>${title}</strong><span>${line}</span></button>${detail}`;
  box.querySelector('#goal-toggle')!.addEventListener('click', () => {
    goalOpen = !goalOpen;
    renderGoalBox(state);
  });
}

export interface GuideFlags {
  dismissed: boolean;
  unitMoved: boolean;
  cityWorked: boolean;
  turnEnded: boolean;
}

export interface GuideView {
  selectedUnitId: string | null;
  /** Seçili ordunun gidebileceği kareler */
  reachable: ReadonlyMap<string, number>;
  /** Boşta bilim var ve seçilebilecek araştırma var */
  techReady: boolean;
  techOpen: boolean;
  touch: boolean;
}

export interface GuideStep {
  id: 'army' | 'move' | 'tech' | 'city' | 'turn';
  no: number;
  label: string;
  hint: string;
  /** Haritada parlayacak kare */
  coord: HexCoord | null;
  /** Parlayacak düğmeler */
  glow: string;
}

/** İlk tur rehberinin sıradaki tek adımı. Bitince veya kapatılınca null. */
export function guideStep(state: GameState, flags: GuideFlags, view: GuideView): GuideStep | null {
  if (flags.dismissed || state.winnerNationId) return null;
  const me = state.playerNationId;
  const tap = view.touch ? 'dokun' : 'tıkla';
  const myCities = Object.values(state.cities).filter((c) => c.nationId === me);
  const home = myCities.find((c) => c.isCapital) ?? myCities[0];
  const near = (c: HexCoord) => (home ? hexDistance(c, home.coord) : 0);

  if (!flags.unitMoved) {
    const selected = view.selectedUnitId ? state.units[view.selectedUnitId] : undefined;
    if (selected?.nationId === me && view.reachable.size > 0) {
      const free = [...view.reachable.keys()]
        .map((key) => state.tiles[key])
        .filter((t) => t && t.terrain !== 'water' && !t.cityId && hexKey(t.coord) !== hexKey(selected.coord) && !getUnitAt(state, t.coord))
        // Telefonda panel alttan açılır: üstteki kareler her boyda görünür
        .sort((a, b) => hexDistance(a.coord, selected.coord) - hexDistance(b.coord, selected.coord) || a.coord.r - b.coord.r);
      return { id: 'move', no: 2, label: 'Orduyu yürüt', hint: `Parlayan mavi kareye ${tap}.`, coord: free[0]?.coord ?? null, glow: '' };
    }
    const army = Object.values(state.units)
      .filter((u) => u.nationId === me && u.mpLeft >= 1 && u.routedTurns === 0 && UNIT_TYPES[u.typeId].unitClass !== 'naval')
      .sort((a, b) => near(a.coord) - near(b.coord))[0];
    return { id: 'army', no: 1, label: 'Bir ordunu seç', hint: `Haritada parlayan orduya ${tap}.`, coord: army?.coord ?? null, glow: '' };
  }
  if (view.techReady) {
    return view.techOpen
      ? { id: 'tech', no: 3, label: 'Araştırma seç', hint: 'Bir teknoloji seç, sonra parlayan düğmeye bas.', coord: null, glow: '#dv-research-go' }
      : { id: 'tech', no: 3, label: 'Araştırma seç', hint: 'Parlayan Teknoloji düğmesine bas.', coord: null, glow: '#btn-tech' };
  }
  if (!flags.cityWorked && home) {
    // Seçili ordunun yürüyebildiği şehre tıklamak orduyu oraya götürür, o şehir gösterilmez
    const empty = myCities.filter((c) => !getUnitAt(state, c.coord) && !view.reachable.has(hexKey(c.coord))).sort((a, b) => near(a.coord) - near(b.coord))[0];
    return {
      id: 'city', no: 4, label: 'Şehirde bir iş yap',
      hint: `Parlayan şehre ${empty ? '' : 'iki kez '}${tap}. İçeride bina kur, asker al veya vergiyi değiştir.`,
      coord: (empty ?? home).coord, glow: '[data-d2-tab="build"], [data-d2-tab="recruit"]',
    };
  }
  if (!flags.turnEnded) {
    return { id: 'turn', no: 5, label: 'Turu bitir', hint: 'Hazır olunca parlayan düğmeye bas.', coord: null, glow: '#btn-end-turn' };
  }
  return null;
}

export function renderGuideCard(step: GuideStep | null, cb: { onShow: () => void; onDismiss: () => void }): void {
  const card = document.getElementById('onboarding-card');
  if (!card) return;
  for (const el of document.querySelectorAll('.guide-glow')) el.classList.remove('guide-glow');
  card.classList.toggle('hidden', !step);
  if (!step) return;
  if (step.glow) for (const el of document.querySelectorAll(step.glow)) el.classList.add('guide-glow');
  card.innerHTML = `
    <div class="ob-head"><span class="ob-progress">${step.no}/5</span><strong>${step.label}</strong>
      <button id="btn-ob-dismiss" title="Rehberi kapat" aria-label="Rehberi kapat">✕</button></div>
    <p>${step.hint}</p>
    ${step.coord ? '<button id="btn-ob-show">Göster</button>' : ''}`;
  card.querySelector('#btn-ob-dismiss')!.addEventListener('click', cb.onDismiss);
  card.querySelector('#btn-ob-show')?.addEventListener('click', cb.onShow);
}
