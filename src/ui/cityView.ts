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
import { calculateCityFoodOutput, activeUnitFood, computeNationFoodReport } from '../core/systems/food.js';
import {
  canQueueNavalAtCity,
  canRecruitLandUnitAtCity,
  canUpgradeShipyard,
  getEffectiveUnitCost,
  getEliteCapacityStatus,
  recruitShortage,
} from '../core/systems/production.js';
import { buildingLevel, buildingProject, buildingYield, cityDefensePercent } from '../core/systems/buildingLevels.js';
import { facilitySlots, infrastructure } from '../core/systems/citySlots.js';
import { computeResearchRate } from '../core/systems/tech.js';
import { BuildingId, City, CitySpecializationId, GameState, TaxLevel } from '../core/types.js';
import { NATIONS } from '../data/nations.js';
import { UNIT_TYPES } from '../data/units.js';
import { BUILDINGS, TAX_POLICIES } from '../data/buildings.js';
import { CITY_SPECIALIZATIONS, COMBAT_V4, SHIPYARD_TIERS } from '../data/balanceV4.js';
import { getUnitAt } from '../core/hex/pathfinding.js';
import { repaint } from './divan.js';
import { D2_MOTIF, d2Icon, ensureDivanSprite } from './divanSprite.js';
import { drawCity as drawCityCanvas, getCityArchStyle } from '../renderer/cityArt.js';

let previewCityId: string | null = null;
let previewCityLevel = 1;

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
  onFocusUnit: (unitId: string) => void;
  onCloseCity: () => void;
  onCycleCity: (dir: -1 | 1) => void;
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const LINE_HTML = `<div class="d2-line">${D2_MOTIF}</div>`;

type SpriteSheet = 'places' | 'men' | 'ships' | 'new' | 'gold' | 'icons';
const SHEET_GRID: Record<SpriteSheet, [number, number]> = {
  places: [2, 2],
  men: [4, 2],
  ships: [2, 4],
  new: [4, 4],
  gold: [2, 2],
  icons: [4, 4],
};

function d2Art(sheet: SpriteSheet, index: number, cl = ''): string {
  const [cols, rows] = SHEET_GRID[sheet];
  const col = index % cols;
  const row = Math.floor(index / cols);
  const bx = cols > 1 ? (col * 100) / (cols - 1) : 0;
  const by = rows > 1 ? (row * 100) / (rows - 1) : 0;
  return `<span class="d2-pic ${sheet} ${cl}" style="background-size:${100 * cols}% ${100 * rows}%;background-position:${bx}% ${by}%" aria-hidden="true"></span>`;
}

const d2Tiny = (id: number, cl = '') => d2Art('icons', id, cl);
const fmt = (n: number) => Math.round(n).toLocaleString('tr-TR');
const fmtDec = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
const gain = (n: number, pct = false) =>
  `<span class="${n < 0 ? 'red' : 'mint'}">${n < 0 ? '−' : '+'}${pct ? '%' : ''}${fmtDec(Math.abs(n))}</span>`;
const infoRow = (ic: string, label: string, val: string) =>
  `<div class="d2-infoRow"><span>${ic ? d2Icon(ic, 16) : ''}${label}</span><strong>${val}</strong></div>`;

// Local UI state for City Divan II
let buildSubTab: 'built' | 'new' | 'infra' = 'built';
let buildFilter = 'Tümü';
let recruitFilter = 'Tümü';
let recruitLockedOpen = false;
let selectedBuilding: BuildingId | '' = '';
let selectedUnit = 'line_infantry';
let selectedShip = 'corvette';

const BUILDING_SPRITE: Record<BuildingId, { sheet: SpriteSheet; pic: number; goldPic?: number }> = {
  market: { sheet: 'places', pic: 0, goldPic: 0 },
  barracks: { sheet: 'places', pic: 1, goldPic: 1 },
  star_fort: { sheet: 'places', pic: 3, goldPic: 3 },
  cavalry_academy: { sheet: 'new', pic: 0 },
  foundry: { sheet: 'new', pic: 1 },
  academy: { sheet: 'new', pic: 2 },
  war_academy: { sheet: 'new', pic: 3 },
  hospital: { sheet: 'new', pic: 4 },
  factory: { sheet: 'new', pic: 5 },
  bank: { sheet: 'new', pic: 6 },
  university: { sheet: 'new', pic: 7 },
  farm: { sheet: 'new', pic: 8 },
  advanced_farm: { sheet: 'new', pic: 9 },
  irrigation: { sheet: 'new', pic: 10 },
  food_processing: { sheet: 'new', pic: 11 },
  logistics_center: { sheet: 'new', pic: 12 },
  rail_station: { sheet: 'new', pic: 13 },
  granary: { sheet: 'new', pic: 14 },
  central_warehouse: { sheet: 'new', pic: 15 },
};

const SPEC_ICON: Record<CitySpecializationId, number> = {
  trade_hub: 6,
  industry_hub: 7,
  military_hub: 8,
  science_hub: 9,
  fortress_city: 10,
  naval_base: 11,
  agriculture_hub: 12,
};

function getBuildingCategory(id: BuildingId): 'Ekonomi' | 'Tarım' | 'Askerî' | 'Bilim' | 'Altyapı' {
  if (infrastructure.includes(id)) return 'Altyapı';
  if (BUILDINGS[id]?.isAgricultural) return 'Tarım';
  if (['academy', 'university', 'war_academy'].includes(id)) return 'Bilim';
  if (['barracks', 'cavalry_academy', 'hospital', 'star_fort'].includes(id)) return 'Askerî';
  return 'Ekonomi';
}

function getBuildingShortEffect(id: BuildingId, level = 1): string {
  const y = buildingYield(id, Math.max(1, level));
  const parts: string[] = [];
  if (y.gold > 0) parts.push(`+${y.gold} altın`);
  if (y.food > 0) parts.push(`+${y.food} erzak`);
  if (y.foodPercent > 0) parts.push(`+%${y.foodPercent} erzak`);
  if (y.storage > 0) parts.push(`+${y.storage} depo`);
  if (y.industry > 0) parts.push(`+${y.industry} sanayi`);
  if (y.science > 0) parts.push(`+${y.science} bilim`);
  if (y.manpower > 0) parts.push(`+${y.manpower} insan gücü`);
  if (id === 'rail_station') parts.push('+2 ikmal');
  if (id === 'logistics_center') parts.push('+1 ikmal');
  return parts.length > 0 ? parts.join(' · ') : BUILDINGS[id]?.description ?? '';
}

