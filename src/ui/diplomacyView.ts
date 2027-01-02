import { HUMAN_DECIDES } from '../core/systems/players.js';
import {allianceLimit} from '../core/systems/nationalPowers.js';
import { art, icon, signed } from './divan.js';
import { D2_MOTIF, d2Icon, ensureDivanSprite } from './divanSprite.js';
import { ATLAS_MARKERS, ATLAS_NATION_ORDER, ATLAS_SHORT_NAMES, EUROPE_GEO, EUROPE_TERRITORIES } from '../data/europeMap.js';
import { AIPosture, DiplomaticFactor, GameState } from '../core/types.js';
import { NATIONS, RELIGION_LABELS } from '../data/nations.js';
import {
  areAtWar,
  canActivateHomelandDefense,
  canGuarantee,
  CASUS_BELLI_META,
  countIndependentAllies,
  countTradePacts, tradeBlockReason,
  detectCasusBelli,
  evaluateCallToArms,
  evaluateDiplomaticProposal,
  evaluatePeaceAcceptance,
  evaluateUltimatum,
  generatePeaceCounterOffer,
  getAvailablePeaceDemands,
  getContinentalHegemon,
  getEnvoyCooldown,
  getGuaranteesBy,
  getGuaranteesFor,
  getHegemonRankings,
  getNationIntel,
  getRelation,
  getReputation,
  getSubsidyCooldown,
  getThreatToward,
  getTrust,
  getWarScoreFor,
  hasActedDiplomaticallyThisTurn,
  isGuaranteedBy,
  MAX_GUARANTEES,
  MAX_TRADE_PACTS,
  previewCoalitionPeaceConference,
} from '../core/systems/diplomacy.js';
import { computeNationGrandStrategy, getSharedSpheres, SPHERE_LABELS } from '../core/systems/grandStrategy.js';
import { formatAIPlanSummary } from '../core/systems/aiPlans.js';

const POSTURE_BADGE: Record<AIPosture, { label: string; cls: string }> = {
  opportunistic: { label: '⚔ Fırsatçı', cls: 'p-opp' },
  recovery: { label: '🛡 Toparlanma', cls: 'p-rec' },
  peace_seeking: { label: '🕊 Barış Arayışı', cls: 'p-peace' },
  coalition_alert: { label: '🔥 Koalisyon Teyakkuzu', cls: 'p-coal' },
};

export type DiplomacyTab = 'embassy' | 'network' | 'homefront';

export interface DiplomacyCallbacks {
  onClose: () => void;
  onSetTab: (tab: DiplomacyTab) => void;
  onSelectTarget: (nationId: string) => void;
  onTogglePeaceDemand: (demandId: string) => void;
  onSignPeace: (targetId: string) => void;
  onAcceptCounterOffer: (targetId: string, demandIds: string[]) => void;
  onDeclareWar: (targetId: string) => void;
  onToggleTrade: (targetId: string) => void;
  onSignNonAggression: (targetId: string) => void;
  onToggleMilitaryAccess: (targetId: string) => void;
  onToggleAlliance: (targetId: string) => void;
  onToggleGuarantee: (targetId: string) => void;
  onConveneCoalitionConference: () => void;
  onSendUltimatum: (targetId: string, demand: 'tribute' | 'vassalize') => void;
  onCallAlly: (allyId: string, enemyId: string) => void;
  onSendEnvoy: (targetId: string) => void;
  onSendSubsidy: (targetId: string) => void;
  onActivateHomelandDefense: () => void;
}

const LINE_HTML = `<div class="d2-line">${D2_MOTIF}</div>`;
type DvSheet = 'discover' | 'atlas' | 'edicts' | 'icons';
const DV_GRID: Record<DvSheet, [number, number]> = { discover: [2, 2], atlas: [3, 4], edicts: [2, 4], icons: [4, 4] };
function dvArt(sheet: DvSheet, index: number, cl = ''): string {
  const [cols, rows] = DV_GRID[sheet];
  const col = index % cols;
  const row = Math.floor(index / cols);
  return `<span class="d2-pic ${sheet} ${cl}" style="background-size:${100 * cols}% ${100 * rows}%;background-position:${(col * 100) / (cols - 1)}% ${(row * 100) / (rows - 1)}%" aria-hidden="true"></span>`;
}
const dvTiny = (idx: number, cl = '') => dvArt('icons', idx, cl);

let atlasZoom = 1;
let atlasCenterId = '';

const TONES: Array<[number, [number, number, number]]> = [
  [-100, [91, 13, 26]],
  [-75, [143, 33, 39]],
  [-50, [192, 61, 50]],
  [-25, [225, 125, 103]],
  [-10, [241, 169, 145]],
  [0, [236, 227, 202]],
  [10, [161, 209, 164]],
  [25, [112, 186, 132]],
  [50, [46, 143, 93]],
  [75, [16, 97, 63]],
  [100, [4, 56, 37]],
];

function relationTone(score: number): string {
  const n = Math.max(-100, Math.min(100, score));
  const i = Math.max(1, TONES.findIndex(([v]) => v >= n));
  const [lo, a] = TONES[i - 1];
  const [hi, b] = TONES[i];
  return `rgb(${a.map((v, j) => Math.round(v + ((b[j] - v) * (n - lo)) / Math.max(1, hi - lo))).join(',')})`;
}

function scoreBadgeHtml(score: number): string {
  const rgb = relationTone(score);
  const nums = rgb.match(/[0-9]+/g)?.map(Number) ?? [200, 200, 200];
  const lum = nums.reduce((s, v, idx) => s + [0.2126, 0.7152, 0.0722][idx] * ((v / 255 + 0.055) / 1.055) ** 2.4, 0);
  return `<span class="dv-scoreBadge" style="background:${rgb};color:${lum > 0.18 ? '#101511' : '#fff'}">${signed(score)}</span>`;
}

/** Diplomasi açılınca gösterilecek ülke: savaştaysan düşmanın, değilsen en son baktığın */
export function openingTarget(state: GameState, last: string): string {
  const me = state.playerNationId;
  if (last && areAtWar(state, me, last)) return last;
  return state.turnOrder.find((id) => id !== me && areAtWar(state, me, id)) ?? last;
}

