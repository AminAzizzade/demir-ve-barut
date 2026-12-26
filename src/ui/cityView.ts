import { CITY_LEVELS_V5 } from '../data/balanceV5.js';
import {
  calculateCityOutput,
  canConstructBuilding,
  canUpgradeCityLevel,
  computeCityFortMaxHp,
  computeCityPopulationGrowthRate,
  countCityRegularBuildings,
  getCityUpgradeCost,
  isPortBlockaded,
} from '../core/systems/economy.js';
import { calculateCityFoodOutput, activeUnitFood } from '../core/systems/food.js';
import {
  canQueueNavalAtCity,
  canRecruitLandUnitAtCity,
  canUpgradeShipyard,
  getEffectiveUnitCost,
  getEliteCapacityStatus,
} from '../core/systems/production.js';
import { buildingLevel, buildingProject, buildingYield, cityDefense, cityDefensePercent } from '../core/systems/buildingLevels.js';
import { facilityCity, facilitySlots, infrastructure } from '../core/systems/citySlots.js';
import { hasAnyTech } from '../core/systems/tech.js';
import { BuildingId, CitySpecializationId, GameState, TaxLevel } from '../core/types.js';
import { NATIONS } from '../data/nations.js';
import { UNIT_TYPES } from '../data/units.js';
import { BUILDINGS, TAX_POLICIES } from '../data/buildings.js';
import { TECHNOLOGIES } from '../data/technologies.js';
import { CITY_SPECIALIZATIONS, COMBAT_V4, ECONOMY_V4, SHIPYARD_TIERS } from '../data/balanceV4.js';
import { getUnitAt } from '../core/hex/pathfinding.js';
import { art, heading, meter, repaint, signed } from './divan.js';

export type CityTab = 'manage' | 'build' | 'recruit' | 'shipyard';

export interface CityPanelCallbacks {
  onSetCityTab: (tab: CityTab) => void;
  onSetTax: (cityId: string, tax: TaxLevel) => void;
  onSetAllTax: (tax: TaxLevel) => void;
  onSetSpecialization: (cityId: string, specId: CitySpecializationId) => void;
  onRepairFort: (cityId: string) => void;
  onToggleAutoDevelop: () => void;
  onBuild: (cityId: string, buildingId: BuildingId) => void;
  onDemolish: (cityId: string, buildingId: BuildingId) => void;
  onUpgradeCity: (cityId: string) => void;
  onRecruit: (cityId: string, typeId: string) => void;
  onUpgradeShipyard: (cityId: string) => void;
  onQueueNaval: (cityId: string, typeId: string) => void;
  onSelectUnit: (unitId: string) => void;
  onCloseCity: () => void;
  onCycleCity: (dir: -1 | 1) => void;
}

const ROMAN_TIER: Record<number, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };

let buildFilter = 'Tümü';
let recruitFilter = 'Tümü';
let selectedBuilding = '';
let selectedUnit = 'line_infantry';
let selectedShip = 'corvette';

function getBuildingCategory(id: BuildingId): 'Ekonomi' | 'Tarım' | 'Askerî' | 'Bilim' {
  if (BUILDINGS[id]?.isAgricultural) return 'Tarım';
  if (['academy', 'university'].includes(id)) return 'Bilim';
  if (['barracks', 'cavalry_academy', 'war_academy', 'logistics_center', 'hospital', 'star_fort'].includes(id)) {
    return 'Askerî';
  }
  return 'Ekonomi';
}

function getBuildingShortEffect(id: BuildingId, level = 1): string {
  const y = buildingYield(id, level);
  const parts: string[] = [];
  if (y.gold > 0) parts.push(`+${y.gold} Altın`);
  if (y.food > 0) parts.push(`+${y.food} Erzak`);
  if (y.foodPercent > 0) parts.push(`+%${y.foodPercent} Erzak`);
  if (y.storage > 0) parts.push(`+${y.storage} Depo`);
  if (y.industry > 0) parts.push(`+${y.industry} Sanayi`);
  if (y.science > 0) parts.push(`+${y.science} Bilim`);
  if (y.manpower > 0) parts.push(`+${y.manpower} İş gücü`);
  if (id === 'rail_station') parts.push('+2 hex ikmal');
  if (id === 'logistics_center') parts.push('+1 hex ikmal');
  return parts.length > 0 ? parts.join(' · ') : BUILDINGS[id]?.description ?? '';
}

function getUnitPic(id: string): string {
  if (/militia/.test(id)) return 'militia';
  if (/guard/.test(id)) return 'guard';
  if (/heavy|cuirass/.test(id)) return 'heavy';
  if (UNIT_TYPES[id]?.unitClass === 'cavalry') return 'light';
  if (/skirm|sharp|marks|jaeger/.test(id)) return 'skirmisher';
  return 'soldier';
}

