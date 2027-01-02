import { militaryPreview } from '../core/systems/militaryTech.js';
import { repaint } from './divan.js';
import { D2_MOTIF, d2Icon, ensureDivanSprite } from './divanSprite.js';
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

const BRANCH_LUCIDE: Record<TechBranch, string> = {
  infantry: 'shield',
  skirmisher: 'crosshair',
  cavalry: 'swords',
  artillery: 'flame',
  naval: 'anchor',
  command: 'medal',
  industry: 'factory',
  economy: 'coins',
  logistics: 'truck',
  science: 'graduation-cap',
  agriculture: 'wheat',
  national: 'crown',
};

const ERAS: EraNumber[] = [1, 2, 3, 4];
const ROMAN_ERA = ['', 'I', 'II', 'III', 'IV'];
const LINE_HTML = `<div class="d2-line">${D2_MOTIF}</div>`;

type Sheet = 'discover' | 'atlas' | 'edicts' | 'tech' | 'places' | 'men' | 'ships' | 'new' | 'gold' | 'icons';
const SHEET_GRID: Record<Sheet, [number, number]> = {
  discover: [2, 2],
  atlas: [3, 4],
  edicts: [2, 4],
  tech: [4, 4],
  places: [2, 2],
  men: [4, 2],
  ships: [2, 4],
  new: [4, 4],
  gold: [2, 2],
  icons: [4, 4],
};

function dvArt(sheet: Sheet, index: number, cl = ''): string {
  const [cols, rows] = SHEET_GRID[sheet];
  const col = index % cols;
  const row = Math.floor(index / cols);
  const bx = cols > 1 ? (col * 100) / (cols - 1) : 0;
  const by = rows > 1 ? (row * 100) / (rows - 1) : 0;
  return `<span class="d2-pic ${sheet} ${cl}" style="background-size:${100 * cols}% ${100 * rows}%;background-position:${bx}% ${by}%" aria-hidden="true"></span>`;
}
const dvTiny = (idx: number, cl = '') => dvArt('icons', idx, cl);

function techTileArt(t: TechDef, idxInEra: number): string {
  const bIdx = UNIVERSAL_BRANCHES.indexOf(t.branch);
  const iconMap: Record<number, number[]> = {
    4: [11, 9, 11, 11],
    6: [3, 7, 3, 7],
    7: [0, 6, 0, 6],
    8: [2, 3, 1, 10],
    9: [4, 9, 4, 9],
    10: [1, 12, 1, 12],
  };
  const mapped = iconMap[bIdx];
  if (mapped) return dvArt('icons', mapped[(t.era + idxInEra) % 4]);
  const pic = ((Math.max(0, bIdx) * 3 + t.era + idxInEra) % 16);
  return dvArt('tech', pic);
}

function techHeroArt(t: TechDef, idx: number): string {
  if (t.nationId) return `<div class="dv-painting">${dvArt('edicts', idx % 8)}</div>`;
  const defaults: Record<TechBranch, [Sheet, number]> = {
    infantry: ['discover', 0],
    skirmisher: ['men', 2],
    cavalry: ['men', 4],
    artillery: ['edicts', 0],
    naval: ['ships', 0],
    command: ['discover', 2],
    industry: ['new', 5],
    economy: ['places', 0],
    logistics: ['new', 12],
    science: ['edicts', 2],
    agriculture: ['new', 8],
    national: ['edicts', 1],
  };
  const alts: Record<TechBranch, [Sheet, number]> = {
    infantry: ['places', 1],
    skirmisher: ['men', 1],
    cavalry: ['men', 5],
    artillery: ['places', 3],
    naval: ['ships', 1],
    command: ['edicts', 3],
    industry: ['new', 1],
    economy: ['new', 6],
    logistics: ['new', 13],
    science: ['new', 7],
    agriculture: ['new', 10],
    national: ['edicts', 4],
  };
  const [sheet, pic] = (idx % 2 === 1 ? alts[t.branch] : defaults[t.branch]) ?? ['discover', 0];
  return `<div class="dv-painting">${dvArt(sheet, pic)}</div>`;
}