export function renderModernDiplomacyModal(
  dipEl: HTMLElement,
  state: GameState,
  isOpen: boolean,
  activeTab: DiplomacyTab,
  diplomacyTargetId: string,
  selectedPeaceDemands: Set<string>,
  cb: DiplomacyCallbacks
): void {
  if (!isOpen) {
    dipEl.classList.remove('dv-modal');
    dipEl.classList.add('hidden');
    return;
  }

  ensureDivanSprite();
  const playerId = state.playerNationId;
  const otherNations = state.turnOrder.filter((id) => id !== playerId);
  const targetId = otherNations.includes(diplomacyTargetId) ? diplomacyTargetId : (otherNations[0] ?? 'france');
  if (!atlasCenterId || !state.turnOrder.includes(atlasCenterId)) atlasCenterId = playerId;

  dipEl.classList.remove('hidden');
  dipEl.classList.add('dv-modal');

  const headerHtml = `
    <header class="dv-header">
      <div class="dv-brand">${dvTiny(15)} Diplomasi</div>
      <nav class="dv-nav">
        <button data-diptab="embassy" ${activeTab === 'embassy' ? 'aria-current="page"' : ''}>${d2Icon('landmark', 19)} Elçilik</button>
        <button data-diptab="network" ${activeTab === 'network' ? 'aria-current="page"' : ''}>${d2Icon('globe', 19)} İlişki Ağı</button>
        <button data-diptab="homefront" ${activeTab === 'homefront' ? 'aria-current="page"' : ''}>${d2Icon('shield', 19)} İç Cephe</button>
      </nav>
      <div class="dv-tools">
        <button id="dip-close" title="Kapat (Esc)">${d2Icon('x', 24)}</button>
      </div>
    </header>
  `;

  if (activeTab === 'network') {
    dipEl.innerHTML = `<div class="dv-root dv-wide">${headerHtml}<aside class="dv-aside" id="dv-net-side"></aside><main class="dv-main" id="dv-net-main"></main></div>`;
    renderAtlasNetwork(dipEl, state, playerId, cb);
  } else if (activeTab === 'homefront') {
    dipEl.innerHTML = `<div class="dv-root">${headerHtml}${renderDevletHomefront(state, playerId)}</div>`;
  } else {
    dipEl.innerHTML = `<div class="divan dip-d" style="width:100%;height:100dvh;max-width:none;border-radius:0;border:0">
      ${headerHtml}
      ${renderEmbassyMasterDetail(state, playerId, otherNations, targetId, selectedPeaceDemands)}
    </div>`;
    bindSearch(dipEl);
    bindProposals(dipEl);
  }

  document.getElementById('dip-close')?.addEventListener('click', cb.onClose);
  document.getElementById('dv-dip-back')?.addEventListener('click', cb.onClose);
  dipEl.querySelectorAll<HTMLButtonElement>('button[data-diptab]').forEach((b) => {
    b.addEventListener('click', () => cb.onSetTab(b.dataset.diptab as DiplomacyTab));
  });
  dipEl.querySelectorAll<HTMLElement>('[data-diptarget]').forEach((el) => {
    el.addEventListener('click', () => {
      cb.onSelectTarget(el.dataset.diptarget!);
      if (activeTab !== 'embassy') cb.onSetTab('embassy');
    });
  });

  document.getElementById('btn-homeland')?.addEventListener('click', cb.onActivateHomelandDefense);
  document.getElementById('btn-coalition-conf')?.addEventListener('click', cb.onConveneCoalitionConference);
  document.getElementById('btn-trade')?.addEventListener('click', () => cb.onToggleTrade(targetId));
  document.getElementById('btn-nap')?.addEventListener('click', () => cb.onSignNonAggression(targetId));
  document.getElementById('btn-access')?.addEventListener('click', () => cb.onToggleMilitaryAccess(targetId));
  document.getElementById('btn-ally')?.addEventListener('click', () => cb.onToggleAlliance(targetId));
  document.getElementById('btn-guarantee')?.addEventListener('click', () => cb.onToggleGuarantee(targetId));
  document.getElementById('btn-ult-tribute')?.addEventListener('click', () => cb.onSendUltimatum(targetId, 'tribute'));
  document.getElementById('btn-ult-vassal')?.addEventListener('click', () => cb.onSendUltimatum(targetId, 'vassalize'));
  dipEl.querySelectorAll<HTMLButtonElement>('button[data-call-enemy]').forEach((b) => {
    b.addEventListener('click', () => cb.onCallAlly(targetId, b.dataset.callEnemy!));
  });
  document.getElementById('btn-envoy')?.addEventListener('click', () => cb.onSendEnvoy(targetId));
  document.getElementById('btn-subsidy')?.addEventListener('click', () => cb.onSendSubsidy(targetId));
  document.getElementById('btn-war')?.addEventListener('click', () => cb.onDeclareWar(targetId));
  document.getElementById('btn-sign-peace')?.addEventListener('click', () => cb.onSignPeace(targetId));
  const counterBtn = document.getElementById('btn-accept-counter') as HTMLButtonElement | null;
  if (counterBtn) {
    counterBtn.addEventListener('click', () => {
      const raw = counterBtn.dataset.counterIds ?? '';
      const ids = raw ? raw.split(',').filter(Boolean) : [];
      cb.onAcceptCounterOffer(targetId, ids);
    });
  }
  dipEl.querySelectorAll<HTMLInputElement>('input[data-demand]').forEach((inp) => {
    inp.addEventListener('change', () => cb.onTogglePeaceDemand(inp.dataset.demand!));
  });
}

function renderCoalitionAndHegemonBanner(state: GameState, playerId: string): string {
  const parts: string[] = [];
  const hegRanks = getHegemonRankings(state).slice(0, 3);
  const confirmedHeg = getContinentalHegemon(state);
  if (hegRanks.length > 0) {
    const rankStr = hegRanks
      .map((r) => `<strong>${NATIONS[r.nationId]?.name}</strong> %${r.index.toFixed(1)}`)
      .join(' • ');
    const hegBadge = confirmedHeg
      ? ` <span class="eval-pill no" style="margin-left:6px">👑 KITASAL HEGEMON: ${NATIONS[confirmedHeg]?.name}</span>`
      : state.hegemonTracker?.candidateId
        ? ` <span class="eval-pill" style="margin-left:6px; background:#854d0e; color:#fef08a">⚠ Yükselen Hegemon: ${NATIONS[state.hegemonTracker.candidateId]?.name} (${state.hegemonTracker.streak}/3 tur)</span>`
        : '';
    parts.push(
      `<div class="doctrine-note" style="margin-bottom:8px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:6px">
        <span>⚖ <strong>Avrupa Güç Dengesi Endeksi:</strong> ${rankStr}</span>
        ${hegBadge}
      </div>`
    );
  }

  if (state.coalition) {
    const conf = previewCoalitionPeaceConference(state);
    const sharesText = conf
      ? conf.memberShares.map((m) => `${NATIONS[m.nationId]?.name} %${m.sharePct}`).join(' • ')
      : state.coalition.memberIds.map((m) => NATIONS[m]?.name).join(', ');
    const canPlayerConvene = Boolean(conf?.canConvene && state.coalition.leaderId === playerId);
    parts.push(
      `<div class="doctrine-note" style="border-color:#ef4444; background:rgba(127,29,29,0.28); color:#fecaca; margin-bottom:10px; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px">
        <div>
          <strong>🔥 AKTİF AVRUPA KOALİSYONU:</strong>
          Lider <strong>${NATIONS[state.coalition.leaderId]?.name}</strong> önderliğinde
          <strong>${sharesText}</strong> → Hedef: <strong>${NATIONS[state.coalition.targetId]?.name}</strong>
          ${conf ? `<span style="opacity:0.85"> (Birleşik Skor: ${conf.combinedWarScore})</span>` : ''}
        </div>
        ${
          canPlayerConvene
            ? `<button id="btn-coalition-conf" class="btn small end-turn-btn">🏛 Ortak Barış Konferansı Topla</button>`
            : ''
        }
      </div>`
    );
  }
  return parts.join('');
}