export function renderModernCityPanel(
  panel: HTMLElement,
  state: GameState,
  cityId: string,
  activeTab: CityTab,
  cb: CityPanelCallbacks
): void {
  const city = state.cities[cityId];
  if (!city) {
    panel.classList.add('hidden');
    return;
  }

  const effectiveTab: CityTab = !city.isPort && activeTab === 'shipyard' ? 'manage' : activeTab;
  const nation = NATIONS[city.nationId];
  const isMine = city.nationId === state.playerNationId;
  const myCityCount = Object.values(state.cities).filter((c) => c.nationId === state.playerNationId).length;
  const unitOnCity = getUnitAt(state, city.coord);
  const out = calculateCityOutput(city, state);
  const foodOut = Math.round(calculateCityFoodOutput(state, city) * 10) / 10;
  const blockaded = isPortBlockaded(state, city);

  const satColor = city.satisfaction >= 60 ? '#86efac' : city.satisfaction >= 30 ? '#fde047' : '#fca5a5';
  const satSign = out.satisfactionDelta >= 0 ? '+' : '';
  const supplyRange =
    (city.occupationTurns === 0 ? 5 : city.isPort ? 4 : 3) +
    (city.buildings.includes('rail_station') ? 2 : 0) +
    (city.buildings.includes('logistics_center') ? 1 : 0) +
    (hasAnyTech(state, city.nationId, ['log_supply_convoys', 'supply_convoys']) ? 1 : 0) +
    (hasAnyTech(state, city.nationId, ['log_railroads', 'early_railroads']) ? 1 : 0) +
    (hasAnyTech(state, city.nationId, ['log_modern_logistics']) ? 1 : 0) +
    (hasAnyTech(state, city.nationId, ['au_danube_logistics']) ? 1 : 0);

  const upgCost = getCityUpgradeCost(city);
  const fortMax = computeCityFortMaxHp(state, city);
  const fortHp = city.fortHp ?? fortMax;
  const defPct = cityDefensePercent(city, fortMax > 0 && fortHp > 0);
  const nav = isMine && myCityCount > 1;
  const tabs: string[][] = [
    ['manage', 'Yönetim', 'building'],
    ['build', 'Binalar', 'bricks'],
    ['recruit', 'Asker Üret', 'swords'],
  ];
  if (city.isPort) tabs.push(['shipyard', 'Tersane', 'ship']);

  const usedSlotCount = countCityRegularBuildings(city, state, true);
  const facCount = facilitySlots(city, state);
  const growth = computeCityPopulationGrowthRate(state, city);
  const maxPop = city.maxPopulation ?? 100000;
  const curPop = city.population ?? 40000;
  const lvlTitle = CITY_LEVELS_V5[city.level as keyof typeof CITY_LEVELS_V5]?.title ?? 'Şehir';

  const slotBoxes = Array.from({ length: Math.max(city.maxSlots, usedSlotCount) }, (_, i) =>
    `<span class="cv-slot-box ${i < usedSlotCount ? 'filled' : ''}">${i < usedSlotCount ? '■' : '□'}</span>`
  ).join('');

  panel.classList.remove('hidden');
  panel.innerHTML = `<div class="divan city-d cv-root">
    ${heading('Şehir Divanı', 'c', effectiveTab, isMine ? tabs : [])}

    <div class="cv-header" style="--art:url(${art(city.isPort ? 'port' : 'town')})">
      <div class="cv-head-left">
        <div class="cv-title-row">
          ${nav ? '<button id="city-prev" class="cv-nav-btn" aria-label="Önceki şehir">‹</button>' : ''}
          <h1 class="cv-city-name">${city.name}</h1>
          ${nav ? '<button id="city-next" class="cv-nav-btn" aria-label="Sonraki şehir">›</button>' : ''}
          <span class="cv-pill gold">Sv.${city.level} · ${lvlTitle}</span>
          ${city.isCapital ? '<span class="cv-pill gold">★ Başkent</span>' : ''}
          ${city.isPort ? `<span class="cv-pill info">⚓ Liman (Tersane Sv.${city.shipyardLevel ?? 0})</span>` : ''}
          ${city.specialization ? `<span class="cv-pill good">${CITY_SPECIALIZATIONS[city.specialization].icon} ${CITY_SPECIALIZATIONS[city.specialization].name}</span>` : ''}
          ${blockaded ? '<span class="cv-pill bad">⛔ Abluka (-%40 Altın)</span>' : ''}
        </div>
        <div class="cv-sub-row">
          <span>${nation.name}</span>
          <span>🛡 Şehir Savunması <b>+%${defPct}</b></span>
          <span>📦 İkmal Menzili <b>${supplyRange} kare</b></span>
          <span>👥 Nüfus <b>${curPop.toLocaleString('tr-TR')}</b> / ${maxPop.toLocaleString('tr-TR')} (<b class="${growth >= 0 ? 'good' : 'bad'}">${growth >= 0 ? '+' : ''}%${(growth * 100).toFixed(1)}/tur</b>)</span>
          ${unitOnCity ? `<button id="btn-switch-unit" class="cv-inline-btn">🎖 Garnizon: ${UNIT_TYPES[unitOnCity.typeId].name}</button>` : ''}
        </div>
      </div>
      <div class="cv-head-right">
        <div class="cv-slot-summary">
          <div class="cv-slot-label">Genel Alan: <b>${usedSlotCount} / ${city.maxSlots}</b> ${slotBoxes}${city.isCapital&&city.level<6?' · Başkent +1':''}</div>
          ${(city.shipyardLevel ?? 0) > 0 || city.shipyardConstruction ? '<div class="cv-slot-note">⚓ Tersane 1 alan kullanıyor</div>' : ''}
          ${facCount > 0 ? `<div class="cv-slot-note">💣 ${facCount} Topçu Tesisi ${facCount} alan kullanıyor</div>` : ''}
          <div class="cv-infra-row">
            ${(['rail_station', 'granary', 'logistics_center'] as const)
              .map((k, i) => {
                const has = city.buildings.some((b) => b === k || (i === 1 && b === 'central_warehouse'));
                const lbl = ['Demiryolu', 'Ambar', 'Lojistik'][i];
                return `<span class="cv-infra-tag ${has ? 'on' : ''}">${has ? '✓' : '○'} ${lbl}</span>`;
              })
              .join('')}
          </div>
        </div>
      </div>
    </div>

    <div class="cv-kpi-bar">
      <div class="cv-kpi"><span>💰 Altın</span><b class="good">${signed(out.gold)}</b><small>Bakım -${out.buildingUpkeep}</small></div>
      <div class="cv-kpi"><span>🌾 Erzak</span><b class="good">+${foodOut}</b><small>Şehir üretimi</small></div>
      <div class="cv-kpi"><span>👥 İş Gücü</span><b>${signed(out.manpower)}</b><small>Tur başı</small></div>
      <div class="cv-kpi"><span>⚙ Sanayi</span><b>${signed(out.industry)}</b><small>Tur başı</small></div>
      <div class="cv-kpi"><span>📚 Bilim</span><b class="info">${signed(out.science)}</b><small>${out.science === 0 ? 'Akademi kur' : 'Tur başı'}</small></div>
      <div class="cv-kpi wide">
        <div class="cv-kpi-top">
          <span>${out.riotRisk ? '🔥 İsyan Riski' : '😊 Memnuniyet'}</span>
          <b style="color:${satColor}">%${city.satisfaction} (${satSign}${out.satisfactionDelta}/t)</b>
        </div>
        ${meter(city.satisfaction)}
      </div>
    </div>

    ${
      !isMine
        ? '<div class="frame cv-enemy-box"><h3>Düşman / Yabancı Şehir</h3><p>Bu şehri yönetebilmek için savaşta birliklerinle ele geçirmen gerekir.</p></div>'
        : effectiveTab === 'manage'
          ? renderManageTab(state, cityId, upgCost, fortHp, fortMax)
          : effectiveTab === 'build'
            ? renderBuildTab(state, cityId)
            : effectiveTab === 'recruit'
              ? renderRecruitTab(state, cityId)
              : renderShipyardTab(state, cityId, blockaded)
    }
  </div>`;

  panel.querySelector('#c-close')?.addEventListener('click', cb.onCloseCity);
  panel.querySelectorAll<HTMLButtonElement>('[data-bfilter],[data-rfilter],[data-card],[data-army],[data-ship]').forEach((btn) => {
    btn.onclick = () => {
      const d = btn.dataset;
      if (d.bfilter) {
        buildFilter = d.bfilter;
        selectedBuilding = '';
      }
      if (d.rfilter) {
        recruitFilter = d.rfilter;
      }
      if (d.card) selectedBuilding = d.card;
      if (d.army) selectedUnit = d.army;
      if (d.ship) selectedShip = d.ship;
      repaint(panel, () => renderModernCityPanel(panel, state, cityId, activeTab, cb));
    };
  });

  document.getElementById('city-prev')?.addEventListener('click', () => cb.onCycleCity(-1));
  document.getElementById('city-next')?.addEventListener('click', () => cb.onCycleCity(1));
  document.getElementById('btn-switch-unit')?.addEventListener('click', () => {
    if (unitOnCity) cb.onSelectUnit(unitOnCity.id);
  });
  document.getElementById('btn-upgrade-city')?.addEventListener('click', () => cb.onUpgradeCity(city.id));
  document.getElementById('btn-repair-fort')?.addEventListener('click', () => cb.onRepairFort(city.id));
  document.getElementById('btn-auto-dev')?.addEventListener('click', cb.onToggleAutoDevelop);
  document.getElementById('btn-upgrade-shipyard')?.addEventListener('click', () => cb.onUpgradeShipyard(city.id));

  panel.querySelectorAll<HTMLButtonElement>('button[data-ctab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.science) {
        buildFilter = 'Bilim';
        selectedBuilding = btn.dataset.science;
      }
      cb.onSetCityTab(btn.dataset.ctab as CityTab);
    });
  });
  panel.querySelectorAll<HTMLButtonElement>('button[data-tax]').forEach((btn) => {
    btn.addEventListener('click', () => cb.onSetTax(city.id, btn.dataset.tax as TaxLevel));
  });
  panel.querySelectorAll<HTMLButtonElement>('button[data-alltax]').forEach((btn) => {
    btn.addEventListener('click', () => cb.onSetAllTax(btn.dataset.alltax as TaxLevel));
  });
  panel.querySelectorAll<HTMLButtonElement>('button[data-spec]').forEach((btn) => {
    btn.addEventListener('click', () => cb.onSetSpecialization(city.id, btn.dataset.spec as CitySpecializationId));
  });
  panel.querySelectorAll<HTMLButtonElement>('button[data-build]').forEach((btn) => {
    btn.addEventListener('click', () => cb.onBuild(city.id, btn.dataset.build as BuildingId));
  });
  panel.querySelectorAll<HTMLButtonElement>('button[data-demolish]').forEach((btn) => {
    btn.addEventListener('click', () => cb.onDemolish(city.id, btn.dataset.demolish as BuildingId));
  });
  panel.querySelectorAll<HTMLButtonElement>('button[data-recruit]').forEach((btn) => {
    btn.addEventListener('click', () => cb.onRecruit(city.id, btn.dataset.recruit!));
  });
  panel.querySelectorAll<HTMLButtonElement>('button[data-qnaval]').forEach((btn) => {
    btn.addEventListener('click', () => cb.onQueueNaval(city.id, btn.dataset.qnaval!));
  });
}

