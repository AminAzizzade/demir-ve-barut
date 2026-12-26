import { militaryPreview } from '../core/systems/militaryTech.js';
import { heading, meter, repaint } from './divan.js';
import { EraNumber, GameState, TechBranch, TechDef } from '../core/types.js';
import { NATIONS } from '../data/nations.js';
import { UNIT_TYPES } from '../data/units.js';
import { BUILDINGS } from '../data/buildings.js';
import { BRANCH_LABELS, ERA_NAMES, TECHNOLOGIES } from '../data/technologies.js';
import {
  getTechNetGainNote,
  canResearchTech,
  computeResearchRate,
  estimateTechTurnsRemaining,
  getActiveResearches,
  getAvailableTechsForNation,
  getEffectiveTechGoldCost,
  getEffectiveTechScienceCost,
  getEraProgressInfo,
  getMissingPrereqs,
  getPerSlotResearchRate,
  getResearchSlotCapacity,
  getTechPrerequisiteIds,
  isEraUnlocked,
} from '../core/systems/tech.js';

export type TechViewTab = 'universal' | 'national';

export interface TechModalCallbacks {
  onClose: () => void;
  onSetTab: (tab: TechViewTab) => void;
  onResearchTech: (techId: string) => void;
}

const UNIVERSAL_BRANCHES: TechBranch[] = [
  'infantry',
  'skirmisher',
  'cavalry',
  'artillery',
  'naval',
  'command',
  'industry',
  'economy',
  'logistics',
  'science',
  'agriculture',
];

const BRANCH_ICON: Record<TechBranch, string> = {
  infantry: '🪖',
  skirmisher: '🎯',
  cavalry: '🐎',
  artillery: '💣',
  naval: '⚓',
  command: '🎖',
  industry: '⚙',
  economy: '💰',
  logistics: '📦',
  science: '📚',
  agriculture: '🌾',
  national: '★',
};

const ERAS: EraNumber[] = [1, 2, 3, 4];
const ROMAN_ERA = ['I', 'II', 'III', 'IV'];

let branchFilter = '';
let onlyReady = false;
const picked = { universal: '', national: '' };

export function selectCompletedTech(tech: TechDef): TechViewTab {
  const tab = tech.nationId ? 'national' : 'universal';
  onlyReady = false;
  branchFilter = '';
  picked[tab] = tech.id;
  return tab;
}

