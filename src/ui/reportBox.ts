import { FactKind, ReportRow, reportRows, TurnFact, TurnReport } from '../core/systems/turnReport.js';
import { escapeHtml, forgetHtml, setHtml } from './html.js';
import { resIcon } from './icons.js';

const TONE: Record<FactKind, string> = {
  city_lost: 'bad', unit_lost: 'bad', war: 'bad', city_hit: 'bad', unit_hit: 'bad',
  peace: 'good', tech: 'good', building: 'good', unit_new: 'good',
};

export interface ReportCallbacks {
  onPick: (fact: TurnFact) => void;
  onClose: () => void;
}

let shown: TurnReport | null = null;
/** Tek satırlık özet açıldı mı */
let expanded = false;
/** Aynı satıra basıldıkça sıradaki yere gidilir */
let visits = new Map<FactKind, number>();

const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** Tur başındaki küçük özet. `compact`: canlı maçta ve telefonda tek satır. */
export function renderReportBox(report: TurnReport | null, compact: boolean, cb: ReportCallbacks): void {
  const box = document.getElementById('turn-report');
  if (!box) return;
  box.classList.toggle('hidden', !report);
  if (!report) return;
  if (report !== shown) {
    shown = report;
    forgetHtml(box); // Yazı aynı kalsa da düğmeler yeni özetin yerlerine gitsin
    expanded = false;
    visits = new Map();
  }
  const rows = reportRows(report);
  const line = compact && !expanded;
  box.classList.toggle('one-line', line);
  const close = '<button class="tr-close" aria-label="Tur özetini kapat">✕</button>';
  const changed = setHtml(
    box,
    line
      ? `<button class="tr-line ${rows.length ? TONE[rows[0].kind] : ''}" aria-expanded="false">${escapeHtml(rows.map((r) => r.short).join(' · ') || 'Önemli bir olay olmadı')}</button>${close}`
      : `<div class="tr-head"><strong>Tur ${report.turn}</strong><span>${resIcon('gold')} ${signed(report.gold)}</span><span>${resIcon('food')} ${signed(report.food)}</span>${close}</div>
      ${rows.map((r, i) => `<button class="tr-row ${TONE[r.kind]}" data-row="${i}">${escapeHtml(r.text)}</button>`).join('') || '<p>Önemli bir olay olmadı.</p>'}`,
  );
  if (!changed) return;
  const pick = (row: ReportRow): void => {
    const step = visits.get(row.kind) ?? 0;
    visits.set(row.kind, step + 1);
    if (compact) expanded = false; // Gidilen yer görünsün
    cb.onPick(row.facts[step % row.facts.length]);
  };
  box.querySelector('.tr-close')!.addEventListener('click', cb.onClose);
  box.querySelector('.tr-line')?.addEventListener('click', () => {
    if (rows.length === 1) return pick(rows[0]);
    expanded = true;
    renderReportBox(report, compact, cb);
  });
  box.querySelectorAll<HTMLElement>('.tr-row').forEach((el) => el.addEventListener('click', () => pick(rows[Number(el.dataset.row)])));
}