function renderManageTab(
  state: GameState,
  cityId: string,
  upgCost: ReturnType<typeof getCityUpgradeCost>,
  fortHp: number,
  fortMax: number
): string {
  const city = state.cities[cityId];
  const player = state.nations[state.playerNationId];
  const check = canUpgradeCityLevel(state, city.id);
  const fortMissing = Math.max(0, fortMax - fortHp);
  const repairChunk = Math.min(25, fortMissing);
  const repairGold = Math.ceil((repairChunk / 20) * COMBAT_V4.fortRepairGoldPer20Hp);
  const repairInd = Math.ceil((repairChunk / 20) * COMBAT_V4.fortRepairIndustryPer20Hp);
  const canRepair = fortMissing > 0 && player.gold >= repairGold && player.industry >= repairInd;

  const scienceId =
    city.buildings.includes('academy') &&
    !city.buildings.includes('university') &&
    player.unlockedTechs.includes('sci_universities')
      ? 'university'
      : 'academy';

  const curPop = city.population ?? 40000;
  const maxPop = city.maxPopulation ?? 100000;

  return `<div class="cv-grid-2">
    <section class="frame scroll-d cv-col">
      <div class="cv-section-head">
        <h2>🏛 Şehir Seviyesi Yükseltme</h2>
        <button data-ctab="build" data-science="${scienceId}" class="cv-mini-btn">📚 ${BUILDINGS[scienceId].name} Kur</button>
      </div>

      ${
        city.levelUpgrade
          ? `<div class="cv-active-job">🏗 <b>Sv.${city.levelUpgrade.targetLevel}</b> yükseltmesi sürüyor — <b>${city.levelUpgrade.turnsRemaining} tur kaldı</b></div>`
          : upgCost
            ? `<div class="cv-upgrade-card">
                <div class="cv-upgrade-top">
                  <div>
                    <strong>Seviye ${city.level} → Seviye ${upgCost.nextLevel} (${upgCost.title})</strong>
                    <div class="cv-muted">+${ECONOMY_V4.goldPerCityLevel} temel altın · +${cityDefense[upgCost.nextLevel] - cityDefense[city.level]}% savunma · Binalar Sv.${upgCost.nextLevel}’e kadar çıkabilir · Süre: ${state.scenarioScale === 'short' ? Math.ceil(upgCost.turns * 0.6) : upgCost.turns} tur</div>
                  </div>
                  <button id="btn-upgrade-city" class="cta cv-cta-compact" ${check.ok ? '' : 'disabled'}>
                    Yükselt (${upgCost.gold}A / ${upgCost.industry}S)
                  </button>
                </div>
                <div class="cv-req-list">
                  ${[
                    [player.era >= upgCost.requiredEra, `Çağ ${upgCost.requiredEra}`],
                    [curPop >= upgCost.requiredPop, `${upgCost.requiredPop.toLocaleString('tr-TR')} nüfus`],
                    [player.gold >= upgCost.gold, `${upgCost.gold} altın`],
                    [player.industry >= upgCost.industry, `${upgCost.industry} sanayi`],
                  ]
                    .map(([ok, txt]) => `<span class="cv-req ${ok ? 'ok' : 'no'}">${ok ? '✓' : '✕'} ${txt}</span>`)
                    .join('')}
                </div>
                ${check.ok ? '' : `<div class="cv-warn-text">${check.reason}</div>`}
              </div>`
            : '<div class="cv-active-job">★ Bu şehir azami seviyede (Sv.7 İmparatorluk Merkezi).</div>'
      }

      <div class="cv-pop-card">
        <div class="cv-kpi-top">
          <span>👥 Nüfus Kapasitesi</span>
          <b>${curPop.toLocaleString('tr-TR')} / ${maxPop.toLocaleString('tr-TR')}</b>
        </div>
        ${meter((100 * curPop) / Math.max(1, maxPop))}
      </div>

      ${
        fortMax > 0
          ? `<div class="cv-pop-card">
              <div class="cv-kpi-top"><span>🛡 Şehir Surları</span><b>${fortHp} / ${fortMax} HP</b></div>
              ${meter((100 * fortHp) / fortMax)}
              ${
                fortMissing > 0
                  ? `<button id="btn-repair-fort" class="cv-mini-btn" style="margin-top:8px" ${canRepair ? '' : 'disabled'}>🔧 Onar (+${repairChunk} HP · ${repairGold}A / ${repairInd}S)</button>`
                  : ''
              }
            </div>`
          : ''
      }

      <div class="cv-section-head" style="margin-top:12px">
        <h2>⭐ Şehir Uzmanlığı</h2>
        <span class="cv-muted">${city.level < 3 ? 'Seviye 3’te açılır (slot yemez)' : '1 adet seçilir, slot yemez'}</span>
      </div>
      <div class="cv-spec-grid">
        ${(Object.keys(CITY_SPECIALIZATIONS) as CitySpecializationId[])
          .map((sid) => {
            const sp = CITY_SPECIALIZATIONS[sid];
            const active = city.specialization === sid;
            const allowed = city.level >= 3 && (!sp.requiresPort || city.isPort);
            return `<button data-spec="${sid}" class="cv-spec-card ${active ? 'active' : ''}" ${allowed ? '' : 'disabled'}>
              <div class="cv-spec-head"><span>${sp.icon} ${sp.name}</span>${active ? '<b class="good">Seçili</b>' : ''}</div>
              <small>${sp.summary}${sp.requiresPort && !city.isPort ? ' (Liman gerekir)' : ''}</small>
            </button>`;
          })
          .join('')}
      </div>
    </section>

    <section class="frame scroll-d cv-col">
      <div class="cv-section-head">
        <h2>💰 Vergi Politikası</h2>
        <button data-alltax="${city.taxLevel}" class="cv-mini-btn">Tüm Şehirlere Uygula</button>
      </div>
      <p class="cv-help">Düşük vergi nüfusu hızla büyütür (şehir seviyesi atlamak için ideal); savaş vergisi acil altın sağlar.</p>

      <div class="cv-tax-table">
        <div class="cv-tax-row head">
          <span>Politika</span><span>Altın</span><span>Memn.</span><span>Sanayi</span><span>Nüfus/t</span>
        </div>
        ${(Object.keys(TAX_POLICIES) as TaxLevel[])
          .map((t) => {
            const p = TAX_POLICIES[t];
            const current = city.taxLevel === t;
            const simGold = calculateCityOutput({ ...city, taxLevel: t }, state).gold;
            const simGrowth = computeCityPopulationGrowthRate(state, { ...city, taxLevel: t }) * 100;
            return `<button class="cv-tax-row ${current ? 'active' : ''}" data-tax="${t}" aria-pressed="${current}">
              <span>${current ? '◉' : '○'} <b>${p.label}</b></span>
              <b>${simGold}</b>
              <b class="${p.satisfactionDelta < 0 ? 'bad' : 'good'}">${signed(p.satisfactionDelta)}</b>
              <span>%${Math.round(p.industryMultiplier * 100)}</span>
              <b class="${simGrowth < 0 ? 'bad' : 'good'}">${simGrowth >= 0 ? '+' : ''}%${simGrowth.toFixed(1)}</b>
            </button>`;
          })
          .join('')}
      </div>

      <div class="cv-auto-box">
        <div>
          <strong>⚙ Otomatik Şehir Geliştirme</strong>
          <div class="cv-muted">Açıkken hazine uygunsa boş şehirlerde temel binalar otomatik başlatılır.</div>
        </div>
        <button id="btn-auto-dev" class="cv-mini-btn ${player.autoDevelopCities ? 'on' : ''}" aria-pressed="${!!player.autoDevelopCities}">
          ${player.autoDevelopCities ? '● Açık' : '○ Kapalı'}
        </button>
      </div>
    </section>
  </div>`;
}