function getUnitSpriteIndex(id: string): number {
  const def = UNIT_TYPES[id];
  if (/militia/.test(id)) return 0;
  if (def?.unitClass === 'depot') return 3;
  if (def?.unitClass === 'skirmisher') return 2;
  if (def?.unitClass === 'cavalry') {
    if (/lancer|imperial|guard_cavalry|elite_cavalry/.test(id) || def.isElite) return 7;
    if (/heavy|armored|cuirass/.test(id)) return 5;
    return 4;
  }
  if (def?.isElite || /guard|hassa/.test(id)) return 6;
  return 1;
}

/** `men` tablosundaki sıraya karşılık gelen, bayrağı görünmeyen genel resimler. */
const COMMON_TROOPS = ['militia', 'line', 'skirmisher', 'logistics_center', 'horse', 'horse', 'drill', 'horse'];

/** `men` tablosunda Osmanlı askerleri var, öteki ülkeler genel resimleri kullanır. */
export function troopPicture(nationId: string, unitId: string): string {
  const index = getUnitSpriteIndex(unitId);
  if (nationId === 'ottoman') return d2Art('men', index);
  const key = COMMON_TROOPS[index];
  return `<span class="d2-pic troop ${key}" style="background-image:url(/assets/divan/${key}.webp)" aria-hidden="true"></span>`;
}

/** Topçu atölyeleri şehir alanını sınırın üstüne taşırabilir, o yüzden 5/4 de görülebilir. */
export function slotText(used: number, max: number): string {
  return used >= max ? `Dolu (${used}/${max})` : `${used} / ${max}`;
}
/** Asker sekmesindeki üç grup. Şehirde ordu olması grubu değiştirmez, o engel üstteki uyarıda yazar. */
export function recruitGroups(state: GameState, city: City, unitIds: string[]): { now: string[]; short: string[]; locked: string[] } {
  const groups = { now: [] as string[], short: [] as string[], locked: [] as string[] };
  for (const id of unitIds) {
    const { ok, code } = canRecruitLandUnitAtCity(state, city, id);
    if (!ok && code !== 'kare-dolu' && code !== 'kaynak') groups.locked.push(id);
    else if (recruitShortage(state, city, id)) groups.short.push(id);
    else groups.now.push(id);
  }
  return groups;
}
const SLOT_NOTE = 'Binalar, tersane, topçu atölyesi ve süren inşaat yer kaplar. Altyapı binaları kaplamaz.';

function getUnitCategory(id: string): 'Piyade' | 'Avcı' | 'Süvari' | 'İkmal' | 'Elit' {
  const def = UNIT_TYPES[id];
  if (def?.isElite) return 'Elit';
  if (def?.unitClass === 'depot') return 'İkmal';
  if (def?.unitClass === 'cavalry') return 'Süvari';
  if (def?.unitClass === 'skirmisher') return 'Avcı';
  return 'Piyade';
}

function getShipSpriteIndex(id: string): number {
  const map: Record<string, number> = {
    corvette: 0,
    ship_of_the_line: 1,
    frigate: 2,
    grand_ship_of_line: 3,
    steam_frigate: 4,
    steam_battleship: 5,
    armored_cruiser: 6,
    ironclad: 7,
  };
  return map[id] ?? 0;
}