let activeBranch: TechBranch = 'infantry';
let onlyReady = true;
/** Ekran yeni açılıyor: Sadece hazır seçili gelir. Biten araştırmaya gidiliyorsa onun dalı açılır. */
let opening = true;
let goingToTech = false;
let doctrineEra: 'current' | 'all' | EraNumber = 'current';
const picked = { universal: '', national: '' };

export function selectCompletedTech(tech: TechDef): TechViewTab {
  const tab = tech.nationId ? 'national' : 'universal';
  onlyReady = false;
  goingToTech = true;
  if (!tech.nationId && UNIVERSAL_BRANCHES.includes(tech.branch)) activeBranch = tech.branch;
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
    opening = true;
    techEl.classList.remove('dv-modal');
    techEl.classList.add('hidden');
    return;
  }

  ensureDivanSprite();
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
  const activeRes = activeList[0] ?? null;
  const activeDef = activeRes ? TECHNOLOGIES[activeRes.techId] : null;
  const activePct = activeRes
    ? Math.min(
        100,
        Math.round(
          ((activeRes.progress ?? player.techProgress?.[activeRes.techId] ?? 0) /
            Math.max(1, activeRes.targetCost ?? getEffectiveTechScienceCost(state, nationId, activeRes.techId))) *
            100
        )
      )
    : 0;

  const isDone = (t: TechDef) => player.unlockedTechs.includes(t.id);
  const isWorking = (t: TechDef) => activeMap.has(t.id);
  const isReady = (t: TechDef) => !isDone(t) && !isWorking(t) && canResearchTech(state, nationId, t.id);
  const statusOf = (t: TechDef): 'done' | 'working' | 'ready' | 'locked' =>
    isDone(t) ? 'done' : isWorking(t) ? 'working' : isReady(t) ? 'ready' : 'locked';

  const statusMeta = {
    ready: { icon: 'circle-dot', label: 'Hazır' },
    working: { icon: 'hourglass', label: 'Araştırılıyor' },
    done: { icon: 'circle-check', label: 'Tamamlandı' },
    locked: { icon: 'lock-keyhole', label: 'Kilitli' },
  };

  const isNational = activeTab === 'national';
  const readyUniversal = universalTechs.filter(isReady);
  if (opening) {
    opening = false;
    if (!goingToTech) {
      onlyReady = readyUniversal.length > 0;
      picked.universal = '';
    }
    goingToTech = false;
  }

  // Era progress info for next era
  const nextEra = Math.min(4, Math.max(2, player.era + 1)) as 2 | 3 | 4;
  const eraInfo = getEraProgressInfo(state, nationId, nextEra);
  const eraPct = Math.min(100, Math.round((eraInfo.count / Math.max(1, eraInfo.required)) * 100));

  // Determine visible selection
  const activeDocEra: 0 | EraNumber = doctrineEra === 'all' ? 0 : doctrineEra === 'current' ? player.era : doctrineEra;
  const branchTechs = universalTechs.filter((t) => t.branch === activeBranch);
  const currentPool = isNational
    ? nationalTechs.filter((t) => activeDocEra === 0 || t.era === activeDocEra)
    : onlyReady
      ? readyUniversal
      : branchTechs;

  const selected =
    currentPool.find((t) => t.id === picked[activeTab]) ??
    allTechs.find((t) => t.id === picked[activeTab]) ??
    currentPool.find(isWorking) ??
    currentPool.find(isReady) ??
    currentPool[0] ??
    allTechs[0];
  if (selected) picked[activeTab] = selected.id;

  // Sidebar items
  const sideListHtml = isNational
    ? `
      ${ERAS.map(
        (era) => `
        <button data-dv-dera="${era}" class="${activeDocEra === era ? 'chosen' : ''}">
          <strong style="width:1.6em;text-align:center;color:#e3c693;font-family:Divan,serif">${ROMAN_ERA[era]}</strong>
          <span>${ERA_NAMES[era]}${era === player.era ? ' ★' : ''}</span>
        </button>`
      ).join('')}
      <button data-dv-dera="0" class="${activeDocEra === 0 ? 'chosen' : ''}">
        ${d2Icon('layout-grid', 17)} Tüm Çağlar
      </button>
    `
    : UNIVERSAL_BRANCHES.map((br) => {
        const list = universalTechs.filter((t) => t.branch === br);
        const doneN = list.filter(isDone).length;
        return `
          <button data-dv-branch="${br}" class="${!onlyReady && activeBranch === br ? 'chosen' : ''}">
            ${d2Icon(BRANCH_LUCIDE[br], 17)} ${BRANCH_LABELS[br].label} <small>${doneN}/${list.length}</small>
          </button>`;
      }).join('');

  // Main body
  let mainBodyHtml = '';
  if (isNational) {
    const visibleEras = ERAS.filter((era) => activeDocEra === 0 || activeDocEra === era);
    const singleEra = visibleEras.length === 1;
    const colsHtml = visibleEras
      .map((era) => {
        const list = nationalTechs.filter((t) => t.era === era);
        const cardsHtml = list
          .map((t, i) => {
            const st = statusOf(t);
            const sCost = getEffectiveTechScienceCost(state, nationId, t.id);
            const turns = estimateTechTurnsRemaining(state, nationId, t.id);
            const picIdx = ((era - 1) * 2 + i) % 8;
            return `
              <button data-dv-pick="${t.id}" class="dv-doc-card ${st} ${selected?.id === t.id ? 'selected' : ''}" title="${t.name} · ${statusMeta[st].label}">
                <div class="dv-doc-art">
                  ${dvArt('edicts', picIdx)}
                  <span class="dv-edState">${d2Icon(statusMeta[st].icon, 16)}</span>
                </div>
                <div class="dv-doc-info">
                  <span class="dv-edTitle">${t.name}</span>
                  <small>${st === 'done' ? 'Tamamlandı' : `${d2Icon('book-open', 13)} ${sCost} bilim · ${turns} tur`}</small>
                </div>
              </button>`;
          })
          .join('');
        return `
          <div class="dv-col ${era === player.era ? 'now' : ''}">
            <div class="dv-colTitle"><span>Çağ ${ROMAN_ERA[era]}</span><b>${ERA_NAMES[era]}</b></div>
            <div class="${singleEra ? 'dv-doc-single-grid' : 'dv-doc-col-stack'}">${cardsHtml}</div>
          </div>`;
      })
      .join('');

    mainBodyHtml = `
      <div class="dv-headline">
        <h1>${nation.name} Doktrini${singleEra ? ` · Çağ ${ROMAN_ERA[visibleEras[0]]}` : ''}</h1>
        <span class="dv-tag">${nationalTechs.filter(isDone).length} / ${nationalTechs.length}</span>
      </div>
      <div class="dv-tree dv-doc-tree ${singleEra ? 'single-era' : ''}">${colsHtml}</div>
      <div class="dv-legend">
        ${(['ready', 'working', 'done', 'locked'] as const)
          .map((k) => `<span class="${k}">${d2Icon(statusMeta[k].icon, 14)} ${statusMeta[k].label}</span>`)
          .join('')}
      </div>
    `;
  } else {
    const renderNode = (t: TechDef, idx: number) => {
      const st = statusOf(t);
      const sCost = getEffectiveTechScienceCost(state, nationId, t.id);
      const turns = estimateTechTurnsRemaining(state, nationId, t.id);
      return `
        <button data-dv-pick="${t.id}" class="dv-node ${st} ${selected?.id === t.id ? 'selected' : ''}" title="${t.name} · ${statusMeta[st].label}">
          <div class="dv-tilepic">${techTileArt(t, idx)}</div>
          <span class="dv-tileName">${t.name}</span>
          <span class="dv-tileCost">${st === 'done' ? 'Tamamlandı' : `${d2Icon('book-open', 13)} ${sCost} · ${turns} tur`}</span>
          <span class="dv-dot">${d2Icon(statusMeta[st].icon, 14)}</span>
        </button>`;
    };

    const gridContent = onlyReady
      ? UNIVERSAL_BRANCHES.map((br) => {
          const list = readyUniversal.filter((t) => t.branch === br);
          if (list.length === 0) return '';
          return `<div class="dv-sub"><h3>${BRANCH_LABELS[br].label}</h3><i></i></div><div class="dv-readygrid">${list.map((t, i) => renderNode(t, i)).join('')}</div>`;
        }).join('') || '<p style="color:#a9b5af;padding:14px 0">Bu çağda hazır teknoloji yok.</p>'
      : `<div class="dv-tree">
          ${ERAS.map((era) => {
            const colList = branchTechs.filter((t) => t.era === era);
            return `
              <div class="dv-col ${era === player.era ? 'now' : ''}">
                <div class="dv-colTitle"><span>Çağ ${ROMAN_ERA[era]}</span><b>${ERA_NAMES[era]}</b></div>
                ${colList.map((t, i) => renderNode(t, i)).join('')}
              </div>`;
          }).join('')}
        </div>`;

    mainBodyHtml = `
      <div class="dv-headline">
        <h1>${onlyReady ? 'Hazır Teknolojiler' : BRANCH_LABELS[activeBranch].label}</h1>
        <div class="dv-options">
          <button id="dv-only-ready" class="d2-rim" style="${onlyReady ? 'background:#a9804044;border-color:#e4bf7d' : ''}">
            ${d2Icon(onlyReady ? 'circle-check' : 'list-filter', 16)} Sadece hazır <span class="dv-tag">${readyUniversal.length}</span>
          </button>
        </div>
      </div>
      ${gridContent}
      <div class="dv-legend">
        ${(['ready', 'working', 'done', 'locked'] as const)
          .map((k) => `<span class="${k}">${d2Icon(statusMeta[k].icon, 14)} ${statusMeta[k].label}</span>`)
          .join('')}
      </div>
    `;
  }

  // Right detail pane
  let detailHtml = '';
  if (selected) {
    const st = statusOf(selected);
    const sCost = getEffectiveTechScienceCost(state, nationId, selected.id);
    const gCost = getEffectiveTechGoldCost(state, nationId, selected.id);
    const savedProg = Math.round(player.techProgress?.[selected.id] ?? 0);
    const turns = estimateTechTurnsRemaining(state, nationId, selected.id);
    const prereqs = getTechPrerequisiteIds(selected.id)
      .map((pid) => TECHNOLOGIES[pid])
      .filter(Boolean);
    const missingPre = getMissingPrereqs(state, nationId, selected.id);
    const eraOk = isEraUnlocked(state, nationId, selected.era);
    const followups = allTechs.filter((q) => getTechPrerequisiteIds(q.id).includes(selected.id));
    const milNote = militaryPreview(selected.id);
    const netNote = getTechNetGainNote(state, nationId, selected.id);
    const unlockedUnits = (selected.unlocksUnitIds ?? []).map((id) => UNIT_TYPES[id]?.name ?? id);
    const unlockedBlds = Object.values(BUILDINGS)
      .filter((b) => b.requiredTechId === selected.id)
      .map((b) => b.name);

    const canStart = st === 'ready' && player.gold >= gCost && activeList.length < slotCap;
    const ctaLabel =
      st === 'done'
        ? 'Tamamlandı'
        : st === 'working'
          ? 'Araştırılıyor'
          : !eraOk
            ? `Çağ ${ROMAN_ERA[selected.era]} Gerekli`
            : missingPre.length > 0
              ? 'Ön Koşul Gerekli'
              : activeList.length >= slotCap
                ? `Tüm Slotlar Dolu (${activeList.length}/${slotCap})`
                : player.gold < gCost
                  ? `Altın Yetersiz (${gCost} altın)`
                  : savedProg > 0
                    ? 'Araştırmaya Devam Et'
                    : 'Araştırmayı Başlat';

    const idxForArt = allTechs.indexOf(selected);
    detailHtml = `
      ${techHeroArt(selected, Math.max(0, idxForArt))}
      <div class="dv-detailBody">
        <div class="dv-eyebrow">Çağ ${ROMAN_ERA[selected.era]} ◆ ${selected.nationId ? 'Ulusal Doktrin' : BRANCH_LABELS[selected.branch].label}</div>
        <h2>${selected.name}</h2>
        <div style="display:inline-flex;align-items:center;justify-content:center;gap:5px;font-size:max(var(--yazi-kucuk), .9em);color:${st === 'ready' ? '#8adcb1' : st === 'working' ? '#e4be76' : st === 'done' ? '#9fc8f9' : '#a4afa6'}">
          ${d2Icon(statusMeta[st].icon, 15)} ${statusMeta[st].label}
        </div>
        <p class="dv-desc">${selected.description}${milNote ? `<br><span class="mint">${milNote}</span>` : ''}${netNote ? `<br><small style="color:#e4bf7d">${netNote}</small>` : ''}</p>
        ${LINE_HTML}
        <div class="dv-record"><span>${d2Icon('book-open', 16)} Bilim maliyeti</span><b>${savedProg > 0 && st !== 'done' ? `${savedProg} / ` : ''}${sCost} bilim</b></div>
        <div class="dv-record ${player.gold < gCost && st !== 'done' ? 'red' : ''}"><span>${d2Icon('coins', 16)} Altın maliyeti</span><b>${gCost} altın</b></div>
        <div class="dv-record"><span>${d2Icon('hourglass', 16)} Süre</span><b>${turns} tur</b></div>
        ${unlockedUnits.length ? `<div class="dv-record mint"><span>${d2Icon('swords', 16)} Açılan birlik</span><b>${unlockedUnits.join(', ')}</b></div>` : ''}
        ${unlockedBlds.length ? `<div class="dv-record mint"><span>${d2Icon('castle', 16)} Açılan bina</span><b>${unlockedBlds.join(', ')}</b></div>` : ''}
        ${
          prereqs.length
            ? `<div class="dv-sub"><h3>Ön koşullar</h3><i></i></div>
               <div class="dv-chips">${prereqs.map((p) => `<button data-dv-jump="${p.id}">${d2Icon(statusMeta[statusOf(p)].icon, 13)} ${p.name}</button>`).join('')}</div>`
            : ''
        }
        ${
          followups.length
            ? `<div class="dv-sub"><h3>Sonraki adımlar</h3><i></i></div>
               <div class="dv-chips">${followups.slice(0, 6).map((f) => `<button data-dv-jump="${f.id}">${d2Icon(statusMeta[statusOf(f)].icon, 13)} ${f.name}</button>`).join('')}</div>`
            : ''
        }
        <div class="dv-cta">
          <button id="dv-research-go" class="dv-primary ${canStart ? '' : 'muted'}" ${canStart ? '' : 'disabled'}>
            ${d2Icon(st === 'done' ? 'check' : st === 'working' ? 'hourglass' : canStart ? 'flask-conical' : 'lock-keyhole', 18)}
            ${ctaLabel}
          </button>
        </div>
      </div>
    `;
  }

  const drawModal = () => {
    techEl.classList.remove('hidden');
    techEl.classList.add('dv-modal');
    techEl.innerHTML = `
      <div class="dv-root">
        <header class="dv-header">
          <div class="dv-brand">${dvTiny(15)} Teknoloji</div>
          <nav class="dv-nav">
            <button data-dv-tab="universal" ${!isNational ? 'aria-current="page"' : ''}>${d2Icon('book-open', 19)} Evrensel Ağaç</button>
            <button data-dv-tab="national" ${isNational ? 'aria-current="page"' : ''}>${d2Icon('crown', 19)} Ulusal Doktrin</button>
          </nav>
          <div class="dv-tools">
            <button id="dv-tech-close" title="Kapat (Esc)">${d2Icon('x', 24)}</button>
          </div>
        </header>

        <aside class="dv-aside">
          <div class="dv-identity">
            ${dvTiny(14)}
            <div>
              <h2>${nation.name}</h2>
              <span>${state.year} <i>◆</i> Çağ ${ROMAN_ERA[player.era]}</span>
            </div>
          </div>
          <div class="dv-sidehead">${isNational ? 'Doktrin Çağı' : 'Araştırma Dalları'} <b>${isNational ? `${nationalTechs.filter(isDone).length}/${nationalTechs.length}` : `${universalTechs.filter(isDone).length}/${universalTechs.length}`}</b></div>
          <div class="dv-sideList scroll-d">${sideListHtml}</div>
          <div class="dv-sideFoot">
            <div class="dv-agebox">
              <span><span>${player.era >= 4 ? 'Azami Çağ (IV)' : `Çağ ${ROMAN_ERA[nextEra]} İlerlemesi`}</span><b>${eraInfo.count} / ${eraInfo.required}</b></span>
              <div class="dv-meter gauge"><i style="width:${player.era >= 4 ? 100 : eraPct}%"></i></div>
            </div>
            <button id="dv-tech-back" class="d2-rim" style="width:100%">${d2Icon('arrow-left', 16)} Haritaya Dön</button>
          </div>
        </aside>

        <main class="dv-main scroll-d">
          <div class="dv-statsbar">
            <div class="dv-stat-cell">${dvTiny(0)}<span><span>Hazine</span><b>${Math.round(player.gold).toLocaleString('tr-TR')} <small>altın</small></b></span></div>
            <div class="dv-stat-cell">${dvTiny(4)}<span><span>Bilim hızı</span><b>+${rate} <small>/ tur</small></b></span></div>
            <div class="dv-stat-cell ongoing">
              ${d2Icon('flask-conical', 22)}
              <span>
                <span>Aktif araştırma · ${activeList.length}/${slotCap}</span>
                <b>${activeDef ? activeDef.name : 'Araştırma seçilmedi'}${activeList.length > 1 ? ` +${activeList.length - 1}` : ''}</b>
                ${activeDef ? `<div class="dv-meter" style="margin-top:4px;max-width:220px"><i style="width:${activePct}%"></i></div>` : ''}
              </span>
            </div>
          </div>
          ${mainBodyHtml}
        </main>

        <section class="dv-detail scroll-d">
          ${detailHtml}
        </section>
      </div>
    `;

    techEl.querySelector('#dv-tech-close')?.addEventListener('click', cb.onClose);
    techEl.querySelector('#dv-tech-back')?.addEventListener('click', cb.onClose);
    techEl.querySelectorAll<HTMLButtonElement>('button[data-dv-tab]').forEach((b) => {
      b.addEventListener('click', () => cb.onSetTab(b.dataset.dvTab as TechViewTab));
    });
    techEl.querySelectorAll<HTMLButtonElement>('button[data-dv-branch]').forEach((b) => {
      b.addEventListener('click', () => {
        onlyReady = false;
        activeBranch = b.dataset.dvBranch as TechBranch;
        renderModernTechModal(techEl, state, isOpen, activeTab, cb);
      });
    });
    techEl.querySelectorAll<HTMLButtonElement>('button[data-dv-dera]').forEach((b) => {
      b.addEventListener('click', () => {
        const v = Number(b.dataset.dvDera);
        doctrineEra = v === 0 ? 'all' : (v as EraNumber);
        renderModernTechModal(techEl, state, isOpen, activeTab, cb);
      });
    });
    techEl.querySelector('#dv-only-ready')?.addEventListener('click', () => {
      onlyReady = !onlyReady;
      renderModernTechModal(techEl, state, isOpen, activeTab, cb);
    });
    techEl.querySelectorAll<HTMLButtonElement>('button[data-dv-pick]').forEach((b) => {
      b.addEventListener('click', () => {
        picked[activeTab] = b.dataset.dvPick!;
        renderModernTechModal(techEl, state, isOpen, activeTab, cb);
      });
    });
    techEl.querySelectorAll<HTMLButtonElement>('button[data-dv-jump]').forEach((b) => {
      b.addEventListener('click', () => {
        const target = TECHNOLOGIES[b.dataset.dvJump!];
        if (!target) return;
        const targetTab: TechViewTab = target.nationId ? 'national' : 'universal';
        if (!target.nationId && UNIVERSAL_BRANCHES.includes(target.branch)) {
          activeBranch = target.branch;
          onlyReady = false;
        }
        picked[targetTab] = target.id;
        if (targetTab !== activeTab) cb.onSetTab(targetTab);
        else renderModernTechModal(techEl, state, isOpen, activeTab, cb);
      });
    });
    techEl.querySelector('#dv-research-go')?.addEventListener('click', () => {
      if (selected) cb.onResearchTech(selected.id);
    });
  };

  repaint(techEl, drawModal);
}
