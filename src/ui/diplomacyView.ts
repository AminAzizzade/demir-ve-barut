import {allianceLimit} from '../core/systems/nationalPowers.js';
import { hexKey, hexNeighbors } from '../core/hex/coords.js';
import { art, heading, icon, meter, signed } from './divan.js';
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
    dipEl.classList.add('hidden');
    return;
  }

  const playerId = state.playerNationId;
  const otherNations = state.turnOrder.filter((id) => id !== playerId);
  const targetId = otherNations.includes(diplomacyTargetId) ? diplomacyTargetId : (otherNations[0] ?? 'france');

  dipEl.classList.remove('hidden');
  dipEl.innerHTML = `<div class="divan dip-d">
    ${heading('Elçilik Divanı','dip',activeTab,[['embassy','Elçilik','building'],['network','İlişki Ağı','hand'],['homefront','İç Cephe','shield']])}
    ${activeTab==='embassy'?renderEmbassyMasterDetail(state,playerId,otherNations,targetId,selectedPeaceDemands):
      activeTab==='network'?'<div class="split-d network-d"></div>':renderHomefrontPanel(state,playerId)}
    </div>`;
  if(activeTab==='network'){
    const root=dipEl.querySelector<HTMLElement>('.network-d')!;
    renderMap(root,state,playerId);
  }else if(activeTab==='embassy'){
    bindSearch(dipEl);
    bindProposals(dipEl);
  }
  document.getElementById('dip-close')?.addEventListener('click', cb.onClose);
  dipEl.querySelectorAll<HTMLButtonElement>('button[data-diptab]').forEach((b) => {
    b.addEventListener('click', () => cb.onSetTab(b.dataset.diptab as DiplomacyTab));
  });
  dipEl.querySelectorAll<HTMLElement>('[data-diptarget]').forEach((el) => {
    el.addEventListener('click', () => {
      cb.onSelectTarget(el.dataset.diptarget!);
      if (activeTab === 'network') cb.onSetTab('embassy');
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
        ? ` <span class="eval-pill" style="margin-left:6px; background:#854d0e; color:#fef08a">⚠ Yükselen Hegemon: ${NATIONS[state.hegemonTracker.candidateId]?.name} (${state.hegemonTracker.streak}/3t)</span>`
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
        <div style="margin-top:8px; padding:8px; border-radius:6px; background:rgba(120,53,15,0.14); border:1px solid #92400e; color:#451a03; font-size:11px">
          <div style="font-weight:700; margin-bottom:3px">💬 ${targetDef.name} Karşı Teklifi:</div>
          <div style="margin-bottom:6px; line-height:1.35">${counterOffer.explanation}</div>
          <button id="btn-accept-counter" data-counter-ids="${counterOffer.demandIds.join(',')}" class="btn small end-turn-btn full-btn">
            ✔ Karşı Teklifi Kabul Et ve Mühürle (${counterOffer.totalCost} Kr)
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
                    <strong>${d.cost} Kr</strong>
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
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; margin-bottom:4px">
              <strong>${targetDef.name} Barış Kararı:</strong>
              <span class="eval-pill ${peaceEval.accepted ? 'ok' : 'no'}">${peaceEval.accepted ? `✔ Kabul (+${peaceEval.score})` : `✖ Red (${peaceEval.score})`}</span>
            </div>
            <div class="factor-strip">${peaceFactorsHtml}</div>
          </div>
          <button id="btn-sign-peace" class="wax-seal-btn" ${!peaceEval.accepted ? 'disabled' : ''}>
            🕯 ${!peaceEval.accepted ? 'Rakip Bu Şartları Reddediyor' : selectedCost === 0 ? 'Beyaz Barışı Mühürle' : `Antlaşmayı Mühürle (${selectedCost} Kr)`}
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
      ? `Ateşkes (${rel.truceTurns}t)`
      : napActive
        ? `Saldırmazlık (${rel?.nonAggressionTurns}t)`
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
      `<span class="eval-pill ${ok ? 'ok' : 'no'}" title="${reason}">${ok ? `✔ Kabul (+${score})` : `✖ Red (${score})`}</span>`;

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
            ${napActive ? `<span class="eval-pill ok">${rel?.nonAggressionTurns}t</span>` : evalPill(napEval.accepted, napEval.score, napEval.reason)}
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
          <div class="card-btn-top"><strong>✉ Elçi Gönder</strong><span>${envoyCd > 0 ? `⏳ ${envoyCd}t` : '40 Altın'}</span></div>
          <div class="card-btn-sub">İlişki & +4 Güven (tur başı 1 adım, 2 tur bekleme).</div>
        </button>

        <button id="btn-subsidy" class="btn card-btn" ${player.gold < 100 || actedThisTurn || subsidyCd > 0 ? 'disabled' : ''}>
          <div class="card-btn-top"><strong>💰 Savaş Sübvansiyonu</strong><span>${subsidyCd > 0 ? `⏳ ${subsidyCd}t` : '100 Altın'}</span></div>
          <div class="card-btn-sub">Hazine desteği (+16 İlişki, +5 Güven).</div>
        </button>

        <button id="btn-ult-tribute" class="btn card-btn" ${actedThisTurn || Boolean(warBlockedReason) || rel?.allied ? 'disabled' : ''} title="${ultTribute.reason}">
          <div class="card-btn-top">
            <strong>⚡ Ültimatom (150g)</strong>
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
            <span>${warBlockedReason || `+${CASUS_BELLI_META[detectCasusBelli(state, playerId, targetId)].threat} AE / ${CASUS_BELLI_META[detectCasusBelli(state, playerId, targetId)].repDelta >= 0 ? '+' : ''}${CASUS_BELLI_META[detectCasusBelli(state, playerId, targetId)].repDelta} İtibar`}</span>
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
    item.onclick=()=>{
      for(const b of list.querySelectorAll('button')) b.setAttribute('aria-pressed',String(b===item));
      for(const child of detail.children) (child as HTMLElement).hidden=child!==info;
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

function renderMap(root:HTMLElement,state:GameState,center:string){
  const borders:string[]=[], shores:string[]=[];
  const edges=[[8.66,-5],[0,-10],[-8.66,-5],[-8.66,5],[0,10],[8.66,5]];
  const paths=new Map<string,string[]>();
  const xy=({q,r}:{q:number;r:number})=>[(q+r/2)*17.32,r*15];
  for(const tile of Object.values(state.tiles)){
    if(tile.terrain==='water') continue;
    const id=tile.ownerNationId??'';
    const [x,y]=xy(tile.coord);
    hexNeighbors(tile.coord).forEach((pos,i)=>{
      const other=state.tiles[hexKey(pos)];
      const coast=!other||other.terrain==='water';
      if(!coast && (other.ownerNationId===tile.ownerNationId||i>=3))return;
      const [a,b]=edges[i],[c,d]=edges[(i+5)%6];
      (coast?shores:borders).push('M'+(x+a).toFixed(2)+' '+(y+b)+'L'+(x+c).toFixed(2)+' '+(y+d));
    });
    if(!paths.has(id)) paths.set(id,[]);
    paths.get(id)!.push(`M${x.toFixed(2)} ${y-10}l8.66 5v10l-8.66 5 -8.66 -5v-10Z`);
  }
  const width=state.cols*17.32,height=state.rows*15;
  const colors=(id:string)=>id===center?'#fff8e4':!id?'#5d6247':(getRelation(state,center,id)?.score??0)<0?'#c62621':'#379820';
  const cities=Object.values(state.cities);
  const occupied:{x:number;y:number;w:number}[]=[];
  const labels=state.turnOrder.map(id=>{
    const city=cities.find(c=>c.nationId===id&&c.isCapital)??cities.find(c=>c.nationId===id);
    if(!city)return '';
    const [cx,cy]=xy(city.coord);
    const w=(NATIONS[id].name.length+5)*width/206;
    const x=Math.max(w,Math.min(width-w,cx));
    const step=width/39;
    let y=cy;
    for(let i=1;i<32 && occupied.some(l=>Math.abs(x-l.x)<w+l.w&&Math.abs(y-l.y)<step);i++){
      y=cy+Math.ceil(i/2)*(i%2?step:-step);
    }
    occupied.push({x,y,w});
    const r=getRelation(state,center,id);
    return `<text data-center="${id}" x="${x}" y="${y}" text-anchor="middle">${NATIONS[id].name} ${center===id?'★':signed(r?.score??0)}</text>`;
  }).join('');
  root.innerHTML=`<section class="frame atlas-d"><h2>Avrupa • ${state.year}</h2>
    <svg viewBox="-12 -12 ${width+24} ${height+24}">
      ${Array.from(paths,([id,parts])=>`<path fill="${colors(id)}" stroke="${colors(id)}" stroke-width="0.8" ${id?`data-center="${id}"`:''} d="${parts.join('')}"/>`).join('')}
      <path d="${borders.join('')}" stroke="#1f260d" stroke-width="2.4" fill="none"/><path d="${shores.join('')}" stroke="#d9b857" stroke-width="1.6" fill="none"/><g font-size="${width/56}">${labels}</g>
    </svg><footer>■ Seçili ülke　 <b class="good">■ Olumlu veya nötr</b>　 <b class="bad">■ Olumsuz</b></footer></section>
    <section class="frame countries-d"><div class="panorama" style="--art:url(${art(center==='prussia'?'gate':center==='britain'?'britain':'hall')})"><h2>${NATIONS[center].name}</h2>★ Merkez ülke</div>
    <h2>Ülke seç</h2>${nationsList(state,state.turnOrder,center,center,true)}
    <i>Haritanın merkezini değiştirmek için bir ülke seç.</i></section>`;
  bindSearch(root);
  root.querySelectorAll<HTMLElement>('[data-center]').forEach(el=>el.onclick=()=>renderMap(root,state,el.dataset.center!));
}

function renderHomefrontPanel(state:GameState,playerId:string){
  const p=state.nations[playerId], h=canActivateHomelandDefense(state,playerId);
  const stat=(pic:string,label:string,n:number)=>`<div class="pulse-d">${icon(pic)}<div><div class="line-d">${label}<b>${n} / 100</b></div>${meter(n)}</div></div>`;
  return `<div class="panorama home-d ${playerId==='prussia'?'':'plain-d'}" style="--art:url(${art('home')})">
    <h2>${NATIONS[playerId].name} • ${state.year}</h2><div class="d-name">İç Cephe</div>
    <i>${h.avgSatisfaction>=50?'Halkın düzeni ve vergi uyumu sağlam.':'Halk memnuniyeti düşük.'}</i></div>
    <div class="split-d front-d"><section class="frame scroll-d"><h2>Halkın nabzı</h2>
    ${stat('happy','Halk memnuniyeti',Math.round(h.avgSatisfaction))}
    ${stat('fire','Rövanşizm',p.revanchismPotential)}
    <i>${p.revanchismTurns>0?p.revanchismTurns+' tur etkin':'35 puanda diplomatik kriz riski doğar.'}</i></section>
    <section class="frame detail-d scroll-d"><h2>${icon('shield')} Vatan savunması</h2>
    <i>5 tur sürer</i><div class="line-d">Milis maliyeti <b class="good">−%35</b></div>
    <div class="line-d">Vergi ve sanayi <b class="bad">−%25</b></div>
    <h2>İlan koşulları</h2>
    <div class="line-d">Halk memnuniyeti ≥ %45 <b class="${h.hasSatisfactionReq?'good':'bad'}">%${Math.round(h.avgSatisfaction)}</b></div>
    <div class="line-d">İşgal edilen ana şehirler ≥ %25 <b class="${h.hasOccupiedReq?'good':'bad'}">%${Math.round(h.occupiedRatio*100)}</b></div>
    <button class="cta" id="btn-homeland" ${h.can?'':'disabled'}>${p.homelandDefenseTurns>0?'Etkin · '+p.homelandDefenseTurns+' tur kaldı':'Vatan Savunması İlan Et'}</button></section></div>`;
}