function renderEmbassyMasterDetail(
  state: GameState,
  playerId: string,
  otherNations: string[],
  targetId: string,
  selectedPeaceDemands: Set<string>
): string {
  const player = state.nations[playerId];
  const targetRuntime = state.nations[targetId];
  const targetDef = NATIONS[targetId];
  const targetIntel = getNationIntel(state, targetId);
  const rel = getRelation(state, playerId, targetId);
  const warScore = getWarScoreFor(state, playerId, targetId);
  const relScore = rel?.score ?? 0;

  const trustVal = rel ? getTrust(rel) : 52;
  const threatToTarget = getThreatToward(state, targetId, playerId);
  const myRep = getReputation(state, playerId);
  const warScar = rel?.warScar ?? 0;
  const actedThisTurn = hasActedDiplomaticallyThisTurn(state, playerId, targetId);
  const posture = targetRuntime?.aiPosture ? POSTURE_BADGE[targetRuntime.aiPosture] : null;
  const overlordName = targetRuntime?.overlordId ? NATIONS[targetRuntime.overlordId]?.name : null;
  const targetGS = computeNationGrandStrategy(state, targetId);
  const sharedSpheres = getSharedSpheres(playerId, targetId);
  const primaryThreatName = targetGS.primaryThreatId ? NATIONS[targetGS.primaryThreatId]?.name : 'Yok (Güvende)';
  const planSummary = formatAIPlanSummary(state, targetId) ?? targetGS.agendaSummary;
  const targetGuarantors = getGuaranteesFor(state, targetId);

  const statusPill = rel?.atWar
    ? `<span class="dip-status war">⚔ SAVAŞTA (${rel.warTurns}. TUR)</span>`
    : rel?.allied
      ? `<span class="dip-status ally">⭐ MÜTTEFİK</span>`
      : rel?.truceTurns
        ? `<span class="dip-status truce">⏳ ATEŞKES (${rel.truceTurns}T)</span>`
        : `<span class="dip-status peace">🕊 BARIŞ</span>`;

  const leftCards = nationsList(state,otherNations,playerId,targetId,false);
  // Sağ pano içeriği: Savaşta -> Balmumu Mühürlü Barış Masası | Barışta -> 6 Realpolitik Eylemi
  let rightBody = '';
  if (rel?.atWar) {
    const demands = getAvailablePeaceDemands(state, playerId, targetId);
    const chosen = demands.filter((d) => selectedPeaceDemands.has(d.id));
    const selectedCost = chosen.reduce((acc, d) => acc + d.cost, 0);
    const trucePreview = Math.min(12, 6 + Math.floor(selectedCost / 15));
    const revGain = chosen.reduce(
      (acc, d) => acc + (d.kind === 'annex_city' || d.kind === 'regime_pressure' ? 35 : d.kind === 'reparations' ? 20 : 0),
      0
    );

    const peaceEval = evaluatePeaceAcceptance(state, playerId, targetId, [...selectedPeaceDemands]);
    const counterOffer = !peaceEval.accepted
      ? generatePeaceCounterOffer(state, playerId, targetId, [...selectedPeaceDemands])
      : null;
    const peaceFactorsHtml = peaceEval.factors
      .slice(0, 6)
      .map(
        (f) =>
          `<span class="fchip ${f.value >= 0 ? 'pos' : 'neg'}">${f.value >= 0 ? '+' : ''}${f.value} ${f.label}</span>`
      )
      .join('');

    const counterOfferHtml = counterOffer
      ? `
        <div style="margin-top:8px; padding:8px; border-radius:6px; background:rgba(120,53,15,0.14); border:1px solid #92400e; color:#451a03; font-size:var(--yazi-kucuk)">
          <div style="font-weight:700; margin-bottom:3px">💬 ${targetDef.name} Karşı Teklifi:</div>
          <div style="margin-bottom:6px; line-height:1.35">${counterOffer.explanation}</div>
          <button id="btn-accept-counter" data-counter-ids="${counterOffer.demandIds.join(',')}" class="btn small end-turn-btn full-btn">
            ✔ Karşı Teklifi Kabul Et ve Mühürle (${counterOffer.totalCost} kredi)
          </button>
        </div>
      `
      : '';

    rightBody = `
      <div class="peace-desk-grid">
        <div class="dip-box">
          <div class="subhead" style="margin-top:0">Barış Kredisi Havuzu: ${selectedCost} / ${warScore}</div>
          <div class="meter-track" style="margin-bottom:10px; height:9px">
            <div class="meter-fill" style="width:${Math.min(100,Math.max(0,warScore))}%; background:linear-gradient(90deg,#ca8a04,#facc15)"></div>
          </div>
          <div class="demand-list">
            ${demands
              .map((d) => {
                const checked = selectedPeaceDemands.has(d.id);
                const overLimit = !checked && selectedCost + d.cost > warScore;
                return `
                  <label class="demand-row ${overLimit ? 'disabled-row' : ''} ${checked ? 'checked-row' : ''}">
                    <span>
                      <input type="checkbox" data-demand="${d.id}" ${checked ? 'checked' : ''} ${overLimit ? 'disabled' : ''} />
                      <span class="tier-pill t${d.tier}">K${d.tier}</span>
                      ${d.label}${d.kind==='annex_city'?'<small class="badge">Şehir + Eyalet Bölgesi</small>':''}
                    </span>
                    <strong>${d.cost} kredi</strong>
                  </label>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="parchment-draft">
          <div class="draft-title">📜 ANTLAŞMA TASLAĞI</div>
          <div class="draft-sub">${NATIONS[playerId].name} — ${targetDef.name}</div>
          <div class="draft-body">
            ${
              chosen.length === 0
                ? '<p><em>Beyaz Barış:</em> Sınırlar savaş öncesi hâline döner, tüm işgal şehirleri iade edilir.</p>'
                : `<ul>${chosen.map((c) => `<li>• ${c.label}</li>`).join('')}</ul>`
            }
          </div>
          <div class="draft-meta">
            <div>⏳ Ateşkes: <strong>${trucePreview} Tur</strong></div>
            <div>🔥 Rakip Rövanşizmi: <strong>+${revGain}</strong></div>
          </div>
          <div style="margin:6px 0">
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:var(--yazi-kucuk); margin-bottom:4px">
              <strong>${targetDef.name} Barış Kararı:</strong>
              <span class="eval-pill ${peaceEval.accepted ? 'ok' : 'no'}">${peaceEval.reason === HUMAN_DECIDES ? '✉ Karşı oyuncuya sorulur' : peaceEval.accepted ? `✔ Kabul (+${peaceEval.score})` : `✖ Red (${peaceEval.score})`}</span>
            </div>
            <div class="factor-strip">${peaceFactorsHtml}</div>
          </div>
          <button id="btn-sign-peace" class="wax-seal-btn" ${!peaceEval.accepted ? 'disabled' : ''}>
            🕯 ${!peaceEval.accepted ? 'Rakip Bu Şartları Reddediyor' : peaceEval.reason === HUMAN_DECIDES ? 'Barış Teklifini Gönder' : selectedCost === 0 ? 'Beyaz Barışı Mühürle' : `Antlaşmayı Mühürle (${selectedCost} kredi)`}
          </button>
          ${counterOfferHtml}
        </div>
      </div>
    `;
  } else {
    const tradeEval = evaluateDiplomaticProposal(state, playerId, targetId, 'trade');
    const napEval = evaluateDiplomaticProposal(state, playerId, targetId, 'non_aggression');
    const accessEval = evaluateDiplomaticProposal(state, playerId, targetId, 'military_access');
    const allyEval = evaluateDiplomaticProposal(state, playerId, targetId, 'alliance');
    const guaranteeCheck = canGuarantee(state, playerId, targetId);
    const alreadyGuaranteed = isGuaranteedBy(state, targetId, playerId);
    const myIndepAllies = countIndependentAllies(state, playerId);
    const ultTribute = evaluateUltimatum(state, playerId, targetId, 'tribute');
    const ultVassal = evaluateUltimatum(state, playerId, targetId, 'vassalize');
    const envoyCd = getEnvoyCooldown(state, playerId, targetId);
    const subsidyCd = getSubsidyCooldown(state, playerId, targetId);
    const napActive = (rel?.nonAggressionTurns ?? 0) > 0;
    const warBlockedReason = rel?.truceTurns
      ? `Ateşkes (${rel.truceTurns} tur)`
      : napActive
        ? `Saldırmazlık (${rel?.nonAggressionTurns} tur)`
        : '';

    const turnLockBanner = actedThisTurn
      ? `<div class="doctrine-note" style="border-color:#facc15; color:#fef08a; margin-bottom:8px">⏳ Bu tur bu elçilikle diplomatik bir adım atıldı. Yeni anlaşma/elçi için sonraki turu bekle.</div>`
      : warScar > 0
        ? `<div class="doctrine-note" style="border-color:#f87171; color:#fecaca; margin-bottom:8px">🩹 Taze Savaş Yarası (-${warScar}): Barış soğuyana kadar (veya ortak düşman çıkana kadar) ittifak kurulamaz.</div>`
        : '';

    // Müttefikse ve oyuncunun aktif savaşta olduğu, bu müttefikin girmediği düşmanlar varsa Savaşa Çağırma şeridi
    const callableEnemies = rel?.allied
      ? state.turnOrder.filter(
          (eid) => eid !== playerId && eid !== targetId && areAtWar(state, playerId, eid) && !areAtWar(state, targetId, eid)
        )
      : [];
    const callToArmsBar =
      callableEnemies.length > 0
        ? `
          <div class="doctrine-note" style="border-color:#60a5fa; margin-bottom:8px; display:flex; flex-wrap:wrap; gap:6px; align-items:center">
            <strong>📯 Müttefiki Savaşa Çağır:</strong>
            ${callableEnemies
              .map((eid) => {
                const cEv = evaluateCallToArms(state, playerId, targetId, eid);
                return `<button data-call-enemy="${eid}" class="btn small ${cEv.accepted ? 'primary' : 'secondary'}" title="${cEv.reason}">⚔ ${NATIONS[eid].name} · ${cEv.accepted ? '✓ Katılması muhtemel' : '⚠ '+cEv.reason+' — reddederse ittifak kopabilir!'}</button>`;
              })
              .join('')}
          </div>
        `
        : '';

    const evalPill = (ok: boolean, score: number, reason: string): string =>
      `<span class="eval-pill ${ok ? 'ok' : 'no'}" title="${reason}">${reason === HUMAN_DECIDES ? '✉ Karşı oyuncuya sorulur' : ok ? `✔ Kabul (+${score})` : `✖ Red (${score})`}</span>`;

    const factorChips = (factors: DiplomaticFactor[]): string =>
      `<div class="factor-strip">${factors
        .slice(0, 5)
        .map(
          (f) =>
            `<span class="fchip ${f.value >= 0 ? 'pos' : 'neg'}">${f.value >= 0 ? '+' : ''}${f.value} ${f.label}</span>`
        )
        .join('')}</div>`;

    rightBody = `
      ${turnLockBanner}
      ${callToArmsBar}
      <div class="realpolitik-grid">
        <button id="btn-trade" class="btn card-btn ${rel?.tradePact ? 'active' : ''}" ${!rel?.tradePact && (actedThisTurn || !tradeEval.accepted) ? 'disabled' : ''}>
          <div class="card-btn-top">
            <strong>🤝 Ticaret (${countTradePacts(state, playerId)}/${MAX_TRADE_PACTS})</strong>
            ${rel?.tradePact ? '<span class="eval-pill ok">AKTİF</span>' : evalPill(tradeEval.accepted, tradeEval.score, tradeEval.reason)}
          </div>
          <div class="card-btn-sub">${tradeBlockReason(state,playerId,targetId) || '22 → 17 → 13 → 9 altın/tur · Savaştayken toplam ticaret geliri %20 azalır.'}</div>
          ${!rel?.tradePact ? factorChips(tradeEval.factors) : ''}
        </button>

        <button id="btn-nap" class="btn card-btn ${napActive ? 'active' : ''}" ${napActive || actedThisTurn || !napEval.accepted ? 'disabled' : ''}>
          <div class="card-btn-top">
            <strong>🛡 Saldırmazlık Paktı</strong>
            ${napActive ? `<span class="eval-pill ok">${rel?.nonAggressionTurns} tur</span>` : evalPill(napEval.accepted, napEval.score, napEval.reason)}
          </div>
          <div class="card-btn-sub">10 tur sınır güvenliği; her tur +1 İlişki ve +2 Güven.</div>
          ${!napActive ? factorChips(napEval.factors) : ''}
        </button>

        <button id="btn-access" class="btn card-btn ${rel?.militaryAccess ? 'active' : ''}" ${!rel?.militaryAccess && (actedThisTurn || !accessEval.accepted) ? 'disabled' : ''}>
          <div class="card-btn-top">
            <strong>🚩 Askerî Geçiş Hakkı</strong>
            ${rel?.militaryAccess ? '<span class="eval-pill ok">AÇIK</span>' : evalPill(accessEval.accepted, accessEval.score, accessEval.reason)}
          </div>
          <div class="card-btn-sub">Orduların bu ülkenin topraklarından barışçıl geçebilir.</div>
          ${!rel?.militaryAccess ? factorChips(accessEval.factors) : ''}
        </button>

        <button id="btn-ally" class="btn card-btn ${rel?.allied ? 'active' : ''}" ${!rel?.allied && (actedThisTurn || !allyEval.accepted) ? 'disabled' : ''}>
          <div class="card-btn-top">
            <strong>⭐ Savunma İttifakı (${myIndepAllies}/${allianceLimit(playerId)})</strong>
            ${rel?.allied ? '<span class="eval-pill ok">MÜTTEFİK</span>' : evalPill(allyEval.accepted, allyEval.score, allyEval.reason)}
          </div>
          <div class="card-btn-sub">Güven ≥65 ve stratejik çıkar şarttır. Koalisyon/garanti hariç max 2 ittifak.</div>
          ${!rel?.allied ? factorChips(allyEval.factors) : ''}
        </button>

        <button id="btn-guarantee" class="btn card-btn ${alreadyGuaranteed ? 'active' : ''}" ${!alreadyGuaranteed && (actedThisTurn || !guaranteeCheck.ok) ? 'disabled' : ''} title="${guaranteeCheck.reason}">
          <div class="card-btn-top">
            <strong>🛡 Bağımsızlık Garantisi (${getGuaranteesBy(state, playerId).length}/${MAX_GUARANTEES})</strong>
            <span class="eval-pill ${alreadyGuaranteed || guaranteeCheck.ok ? 'ok' : 'no'}">${alreadyGuaranteed ? 'GARANTİLİ' : guaranteeCheck.ok ? 'VERİLEBİLİR' : 'UYGUN DEĞİL'}</span>
          </div>
          <div class="card-btn-sub">${guaranteeCheck.reason}</div>
        </button>

        <button id="btn-envoy" class="btn card-btn" ${player.gold < 40 || actedThisTurn || envoyCd > 0 ? 'disabled' : ''}>
          <div class="card-btn-top"><strong>✉ Elçi Gönder</strong><span>${envoyCd > 0 ? `⏳ ${envoyCd} tur` : '40 Altın'}</span></div>
          <div class="card-btn-sub">İlişki & +4 Güven (tur başı 1 adım, 2 tur bekleme).</div>
        </button>

        <button id="btn-subsidy" class="btn card-btn" ${player.gold < 100 || actedThisTurn || subsidyCd > 0 ? 'disabled' : ''}>
          <div class="card-btn-top"><strong>💰 Savaş Sübvansiyonu</strong><span>${subsidyCd > 0 ? `⏳ ${subsidyCd} tur` : '100 Altın'}</span></div>
          <div class="card-btn-sub">Hazine desteği (+16 İlişki, +5 Güven).</div>
        </button>

        <button id="btn-ult-tribute" class="btn card-btn" ${actedThisTurn || Boolean(warBlockedReason) || rel?.allied ? 'disabled' : ''} title="${ultTribute.reason}">
          <div class="card-btn-top">
            <strong>⚡ Ültimatom (150 altın)</strong>
            <span class="eval-pill ${ultTribute.willYield ? 'ok' : 'no'}">${ultTribute.willYield ? 'Boyun Eğer' : 'Savaş Çıkar'}</span>
          </div>
          <div class="card-btn-sub">${ultTribute.reason}</div>
        </button>

        <button id="btn-ult-vassal" class="btn card-btn" ${actedThisTurn || Boolean(warBlockedReason) || rel?.allied || targetIntel.cityCount > 8 ? 'disabled' : ''} title="${ultVassal.reason}">
          <div class="card-btn-top">
            <strong>👑 Himaye Ültimatomu</strong>
            <span class="eval-pill ${ultVassal.willYield ? 'ok' : 'no'}">${ultVassal.willYield ? 'Himaye Olur' : 'Reddeder'}</span>
          </div>
          <div class="card-btn-sub">${ultVassal.reason}</div>
        </button>

        <button id="btn-war" class="btn danger card-btn" style="grid-column: 1 / -1" ${warBlockedReason ? 'disabled' : ''}>
          <div class="card-btn-top">
            <strong>⚔ Savaş İlan Et — ${CASUS_BELLI_META[detectCasusBelli(state, playerId, targetId)].label}</strong>
            <span>${warBlockedReason || `Tehdit +${CASUS_BELLI_META[detectCasusBelli(state, playerId, targetId)].threat} / ${CASUS_BELLI_META[detectCasusBelli(state, playerId, targetId)].repDelta >= 0 ? '+' : ''}${CASUS_BELLI_META[detectCasusBelli(state, playerId, targetId)].repDelta} İtibar`}</span>
          </div>
          <div class="card-btn-sub">Tüm paktları bozar; savaş gerekçesine (Casus Belli) göre Avrupa Tehdidi ve İtibar işlenir.</div>
        </button>
      </div>
    `;
  }

  const banner=targetId==='britain'?'britain':targetId==='prussia'?'gate':targetId==='france'?'academy':'hall';
  return `<div class="split-d embassy-d">
    <section class="frame countries-d"><h2>Devletler</h2>
      <div class="nation-d"><span style="background:${NATIONS[playerId].color}">${icon('eagle')}</span><strong>${NATIONS[playerId].name}<small>Ülkeniz</small></strong></div>
      ${leftCards}
      <details><summary>Güç dengesi</summary>${renderCoalitionAndHegemonBanner(state,playerId)}</details></section>
    <section class="envoy-d">
      <div class="panorama" style="--art:url(${art(banner)})">
        <div class="d-name">${targetDef.name}</div>${statusPill}<details><summary>Ulusal güç</summary>${targetDef.skillSummary}</details>
        <i>Baş tehdit · ${primaryThreatName}　 Güç oranı · ${(targetIntel.power/Math.max(1,getNationIntel(state,playerId).power)).toFixed(2)}×</i>
        <i>${planSummary}</i>
        <details><summary>Devlet bilgileri</summary>
        ${overlordName?overlordName+' himayesi • ':''}${RELIGION_LABELS[targetDef.religion]} • ${targetDef.doctrine.name}
        • ${targetIntel.cityCount} şehir • Güç ${targetIntel.power} (Blok ${targetIntel.blocPower}) ${posture?.label??''}
        <br>Baş tehdit · ${primaryThreatName} • ${planSummary}
        <br>${sharedSpheres.map(s=>SPHERE_LABELS[s]).join(', ')}
        ${targetGuarantors.length?' • Garantör '+targetGuarantors.map(g=>NATIONS[g]?.name).join(', '):''}
        ${warScar?' • Savaş izi '+warScar:''}</details>
      </div>
      <div class="frame d-stats"><span>${icon('hand')} İlişki ${signed(relScore)}</span><span>${icon('shield')} Güven ${trustVal}/100</span>
        <span>${icon('threat')} Tehdit ${threatToTarget}/100</span><span>${icon('crown')} İtibar ${myRep}/100</span></div>
      <div class="offers-d scroll-d">${rightBody}</div>
    </section></div>`;
}

function bindProposals(root:HTMLElement) {
  const grid=root.querySelector<HTMLElement>('.realpolitik-grid');
  if(!grid) return;
  const actions=Array.from(grid.querySelectorAll<HTMLButtonElement>('button'));
  grid.className='split-d choices-d';
  grid.innerHTML='<section class="frame scroll-d"><h2>Diplomatik adımlar</h2></section><section class="frame detail-d scroll-d"></section>';
  const list=grid.firstElementChild!, detail=grid.lastElementChild!;
  const names:Record<string,string>={'btn-war':'Savaş ilan et','btn-envoy':'Elçi gönder','btn-subsidy':'Yardım gönder','btn-ult-tribute':'Ültimatom ver','btn-ult-vassal':'Ültimatom ver','btn-guarantee':'Garanti ver'};
  const ongoing:string[]=[];
  for(const action of actions){
    const item=document.createElement('button');
    item.innerHTML=action.querySelector('.card-btn-top')!.innerHTML;
    item.className='proposal-d';
    const label=action.querySelector('strong')!.textContent!;
    const active=action.classList.contains('active');
    if(active) ongoing.push(label);
    const info=document.createElement('div');
    info.innerHTML=action.innerHTML;
    if(info.querySelector('.factor-strip')) info.querySelector('.factor-strip')!.insertAdjacentHTML('beforebegin','<h2>Kararı etkileyenler</h2>');
    action.textContent=active?(action.disabled?'Yürürlükte':'Anlaşmayı sonlandır'):names[action.id]??'Teklifi gönder';
    action.className='cta';
    item.onclick=e=>{
      for(const b of list.querySelectorAll('button')) b.setAttribute('aria-pressed',String(b===item));
      for(const child of detail.children) (child as HTMLElement).hidden=child!==info;
      // Telefonda ayrıntı listenin altında kalır, seçince oraya kaydır
      if(e.isTrusted && window.matchMedia('(max-width:740px)').matches) detail.scrollIntoView({behavior:'smooth',block:'center'});
    };
    list.append(item);
    info.append(action);
    detail.append(info);
  }
  if(ongoing.length) list.insertAdjacentHTML('beforeend',`<h2>Yürürlükte</h2>${ongoing.join('<br>')}`);
  const preferred=actions.findIndex(a=>a.id==='btn-access');
  list.querySelectorAll('button')[Math.max(0,preferred)].click();
}

function bindSearch(root:HTMLElement){
  const input=root.querySelector('input[type=search]') as HTMLInputElement;
  input.oninput=()=>root.querySelectorAll<HTMLElement>('[data-country]').forEach(b=>{
    b.hidden=!b.dataset.country!.toLocaleLowerCase('tr').includes(input.value.trim().toLocaleLowerCase('tr'));
  });
}

function nationsList(state:GameState,ids:string[],center:string,selected:string,map:boolean){
  return `<input type="search" placeholder="Devlet ara" aria-label="Devlet ara"><div class="scroll-d">
    ${ids.map(id=>{
      const def=NATIONS[id],r=getRelation(state,center,id),score=r?.score??0;
      const flag=['france','britain','ottoman','russia'].includes(id)?`<img alt="" src="${art('flag'+id)}">`:
        `<span style="background:${def.color}">${icon('eagle')}</span>`;
      return `<button class="nation-d" data-country="${def.name}" data-${map?'center':'diptarget'}="${id}" aria-pressed="${selected===id}">
      ${flag}<strong>${def.name}${map?'':`<small>${r?.atWar?'Savaşta':r?.allied?'Müttefik':r?.truceTurns?'Ateşkes':r?.tradePact?'Ticaret':'Barış'}${!r?.atWar && tradeBlockReason(state,center,id)?' · Ambargo':''}</small>`}</strong>
      <b class="${score<0?'bad':'good'}">${id===center?'✓':signed(score)}</b></button>`;
    }).join('')}</div>`;
}

function renderAtlasNetwork(dipEl: HTMLElement, state: GameState, playerId: string, cb: DiplomacyCallbacks): void {
  const sideEl = dipEl.querySelector<HTMLElement>('#dv-net-side');
  const mainEl = dipEl.querySelector<HTMLElement>('#dv-net-main');
  if (!sideEl || !mainEl) return;

  const center = state.turnOrder.includes(atlasCenterId) ? atlasCenterId : playerId;
  const centerDef = NATIONS[center];
  const ramp = TONES.map(([n]) => `${relationTone(n)} ${(n + 100) / 2}%`).join(',');

  sideEl.innerHTML = `
    <div class="dv-identity">
      ${dvTiny(14)}
      <div>
        <h2>${centerDef.name}</h2>
        <span>Merkez Ülke <i>◆</i> ${state.year}</span>
      </div>
    </div>
    <div class="dv-sidehead">Avrupa Devletleri <b>${state.turnOrder.length}</b></div>
    <div class="dv-sideList scroll-d">
      ${state.turnOrder
        .map((id) => {
          const def = NATIONS[id];
          const sc = id === center ? 0 : (getRelation(state, center, id)?.score ?? 0);
          return `
            <button data-atlas-center="${id}" class="${id === center ? 'chosen' : ''}">
              <span class="dv-nation-dot" style="background:${def.color}"></span>
              <span>${def.name}</span>
              ${id === center ? '<b style="margin-left:auto;color:#f6cc72">★</b>' : `<span class="${sc < 0 ? 'red' : 'mint'}">${signed(sc)}</span>`}
            </button>`;
        })
        .join('')}
    </div>
    <div class="dv-sideFoot">
      ${
        center !== playerId
          ? `<button id="dv-atlas-embassy" class="dv-primary">${d2Icon('landmark', 16)} Elçilikte Aç</button>`
          : ''
      }
      <button id="dv-dip-back" class="d2-rim" style="width:100%">${d2Icon('arrow-left', 16)} Haritaya Dön</button>
    </div>
  `;

  const activeSet = new Set(state.turnOrder);
  const fills = ATLAS_NATION_ORDER.map((nid, idx) => {
    if (!activeSet.has(nid)) return '';
    const isCenter = nid === center;
    const sc = isCenter ? 0 : (getRelation(state, center, nid)?.score ?? 0);
    const fill = isCenter ? '#f6cc72' : relationTone(sc);
    return `<path class="region" data-atlas-center="${nid}" d="${EUROPE_TERRITORIES[idx]}" fill-rule="evenodd" fill="${fill}" stroke="#534632" stroke-width="1.7" stroke-linejoin="round"><title>${NATIONS[nid]?.name ?? nid} · ${isCenter ? 'Merkez' : signed(sc)}</title></path>`;
  }).join('');

  const centerIdx = ATLAS_NATION_ORDER.indexOf(center);
  const centerOutline =
    centerIdx >= 0
      ? `<path d="${EUROPE_TERRITORIES[centerIdx]}" fill="none" stroke="#ffe4a2" stroke-width="3" stroke-linejoin="round" pointer-events="none"/>`
      : '';

  const labels = ATLAS_NATION_ORDER.map((nid, idx) => {
    if (!activeSet.has(nid)) return '';
    const [x, y] = ATLAS_MARKERS[idx];
    const isCenter = nid === center;
    const sc = isCenter ? 0 : (getRelation(state, center, nid)?.score ?? 0);
    const short = ATLAS_SHORT_NAMES[nid] ?? NATIONS[nid]?.name ?? nid;
    const cls = isCenter ? 'here' : sc < 0 ? 'hostile' : 'friendly';
    return `<foreignObject x="${x - 115}" y="${y - 32}" width="230" height="64">
      <div xmlns="http://www.w3.org/1999/xhtml" class="dv-pinWrap">
        <button data-atlas-center="${nid}" class="dv-pin ${cls}" title="${NATIONS[nid]?.name} merkezli göster">
          <span class="dv-nation-dot" style="background:${NATIONS[nid]?.color ?? '#888'}"></span>
          <span>${short}</span>
          ${isCenter ? '<b style="color:#f6cc72">★</b>' : scoreBadgeHtml(sc)}
        </button>
      </div>
    </foreignObject>`;
  }).join('');

  const compassSvg = `<g transform="translate(107 138)" opacity=".82" fill="#b69558" text-anchor="middle"><circle r="55" stroke="#ad955c" fill="none"/><circle r="51" stroke="#ad955c" fill="none"/>${Array.from(
    { length: 8 },
    (_, n) =>
      `<g transform="rotate(${45 * n}) scale(${n % 2 ? 0.63 : 1})"><path d="M0 -64L10 0H-10Z" fill="#efd497" stroke="#ba9d60"/><path d="M0 -64L10 0H0Z" fill="#685638"/></g>`
  ).join('')}<circle r="8" stroke="#f4d187" fill="#263434"/><text y="-70" font-size="19">K</text></g>`;

  mainEl.innerHTML = `
    <div class="dv-mapHead">
      <div>
        <div class="dv-eyebrow">Avrupa ◆ ${state.year}</div>
        <h1>İlişki Ağı</h1>
      </div>
      <div class="dv-options">
        <button id="dv-zoom-out" class="d2-rim" ${atlasZoom <= 1 ? 'disabled' : ''} title="Uzaklaştır">${d2Icon('minus', 17)}</button>
        <button id="dv-zoom-reset" class="d2-rim" title="${NATIONS[playerId].name} merkezli görünüm">${d2Icon('compass', 17)}</button>
        <button id="dv-zoom-in" class="d2-rim" ${atlasZoom >= 2 ? 'disabled' : ''} title="Yakınlaştır">${d2Icon('plus', 17)}</button>
      </div>
    </div>
    <div class="dv-canvas">
      <svg viewBox="0 0 1240 750" style="width:${atlasZoom * 100}%;min-width:${atlasZoom * 1000}px" xmlns="http://www.w3.org/2000/svg" aria-label="Avrupa devlet ilişkileri">
        <defs>
          <linearGradient id="dvLand" x2=".3" y2="1"><stop stop-color="#a79262"/><stop offset=".53" stop-color="#dac590"/><stop offset="1" stop-color="#a58c5a"/></linearGradient>
          <path id="dvCoast" d="${EUROPE_GEO.coast}"/>
          <clipPath id="dvMainland"><use href="#dvCoast"/></clipPath>
        </defs>
        <rect width="1240" height="750" fill="#244344"/>
        <use href="#dvCoast" stroke="#759384" stroke-width="14" opacity=".21"/>
        <use href="#dvCoast" stroke="#9dac8b" stroke-width="6" opacity=".5"/>
        <use href="#dvCoast" stroke="#645936" stroke-width="1.4" fill="url(#dvLand)"/>
        <g clip-path="url(#dvMainland)">${fills}${centerOutline}</g>
        <g pointer-events="none">
          <path d="${EUROPE_GEO.river}" fill="none" stroke="#44635d" stroke-width=".95" opacity=".37"/>
          <path d="${EUROPE_GEO.grid}" fill="none" stroke="#4b5140" opacity=".21"/>
          <g fill="#ede1af" font-family="Divan,serif" font-style="italic" letter-spacing="4" font-size="17" opacity=".7">
            <text x="709" y="716">AKDENİZ</text>
            <text x="945" y="468">KARADENİZ</text>
            <text x="52" y="330">ATLAS</text>
            <text x="30" y="358">OKYANUSU</text>
          </g>
          ${compassSvg}
        </g>
        ${labels}
      </svg>
    </div>
    <div class="dv-mapFoot">
      <span class="dv-nation-dot" style="background:${centerDef.color};width:14px;height:14px"></span>
      <strong>${centerDef.name}</strong>
      <div class="dv-relScale">
        <div style="background:linear-gradient(to right,${ramp})"></div>
        <span><b>−100</b><b>−50</b><b>0</b><b>+50</b><b>+100</b></span>
      </div>
      ${center !== playerId ? `<button id="dv-atlas-embassy-2" class="d2-rim">${d2Icon('landmark', 16)} Elçiliğe Git</button>` : '<small style="color:#a9b5af">Merkezi değiştirmek için bir ülkeye tıkla</small>'}
    </div>
  `;

  // Harita ekrana sığmıyorsa ortadaki ülke görünsün
  const canvas = mainEl.querySelector<HTMLElement>('.dv-canvas');
  const pin = canvas?.querySelector('.dv-pin.here');
  if (canvas && pin) {
    const c = canvas.getBoundingClientRect();
    const p = pin.getBoundingClientRect();
    canvas.scrollLeft += p.left + p.width / 2 - (c.left + c.width / 2);
    canvas.scrollTop += p.top + p.height / 2 - (c.top + c.height / 2);
  }

  dipEl.querySelectorAll<HTMLElement>('[data-atlas-center]').forEach((el) => {
    el.addEventListener('click', () => {
      atlasCenterId = el.dataset.atlasCenter!;
      renderAtlasNetwork(dipEl, state, playerId, cb);
    });
  });
  dipEl.querySelector('#dv-zoom-in')?.addEventListener('click', () => {
    atlasZoom = Math.min(2, atlasZoom + 0.35);
    renderAtlasNetwork(dipEl, state, playerId, cb);
  });
  dipEl.querySelector('#dv-zoom-out')?.addEventListener('click', () => {
    atlasZoom = Math.max(1, atlasZoom - 0.35);
    renderAtlasNetwork(dipEl, state, playerId, cb);
  });
  dipEl.querySelector('#dv-zoom-reset')?.addEventListener('click', () => {
    atlasCenterId = playerId;
    atlasZoom = 1;
    renderAtlasNetwork(dipEl, state, playerId, cb);
  });
  const openEmb = () => {
    cb.onSelectTarget(center);
    cb.onSetTab('embassy');
  };
  dipEl.querySelector('#dv-atlas-embassy')?.addEventListener('click', openEmb);
  dipEl.querySelector('#dv-atlas-embassy-2')?.addEventListener('click', openEmb);
  dipEl.querySelector('#dv-dip-back')?.addEventListener('click', cb.onClose);
}

function renderDevletHomefront(state: GameState, playerId: string): string {
  const p = state.nations[playerId];
  const nDef = NATIONS[playerId];
  const h = canActivateHomelandDefense(state, playerId);
  const avgSat = Math.round(h.avgSatisfaction);
  const occPct = Math.round(h.occupiedRatio * 100);
  const rep = getReputation(state, playerId);
  const enemies = state.turnOrder.filter((id) => id !== playerId && areAtWar(state, playerId, id));
  const allies = countIndependentAllies(state, playerId);
  const trades = countTradePacts(state, playerId);

  return `
    <aside class="dv-aside">
      <div class="dv-identity">
        ${dvTiny(14)}
        <div>
          <h2>${nDef.name}</h2>
          <span>${state.year} <i>◆</i> Tur ${state.turn}</span>
        </div>
      </div>
      <div class="dv-sidehead">Devlet Özeti</div>
      <div style="padding:0 var(--g);flex:1;overflow:auto">
        <div class="dv-record"><span>${d2Icon('coins', 16)} Hazine</span><b>${Math.round(p.gold).toLocaleString('tr-TR')}</b></div>
        <div class="dv-record"><span>${d2Icon('crown', 16)} İtibar</span><b>${rep} / 100</b></div>
        <div class="dv-record"><span>${d2Icon('swords', 16)} Aktif Savaş</span><b>${enemies.length}</b></div>
        <div class="dv-record"><span>${d2Icon('handshake', 16)} İttifak / Ticaret</span><b>${allies} / ${trades}</b></div>
        ${LINE_HTML}
        <div class="dv-sub"><h3>Savaş Hâli</h3><i></i></div>
        ${
          enemies.length
            ? enemies
                .map(
                  (eid) => `
                <button data-diptarget="${eid}" class="d2-rim" style="width:100%;justify-content:space-between;margin-bottom:6px">
                  <span style="display:flex;align-items:center;gap:6px"><span class="dv-nation-dot" style="background:${NATIONS[eid].color}"></span> ${NATIONS[eid].name}</span>
                  ${d2Icon('chevron-right', 15)}
                </button>`
                )
                .join('')
            : '<div style="color:#a9b5af;font-size:max(var(--yazi-kucuk), .9em)">Aktif savaş yok — barış hâli sürüyor.</div>'
        }
      </div>
      <div class="dv-sideFoot">
        <button id="dv-dip-back" class="d2-rim" style="width:100%">${d2Icon('arrow-left', 16)} Haritaya Dön</button>
      </div>
    </aside>

    <main class="dv-main scroll-d">
      <section class="dv-hero">
        <div class="dv-painting">${dvArt('discover', 3)}</div>
        <div>
          <div class="dv-eyebrow">${nDef.name} ◆ ${state.year}</div>
          <h1>İç Cephe</h1>
          <span style="color:#d4dcd3">${avgSat >= 45 ? 'Halkın düzeni ve vergi uyumu sağlam.' : 'Halkın güveni sarsıldı — vergi veya savaş yükünü azalt.'}</span>
        </div>
      </section>
      <div class="dv-sub"><h3>Halkın Nabzı</h3><i></i></div>
      <div class="dv-pulse">
        <article>
          ${dvTiny(5)}
          <div>
            <h3><span>Halk Memnuniyeti</span><b>${avgSat} <small>/ 100</small></b></h3>
            <div class="dv-scale"><div class="dv-meter"><i style="width:${avgSat}%"></i></div><b style="left:45%"></b></div>
            <p>Vatan Savunması ilanı için en az %45 memnuniyet gerekir.</p>
          </div>
        </article>
        <article>
          ${dvTiny(8)}
          <div>
            <h3><span>Rövanşizm</span><b>${p.revanchismPotential} <small>/ 100</small></b></h3>
            <div class="dv-scale"><div class="dv-meter hot"><i style="width:${Math.min(100, p.revanchismPotential)}%"></i></div><b style="left:35%"></b></div>
            <p>${p.revanchismTurns > 0 ? `Aktif rövanşizm dalgası: ${p.revanchismTurns} tur kaldı.` : '35 puanda diplomatik kriz ve intikam savaşı riski doğar.'}</p>
          </div>
        </article>
        <article>
          ${dvTiny(10)}
          <div>
            <h3><span>İşgal Edilen Ana Şehirler</span><b>%${occPct}</b></h3>
            <div class="dv-scale"><div class="dv-meter gauge"><i style="width:${Math.min(100, occPct)}%"></i></div><b style="left:25%"></b></div>
            <p>Vatan Savunması ilanı için çekirdek şehirlerin en az %25’i işgal altında olmalıdır.</p>
          </div>
        </article>
      </div>
    </main>

    <section class="dv-detail scroll-d">
      <div class="dv-painting">${dvArt('edicts', 7)}</div>
      <div class="dv-detailBody">
        <div class="dv-eyebrow">Millî Seferberlik</div>
        <h2>Vatan Savunması</h2>
        <p class="dv-desc">${p.homelandDefenseTurns > 0 ? `Vatan Savunması aktif — ${p.homelandDefenseTurns} tur kaldı.` : '5 tur boyunca milis maliyeti düşer; vergi ve sanayi gelirleri geçici olarak azalır.'}</p>
        ${LINE_HTML}
        <div class="dv-record mint"><span>${d2Icon('shield', 16)} Milis maliyeti</span><b>−%35</b></div>
        <div class="dv-record red"><span>${d2Icon('coins', 16)} Vergi geliri</span><b>−%25</b></div>
        <div class="dv-record red"><span>${d2Icon('factory', 16)} Sanayi üretimi</span><b>−%25</b></div>
        <div class="dv-sub"><h3>İlan Koşulları</h3><i></i></div>
        <div class="dv-record ${h.hasSatisfactionReq ? 'mint' : 'red'}"><span>${d2Icon(h.hasSatisfactionReq ? 'circle-check' : 'circle-x', 16)} Memnuniyet ≥ %45</span><b>%${avgSat}</b></div>
        <div class="dv-record ${h.hasOccupiedReq ? 'mint' : 'red'}"><span>${d2Icon(h.hasOccupiedReq ? 'circle-check' : 'circle-x', 16)} İşgal oranı ≥ %25</span><b>%${occPct}</b></div>
        <div class="dv-cta">
          <button id="btn-homeland" class="dv-primary ${h.can ? '' : 'muted'}" ${h.can ? '' : 'disabled'}>
            ${d2Icon(p.homelandDefenseTurns > 0 || h.can ? 'shield' : 'lock-keyhole', 18)}
            ${p.homelandDefenseTurns > 0 ? `Etkin · ${p.homelandDefenseTurns} tur kaldı` : 'Vatan Savunması İlan Et'}
          </button>
        </div>
      </div>
    </section>
  `;
}