function renderBuildTab(state: GameState, cityId: string): string {
  const city = state.cities[cityId];
  const nation = state.nations[city.nationId];
  const job = city.construction;

  const availableNew = Object.values(BUILDINGS).filter(
    (b) =>
      b.id !== 'star_fort' &&
      !city.buildings.includes(b.id) &&
      (buildFilter === 'Tümü' || getBuildingCategory(b.id) === buildFilter)
  );

  const installedBldg = city.buildings.find((id) => id === selectedBuilding);
  const activeDef = installedBldg
    ? BUILDINGS[installedBldg]
    : availableNew.find((v) => v.id === selectedBuilding) ??
      (city.buildings[0] ? BUILDINGS[city.buildings[0]] : availableNew[0]);

  const renderDetail = (): string => {
    if (!activeDef) return '<div class="cv-muted">İncelemek için soldan bir bina seçin.</div>';
    const isInstalled = city.buildings.includes(activeDef.id);
    const check = canConstructBuilding(state, city, activeDef.id);
    const proj = buildingProject(city, activeDef.id, state.scenarioScale);
    const atMax = proj.level >= city.level;
    const isBuildingThis = Boolean(
      job && (job.buildingId === activeDef.id || BUILDINGS[job.buildingId]?.replacesBuildingId === activeDef.id)
    );
    const curY = buildingYield(activeDef.id, Math.max(1, proj.level));
    const nextY = buildingYield(activeDef.id, atMax ? proj.level : proj.target);
    const yieldLabels: Array<[keyof typeof curY, string]> = [
      ['gold', '💰 Altın / tur'],
      ['food', '🌾 Erzak / tur'],
      ['foodPercent', '🌾 Tarım Verimi (%)'],
      ['storage', '🏚 Depo Kapasitesi'],
      ['industry', '⚙ Sanayi / tur'],
      ['science', '📚 Bilim / tur'],
      ['manpower', '👥 İş Gücü / tur'],
    ];
    const rows = yieldLabels
      .filter(([k]) => nextY[k] > 0)
      .map(
        ([k, lbl]) =>
          `<div class="cv-stat-line"><span>${lbl}</span><b class="good">${
            isInstalled && !atMax && curY[k] !== nextY[k] ? `+${curY[k]} → +${nextY[k]}` : `+${nextY[k]}`
          }</b></div>`
      )
      .join('');

    const isInfra = infrastructure.includes(activeDef.id);
    return `
      <div class="cv-detail-head">
        <span class="cv-detail-icon">${activeDef.shortIcon}</span>
        <div>
          <h2>${activeDef.name}</h2>
          <div class="cv-detail-tags">
            <span class="cv-pill ${isInfra ? 'info' : 'gold'}">${isInfra ? 'Altyapı · Slot Yemez' : 'Genel Bina · 1 Slot'}</span>
            <span class="cv-pill">${getBuildingCategory(activeDef.id)}</span>
            ${isInstalled ? `<span class="cv-pill good">Kurulu: Sv.${proj.level} / ${city.level}</span>` : '<span class="cv-pill">Yeni Kurulum</span>'}
          </div>
        </div>
      </div>
      <p class="cv-detail-desc">${activeDef.description}</p>
      <div class="cv-detail-stats">
        ${rows}
        <div class="cv-stat-line"><span>💸 Bakım</span><b>${activeDef.upkeep} Altın / tur</b></div>
        ${!atMax && !isBuildingThis ? `<div class="cv-stat-line"><span>⏱ İnşaat Süresi</span><b>${proj.turns} tur</b></div>` : ''}
        ${
          activeDef.requiredTechId
            ? `<div class="cv-stat-line"><span>📘 Teknoloji Şartı</span><b class="${
                nation.unlockedTechs.includes(activeDef.requiredTechId) ? 'good' : 'bad'
              }">${TECHNOLOGIES[activeDef.requiredTechId]?.name ?? activeDef.requiredTechId}</b></div>`
            : ''
        }
      </div>
      ${check.ok ? '' : `<div class="cv-warn-text">${isBuildingThis ? '🏗 Bu binanın inşaatı zaten sürüyor.' : `🔒 ${check.reason}`}</div>`}
      <div class="cv-detail-actions">
        ${
          !atMax && !isBuildingThis
            ? `<button class="cta" data-build="${activeDef.id}" ${check.ok ? '' : 'disabled'}>
                ${isInstalled ? `⬆ Sv.${proj.target}’e Yükselt` : '🏗 İnşa Et'} · ${proj.gold} Altın / ${proj.industry} Sanayi
              </button>`
            : atMax
              ? `<div class="cv-active-job">✓ Bu bina şehir seviyesinin (Sv.${city.level}) azami kademesinde.</div>`
              : ''
        }
        ${
          isInstalled && !isBuildingThis
            ? `<button class="cv-danger-btn" data-demolish="${activeDef.id}">🗑 Binayı Kaldır (+${Math.round(activeDef.goldCost * 0.25)} Altın iade)</button>`
            : ''
        }
      </div>
    `;
  };

  const renderNewGroup = (isInfraGroup: boolean): string => {
    const list = availableNew.filter((v) => infrastructure.includes(v.id) === isInfraGroup);
    if (list.length === 0) return '<div class="cv-muted">Bu grupta kurulabilecek yeni bina kalmadı.</div>';
    return `<div class="cv-bldg-grid">${list
      .map((v) => {
        const proj = buildingProject(city, v.id, state.scenarioScale);
        const chk = canConstructBuilding(state, city, v.id);
        const techLocked = Boolean(v.requiredTechId && !nation.unlockedTechs.includes(v.requiredTechId));
        return `<button class="cv-bldg-card ${activeDef?.id === v.id ? 'selected' : ''} ${techLocked ? 'locked' : ''}" data-card="${v.id}">
          <div class="cv-bldg-top">
            <span class="cv-bldg-ico">${v.shortIcon}</span>
            <strong>${v.name}</strong>
            <span class="cv-cost-tag">${proj.gold}A / ${proj.industry}S</span>
          </div>
          <div class="cv-bldg-eff">${getBuildingShortEffect(v.id, 1)}</div>
          <div class="cv-bldg-foot ${chk.ok ? 'good' : 'bad'}">
            ${
              techLocked
                ? `🔒 ${TECHNOLOGIES[v.requiredTechId!]?.name}`
                : chk.ok
                  ? `✓ İnşa edilebilir (${proj.turns}t)`
                  : chk.reason.includes('alanları dolu')
                    ? `🔒 Alan dolu (${countCityRegularBuildings(city, state, true)}/${city.maxSlots})`
                    : `✕ ${chk.reason}`
            }
          </div>
        </button>`;
      })
      .join('')}</div>`;
  };

  const cityFacilities = Object.values(state.facilities ?? {}).filter((f) => {
    if (f.nationId !== city.nationId) return false;
    const home =
      f.homeCityId && state.cities[f.homeCityId]?.nationId === f.nationId
        ? f.homeCityId
        : facilityCity(state, f.nationId, f.coord)?.id;
    return home === city.id;
  });
  const hasShipyardSlot = (city.shipyardLevel ?? 0) > 0 || Boolean(city.shipyardConstruction);
  const totalInstalled = city.buildings.length + (hasShipyardSlot ? 1 : 0) + cityFacilities.length;

  return `<div class="cv-grid-build">
    <section class="frame scroll-d cv-col">
      ${
        job
          ? `<div class="cv-active-job">🏗 Şantiye: <b>${BUILDINGS[job.buildingId].name} (Sv.${job.targetLevel ?? 1})</b> — <b>${job.turnsRemaining} tur kaldı</b></div>`
          : ''
      }

      <div class="cv-section-head">
        <h2>✅ Kurulu Binalar ve Tesisler (${totalInstalled})</h2>
        <span class="cv-muted">Binalar en fazla şehir seviyesine (Sv.${city.level}) kadar yükselir</span>
      </div>
      <div class="cv-installed-grid">
        ${
          totalInstalled === 0
            ? '<div class="cv-muted">Henüz kurulu bina veya tesis yok.</div>'
            : [
                ...city.buildings.map((id) => {
                  const def = BUILDINGS[id];
                  const lvl = buildingLevel(city, id);
                  const next = buildingProject(city, id, state.scenarioScale);
                  const upg = canConstructBuilding(state, city, id);
                  const isInf = infrastructure.includes(id);
                  return `<div class="cv-inst-card ${activeDef?.id === id ? 'selected' : ''}">
                    <button class="cv-inst-main" data-card="${id}">
                      <div class="cv-bldg-top">
                        <span class="cv-bldg-ico">${def.shortIcon}</span>
                        <strong>${def.name}</strong>
                        <span class="cv-lvl-badge">Sv.${lvl}/${city.level}</span>
                      </div>
                      <div class="cv-bldg-eff">${getBuildingShortEffect(id, lvl)}</div>
                      <div class="cv-muted">${isInf ? 'Altyapı · 0 Slot' : 'Genel Bina · 1 Slot'}</div>
                    </button>
                    ${
                      !job && lvl < city.level
                        ? `<button class="cv-upg-mini" data-build="${id}" ${upg.ok ? '' : 'disabled'} title="${upg.reason}">⬆ Sv.${lvl + 1} (${next.gold}A/${next.industry}S)</button>`
                        : ''
                    }
                  </div>`;
                }),
                ...(hasShipyardSlot
                  ? [
                      `<div class="cv-inst-card">
                        <div class="cv-inst-main">
                          <div class="cv-bldg-top">
                            <span class="cv-bldg-ico">⚓</span>
                            <strong>${
                              (city.shipyardLevel ?? 0) > 0
                                ? SHIPYARD_TIERS[(city.shipyardLevel as 1 | 2 | 3 | 4)]?.name ?? 'Tersane'
                                : 'Tersane (İnşa Halinde)'
                            }</strong>
                            <span class="cv-lvl-badge">Sv.${city.shipyardLevel ?? 0}/4</span>
                          </div>
                          <div class="cv-bldg-eff">Savaş gemisi üretimi ve tamiri</div>
                          <div class="cv-muted">Kıyı Tesisi · 1 Slot kullanır</div>
                        </div>
                        <button class="cv-upg-mini" data-ctab="shipyard">⚓ Tersane Sekmesine Git →</button>
                      </div>`,
                    ]
                  : []),
                ...cityFacilities.map(
                  (fac) => `<div class="cv-inst-card">
                    <div class="cv-inst-main">
                      <div class="cv-bldg-top">
                        <span class="cv-bldg-ico">🏭</span>
                        <strong>${fac.name}</strong>
                        <span class="cv-lvl-badge">Sv.${fac.level}/4</span>
                      </div>
                      <div class="cv-bldg-eff">Topçu üretimi · HP ${fac.hp}/${fac.maxHp}</div>
                      <div class="cv-muted">Haritadaki Topçu Tesisi · 1 Slot kullanır</div>
                    </div>
                  </div>`
                ),
              ].join('')
        }
      </div>

      <div class="cv-section-head" style="margin-top:12px">
        <h2>➕ Yeni Bina İnşa Et</h2>
        <div class="cv-filter-row">
          ${['Tümü', 'Ekonomi', 'Tarım', 'Askerî', 'Bilim']
            .map((f) => `<button class="cv-chip ${buildFilter === f ? 'active' : ''}" data-bfilter="${f}">${f}</button>`)
            .join('')}
        </div>
      </div>

      <h3 class="cv-sublabel">Genel Binalar · Şehir Slotu Kullanır (${countCityRegularBuildings(city, state, true)}/${city.maxSlots})</h3>
      ${renderNewGroup(false)}

      <h3 class="cv-sublabel" style="margin-top:10px">Altyapı Binaları · Slot Kullanmaz (Demiryolu / Ambar / Lojistik)</h3>
      ${renderNewGroup(true)}
    </section>

    <section class="frame scroll-d cv-col cv-detail-pane">
      ${renderDetail()}
    </section>
  </div>`;
}

function renderRecruitTab(state: GameState, cityId: string): string {
  const city = state.cities[cityId];
  const nation = city.nationId;
  const allUnits = Object.values(UNIT_TYPES)
    .filter(
      (u) =>
        !u.isHomelandMilitia &&
        !['artillery_foundry', 'shipyard'].includes(u.productionFacility ?? '') &&
        !['artillery', 'naval'].includes(u.unitClass) &&
        (!u.nationId || u.nationId === nation)
    )
    .sort((a, b) => a.tier - b.tier || a.goldCost - b.goldCost);

  const matchFilter = (u: (typeof allUnits)[number]): boolean => {
    if (recruitFilter === 'Tümü') return true;
    if (recruitFilter === 'Elit') return Boolean(u.nationId);
    if (recruitFilter === 'Piyade') return u.unitClass === 'infantry';
    if (recruitFilter === 'Avcı') return u.unitClass === 'skirmisher';
    if (recruitFilter === 'Süvari') return u.unitClass === 'cavalry';
    if (recruitFilter === 'İkmal') return u.unitClass === 'depot';
    return true;
  };

  const filtered = allUnits.filter(matchFilter);
  const readyList = filtered.filter((u) => canRecruitLandUnitAtCity(state, city, u.id).ok);
  const lockedList = filtered.filter((u) => !canRecruitLandUnitAtCity(state, city, u.id).ok);
  const d = filtered.find((u) => u.id === selectedUnit) ?? readyList[0] ?? filtered[0] ?? allUnits[0];
  const elite = getEliteCapacityStatus(state, nation);
  const cost = getEffectiveUnitCost(state, nation, d.id, city);
  const foodUpkeep = activeUnitFood(d, nation,state);
  const check = canRecruitLandUnitAtCity(state, city, d.id);

  const renderUnitBtn = (u: (typeof allUnits)[number], ok: boolean, reason: string): string => {
    const c = getEffectiveUnitCost(state, nation, u.id, city);
    return `<button class="cv-unit-row ${u.id === d.id ? 'selected' : ''} ${ok ? '' : 'locked'}" data-army="${u.id}">
      <img alt="" src="${art(getUnitPic(u.id))}">
      <div class="cv-unit-mid">
        <strong>${u.nationId ? '⭐ ' : ''}${u.name} <span class="cv-tier-tag">Sv.${ROMAN_TIER[u.tier]}</span></strong>
        <small class="${ok ? 'good' : 'bad'}">${ok ? `💰 ${c.gold}A · 👥 ${c.manpower} İG · 🌾 ${c.food} Erzak` : `🔒 ${reason}`}</small>
      </div>
      <div class="cv-unit-mini-stats">⚔${u.attack} · 🛡${u.defense}</div>
    </button>`;
  };

  const maxHpRef = Math.max(1, ...allUnits.map((u) => u.maxHp));
  const maxAtkRef = Math.max(1, ...allUnits.map((u) => u.attack));
  const maxDefRef = Math.max(1, ...allUnits.map((u) => u.defense));
  const maxMpRef = Math.max(1, ...allUnits.map((u) => u.maxMp));

  return `<div class="cv-grid-build">
    <section class="frame scroll-d cv-col">
      <div class="cv-section-head">
        <h2>⚔ Kara Birliği Üret</h2>
        <div class="cv-filter-row">
          ${['Tümü', 'Piyade', 'Avcı', 'Süvari', 'İkmal', 'Elit']
            .map((f) => `<button class="cv-chip ${recruitFilter === f ? 'active' : ''}" data-rfilter="${f}">${f}</button>`)
            .join('')}
        </div>
      </div>

      <h3 class="cv-sublabel">✅ Şu An Üretilebilir (${readyList.length})</h3>
      <div class="cv-unit-list">
        ${readyList.length > 0 ? readyList.map((u) => renderUnitBtn(u, true, '')).join('') : '<div class="cv-muted">Bu filtrede şu an üretilebilir birlik yok.</div>'}
      </div>

      ${
        lockedList.length > 0
          ? `<h3 class="cv-sublabel" style="margin-top:10px">🔒 Kilitli veya Kaynak Yetersiz (${lockedList.length})</h3>
             <div class="cv-unit-list">${lockedList
               .map((u) => {
                 const r = canRecruitLandUnitAtCity(state, city, u.id);
                 return renderUnitBtn(u, false, r.reason);
               })
               .join('')}</div>`
          : ''
      }
      <div class="cv-muted" style="margin-top:8px">💡 Not: Topçular haritadaki <b>Topçu Tesislerinde</b>, savaş gemileri <b>Tersane</b> sekmesinde üretilir.</div>
    </section>

    <section class="frame scroll-d cv-col cv-detail-pane">
      <div class="cv-detail-head">
        <img class="cv-unit-portrait" alt="" src="${art(getUnitPic(d.id))}">
        <div>
          <h2>${d.nationId ? '⭐ ' : ''}${d.name}</h2>
          <div class="cv-detail-tags">
            <span class="cv-pill gold">Kademe ${ROMAN_TIER[d.tier] ?? d.tier}</span>
            ${d.isElite ? `<span class="cv-pill info">Elit Kapasite: ${elite.current}/${elite.cap}</span>` : ''}
            ${d.canSquare ? '<span class="cv-pill">Kare Düzeni</span>' : ''}
          </div>
        </div>
      </div>

      <div class="cv-stat-bars">
        <div class="cv-bar-item"><div class="cv-kpi-top"><span>❤ Can</span><b>${d.maxHp}</b></div>${meter((100 * d.maxHp) / maxHpRef)}</div>
        <div class="cv-bar-item"><div class="cv-kpi-top"><span>⚔ Saldırı</span><b>${d.attack}</b></div>${meter((100 * d.attack) / maxAtkRef)}</div>
        <div class="cv-bar-item"><div class="cv-kpi-top"><span>🛡 Savunma</span><b>${d.defense}</b></div>${meter((100 * d.defense) / maxDefRef)}</div>
        <div class="cv-bar-item"><div class="cv-kpi-top"><span>🥾 Hareket</span><b>${d.maxMp}</b></div>${meter((100 * d.maxMp) / maxMpRef)}</div>
      </div>

      <div class="cv-detail-stats">
        <div class="cv-stat-line"><span>💰 Basım Maliyeti</span><b>${cost.gold} Altın · ${cost.manpower} İş Gücü · ${cost.industry} Sanayi</b></div>
        <div class="cv-stat-line"><span>🌾 Eğitim Erzağı (Tek Sefer)</span><b>${cost.food} Erzak</b></div>
        <div class="cv-stat-line"><span>Erzak tüketimi</span><b>🌾 ${foodUpkeep} erzak / tur</b></div>
      </div>

      ${check.ok ? '' : `<div class="cv-warn-text">🔒 ${check.reason}</div>`}
      <div class="cv-detail-actions">
        <button class="cta" data-recruit="${d.id}" ${check.ok ? '' : 'disabled'}>
          ⚔ Askere Al · ${cost.gold}A / ${cost.manpower} İG / ${cost.industry}S / ${cost.food} Erzak
        </button>
      </div>
    </section>
  </div>`;
}

function renderShipyardTab(state: GameState, cityId: string, blockaded: boolean): string {
  const city = state.cities[cityId];
  const nationId = city.nationId;
  const yardLevel = city.shipyardLevel ?? 0;
  const upg = canUpgradeShipyard(state, city);
  const queue = city.navalQueue ?? [];
  const navalUnits = Object.values(UNIT_TYPES)
    .filter((u) => u.productionFacility === 'shipyard' && (!u.nationId || u.nationId === nationId))
    .sort((a, b) => a.tier - b.tier || a.goldCost - b.goldCost);

  const activeShip = navalUnits.find((u) => u.id === selectedShip) ?? navalUnits[0];
  const shipCost = getEffectiveUnitCost(state, nationId, activeShip.id, city);
  const shipCheck = canQueueNavalAtCity(state, city, activeShip.id);
  const shipFood = activeUnitFood(activeShip, nationId,state);

  return `<div class="cv-grid-build">
    <section class="frame scroll-d cv-col">
      ${blockaded ? '<div class="cv-warn-text">⛔ Düşman donanması limanı ablukaya aldı (-%40 Altın)!</div>' : ''}
      <div class="cv-upgrade-card">
        <div class="cv-upgrade-top">
          <div>
            <strong>⚓ ${yardLevel > 0 ? SHIPYARD_TIERS[yardLevel as 1 | 2 | 3 | 4].name : 'Tersane Henüz Kurulmadı'}</strong>
            <div class="cv-muted">Tersane Seviyesi: Sv.${yardLevel}/4 · Şehir slotundan 1 alan kullanır.</div>
          </div>
          ${
            city.shipyardConstruction
              ? `<span class="cv-pill gold">🏗 Sv.${city.shipyardConstruction.targetLevel} (${city.shipyardConstruction.turnsRemaining}t)</span>`
              : yardLevel < 4
                ? `<button id="btn-upgrade-shipyard" class="cta cv-cta-compact" ${upg.ok ? '' : 'disabled'}>
                    ${upg.ok ? `⬆ Sv.${upg.nextLevel} (${upg.goldCost}A/${upg.industryCost}S)` : `🔒 ${upg.reason}`}
                  </button>`
                : '<span class="cv-pill good">★ Azami (Sv.4)</span>'
          }
        </div>
      </div>

      ${
        city.readyNavalUnitTypeId
          ? `<div class="cv-active-job">⛵ <b>${UNIT_TYPES[city.readyNavalUnitTypeId]?.name}</b> hazır — boş deniz karesi bekleniyor.</div>`
          : ''
      }
      ${
        queue.length > 0
          ? `<div class="cv-pop-card">
              <div class="cv-kpi-top"><span>📋 Tersane Kuyruğu</span><b>${queue.length}/3</b></div>
              ${queue
                .map((q, i) => `<div class="cv-stat-line"><span>${i + 1}. ${UNIT_TYPES[q.unitTypeId]?.name ?? q.unitTypeId}</span><b>${q.turnsRemaining}/${q.totalTurns} tur</b></div>`)
                .join('')}
            </div>`
          : ''
      }

      <h3 class="cv-sublabel">⛵ Savaş Gemileri</h3>
      <div class="cv-unit-list">
        ${navalUnits
          .map((d) => {
            const chk = canQueueNavalAtCity(state, city, d.id);
            const c = getEffectiveUnitCost(state, nationId, d.id, city);
            return `<button class="cv-unit-row ${d.id === activeShip.id ? 'selected' : ''} ${chk.ok ? '' : 'locked'}" data-ship="${d.id}">
              <img alt="" src="${art('ship')}">
              <div class="cv-unit-mid">
                <strong>${d.nationId ? '⭐ ' : ''}${d.name} <span class="cv-tier-tag">Sv.${ROMAN_TIER[d.tier]}</span></strong>
                <small class="${chk.ok ? 'good' : 'bad'}">${chk.ok ? `💰 ${c.gold}A · ⚙ ${c.industry}S · ⏱ ${c.buildTurns}t` : `🔒 ${chk.reason}`}</small>
              </div>
              <div class="cv-unit-mini-stats">⚔${d.attack} · 🛡${d.defense}</div>
            </button>`;
          })
          .join('')}
      </div>
    </section>

    <section class="frame scroll-d cv-col cv-detail-pane">
      <div class="cv-detail-head">
        <img class="cv-unit-portrait" alt="" src="${art('ship')}">
        <div>
          <h2>${activeShip.nationId ? '⭐ ' : ''}${activeShip.name}</h2>
          <div class="cv-detail-tags">
            <span class="cv-pill gold">Kademe ${ROMAN_TIER[activeShip.tier]}</span>
            <span class="cv-pill info">Tersane Sv.${activeShip.minFacilityLevel ?? 1}+</span>
          </div>
        </div>
      </div>
      <div class="cv-stat-bars">
        <div class="cv-bar-item"><div class="cv-kpi-top"><span>❤ Gövde Canı</span><b>${activeShip.maxHp}</b></div>${meter((100 * activeShip.maxHp) / 460)}</div>
        <div class="cv-bar-item"><div class="cv-kpi-top"><span>⚔ Top Saldırısı</span><b>${activeShip.attack}</b></div>${meter((100 * activeShip.attack) / 100)}</div>
        <div class="cv-bar-item"><div class="cv-kpi-top"><span>🛡 Zırh Savunması</span><b>${activeShip.defense}</b></div>${meter((100 * activeShip.defense) / 85)}</div>
        <div class="cv-bar-item"><div class="cv-kpi-top"><span>⛵ Seyir Hızı</span><b>${activeShip.maxMp}</b></div>${meter((100 * activeShip.maxMp) / 6)}</div>
      </div>
      <div class="cv-detail-stats">
        <div class="cv-stat-line"><span>💰 Üretim Maliyeti</span><b>${shipCost.gold}A · ${shipCost.manpower} İG · ${shipCost.industry}S</b></div>
        <div class="cv-stat-line"><span>⏱ İnşa Süresi</span><b>${shipCost.buildTurns} tur</b></div>
        <div class="cv-stat-line"><span>Erzak tüketimi</span><b>🌾 ${shipFood} erzak / tur</b></div>
      </div>
      ${shipCheck.ok ? '' : `<div class="cv-warn-text">🔒 ${shipCheck.reason}</div>`}
      <div class="cv-detail-actions">
        <button class="cta" data-qnaval="${activeShip.id}" ${shipCheck.ok ? '' : 'disabled'}>
          ⚓ Kızağa Koy · ${shipCost.gold}A / ${shipCost.industry}S (${shipCost.buildTurns}t)
        </button>
      </div>
    </section>
  </div>`;
}