export function renderModernTechModal(
  techEl: HTMLElement,
  state: GameState,
  isOpen: boolean,
  activeTab: TechViewTab,
  cb: TechModalCallbacks
): void {
  if (!isOpen) {
    techEl.classList.add('hidden');
    return;
  }

  const nationId = state.playerNationId;
  const player = state.nations[nationId];
  const nation = NATIONS[nationId];
  const allTechs = getAvailableTechsForNation(nationId);
  const universalTechs = allTechs.filter((t) => !t.nationId);
  const nationalTechs = allTechs.filter((t) => t.nationId === nationId);
  const rate = computeResearchRate(state, nationId);
  const slotCap = getResearchSlotCapacity(state, nationId);
  const activeList = getActiveResearches(player);
  const activeMap = new Map(activeList.map((a) => [a.techId, a]));
  const perSlotRate = getPerSlotResearchRate(state, nationId, Math.max(1, activeList.length));
  const activeRes = activeList[0] ?? null;
  const activeDef = activeRes ? TECHNOLOGIES[activeRes.techId] : null;
  const pctOf = (a: { techId: string; progress?: number; targetCost?: number }): number => {
    const p = Math.round(a.progress ?? player.techProgress?.[a.techId] ?? 0);
    const tg = a.targetCost ?? getEffectiveTechScienceCost(state, nationId, a.techId);
    return Math.min(100, Math.round((p / Math.max(1, tg)) * 100));
  };
  const activePct = activeRes ? pctOf(activeRes) : 0;

  const national = activeTab === 'national';
  if (!universalTechs.some((t) => t.branch === branchFilter)) branchFilter = '';

  const done = (t: TechDef) => player.unlockedTechs.includes(t.id);
  const ready = (t: TechDef) => !done(t) && canResearchTech(state, nationId, t.id);
  const count = (list: TechDef[]) => `${list.filter(done).length}/${list.length}`;

  const baseList = national ? nationalTechs : universalTechs.filter((t) => !branchFilter || t.branch === branchFilter);
  const visibleList = onlyReady && !national ? baseList.filter((t) => ready(t) || activeMap.has(t.id)) : baseList;

  const selected =
    visibleList.find((t) => t.id === picked[activeTab]) ??
    baseList.find((t) => t.id === picked[activeTab]) ??
    visibleList.find((t) => t.id === activeDef?.id) ??
    visibleList.find((t) => ready(t)) ??
    visibleList[0] ??
    baseList[0];

  const nextEra = ([2, 3, 4] as const).find((e) => !isEraUnlocked(state, nationId, e));
  const eraInfo = nextEra ? getEraProgressInfo(state, nationId, nextEra) : null;
  const readyCount = universalTechs.filter(ready).length;

  const renderCard = (t: TechDef): string => {
    const isDone = done(t);
    const activeEntry = activeMap.get(t.id);
    const isStudying = Boolean(activeEntry);
    const isReady = ready(t);
    const cls = isDone ? 'done' : isStudying ? 'studying' : isReady ? 'ready' : 'locked';
    const ico = isDone ? '✓' : isStudying ? '◷' : isReady ? '○' : '🔒';
    const sci = getEffectiveTechScienceCost(state, nationId, t.id);
    const turns = rate > 0 ? `${estimateTechTurnsRemaining(state, nationId, t.id)}t` : '—';
    const raceBadge = !isDone && !t.nationId && !(state.firstTechDiscoverers?.[t.id]) ? ' 🏆' : '';
    const sub = isDone
      ? 'Tamamlandı'
      : isStudying
        ? `%${pctOf(activeEntry!)} · ${turns}`
        : `${sci} Bilim · ${turns}${raceBadge}`;
    return `<button data-tech="${t.id}" class="tv-card ${cls} ${selected?.id === t.id ? 'selected' : ''}" aria-pressed="${selected?.id === t.id}">
      <div class="tv-card-top"><span class="tv-status-ico">${ico}</span><strong>${t.name}</strong></div>
      <div class="tv-card-sub">${sub}</div>
    </button>`;
  };

  const rowsHtml = national
    ? ERAS.map((e) => {
        const list = nationalTechs.filter((t) => t.era === e);
        if (!list.length) return '';
        return `<div class="tv-nat-row">
          <div class="tv-branch-cell"><strong>Çağ ${ROMAN_ERA[e - 1]}</strong><small>${ERA_NAMES[e].split(': ')[1] ?? ''}</small></div>
          <div class="tv-nat-cards">${list.map(renderCard).join('')}</div>
        </div>`;
      }).join('')
    : UNIVERSAL_BRANCHES.map((branch) => {
        const branchAll = universalTechs.filter((t) => t.branch === branch);
        if (!branchAll.length || (branchFilter && branchFilter !== branch)) return '';
        const branchShown = onlyReady ? branchAll.filter((t) => ready(t) || activeMap.has(t.id)) : branchAll;
        if (onlyReady && branchShown.length === 0) return '';
        const lbl = branch === 'agriculture' ? 'Tarım & Erzak' : BRANCH_LABELS[branch].label;
        return `<div class="tv-row">
          <div class="tv-branch-cell">
            <strong>${BRANCH_ICON[branch]} ${lbl}</strong>
            <small>${count(branchAll)} açık</small>
          </div>
          ${ERAS.map((e) => {
            const cellTechs = branchShown.filter((t) => t.era === e);
            return `<div class="tv-era-col">${cellTechs.length ? cellTechs.map(renderCard).join('') : '<span class="tv-empty-dash">—</span>'}</div>`;
          }).join('')}
        </div>`;
      }).join('');

  techEl.classList.remove('hidden');
  techEl.innerHTML = `<div class="divan cv-root tv-root">
    ${heading('Teknoloji ve Doktrin', 't', activeTab, [
      ['universal', `Evrensel Ağaç (${count(universalTechs)})`, 'book'],
      ['national', `Ulusal Doktrin (${count(nationalTechs)})`, 'cav'],
    ])}

    <div class="tv-kpi-bar">
      <div class="cv-kpi"><span>🏛 Devlet</span><b>${nation.name}</b><small>Çağ ${ROMAN_ERA[player.era - 1]}</small></div>
      <div class="cv-kpi"><span>📚 Bilim Hızı</span><b class="info">+${rate} / tur</b><small>${activeList.length > 1 ? `Slot başı +${perSlotRate}/t` : 'Üniversite & Akademiler'}</small></div>
      <div class="cv-kpi wide">
        <div class="cv-kpi-top">
          <span>🔬 Aktif Araştırma (${activeList.length}/${slotCap} Slot)</span>
          <b class="${activeList.length ? 'good' : 'bad'}">${
            activeList.length
              ? activeList.map((a) => `${TECHNOLOGIES[a.techId]?.name ?? a.techId} (%${pctOf(a)})`).join(' · ')
              : 'Seçilmedi'
          }</b>
        </div>
        ${activeDef ? meter(activePct) : '<small>Soldan yeşil/hazır bir teknoloji seçip başlat (Üniversite ile 2-3 slot açılır)</small>'}
      </div>
      <div class="cv-kpi">
        <span>🗝 Sonraki Çağ</span>
        <b>${eraInfo ? `Çağ ${ROMAN_ERA[nextEra! - 1]}: ${eraInfo.count}/${eraInfo.required}` : 'Tümü Açık'}</b>
        <small>${eraInfo ? `En az ${eraInfo.minBranches} farklı dal` : 'Azami çağ'}</small>
      </div>
    </div>

    ${
      national
        ? ''
        : `<div class="tv-filter-bar">
            <button class="cv-chip ${!branchFilter && !onlyReady ? 'active' : ''}" data-branch="">Tümü</button>
            <button class="cv-chip ${onlyReady ? 'active' : ''}" data-ready-only="1">✅ Sadece Hazır (${readyCount})</button>
            ${UNIVERSAL_BRANCHES.filter((b) => universalTechs.some((t) => t.branch === b))
              .map(
                (b) =>
                  `<button class="cv-chip ${branchFilter === b ? 'active' : ''}" data-branch="${b}">${BRANCH_ICON[b]} ${
                    b === 'agriculture' ? 'Tarım & Erzak' : BRANCH_LABELS[b].label
                  }</button>`
              )
              .join('')}
          </div>`
    }

    <div class="tv-grid">
      <section class="frame cv-col tv-tree-pane">
        ${
          national
            ? `<div class="tv-doctrine-head">
                <h2>★ ${nation.name} Ulusal Doktrini</h2>
                <span class="cv-muted">${nation.doctrine.name}</span>
              </div>`
            : `<div class="tv-era-header">
                <div>Dal</div>
                ${ERAS.map(
                  (e) =>
                    `<div class="tv-era-head-cell ${isEraUnlocked(state, nationId, e) ? 'open' : ''}">Çağ ${ROMAN_ERA[e - 1]} · ${
                      ERA_NAMES[e].split(': ')[1] ?? ''
                    }</div>`
                ).join('')}
              </div>`
        }
        <div class="scroll-d tv-rows-scroll">
          ${rowsHtml || '<div class="cv-muted" style="padding:16px;text-align:center">Bu filtrede gösterilecek teknoloji yok.</div>'}
        </div>
        <div class="tv-legend">
          <span><b class="good">✓</b> Tamamlandı</span>
          <span><b style="color:#f4c768">◷</b> Araştırılıyor</span>
          <span><b class="info">○</b> Araştırmaya Hazır</span>
          <span class="cv-muted">🔒 Kilitli</span>
        </div>
      </section>

      <section class="frame scroll-d cv-col cv-detail-pane">
        ${selected ? renderTechDetail(state, nationId, selected) : '<div class="cv-muted">İncelemek için soldan bir teknoloji seçin.</div>'}
      </section>
    </div>
  </div>`;

  techEl.querySelector('#t-close')?.addEventListener('click', cb.onClose);
  techEl.querySelectorAll<HTMLButtonElement>('[data-branch]').forEach((b) => {
    b.onclick = () => {
      branchFilter = b.dataset.branch ?? '';
      if (!branchFilter) onlyReady = false;
      renderModernTechModal(techEl, state, isOpen, activeTab, cb);
    };
  });
  techEl.querySelector<HTMLButtonElement>('[data-ready-only]')?.addEventListener('click', () => {
    onlyReady = !onlyReady;
    renderModernTechModal(techEl, state, isOpen, activeTab, cb);
  });
  techEl.querySelectorAll<HTMLButtonElement>('[data-ttab]').forEach((b) => {
    b.onclick = () => cb.onSetTab(b.dataset.ttab as TechViewTab);
  });
  techEl.querySelectorAll<HTMLButtonElement>('[data-tech]').forEach((b) => {
    b.onclick = () => {
      picked[activeTab] = b.dataset.tech!;
      repaint(techEl, () => renderModernTechModal(techEl, state, isOpen, activeTab, cb));
      techEl.querySelector('.cv-detail-pane')?.scrollTo(0, 0);
    };
  });
  techEl.querySelector('[data-research]')?.addEventListener('click', () => {
    if (selected) cb.onResearchTech(selected.id);
  });
}