export function renderModernCityPanel(
  panel: HTMLElement,
  state: GameState,
  cityId: string,
  activeTab: CityTab,
  cb: CityPanelCallbacks
): void {
  ensureDivanSprite();
  const city = state.cities[cityId];
  if (!city) {
    panel.classList.remove('d2-city-overlay');
    panel.classList.add('hidden');
    return;
  }

  const nation = NATIONS[city.nationId];
  const isMine = city.nationId === state.playerNationId;
  const unitHere = getUnitAt(state, city.coord);
  const fortMax = computeCityFortMaxHp(state, city);
  const fortHp = city.fortHp ?? fortMax;
  const defPct = cityDefensePercent(city, fortMax > 0 && fortHp > 0);
  const pop = city.population ?? 0;

  // Enemy or neutral city -> clean compact side card (does not cover the map)
  if (!isMine) {
    panel.classList.remove('d2-city-overlay');
    panel.classList.remove('hidden');
    const out = calculateCityOutput(city, state);
    panel.innerHTML = `
      <div class="panel-title-row">
        <div>
          <h3>🏰 ${city.name}</h3>
          <div class="panel-sub" style="color:${nation.accentColor}">${nation.name} • Seviye ${city.level}${city.isCapital ? ' • Başkent' : ''}</div>
        </div>
        <button id="d2-close-enemy" class="icon-btn mini" title="Kapat">✕</button>
      </div>
      <div class="stat-grid-4">
        <div class="mini-stat"><span>👥 Nüfus</span><strong>${fmt(pop)}</strong></div>
        <div class="mini-stat"><span>🛡 Savunma</span><strong>+%${defPct}</strong></div>
        <div class="mini-stat"><span>🧱 Sur</span><strong>${fortHp}/${fortMax}</strong></div>
        <div class="mini-stat"><span>💰 Gelir</span><strong>+${out.gold}</strong></div>
      </div>
      <div class="enemy-hint">Düşman şehri. Ele geçirmek için kendi kara birliğini seçip şehre saldır veya üzerine yürü.</div>
      ${unitHere ? `<button id="d2-sel-garrison" class="btn small full-btn" style="margin-top:8px">⚔ Garnizonu İncele (${UNIT_TYPES[unitHere.typeId]?.name})</button>` : ''}
    `;
    panel.querySelector('#d2-close-enemy')?.addEventListener('click', cb.onCloseCity);
    panel.querySelector('#d2-sel-garrison')?.addEventListener('click', () => {
      if (unitHere) cb.onSelectUnit(unitHere.id);
    });
    return;
  }

  // Own city -> Fullscreen Şehir Divanı II
  const player = state.nations[state.playerNationId];
  const sum = player.lastSummary;
  const foodRep = computeNationFoodReport(state, state.playerNationId);
  const researchRate = computeResearchRate(state, state.playerNationId);
  const out = calculateCityOutput(city, state);
  const cityFood = calculateCityFoodOutput(state, city);
  const growthRate = computeCityPopulationGrowthRate(state, city);
  const levelTitle = CITY_LEVELS_V5[city.level as keyof typeof CITY_LEVELS_V5]?.title ?? 'Şehir';
  const usedSlots = countCityRegularBuildings(city, state, true) + facilitySlots(city, state);
  const maxSlots = city.maxSlots;
  const supplyRange = 5 + (city.buildings.includes('logistics_center') ? 1 : 0) + (city.buildings.includes('rail_station') ? 2 : 0);
  const blockaded = city.isPort && isPortBlockaded(state, city);
  const garrisonCount = unitHere && unitHere.nationId === state.playerNationId ? 1 : 0;

  const allBuildingIds = Object.keys(BUILDINGS) as BuildingId[];
  const builtIds = allBuildingIds.filter((id) => buildingLevel(city, id) > 0);
  const newRegularIds = allBuildingIds.filter((id) => !infrastructure.includes(id) && buildingLevel(city, id) === 0);
  const infraIds = allBuildingIds.filter((id) => infrastructure.includes(id));

  const landUnits = Object.values(UNIT_TYPES).filter(
    (u) =>
      u.unitClass !== 'naval' &&
      u.unitClass !== 'artillery' &&
      u.id !== 'homeland_militia' &&
      (!u.nationId || u.nationId === state.playerNationId)
  );
  const navalUnits = Object.values(UNIT_TYPES).filter(
    (u) => u.unitClass === 'naval' && (!u.nationId || u.nationId === state.playerNationId)
  );

  // Ensure sensible default selection
  if (activeTab === 'build') {
    const curPool =
      buildSubTab === 'built' ? builtIds : buildSubTab === 'new' ? newRegularIds : infraIds;
    if (!selectedBuilding || !curPool.includes(selectedBuilding)) {
      selectedBuilding = curPool[0] ?? allBuildingIds[0];
    }
  }
  if (activeTab === 'recruit' && !landUnits.some((u) => u.id === selectedUnit)) {
    selectedUnit = landUnits[0]?.id ?? 'line_infantry';
  }
  if (activeTab === 'shipyard' && !navalUnits.some((u) => u.id === selectedShip)) {
    selectedShip = navalUnits[0]?.id ?? 'corvette';
  }

  const tabsDef: Array<{ id: CityTab; icon: string; label: string; disabled?: boolean }> = [
    { id: 'manage', icon: 'landmark', label: 'Yönetim' },
    { id: 'build', icon: 'castle', label: 'Binalar' },
    { id: 'recruit', icon: 'swords', label: 'Asker Üret' },
    { id: 'shipyard', icon: 'anchor', label: 'Tersane', disabled: !city.isPort },
  ];

  // Top resource strip
  const topResources = [
    { icon: 0, label: 'Altın', val: fmt(player.gold), net: sum.netGold },
    { icon: 1, label: 'Erzak', val: `${Math.round(foodRep.stock)}/${Math.round(foodRep.storageCapacity)}`, net: foodRep.netFood },
    { icon: 2, label: 'İnsan gücü', val: fmt(player.manpower), net: sum.manpowerIncome },
    { icon: 3, label: 'Sanayi', val: fmt(player.industry), net: sum.industryIncome },
    { icon: 4, label: 'Bilim', val: `+${researchRate}`, net: sum.scienceIncome },
    { icon: 5, label: 'Memnuniyet', val: `%${Math.round(city.satisfaction)}`, net: out.satisfactionDelta },
  ];

  // Main column body by tab
  let mainTitle = 'Yönetim';
  let mainAux = '';
  let mainSubNav = '';
  let mainContent = '';
  let rightDetail = '';

  if (activeTab === 'manage') {
    mainTitle = 'Yönetim';
    mainAux = `<button id="d2-auto-dev" class="d2-subtle" title="Boşta kalan şehirlerde otomatik bina geliştirme">
      ${d2Icon('cog', 16)} Otomatik gelişim <b class="d2-switch ${player.autoDevelopCities ? 'on' : ''}"></b>
    </button>`;

    const taxLevels: TaxLevel[] = ['low', 'balanced', 'war', 'emergency'];
    const taxRows = taxLevels
      .map((tl) => {
        const tp = TAX_POLICIES[tl];
        const previewCity = { ...city, taxLevel: tl };
        const previewOut = calculateCityOutput(previewCity, state);
        const previewGrowth = computeCityPopulationGrowthRate(state, previewCity);
        const active = city.taxLevel === tl;
        return `
          <button data-d2-tax="${tl}" class="${active ? 'active' : ''}">
            <span>${d2Icon(active ? 'circle-dot' : 'circle-dashed', 15)} ${tp.label}</span>
            <span>${previewOut.gold}</span>
            ${gain(tp.satisfactionDelta)}
            <span>%${Math.round(tp.industryMultiplier * 100)}</span>
            ${gain(previewGrowth * 100, true)}
          </button>`;
      })
      .join('');

    const specButtons = (Object.keys(CITY_SPECIALIZATIONS) as CitySpecializationId[])
      .map((sid) => {
        const sp = CITY_SPECIALIZATIONS[sid];
        const active = city.specialization === sid;
        return `<button data-d2-spec="${sid}" class="${active ? 'active' : ''}" title="${sp.summary}">
          ${d2Tiny(SPEC_ICON[sid] ?? 6)} ${sp.name}
        </button>`;
      })
      .join('');

    mainContent = `
      <div class="d2-panorama">
        <div>
          <small>${nation.name}</small>
          <h2>${city.name}</h2>
          <span>${city.isCapital ? 'Başkent' : city.isPort ? 'Liman Şehri' : 'Eyalet Şehri'} · ${levelTitle} (Sv.${city.level})</span>
        </div>
      </div>
      <div class="d2-groupTitle">Vergi politikası <i></i><button id="d2-tax-all" class="d2-subtle">Tüm şehirlere uygula</button></div>
      <div class="d2-tax">
        <div><span>Politika</span><span>Altın</span><span>Memnuniyet</span><span>Sanayi</span><span>Nüfus</span></div>
        ${taxRows}
      </div>
      <div class="d2-groupTitle">Şehir uzmanlığı <i></i></div>
      <div class="d2-specs">${specButtons}</div>
    `;

    // Right column: City level growth + Fort repair
    const upgCheck = canUpgradeCityLevel(state, city.id);
    const upgCost = getCityUpgradeCost(city);
    const fortDamaged = fortHp < fortMax;
    const repairChunk = Math.min(20, Math.max(0, fortMax - fortHp));
    const repairGold = Math.ceil((repairChunk / 20) * COMBAT_V4.fortRepairGoldPer20Hp);
    const repairInd = Math.ceil((repairChunk / 20) * COMBAT_V4.fortRepairIndustryPer20Hp);
    const activeSpecDef = city.specialization ? CITY_SPECIALIZATIONS[city.specialization] : null;
    if (previewCityId !== city.id) {
      previewCityId = city.id;
      previewCityLevel = Math.max(1, Math.min(7, Math.round(city.level || 1)));
    }
    const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
    const previewBtns = romans
      .map(
        (rm, idx) =>
          `<button data-d2-cprev="${idx + 1}" title="Seviye ${idx + 1} önizlemesi" style="padding:2px 6px;font-size:var(--yazi-kucuk);border-radius:4px;border:1px solid ${previewCityLevel === idx + 1 ? '#facc15' : 'rgba(255,255,255,0.18)'};background:${previewCityLevel === idx + 1 ? 'rgba(250,204,21,0.22)' : 'rgba(12,20,26,0.72)'};color:${previewCityLevel === idx + 1 ? '#fef08a' : '#cbd5e1'};cursor:pointer;font-weight:700;">${rm}</button>`
      )
      .join('');
    rightDetail = `
      <div class="d2-artwork" style="flex-direction:column;gap:4px;padding:4px 6px;">
        <canvas id="d2-city-preview-canvas" width="320" height="196" style="width:100%;height:calc(100% - 24px);object-fit:contain;display:block;"></canvas>
        <div style="display:flex;gap:3px;justify-content:center;align-items:center;">${previewBtns}</div>
      </div>
      <div class="d2-name">
        <div class="d2-eyebrow">Seviye ${city.level} / 7${previewCityLevel !== city.level ? ` · Önizleme: Sv.${previewCityLevel}` : ''}</div>
        <h2>Şehir Gelişimi</h2>
        <p>${activeSpecDef ? `${activeSpecDef.name} · ${activeSpecDef.summary}` : 'Uzmanlık seçilmedi — soldan bir uzmanlık belirleyebilirsin.'}</p>
      </div>
      ${LINE_HTML}
      <div class="d2-facts">
        ${infoRow('users', 'Nüfus', fmt(pop))}
        ${infoRow('chart-no-axes-combined', 'Büyüme / tur', gain(growthRate * 100, true))}
        ${infoRow('coins', 'Şehir geliri', `+${out.gold} altın · +${out.industry} sanayi`)}
        ${infoRow('wheat', 'Erzak üretimi', `+${fmtDec(cityFood)} / tur`)}
        ${infoRow('castle', 'Surlar', `${fortHp} / ${fortMax}`)}
        ${infoRow('layout-grid', 'Şehir alanı', slotText(usedSlots, maxSlots))}
        ${usedSlots >= maxSlots ? `<p class="d2-note">${SLOT_NOTE}</p>` : ''}
      </div>
      <div class="d2-action">
        ${
          upgCost
            ? `
          <div class="d2-costTitle">Seviye ${city.level + 1} yükseltme maliyeti</div>
          <div class="d2-prices">
            <span class="${player.gold < upgCost.gold ? 'red' : ''}">${d2Tiny(0)} ${upgCost.gold}<small>Altın</small></span>
            <span class="${player.industry < upgCost.industry ? 'red' : ''}">${d2Tiny(3)} ${upgCost.industry}<small>Sanayi</small></span>
          </div>
          <button id="d2-upgrade-city" class="d2-primary ${upgCheck.ok ? '' : 'unavailable'}" ${upgCheck.ok ? '' : 'disabled'}>
            ${d2Icon(upgCheck.ok ? 'chevrons-up' : 'lock-keyhole', 18)}
            ${upgCheck.ok ? `Seviye ${city.level + 1}’ye Yükselt` : upgCheck.reason ?? 'Yükseltilemez'}
          </button>`
            : `<button class="d2-primary unavailable" disabled>${d2Icon('badge-check', 18)} En Yüksek Şehir Seviyesi</button>`
        }
        ${
          fortDamaged
            ? `<button id="d2-repair-fort" class="d2-rim" style="width:100%;margin-top:8px">
                ${d2Icon('hammer', 16)} Surları Onar (${repairGold} Altın · ${repairInd} Sanayi)
              </button>`
            : ''
        }
      </div>
    `;
  } else if (activeTab === 'build') {
    mainTitle = 'Binalar';
    const pips = Array.from({ length: maxSlots }, (_, k) => `<i class="${k < usedSlots ? 'full' : ''}"></i>`).join('');
    mainAux = `<span class="d2-subtle" title="${SLOT_NOTE}">
      Şehir alanı <span class="d2-pip">${pips}</span> ${slotText(usedSlots, maxSlots)}
    </span>`;

    mainSubNav = `
      ${usedSlots >= maxSlots ? `<p class="d2-note">${SLOT_NOTE}</p>` : ''}
      <div class="d2-subtabs">
        <button data-d2-bsub="built" class="${buildSubTab === 'built' ? 'on' : ''}">Kurulu <small>${builtIds.length}</small></button>
        <button data-d2-bsub="new" class="${buildSubTab === 'new' ? 'on' : ''}">Yeni inşaat <small>${newRegularIds.length}</small></button>
        <button data-d2-bsub="infra" class="${buildSubTab === 'infra' ? 'on' : ''}">Altyapı <small>${infraIds.length}</small></button>
      </div>
      ${
        buildSubTab === 'new'
          ? `<div class="d2-filters">
              ${['Tümü', 'Ekonomi', 'Tarım', 'Askerî', 'Bilim']
                .map((f) => `<button data-d2-bfilter="${f}" class="${buildFilter === f ? 'on' : ''}">${f}</button>`)
                .join('')}
            </div>`
          : ''
      }
    `;

    const rawPool = buildSubTab === 'built' ? builtIds : buildSubTab === 'new' ? newRegularIds : infraIds;
    const filteredPool =
      buildSubTab === 'new' && buildFilter !== 'Tümü'
        ? rawPool.filter((id) => getBuildingCategory(id) === buildFilter)
        : rawPool;

    if (filteredPool.length > 0 && (!selectedBuilding || !filteredPool.includes(selectedBuilding))) {
      selectedBuilding = filteredPool[0];
    }

    mainContent =
      filteredPool.length === 0
        ? `<p style="color:#9eb0a8;padding:12px 0">Bu grupta bina yok.</p>`
        : `<div class="d2-tiles ${filteredPool.length > 4 || buildSubTab === 'new' ? 'many' : ''}">
            ${filteredPool
              .map((id) => {
                const def = BUILDINGS[id];
                const lv = buildingLevel(city, id);
                const sp = BUILDING_SPRITE[id] ?? { sheet: 'new' as SpriteSheet, pic: 0 };
                const check = canConstructBuilding(state, city, id);
                const proj = buildingProject(city, id, state.scenarioScale);
                const blocked = !check.ok && lv === 0;
                const isSel = selectedBuilding === id;
                return `
                  <button data-d2-bpick="${id}" class="d2-card ${blocked ? 'dim' : ''} ${isSel ? 'selected' : ''}" title="${def.name}${!check.ok && check.reason ? ' · ' + check.reason : ''}">
                    <span class="d2-thumb">${d2Art(sp.sheet, sp.pic)}</span>
                    ${lv > 0 ? `<span class="d2-ribbon" title="Seviye ${lv}">${ROMAN[lv] || lv}</span>` : ''}
                    <span class="d2-cardText">
                      <strong>${def.name}</strong>
                      <span class="d2-caption">${getBuildingShortEffect(id, lv || 1)}</span>
                    </span>
                    ${blocked ? `<span class="d2-locked">${d2Icon('lock-keyhole', 15)}</span>` : ''}
                    ${lv === 0 ? `<span class="d2-badge">${d2Tiny(0)}${proj.gold} ${d2Tiny(3)}${proj.industry}</span>` : ''}
                    ${isSel ? `<i class="d2-mark">${d2Icon('check', 14)}</i>` : ''}
                  </button>
                `;
              })
              .join('')}
          </div>`;

    // Right detail for selected building
    const bId = selectedBuilding || filteredPool[0];
    if (bId && BUILDINGS[bId]) {
      const def = BUILDINGS[bId];
      const lv = buildingLevel(city, bId);
      const sp = BUILDING_SPRITE[bId] ?? { sheet: 'new' as SpriteSheet, pic: 0 };
      const check = canConstructBuilding(state, city, bId);
      const proj = buildingProject(city, bId, state.scenarioScale);
      const artTop =
        sp.goldPic !== undefined
          ? d2Art('gold', sp.goldPic)
          : `<span class="d2-previewPic">${d2Art(sp.sheet, sp.pic)}</span>`;
      const isInfra = infrastructure.includes(bId);
      const nextLv = lv + 1;
      const canRemove = lv > 0 && !city.construction;

      rightDetail = `
        <div class="d2-artwork">${artTop}</div>
        <div class="d2-name">
          <div class="d2-eyebrow">${getBuildingCategory(bId)}${lv > 0 ? ` ◆ Seviye ${lv} / 7` : ''}</div>
          <h2>${def.name}</h2>
          <p>${def.description}</p>
        </div>
        ${LINE_HTML}
        <div class="d2-facts">
          ${infoRow('sparkles', lv > 0 ? 'Mevcut etki' : 'Etki', getBuildingShortEffect(bId, lv || 1))}
          ${lv > 0 && lv < 7 ? infoRow('chevrons-up', `Sv.${nextLv} etkisi`, getBuildingShortEffect(bId, nextLv)) : ''}
          ${infoRow('layout-grid', 'Şehir alanı', isInfra ? 'Kullanmaz (Altyapı)' : '1 alan')}
          ${lv < 7 ? infoRow('clock', 'İnşaat süresi', `${proj.turns} tur`) : ''}
        </div>
        <div class="d2-action">
          ${
            lv < 7
              ? `
            <div class="d2-costTitle">${lv > 0 ? `Seviye ${nextLv} yükseltme maliyeti` : 'İnşaat maliyeti'}</div>
            <div class="d2-prices">
              <span class="${player.gold < proj.gold ? 'red' : ''}">${d2Tiny(0)} ${proj.gold}<small>Altın</small></span>
              <span class="${player.industry < proj.industry ? 'red' : ''}">${d2Tiny(3)} ${proj.industry}<small>Sanayi</small></span>
            </div>
            <button id="d2-build-go" class="d2-primary ${check.ok ? '' : 'unavailable'}" ${check.ok ? '' : 'disabled'}>
              ${d2Icon(check.ok ? (lv > 0 ? 'chevrons-up' : 'hammer') : 'lock-keyhole', 18)}
              ${check.ok ? (lv > 0 ? `Seviye ${nextLv}’ye Yükselt` : 'İnşa Et') : check.reason ?? 'İnşa Edilemez'}
            </button>`
              : `<button class="d2-primary unavailable" disabled>${d2Icon('badge-check', 18)} Azami Seviye (VII)</button>`
          }
          ${
            canRemove
              ? `<button id="d2-demolish-go" class="d2-remove">${d2Icon('trash-2', 15)} Binayı Kaldır</button>`
              : ''
          }
        </div>
      `;
    }
  } else if (activeTab === 'recruit') {
    mainTitle = 'Kara Birlikleri';
    const eliteSt = getEliteCapacityStatus(state, state.playerNationId);
    mainAux = `<span class="d2-subtle" title="Elit birlik kapasitesi">${d2Icon('crown', 16)} Elit ${eliteSt.current}/${eliteSt.cap}</span>`;

    mainSubNav = `<div class="d2-filters">
      ${['Tümü', 'Piyade', 'Avcı', 'Süvari', 'İkmal', 'Elit']
        .map((f) => `<button data-d2-rfilter="${f}" class="${recruitFilter === f ? 'on' : ''}">${f}</button>`)
        .join('')}
    </div>`;

    const pool = landUnits.filter((u) => recruitFilter === 'Tümü' || getUnitCategory(u.id) === recruitFilter);
    const groups = recruitGroups(state, city, pool.map((u) => u.id));
    const lockedOpen = recruitLockedOpen || !(groups.now.length || groups.short.length);
    const visible = [...groups.now, ...groups.short, ...(lockedOpen ? groups.locked : [])];
    if (visible.length && !visible.includes(selectedUnit)) selectedUnit = visible[0];

    const renderUnitCard = (id: string, mini: boolean) => {
      const u = UNIT_TYPES[id];
      const check = canRecruitLandUnitAtCity(state, city, u.id);
      const isSel = selectedUnit === u.id;
      return `
        <button data-d2-upick="${u.id}" class="d2-card ${mini ? 'mini' : ''} ${check.ok ? '' : 'dim'} ${isSel ? 'selected' : ''}" title="${u.name}${!check.ok && check.reason ? ' · ' + check.reason : ''}">
          <span class="d2-thumb">${troopPicture(state.playerNationId, u.id)}</span>
          <span class="d2-ribbon">${ROMAN[u.tier] || u.tier}</span>
          <span class="d2-cardText">
            <strong>${u.name}</strong>
            <span class="d2-caption">${d2Icon('swords', 14)}${u.attack} <i></i> ${d2Icon('shield', 14)}${u.defense}</span>
            ${mini ? `<span class="d2-why">${check.code === 'kare-dolu' ? `Eksik: ${recruitShortage(state, city, id)}` : check.reason}</span>` : ''}
          </span>
          ${!check.ok ? `<span class="d2-locked">${d2Icon('lock-keyhole', 15)}</span>` : ''}
          ${isSel ? `<i class="d2-mark">${d2Icon('check', 14)}</i>` : ''}
        </button>
      `;
    };
    const title = (text: string, count: number) => `<div class="d2-groupTitle">${text} <span>${count}</span><i></i></div>`;
    const cards = (ids: string[], mini: boolean) =>
      `<div class="d2-tiles troops ${mini ? 'compact' : ''}">${ids.map((id) => renderUnitCard(id, mini)).join('')}</div>`;
    const onlyTechOrBuilding = groups.locked.every((id) => ['teknoloji', 'bina'].includes(canRecruitLandUnitAtCity(state, city, id).code!));

    mainContent = `
      ${unitHere ? `<div class="d2-alert" role="status">${d2Icon('triangle-alert', 20)}<span>${garrisonCount ? 'Şehirde ordu var. Yeni asker için önce onu çıkar.' : `Şehirde ${NATIONS[unitHere.nationId].name} ordusu var. O çıkmadan asker alınamaz.`}</span>${garrisonCount ? '<button id="d2-pick-army" class="d2-alertBtn">Orduyu Seç</button>' : ''}</div>` : ''}
      ${groups.now.length ? title(unitHere ? 'Ordu çıkınca alabilirsin' : 'Şimdi alabilirsin', groups.now.length) + cards(groups.now, false) : ''}
      ${groups.short.length ? title('Kaynağın yetmiyor', groups.short.length) + cards(groups.short, true) : ''}
      ${groups.locked.length ? `<button id="d2-locked-toggle" class="d2-groupTitle" aria-expanded="${lockedOpen}">${onlyTechOrBuilding ? 'Teknoloji veya bina gerekiyor' : 'Şimdilik kilitli'} <span>${groups.locked.length}</span><i></i>${d2Icon('chevron-down', 18)}</button>${lockedOpen ? cards(groups.locked, true) : ''}` : ''}
    `;

    const selDef = UNIT_TYPES[selectedUnit];
    if (selDef) {
      const check = canRecruitLandUnitAtCity(state, city, selDef.id);
      const c = getEffectiveUnitCost(state, state.playerNationId, selDef.id);
      const foodUse = activeUnitFood(selDef, state.playerNationId, state);
      const startXp = city.specialization === 'military_hub' ? 15 : 0;
      rightDetail = `
        <div class="d2-artwork"><span class="d2-previewPic">${troopPicture(state.playerNationId, selDef.id)}</span></div>
        <div class="d2-name">
          <div class="d2-eyebrow">${getUnitCategory(selDef.id)} ◆ Kademe ${ROMAN[selDef.tier] || selDef.tier}</div>
          <h2>${selDef.name}</h2>
          <p>${selDef.canSquare ? 'Kare Düzeni kurabilir' : selDef.unitClass === 'cavalry' ? 'Hızlı süvari manevrası' : selDef.unitClass === 'depot' ? 'Cephe ikmal hattını genişletir' : 'Standart muharebe birliği'}</p>
        </div>
        ${LINE_HTML}
        <div class="d2-facts">
          <div class="d2-stats">
            <span>${d2Icon('heart', 16)} Can <b>${selDef.maxHp}</b></span>
            <span>${d2Icon('swords', 16)} Saldırı <b>${selDef.attack}</b></span>
            <span>${d2Icon('shield', 16)} Savunma <b>${selDef.defense}</b></span>
            <span>${d2Icon('footprints', 16)} Hareket <b>${selDef.maxMp}</b></span>
          </div>
          ${infoRow('wheat', 'Erzak tüketimi', `${foodUse} / tur`)}
          ${infoRow('flag', 'Başlangıç XP', String(startXp))}
        </div>
        <div class="d2-action">
          <div class="d2-costTitle">Askere alma maliyeti</div>
          <div class="d2-prices">
            <span class="${player.gold < c.gold ? 'red' : ''}">${d2Tiny(0)} ${c.gold}<small>Altın</small></span>
            <span class="${player.manpower < c.manpower ? 'red' : ''}">${d2Tiny(2)} ${c.manpower}<small>İnsan gücü</small></span>
            ${c.industry > 0 ? `<span class="${player.industry < c.industry ? 'red' : ''}">${d2Tiny(3)} ${c.industry}<small>Sanayi</small></span>` : ''}
          </div>
          <button id="d2-recruit-go" class="d2-primary ${check.ok ? '' : 'unavailable'}" ${check.ok ? '' : 'disabled'}>
            ${d2Icon(check.ok ? 'swords' : 'lock-keyhole', 18)}
            ${check.ok ? 'Askere Al' : check.reason ?? 'Üretilemez'}
          </button>
        </div>
      `;
    }
  } else if (activeTab === 'shipyard') {
    mainTitle = 'Tersane';
    const syLv = city.shipyardLevel ?? 0;
    const syCheck = canUpgradeShipyard(state, city);
    const nextSyLv = (syLv + 1) as 1 | 2 | 3 | 4;
    const nextSyDef = syLv < 4 ? SHIPYARD_TIERS[nextSyLv] : null;
    mainAux = `<button id="d2-sy-upgrade" class="d2-subtle" ${syCheck.ok ? '' : 'disabled'} title="${syCheck.ok && nextSyDef ? `Yükselt: ${nextSyDef.goldCost} Altın, ${nextSyDef.industryCost} Sanayi` : syCheck.reason ?? 'Azami tersane seviyesi'}">
      ${d2Icon('anchor', 16)} Kıyı Tersanesi · Sv.${syLv}/4 ${syCheck.ok ? '⬆ Yükselt' : ''}
    </button>`;

    const avail = navalUnits.filter((u) => canQueueNavalAtCity(state, city, u.id).ok);
    const locked = navalUnits.filter((u) => !canQueueNavalAtCity(state, city, u.id).ok);

    const renderShipCard = (u: (typeof navalUnits)[number], mini: boolean) => {
      const check = canQueueNavalAtCity(state, city, u.id);
      const isSel = selectedShip === u.id;
      return `
        <button data-d2-spick="${u.id}" class="d2-card ${mini ? 'mini' : ''} ${check.ok ? '' : 'dim'} ${isSel ? 'selected' : ''}" title="${u.name}${!check.ok && check.reason ? ' · ' + check.reason : ''}">
          <span class="d2-thumb">${d2Art('ships', getShipSpriteIndex(u.id))}</span>
          <span class="d2-ribbon">${ROMAN[u.tier] || u.tier}</span>
          <span class="d2-cardText">
            <strong>${u.name}</strong>
            <span class="d2-caption">${d2Icon('swords', 14)}${u.attack} <i></i> ${d2Icon('shield', 14)}${u.defense}</span>
          </span>
          ${!check.ok ? `<span class="d2-locked">${d2Icon('lock-keyhole', 15)}</span>` : ''}
          ${isSel ? `<i class="d2-mark">${d2Icon('check', 14)}</i>` : ''}
        </button>
      `;
    };

    mainContent = `
      ${blockaded ? `<div class="enemy-hint" style="margin-bottom:10px">⚓ Bu liman düşman ablukası altında — gemi üretimi ve ticaret geliri kısıtlı!</div>` : ''}
      ${avail.length ? `<div class="d2-groupTitle">İnşa edilebilir <span>${avail.length}</span><i></i></div><div class="d2-tiles">${avail.map((u) => renderShipCard(u, false)).join('')}</div>` : ''}
      ${locked.length ? `<div class="d2-groupTitle">Kilitli veya kaynak yetersiz <span>${locked.length}</span><i></i></div><div class="d2-tiles compact">${locked.map((u) => renderShipCard(u, true)).join('')}</div>` : ''}
    `;

    const selDef = UNIT_TYPES[selectedShip];
    if (selDef) {
      const check = canQueueNavalAtCity(state, city, selDef.id);
      const c = getEffectiveUnitCost(state, state.playerNationId, selDef.id);
      const buildTurns = selDef.buildTurns ?? 2;
      rightDetail = `
        <div class="d2-artwork"><span class="d2-previewPic">${d2Art('ships', getShipSpriteIndex(selDef.id))}</span></div>
        <div class="d2-name">
          <div class="d2-eyebrow">Savaş Gemisi ◆ Kademe ${ROMAN[selDef.tier] || selDef.tier}</div>
          <h2>${selDef.name}</h2>
          <p>Kıyı Tersanesi’nde kızağa konur ve tamamlandığında liman çevresinde denize iner.</p>
        </div>
        ${LINE_HTML}
        <div class="d2-facts">
          <div class="d2-stats">
            <span>${d2Icon('heart', 16)} Gövde <b>${selDef.maxHp}</b></span>
            <span>${d2Icon('swords', 16)} Ateş <b>${selDef.attack}</b></span>
            <span>${d2Icon('shield', 16)} Zırh <b>${selDef.defense}</b></span>
            <span>${d2Icon('wind', 16)} Hız <b>${selDef.maxMp}</b></span>
          </div>
          ${infoRow('clock', 'İnşaat süresi', `${buildTurns} tur`)}
          ${infoRow('anchor', 'Gerekli tersane', `Sv.${selDef.tier}`)}
        </div>
        <div class="d2-action">
          <div class="d2-costTitle">Kızağa koyma maliyeti</div>
          <div class="d2-prices">
            <span class="${player.gold < c.gold ? 'red' : ''}">${d2Tiny(0)} ${c.gold}<small>Altın</small></span>
            <span class="${player.manpower < c.manpower ? 'red' : ''}">${d2Tiny(2)} ${c.manpower}<small>Mürettebat</small></span>
            ${c.industry > 0 ? `<span class="${player.industry < c.industry ? 'red' : ''}">${d2Tiny(3)} ${c.industry}<small>Sanayi</small></span>` : ''}
          </div>
          <button id="d2-naval-go" class="d2-primary ${check.ok ? '' : 'unavailable'}" ${check.ok ? '' : 'disabled'}>
            ${d2Icon(check.ok ? 'anchor' : 'lock-keyhole', 18)}
            ${check.ok ? 'Kızağa Koy' : check.reason ?? 'İnşa Edilemez'}
          </button>
        </div>
      `;
    }
  }

  // Bottom production queue strip
  const queueItems: string[] = [];
  if (city.construction) {
    const bName = BUILDINGS[city.construction.buildingId]?.name ?? city.construction.buildingId;
    queueItems.push(`🏗 ${bName} · ${city.construction.turnsRemaining} tur`);
  }
  if (city.navalQueue && city.navalQueue.length > 0) {
    const firstShip = city.navalQueue[0];
    const sName = UNIT_TYPES[firstShip.unitTypeId]?.name ?? firstShip.unitTypeId;
    queueItems.push(`⚓ ${sName} · ${firstShip.turnsRemaining} tur${city.navalQueue.length > 1 ? ` (+${city.navalQueue.length - 1})` : ''}`);
  }
  const queueSummary = queueItems.length > 0 ? queueItems.join('  •  ') : 'Aktif inşaat yok';

  const drawDivan = () => {
    panel.classList.remove('hidden');
    panel.classList.add('d2-city-overlay');
    panel.innerHTML = `
      <div class="d2-root">
        <header class="d2-header">
          <div class="d2-brand">${d2Tiny(15)} ${city.name}</div>
          <div class="d2-resources">
            ${topResources
              .map(
                (r) => `
              <div class="d2-resource" title="${r.label} · Tur başına değişim">
                ${d2Tiny(r.icon)}
                <span><small>${r.label.replace(' gücü', '<span class="wide"> gücü</span>')}</small><b>${r.val} ${gain(r.net)}</b></span>
              </div>`
              )
              .join('')}
          </div>
          <div class="d2-tools">
            <button id="d2-close" title="Haritaya Dön (Esc)" aria-label="Şehri kapat">${d2Icon('x', 24)}</button>
          </div>
        </header>

        <aside class="d2-aside">
          <div class="d2-identity">
            ${d2Tiny(14, 'd2-crest')}
            <div class="d2-city">
              <button id="d2-prev-city" title="Önceki şehir">${d2Icon('chevron-left', 20)}</button>
              <h2>${city.name}</h2>
              <button id="d2-next-city" title="Sonraki şehir">${d2Icon('chevron-right', 20)}</button>
            </div>
            <div class="d2-lv">${city.isCapital ? 'Başkent' : nation.name} <i>◆</i> Seviye ${city.level}</div>
          </div>

          <nav class="d2-nav">
            ${tabsDef
              .map(
                (t) => `
              <button data-d2-tab="${t.id}" ${t.id === activeTab ? 'aria-current="page"' : ''} ${t.disabled ? 'disabled title="Bu şehirde kıyı yok"' : ''}>
                ${d2Icon(t.icon, 20)} ${t.label} ${t.id === activeTab ? '<b>◆</b>' : ''}
              </button>`
              )
              .join('')}
          </nav>

          <div class="d2-summary">
            ${LINE_HTML}
            ${infoRow('users', 'Nüfus', fmt(pop))}
            ${infoRow('shield', 'Savunma', `+%${defPct}`)}
            ${infoRow('package', 'İkmal', `${supplyRange} kare`)}
            <button id="d2-garrison-btn" class="d2-garrison" ${garrisonCount ? '' : 'disabled'} title="${garrisonCount ? 'Garnizon birliğini seç' : 'Şehirde birlik yok'}">
              ${d2Icon('flag', 16)} Garnizon <b>${garrisonCount}</b>
            </button>
          </div>

          <div class="d2-turn">
            <button id="d2-back-map" class="d2-rim">${d2Icon('arrow-left', 17)} Haritaya Dön</button>
          </div>
        </aside>

        <main class="d2-main">
          <div class="d2-title">
            <h1>${mainTitle}</h1>
            ${mainAux}
          </div>
          ${mainSubNav}
          <div class="d2-scroll scroll-d">${mainContent}</div>
          <div class="d2-queue">
            <span class="d2-queueIcon">${d2Icon('hammer', 20)}</span>
            <span>Üretim sırası <b>${queueItems.length}</b></span>
            <span class="d2-jobs">${queueSummary}</span>
          </div>
        </main>

        <section class="d2-details">
          ${rightDetail}
        </section>
      </div>
    `;

    // Bind events
    panel.querySelector('#d2-close')?.addEventListener('click', cb.onCloseCity);
    panel.querySelector('#d2-back-map')?.addEventListener('click', cb.onCloseCity);
    panel.querySelector('#d2-prev-city')?.addEventListener('click', () => cb.onCycleCity(-1));
    panel.querySelector('#d2-next-city')?.addEventListener('click', () => cb.onCycleCity(1));
    panel.querySelector('#d2-garrison-btn')?.addEventListener('click', () => {
      if (unitHere) cb.onSelectUnit(unitHere.id);
    });

    panel.querySelectorAll<HTMLButtonElement>('button[data-d2-tab]').forEach((b) => {
      b.addEventListener('click', () => cb.onSetCityTab(b.dataset.d2Tab as CityTab));
    });

    // Manage tab actions
    panel.querySelector('#d2-auto-dev')?.addEventListener('click', cb.onToggleAutoDevelop);
    panel.querySelector('#d2-tax-all')?.addEventListener('click', () => cb.onSetAllTax(city.taxLevel));
    panel.querySelectorAll<HTMLButtonElement>('button[data-d2-tax]').forEach((b) => {
      b.addEventListener('click', () => cb.onSetTax(city.id, b.dataset.d2Tax as TaxLevel));
    });
    panel.querySelectorAll<HTMLButtonElement>('button[data-d2-spec]').forEach((b) => {
      b.addEventListener('click', () => cb.onSetSpecialization(city.id, b.dataset.d2Spec as CitySpecializationId));
    });
    panel.querySelector('#d2-upgrade-city')?.addEventListener('click', () => cb.onUpgradeCity(city.id));
    panel.querySelector('#d2-repair-fort')?.addEventListener('click', () => cb.onRepairFort(city.id));

    // Şehir menüsü 1–7 seviye zeminli (terrain=true) önizleme tuvali
    const cityPreviewCanvas = panel.querySelector<HTMLCanvasElement>('#d2-city-preview-canvas');
    if (cityPreviewCanvas) {
      const pctx = cityPreviewCanvas.getContext('2d');
      if (pctx) {
        const w = cityPreviewCanvas.width;
        const h = cityPreviewCanvas.height;
        pctx.clearRect(0, 0, w, h);
        const archStyle = getCityArchStyle(city.nationId, city.coreNationId);
        drawCityCanvas(pctx, w * 0.5, h * 0.58, Math.min(w * 0.44, h * 0.58), previewCityLevel, archStyle, Boolean(city.isPort), performance.now(), true);
      }
    }
    panel.querySelectorAll<HTMLButtonElement>('button[data-d2-cprev]').forEach((b) => {
      b.addEventListener('click', () => {
        previewCityLevel = Math.max(1, Math.min(7, Number(b.dataset.d2Cprev) || city.level));
        renderModernCityPanel(panel, state, cityId, activeTab, cb);
      });
    });

    // Build tab actions
    panel.querySelectorAll<HTMLButtonElement>('button[data-d2-bsub]').forEach((b) => {
      b.addEventListener('click', () => {
        buildSubTab = b.dataset.d2Bsub as 'built' | 'new' | 'infra';
        renderModernCityPanel(panel, state, cityId, activeTab, cb);
      });
    });
    panel.querySelectorAll<HTMLButtonElement>('button[data-d2-bfilter]').forEach((b) => {
      b.addEventListener('click', () => {
        buildFilter = b.dataset.d2Bfilter || 'Tümü';
        renderModernCityPanel(panel, state, cityId, activeTab, cb);
      });
    });
    panel.querySelectorAll<HTMLButtonElement>('button[data-d2-bpick]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedBuilding = b.dataset.d2Bpick as BuildingId;
        renderModernCityPanel(panel, state, cityId, activeTab, cb);
      });
    });
    panel.querySelector('#d2-build-go')?.addEventListener('click', () => {
      if (selectedBuilding) cb.onBuild(city.id, selectedBuilding);
    });
    panel.querySelector('#d2-demolish-go')?.addEventListener('click', () => {
      if (selectedBuilding) cb.onDemolish(city.id, selectedBuilding);
    });

    // Recruit tab actions
    panel.querySelectorAll<HTMLButtonElement>('button[data-d2-rfilter]').forEach((b) => {
      b.addEventListener('click', () => {
        recruitFilter = b.dataset.d2Rfilter || 'Tümü';
        renderModernCityPanel(panel, state, cityId, activeTab, cb);
      });
    });
    panel.querySelector('#d2-pick-army')?.addEventListener('click', () => {
      if (unitHere) cb.onFocusUnit(unitHere.id);
    });
    panel.querySelector('#d2-locked-toggle')?.addEventListener('click', () => {
      recruitLockedOpen = !recruitLockedOpen;
      renderModernCityPanel(panel, state, cityId, activeTab, cb);
    });
    panel.querySelectorAll<HTMLButtonElement>('button[data-d2-upick]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedUnit = b.dataset.d2Upick || selectedUnit;
        renderModernCityPanel(panel, state, cityId, activeTab, cb);
      });
    });
    panel.querySelector('#d2-recruit-go')?.addEventListener('click', () => {
      if (selectedUnit) cb.onRecruit(city.id, selectedUnit);
    });

    // Shipyard tab actions
    panel.querySelector('#d2-sy-upgrade')?.addEventListener('click', () => cb.onUpgradeShipyard(city.id));
    panel.querySelectorAll<HTMLButtonElement>('button[data-d2-spick]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedShip = b.dataset.d2Spick || selectedShip;
        renderModernCityPanel(panel, state, cityId, activeTab, cb);
      });
    });
    panel.querySelector('#d2-naval-go')?.addEventListener('click', () => {
      if (selectedShip) cb.onQueueNaval(city.id, selectedShip);
    });
  };

  repaint(panel, drawDivan);
}