function renderTechDetail(state: GameState, nationId: string, t: TechDef): string {
  const player = state.nations[nationId];
  const done = player.unlockedTechs.includes(t.id);
  const isResearching = player.activeResearch?.techId === t.id;
  const canStart = canResearchTech(state, nationId, t.id);
  const missing = getMissingPrereqs(state, nationId, t.id);
  const prerequisites = getTechPrerequisiteIds(t.id).filter(
    id => TECHNOLOGIES[id].era >= t.era - 1 || t.requires?.includes(id) || !player.unlockedTechs.includes(id)
  );
  const eraOpen = isEraUnlocked(state, nationId, t.era);
  const sciCost = getEffectiveTechScienceCost(state, nationId, t.id);
  const goldCost = getEffectiveTechGoldCost(state, nationId, t.id);
  const saved = Math.round(player.techProgress?.[t.id] ?? 0);
  const pct = Math.min(100, Math.round((saved / Math.max(1, sciCost)) * 100));
  const estTurns = estimateTechTurnsRemaining(state, nationId, t.id);

  const unlocks: string[] = [];
  if (t.unlocksUnitIds) {
    for (const uid of t.unlocksUnitIds) {
      if (UNIT_TYPES[uid]) unlocks.push(`⚔ ${UNIT_TYPES[uid].name}`);
    }
  }
  for (const b of Object.values(BUILDINGS)) {
    if (b.requiredTechId === t.id) {
      unlocks.push(`🏗 ${b.name}`);
    }
  }

  let lockReason = '';
  if (!eraOpen) lockReason = `Çağ ${ROMAN_ERA[t.era - 1]} henüz açılmadı.`;
  else if (missing.length > 0) lockReason = `Ön koşul gerekli: ${missing.map((m) => m.name).join(', ')}`;
  else if (player.gold < goldCost) lockReason = `${goldCost} Altın gerekiyor.`;

  const nextTechs = Object.values(TECHNOLOGIES).filter(
    (v) => (!v.nationId || v.nationId === nationId) &&
      (v.requires?.includes(t.id) || (v.era === t.era + 1 && getTechPrerequisiteIds(v.id).includes(t.id)))
  );
  const milNote = militaryPreview(t.id);
  const netNote = !done ? getTechNetGainNote(state, nationId, t.id) : '';
  const branchLbl = t.nationId ? 'Ulusal Doktrin' : t.branch === 'agriculture' ? 'Tarım & Erzak' : BRANCH_LABELS[t.branch].label;

  return `
    <div class="cv-detail-head">
      <span class="cv-detail-icon">${BRANCH_ICON[t.branch] ?? '📘'}</span>
      <div>
        <h2>${t.name}</h2>
        <div class="cv-detail-tags">
          <span class="cv-pill gold">Çağ ${ROMAN_ERA[t.era - 1]}</span>
          <span class="cv-pill info">${branchLbl}</span>
          ${
            done
              ? '<span class="cv-pill good">✓ Tamamlandı</span>'
              : isResearching
                ? `<span class="cv-pill gold">◷ Araştırılıyor %${pct}</span>`
                : canStart
                  ? '<span class="cv-pill good">○ Hazır</span>'
                  : '<span class="cv-pill bad">🔒 Kilitli</span>'
          }
        </div>
      </div>
    </div>

    <p class="cv-detail-desc">${t.description}</p>

    ${milNote ? `<div class="cv-active-job">⚡ <b>Mekanik Etki:</b> ${milNote}</div>` : ''}
    ${netNote ? `<div class="cv-warn-text">ℹ ${netNote}</div>` : ''}

    ${
      unlocks.length > 0
        ? `<div class="tv-unlock-box">
            <div class="cv-sublabel">Açılan Birlik / Bina</div>
            <div class="cv-detail-tags">${unlocks.map((u) => `<span class="cv-pill good">${u}</span>`).join('')}</div>
          </div>`
        : ''
    }

    <div class="cv-detail-stats">
      <div class="cv-stat-line"><span>📚 Bilim Maliyeti</span><b>${sciCost} Bilim</b></div>
      ${goldCost > 0 ? `<div class="cv-stat-line"><span>💰 Altın Maliyeti</span><b class="${player.gold >= goldCost ? 'good' : 'bad'}">${goldCost} Altın</b></div>` : ''}
      ${!done ? `<div class="cv-stat-line"><span>⏱ Tahmini Süre</span><b>${estTurns} tur</b></div>` : ''}
      ${
        prerequisites.length > 0
          ? `<div class="cv-stat-line"><span>🔗 Ön Koşul</span><b>${prerequisites
              .map((rid) => {
                const ok = player.unlockedTechs.includes(rid);
                return `<span class="${ok ? 'good' : 'bad'}">${ok ? '✓' : '✕'} ${TECHNOLOGIES[rid]?.name ?? rid}</span>`;
              })
              .join(' · ')}</b></div>`
          : ''
      }
      ${
        nextTechs.length > 0
          ? `<div class="cv-stat-line"><span>➡ Sonraki Adım</span><b>${nextTechs.map((n) => n.name).join(', ')}</b></div>`
          : ''
      }
    </div>

    ${
      saved > 0 && !done
        ? `<div class="cv-pop-card">
            <div class="cv-kpi-top"><span>İlerleme</span><b>${saved} / ${sciCost} (%${pct})</b></div>
            ${meter(pct)}
          </div>`
        : ''
    }

    ${!done && !isResearching && !canStart ? `<div class="cv-warn-text">🔒 ${lockReason}</div>` : ''}

    <div class="cv-detail-actions">
      <button class="cta" data-research="${t.id}" ${canStart && !done && !isResearching ? '' : 'disabled'}>
        ${
          done
            ? '✓ Tamamlandı'
            : isResearching
              ? `◷ Araştırılıyor (${saved}/${sciCost})`
              : saved > 0
                ? '▶ Araştırmaya Devam Et'
                : '🔬 Araştırmayı Başlat'
        }
      </button>
    </div>
  `;
}
