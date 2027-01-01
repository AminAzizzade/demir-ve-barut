import {moraleLoss,nationalCombat} from './nationalPowers.js';
import {redoubtDefense} from './redoubts.js';
import { removeUnit } from './unitLoss.js';
import { militaryCombat, shellShock, siegeBonus } from './militaryTech.js';
import { armyOf } from './armyCommand.js';
import { cityDefensePercent } from './buildingLevels.js';
import { CombatPreview, CombatResult, GameState, Unit } from '../types.js';
import { UNIT_TYPES } from '../../data/units.js';
import { NATIONS } from '../../data/nations.js';
import {
  awardGeneralXp,
  getGeneralDef,
  getGeneralActiveSkill,
  getGeneralEffectiveBonuses,
  getGeneralEffectiveSkills,
  getGeneralRuntime,
} from '../../data/generals.js';
import { COMBAT_V4 } from '../../data/balanceV4.js';
import { getNationalDoctrineDef, HOMELAND_DEFENSE_V5 } from '../../data/balanceV5.js';
import { HEX_DIRECTIONS, hexDistance, hexKey, hexNeighbors } from '../hex/coords.js';
import { getUnitAt } from '../hex/pathfinding.js';
import { hasAnyTech } from './tech.js';
import { areAtWar } from './diplomacy.js';
import { computeCityFortMaxHp } from './economy.js';
import { getHungerModifiers } from './food.js';

export interface UnitRankInfo {
  index: number;
  minXp: number;
  label: string;
  short: string;
  atkBonus: number;
  defBonus: number;
  moraleBonus: number;
}

/** V4 §6 XP Rütbe Hesabı (0-29 Acemi, 30-69 Eğitimli, 70-119 Tecrübeli, 120-199 Veteran, 200+ Muhafız) */
export function getUnitRank(xp: number): UnitRankInfo {
  let picked: UnitRankInfo = { index: 0, ...COMBAT_V4.xpRanks[0] };
  for (let i = 0; i < COMBAT_V4.xpRanks.length; i++) {
    if (xp >= COMBAT_V4.xpRanks[i].minXp) {
      picked = { index: i, ...COMBAT_V4.xpRanks[i] };
    }
  }
  return picked;
}

export function getMoraleMultiplier(morale: number): number {
  if (morale >= 100) return 1.08;
  if (morale >= 75) return 1.0;
  if (morale >= 40) return 0.85;
  if (morale >= 1) return 0.65;
  return 0;
}

/** Bug #1 & #2 fix: Yalnızca SAVAŞTA olunan düşman birlikleri çevirme bonusu verir! */
export function countFlankingAttackers(state: GameState, defender: Unit): number {
  let count = 0;
  for (const n of hexNeighbors(defender.coord)) {
    const u = getUnitAt(state, n);
    if (u && areAtWar(state, u.nationId, defender.nationId) && u.routedTurns === 0) {
      count++;
    }
  }
  return count;
}

export function canUnitAttack(state: GameState, attacker: Unit, defender: Unit): boolean {
  if (attacker.nationId === defender.nationId) return false;
  if (!areAtWar(state, attacker.nationId, defender.nationId)) return false;
  if (attacker.hasAttacked || attacker.routedTurns > 0 || attacker.upgradingTo) return false;
  const def = UNIT_TYPES[attacker.typeId];
  if (!def || def.attack <= 0 || def.range <= 0) return false;
  const dist = hexDistance(attacker.coord, defender.coord);
  return dist >= 1 && dist <= def.range;
}

interface CombatProfile {
  effectiveAttack: number;
  effectiveDefense: number;
  notes: string[];
}

/**
 * V4 §8.5 & §8.6 Ortak Saldırı/Savunma Profili (Ana Saldırı VE Karşı Ateş tarafından ortak kullanılır!):
 * - Araştırma saldırı/savunma üst sınırı: +%30
 * - General üst sınırı: +%50
 * - XP üst sınırı: +%20
 * - Toplam kalıcı saldırı bonusu üst sınırı: +%85
 */
function computeUnitCombatProfile(
  state: GameState,
  unit: Unit,
  collectNotes: boolean
): CombatProfile {
  const uDef = UNIT_TYPES[unit.typeId];
  const nationDef = NATIONS[unit.nationId];
  const tile = state.tiles[hexKey(unit.coord)];
  const notes: string[] = [];

  // 1) Evrensel Araştırma Bonusları (%30 tavan) + Ulusal Teknoloji/Doktrin/Proje Havuzu (Check #5: ayrı %30 havuz!)
  let univAtkPct = 0;
  let univDefPct = 0;
  let natAtkPct = 0;
  let natDefPct = 0;
  let flatAtk = 0;

  if (uDef.unitClass === 'infantry' || uDef.unitClass === 'skirmisher') {
    if (hasAnyTech(state, unit.nationId, ['inf_standard_muskets', 'flintlock_mass'])) flatAtk += 2;
    if (hasAnyTech(state, unit.nationId, ['inf_bayonet_training'])) univAtkPct += 0.1;
    if (hasAnyTech(state, unit.nationId, ['inf_advanced_drill'])) univDefPct += 0.06;
    if (hasAnyTech(state, unit.nationId, ['inf_rifled_muskets', 'rifled_muskets'])) univAtkPct += 0.06;
    if (hasAnyTech(state, unit.nationId, ['inf_modern_tactics'])) univDefPct += 0.06;
    if (hasAnyTech(state, unit.nationId, ['inf_advanced_weapons'])) univAtkPct += 0.08;
    // Ulusal piyade teknolojileri (ayrı ulusal havuzda — tavanla yutulmaz!)
    if (hasAnyTech(state, unit.nationId, ['ot_nizam_cedid'])) {
      natAtkPct += 0.08;
      natDefPct += 0.06;
    }
    if (hasAnyTech(state, unit.nationId, ['pr_kriegsakademie'])) natDefPct += 0.06;
    if (hasAnyTech(state, unit.nationId, ['pr_dreyse'])) natAtkPct += 0.12;
    if (hasAnyTech(state, unit.nationId, ['pr_blood_and_iron']) && uDef.tier >= 3) natAtkPct += 0.1;
    if (hasAnyTech(state, unit.nationId, ['uk_professional_army'])) natDefPct += 0.1;
    if (hasAnyTech(state, unit.nationId, ['sw_northern_drill'])) natAtkPct += 0.08;
    if (hasAnyTech(state, unit.nationId, ['rh_federal_staff'])) natDefPct += 0.08;
    if (hasAnyTech(state, unit.nationId, ['it_piedmont_reform'])) natAtkPct += 0.08;
  } else if (uDef.unitClass === 'cavalry') {
    if (hasAnyTech(state, unit.nationId, ['cav_advanced_horsemanship'])) univAtkPct += 0.06;
    if (uDef.isHeavy && hasAnyTech(state, unit.nationId, ['cav_armored_gear'])) univDefPct += 0.12;
    if (hasAnyTech(state, unit.nationId, ['cav_modern_doctrine'])) univAtkPct += 0.06;
    if (hasAnyTech(state, unit.nationId, ['cav_imperial_cavalry'])) univAtkPct += 0.08;
    if (hasAnyTech(state, unit.nationId, ['ru_cossack_traditions', 'ru_cossack_raids'])) natAtkPct += 0.08;
    if (hasAnyTech(state, unit.nationId, ['au_hungarian_cav_academy'])) natAtkPct += 0.1;
  } else if (uDef.unitClass === 'artillery') {
    if (hasAnyTech(state, unit.nationId, ['art_improved_gunpowder'])) univAtkPct += 0.08;
    if (hasAnyTech(state, unit.nationId, ['art_advanced_ammunition'])) univAtkPct += 0.06;
    if (hasAnyTech(state, unit.nationId, ['ot_muhendishane'])) natAtkPct += 0.08;
    if (hasAnyTech(state, unit.nationId, ['fr_grande_batterie'])) natAtkPct += 0.12;
  } else if (uDef.unitClass === 'naval') {
    if (hasAnyTech(state, unit.nationId, ['nav_naval_gunnery'])) univAtkPct += 0.1;
    if (hasAnyTech(state, unit.nationId, ['nav_reinforced_hulls'])) univDefPct += 0.12;
    if (hasAnyTech(state, unit.nationId, ['nav_iron_plating'])) univDefPct += 0.15;
    if (hasAnyTech(state, unit.nationId, ['uk_royal_naval_gunnery', 'uk_royal_navy'])) natAtkPct += 0.12;
    if (hasAnyTech(state, unit.nationId, ['sp_atlantic_trade', 'sw_baltic_fleet', 'it_mediterranean_ports'])) {
      natAtkPct += 0.1;
    }
  }

  if (hasAnyTech(state, unit.nationId, ['cmd_general_staff'])) univDefPct += 0.05;
  if (tile?.ownerNationId === unit.nationId && hasAnyTech(state, unit.nationId, ['ru_homeland_defense_tech'])) {
    natDefPct += 0.08;
  }
  if (tile?.ownerNationId === unit.nationId && hasAnyTech(state, unit.nationId, ['ru_motherland_doctrine'])) {
    natDefPct += 0.08;
  }
  if (tile?.ownerNationId === unit.nationId && hasAnyTech(state, unit.nationId, ['sp_guerrilla_doctrine'])) {
    natDefPct += 0.12;
  }
  if (tile?.cityId && hasAnyTech(state, unit.nationId, ['ot_straits_defense'])) {
    natDefPct += 0.1;
  }
  if (tile?.terrain === 'hill' && hasAnyTech(state, unit.nationId, ['au_alpine_defense'])) {
    natDefPct += 0.2;
  }

  // Ulus pasifleri + V5 Ulusal Doktrin seçimi + Büyük Devlet Projeleri
  if (uDef.unitClass === 'infantry' && nationDef?.infantryAttackBonus) natAtkPct += nationDef.infantryAttackBonus;
  if (uDef.unitClass === 'infantry' && nationDef?.infantryDefenseBonus) natDefPct += nationDef.infantryDefenseBonus;
  if (uDef.unitClass === 'cavalry' && nationDef?.cavalryAttackBonus) natAtkPct += nationDef.cavalryAttackBonus;
  if (uDef.unitClass === 'naval' && nationDef?.navalAttackBonus) natAtkPct += nationDef.navalAttackBonus;
  if (uDef.unitClass === 'naval' && nationDef?.navalDefenseBonus) natDefPct += nationDef.navalDefenseBonus;

  const nationRt = state.nations[unit.nationId];
  const doc = getNationalDoctrineDef(nationRt?.selectedDoctrineId);
  if (doc) {
    if (uDef.unitClass === 'infantry' || uDef.unitClass === 'skirmisher') {
      natAtkPct += doc.effects.infantryAtk ?? 0;
      natDefPct += doc.effects.infantryDef ?? 0;
    } else if (uDef.unitClass === 'cavalry') {
      natAtkPct += doc.effects.cavalryAtk ?? 0;
    } else if (uDef.unitClass === 'artillery') {
      natAtkPct += doc.effects.artilleryAtk ?? 0;
    } else if (uDef.unitClass === 'naval') {
      natAtkPct += doc.effects.navalAtk ?? 0;
    }
  }
  if (nationRt?.completedProjects?.includes('grand_modernization')) natAtkPct += 0.06;
  if (uDef.unitClass === 'naval' && nationRt?.completedProjects?.includes('imperial_shipyard')) {
    natAtkPct += 0.1;
    natDefPct += 0.1;
  }

  // V5 §5.2: Vatan Savunması Milisi şehirde +%25 ekstra savunma alır!
  if (unit.isHomelandMilitia && tile?.cityId) {
    natDefPct += HOMELAND_DEFENSE_V5.cityDefenseBonus;
    if (collectNotes) notes.push('🛡 Vatan Savunması Milisi (+%25 Şehir Savunması)');
  }

  const techAtkPct = Math.min(COMBAT_V4.maxTechAttackBonus, univAtkPct) + Math.min(0.3, natAtkPct);
  const techDefPct = Math.min(COMBAT_V4.maxTechDefenseBonus, univDefPct) + Math.min(0.3, natDefPct);

  // 2) XP Rütbe Bonusu (§6 — üst sınır %20)
  const rank = getUnitRank(unit.xp);
  const xpAtkPct = Math.min(COMBAT_V4.maxXpBonus, rank.atkBonus);
  const xpDefPct = Math.min(COMBAT_V4.maxXpBonus, rank.defBonus);
  if (collectNotes && xpAtkPct > 0) {
    notes.push(`🎖 ${rank.label} (+${Math.round(xpAtkPct * 100)}%)`);
  }

  // 3) General veya Komşu Komuta Aurası Bonusu (§8.6 — üst sınır %50)
  let genAtkPct = 0;
  let genDefPct = 0;
  const gen = unit.generalId ? getGeneralDef(state, unit.generalId) : null;
  if (gen) {
    const rt = state.nations[unit.nationId]?.generalStates?.[gen.id];
    const skills = getGeneralEffectiveSkills(state, unit.nationId, gen.id);
    const eff = getGeneralEffectiveBonuses(gen, uDef.unitClass, rt?.level ?? 1, skills);
    genAtkPct = eff.atkPct;
    genDefPct = eff.defPct;
    if (skills.includes('ambush_tactics') && (tile?.terrain === 'forest' || tile?.terrain === 'hill' || tile?.terrain === 'mountain')) {
      genAtkPct += 0.16;
      genDefPct += 0.16;
    }
    genAtkPct = Math.min(COMBAT_V4.maxGeneralBonus, genAtkPct);
    genDefPct = Math.min(COMBAT_V4.maxGeneralBonus, genDefPct);
    if (collectNotes && genAtkPct > 0) {
      notes.push(`★ ${gen.shortName} (${eff.branchRating}★) +${Math.round(genAtkPct * 100)}%`);
    }
  } else {
    const extraAura =
      (hasAnyTech(state, unit.nationId, ['cmd_general_staff']) ? 0.04 : 0) +
      (hasAnyTech(state, unit.nationId, ['pr_general_staff_reform']) ? 0.05 : 0) +
      (hasAnyTech(state, unit.nationId, ['fr_grande_armee_doctrine']) ? 0.06 : 0);
    let bestAura = 0;
    let auraName = '';
    for (const n of hexNeighbors(unit.coord)) {
      const u = getUnitAt(state, n);
      if (u && u.nationId === unit.nationId && u.generalId) {
        const g = getGeneralDef(state, u.generalId);
        const rt = state.nations[unit.nationId]?.generalStates?.[u.generalId];
        const lv4 = (rt?.level ?? 1) >= 4 ? 0.04 : 0;
        const val = (g?.auraBonus ?? 0) + lv4 + extraAura;
        if (g && val > bestAura) {
          bestAura = val;
          auraName = g.shortName;
        }
      }
    }
    const army=armyOf(state,unit.id);
    const leader=army?.commanderUnitId && state.units[army.commanderUnitId];
    if(leader && leader.generalId && !unit.independentOrders){
      const level=state.nations[unit.nationId].generalStates?.[leader.generalId]?.level??1;
      const factor=Math.max(0,Math.min(1,1.5-0.25*hexDistance(unit.coord,leader.coord)));
      const bonus=[0,.02,.03,.05,.07,.1][level]*factor;
      if(bonus>bestAura){bestAura=bonus;auraName='Ordu';}
    }
    if (bestAura > 0) {
      genAtkPct = Math.min(COMBAT_V4.maxGeneralBonus, bestAura);
      genDefPct = Math.min(COMBAT_V4.maxGeneralBonus, bestAura);
      if (collectNotes) notes.push(`👑 ${auraName} Aurası +${Math.round(genAtkPct * 100)}%`);
    }
  }

  // Kolordu & Karma Ordu Desteği
  let coordBonus = 0;
  if (hasAnyTech(state, unit.nationId, ['cmd_corps_system', 'corps_system', 'fr_corps_doctrine'])) {
    const adjAlly = hexNeighbors(unit.coord).some((n) => {
      const u = getUnitAt(state, n);
      return u && u.nationId === unit.nationId;
    });
    if (adjAlly) {
      coordBonus += 0.06;
      if (collectNotes) notes.push('Kolordu Desteği +6%');
    }
  }
  if (hasAnyTech(state, unit.nationId, ['au_habsburg_army_doctrine'])) {
    const diffClassAdj = hexNeighbors(unit.coord).some((n) => {
      const u = getUnitAt(state, n);
      return u && u.nationId === unit.nationId && UNIT_TYPES[u.typeId]?.unitClass !== uDef.unitClass;
    });
    if (diffClassAdj) {
      coordBonus += 0.1;
      if (collectNotes) notes.push('Habsburg Karma Ordu +10%');
    }
  }

  // §8.6: Aynı kategoride kontrolsüz çarpma yok — TOPLAM KALICI SALDIRI BONUSU ÜST SINIRI %85!
  const totalPermAtkBonus = Math.min(
    COMBAT_V4.maxTotalPermanentAttackBonus,
    techAtkPct + xpAtkPct + genAtkPct + coordBonus
  );
  const totalPermDefBonus = Math.min(
    COMBAT_V4.maxTotalPermanentAttackBonus,
    techDefPct + xpDefPct + genDefPct + coordBonus
  );

  let effectiveAttack = (uDef.attack + flatAtk) * (1 + totalPermAtkBonus);
  let effectiveDefense = uDef.defense * (1 + totalPermDefBonus);

  // V5 §2.1 & §5.3: Ulusal Açlık (0..100) yalnızca düzenli orduyu etkiler (Vatan Savunması milisi etkilenmez!)
  if (!unit.isHomelandMilitia && (nationRt?.hunger ?? 0) > 0) {
    const hm = getHungerModifiers(nationRt.hunger);
    effectiveAttack *= hm.attackFactor;
    effectiveDefense *= hm.defenseFactor;
    if (collectNotes && hm.hunger >= 5) {
      notes.push(`🌾 ${hm.stageLabel} (Sld ${Math.round(hm.attackFactor * 100)}%, Svn ${Math.round(hm.defenseFactor * 100)}%)`);
    }
  }

  // Geçici Aktif General Yeteneği Buffları (tavan üstü anlık etki!)
  if ((unit.activeBuffs?.grandBarrageTurns ?? 0) > 0 && (uDef.unitClass === 'artillery' || uDef.unitClass === 'naval')) {
    effectiveAttack *= 1.25;
    if (collectNotes) notes.push('💣 Büyük Batarya +25%');
  }
  if ((unit.activeBuffs?.cavalryChargeTurns ?? 0) > 0 && uDef.unitClass === 'cavalry') {
    effectiveAttack *= 1.28;
    if (collectNotes) notes.push('⚡ Süvari Hücumu +28%');
  }
  if ((unit.activeBuffs?.lastStandTurns ?? 0) > 0) {
    effectiveDefense *= 1.15;
    if (collectNotes) notes.push('🛡 Son Direniş +15% Savunma');
  }

  return { effectiveAttack, effectiveDefense, notes };
}

function hitImpact(state: GameState, attacker: Unit, defender: Unit, hit: number) {
  const threshold = Math.ceil(defender.maxHp * .30);
  const def = UNIT_TYPES[attacker.typeId];
  const tile = state.tiles[hexKey(defender.coord)];
  const cavalry = def.unitClass === 'cavalry';
  const square = defender.stance === 'square';
  const major = cavalry && !square && !attacker.embarked && !defender.embarked && hit >= threshold;
  const heavy = def.isHeavy || ['lancer','cuirassier','armored_cavalry','elite_cavalry','imperial_cavalry','fr_guard_cavalry'].includes(def.id);
  const charge = cavalry && ((attacker.activeBuffs?.cavalryChargeTurns ?? 0) > 0 ||
    !!attacker.generalId && getGeneralEffectiveSkills(state, attacker.nationId, attacker.generalId).includes('blitz_charge'));
  const base = (heavy ? 9 : 5) + (charge ? 6 : 0);
  const open = major && !tile?.cityId;
  const damage = !open ? 0 : tile.terrain === 'plains' ? base :
    ['forest','hill'].includes(tile.terrain) ? Math.round(base / 2) : 0;
  const scale = major ? .6 : 1;
  return { cavalry, damage, scale, major, threshold, rout: open && tile.terrain === 'plains' && (heavy || charge) };
}

export function previewCombat(state: GameState, attacker: Unit, defender: Unit): CombatPreview {
  return calculateHit(state, attacker, defender, 1).preview;
}

function calculateHit(state: GameState, attacker: Unit, defender: Unit, variance: number) {
  const atkDef = UNIT_TYPES[attacker.typeId];
  const defDef = UNIT_TYPES[defender.typeId];
  const atkNation = NATIONS[attacker.nationId];
  const defNation = NATIONS[defender.nationId];
  const atkTile = state.tiles[hexKey(attacker.coord)];
  const defTile = state.tiles[hexKey(defender.coord)];

  const atkProf = computeUnitCombatProfile(state, attacker, true);
  const defProf = computeUnitCombatProfile(state, defender, false);
  const notes = [...atkProf.notes];
  const atk = militaryCombat(state,attacker,defender);
  const def = militaryCombat(state,defender,attacker,true);
  atkProf.effectiveAttack += atk.attack;
  atkProf.effectiveDefense += atk.defense;
  defProf.effectiveAttack += def.attack;
  defProf.effectiveDefense += def.defense;
  if(atk.attack)notes.push('Araştırma · saldırı +'+atk.attack);
  if(def.defense)notes.push('Araştırma · hedef savunması +'+def.defense);

  const atkGen = attacker.generalId ? getGeneralDef(state, attacker.generalId) : null;
  const defGen = defender.generalId ? getGeneralDef(state, defender.generalId) : null;
  const atkGenSkills = atkGen ? getGeneralEffectiveSkills(state, attacker.nationId, atkGen.id) : [];
  const defGenSkills = defGen ? getGeneralEffectiveSkills(state, defender.nationId, defGen.id) : [];

  // §8.1 HP ölçeği: 0.20 + 0.80 * hpRatio
  const hpFactor = COMBAT_V4.hpFloor + COMBAT_V4.hpScale * (attacker.hp / Math.max(1, attacker.maxHp));
  const moraleFactor = getMoraleMultiplier(attacker.morale);

  let supplyFactor = 1.0;
  if (attacker.supplyStatus === 'red') {
    supplyFactor = 0.8;
    notes.push('İkmalsiz Saldırı -20%');
  }

  // Arazi, Nehir, Şehir ve Kale modifikatörleri
  let terrainAtkMod = 1 + nationalCombat(state,attacker,defTile,true);
  let terrainDefBonus = nationalCombat(state,defender,defTile,false);
  if(defTile.redoubt?.nationId===defender.nationId && defTile.redoubt.hp>0){
    const bonus=redoubtDefense(defTile.redoubt);terrainDefBonus+=bonus/100; notes.push('Arazi kalesi +%'+bonus);
  }

  // §4.3 Donanma → Kara kıyı bombardımanı denge çarpanı
  if (atkDef.unitClass === 'naval' && defDef.unitClass !== 'naval') {
    let navalLandMult = COMBAT_V4.navalVsLandDamageMult;
    if (atkGenSkills.includes('naval_supremacy')) navalLandMult *= 1.2;
    if (hasAnyTech(state, attacker.nationId, ['uk_rule_britannia'])) navalLandMult *= 1.12;
    terrainAtkMod *= navalLandMult;
    notes.push(`⚓ Kıyı Bombardımanı (×${navalLandMult.toFixed(2)})`);
  }

  if (defTile.terrain === 'plains' && atkDef.unitClass === 'cavalry') {
    terrainAtkMod *= 1.1;
    notes.push('Ova Süvari Hücumu +10%');
  }
  if (defTile.terrain === 'forest') {
    terrainDefBonus += 0.2;
    if (atkDef.unitClass === 'cavalry') {
      terrainAtkMod *= 0.8;
      notes.push('Orman Süvari Cezası -20%');
    } else if (atkDef.unitClass === 'artillery') {
      terrainAtkMod *= 0.85;
      notes.push('Orman Topçu Cezası -15%');
    } else if (atkDef.unitClass === 'skirmisher') {
      terrainAtkMod *= 1.15;
      notes.push('Orman Avcı Bonusu +15%');
    }
  }
  if (defTile.terrain === 'hill') {
    terrainDefBonus += 0.25;
    if (atkTile.terrain !== 'hill' && atkTile.terrain !== 'mountain') {
      terrainAtkMod *= 0.85;
      notes.push('Tepeye Saldırı -15%');
    }
  }
  if (defTile.terrain === 'mountain') {
    terrainDefBonus += 0.4;
    notes.push('Dağ Savunması +40%');
    if (atkTile.terrain !== 'mountain') {
      terrainAtkMod *= 0.75;
      notes.push('Dağa Saldırı -25%');
    }
    if (atkDef.unitClass === 'cavalry') {
      terrainAtkMod *= 0.8;
      notes.push('Dağda Süvari Cezası -20%');
    } else if (atkDef.unitClass === 'skirmisher') {
      terrainAtkMod *= 1.1;
      notes.push('Dağcı Avcı +10%');
    }
  }
  if ((atkTile.terrain === 'hill' || atkTile.terrain === 'mountain') && atkDef.range >= 2) {
    terrainAtkMod *= 1.15;
    notes.push(atkTile.terrain === 'mountain' ? 'Dağdan Topçu +15%' : 'Tepeden Topçu +15%');
  }
  if (hexDistance(attacker.coord, defender.coord) === 1) {
    const dq = defender.coord.q - attacker.coord.q;
    const dr = defender.coord.r - attacker.coord.r;
    const dirIdx = HEX_DIRECTIONS.findIndex((d) => d.q === dq && d.r === dr);
    if (dirIdx >= 0 && atkTile.riverEdges.includes(dirIdx)) {
      terrainAtkMod *= 0.7;
      notes.push('Nehir Geçişi Saldırısı -30%');
    }
  }

  const defCity = defTile.cityId ? state.cities[defTile.cityId] : null;
  const activeFort = Boolean(defCity && (defCity.fortHp ?? computeCityFortMaxHp(state, defCity)) > 0);
  if (defCity) {
    const bonus = cityDefensePercent(defCity, activeFort);
    terrainDefBonus += bonus / 100;
    const label = activeFort ? `Şehir surları (${defCity.fortHp ?? computeCityFortMaxHp(state, defCity)} HP)` : 'Şehir Savunması';
    notes.push(`${label} +${bonus}%`);
    if (atkDef.unitClass === 'artillery' && hasAnyTech(state, attacker.nationId, ['art_siege_engineering', 'art_steel_guns', 'steel_rifled_guns'])) {
      terrainAtkMod *= 1.2;
      notes.push('Kuşatma Topçusu +20%');
    }
    if (atkGenSkills.includes('siege_master')) {
      terrainDefBonus *= 0.65;
      terrainAtkMod *= 1.2;
      notes.push(`🏰 ${atkGen!.shortName} Kuşatma Ustası (+20%, Kale Delme)`);
    }
  }

  // Savaş Düzeni (Stance) & §8.2 Güçlü Kare Düzeni (Süvari hasarı ~%44 kırılır!)
  let stanceAtkMod = 1.0;
  let stanceDefMod = 1.0;
  if (attacker.stance === 'square') stanceAtkMod = 0.75;
  if (attacker.stance === 'march') stanceAtkMod = 0.6;
  if (attacker.embarked) {
    stanceAtkMod *= 0.35;
    notes.push('⛵ Denizde Nakliye (-%65 Saldırı)');
  }
  if (defender.embarked) {
    stanceDefMod *= 0.4;
    if (atkDef.unitClass === 'naval') {
      terrainAtkMod *= 1.8;
      notes.push('⚓ Savaş Gemisi Nakliyeyi Ezer (+%80 Hasar!)');
    } else {
      terrainAtkMod *= 1.35;
      notes.push('⛵ Denizde Savunmasız (+%35 Hasar)');
    }
  }

  if (defender.stance === 'square') {
    stanceDefMod = 1.15;
    if (atkDef.unitClass === 'cavalry') {
      terrainAtkMod *= COMBAT_V4.squareVsCavalryDamageMult;
      notes.push('🛡 Kare Düzeni Süvariye Karşı -44% Hasar!');
    } else if (atkDef.unitClass === 'artillery') {
      terrainAtkMod *= COMBAT_V4.squareVsArtilleryDamageMult;
      notes.push('💣 Topçu Kare Düzenine +35% Hasar!');
    }
  } else if (defender.stance === 'march') {
    stanceDefMod = defGenSkills.includes('inspiring_march') ? 0.85 : 0.7;
    notes.push(defGenSkills.includes('inspiring_march') ? '🥾 Zorlu Yürüyüş' : 'Yürüyüş Düzeninde Pusu!');
  }

  if (defGenSkills.includes('iron_square') && atkDef.unitClass === 'cavalry') {
    terrainAtkMod *= 0.72;
    notes.push(`🛡 ${defGen!.shortName} Demir Kare (Süvariye -28%)`);
  }

  // Çevirme (yalnızca savaş düşmanları!)
  const flankingCount = countFlankingAttackers(state, defender);
  let flankMod = 1.0;
  if (flankingCount >= 3) {
    flankMod = 1.2;
    notes.push(`Çevirme (${flankingCount} yön) +20%`);
  } else if (flankingCount === 2) {
    flankMod = 1.1;
    notes.push('Çevirme (2 yön) +10%');
  }

  const finalDefPower = defProf.effectiveDefense * (1 + terrainDefBonus) * stanceDefMod;
  let rawDamage =
    atkProf.effectiveAttack *
    hpFactor *
    moraleFactor *
    supplyFactor *
    terrainAtkMod *
    stanceAtkMod *
    flankMod *
    (100 / (100 + finalDefPower));

  // Kale garnizon hasar emilimi önizlemesi (§8.3)
  if (activeFort && defCity) {
    const fortNow = defCity.fortHp ?? computeCityFortMaxHp(state, defCity);
    const absorbed = Math.min(fortNow * 0.7, rawDamage * COMBAT_V4.fortDamageAbsorbShare);
    rawDamage = Math.max(1, rawDamage - absorbed);
  }

  const baseDamage = Math.max(1, Math.round(rawDamage));
  const expectedDamage = Math.max(1, Math.round(baseDamage * variance));

  // Moral Hasarı
  let moraleRatio = atkDef.unitClass === 'artillery' ? 0.65 : 0.45;
  if (atkDef.unitClass === 'artillery') {
    if (atkNation?.artilleryMoraleBonus) moraleRatio *= 1 + atkNation.artilleryMoraleBonus;
    if (hasAnyTech(state, attacker.nationId, ['art_advanced_ammunition', 'field_artillery_doc'])) moraleRatio *= 1.15;
    if (hasAnyTech(state, attacker.nationId, ['fr_grande_batterie'])) moraleRatio *= 1.15;
    if (atkGenSkills.includes('grand_battery')) moraleRatio *= 1.25;
  }
  let expectedMoraleDamage = Math.max(2, Math.round(baseDamage * moraleRatio));
  if (defGenSkills.includes('unbreakable')) {
    expectedMoraleDamage = Math.max(1, Math.round(expectedMoraleDamage * 0.55));
    notes.push(`🔥 ${defGen!.shortName} Kırılmaz İrade (-45% Moral Kaybı)`);
  }
  if (hasAnyTech(state, defender.nationId, ['cmd_modern_command'])) {
    expectedMoraleDamage = Math.max(1, Math.round(expectedMoraleDamage * 0.9));
  }
  if (defTile.ownerNationId === defender.nationId && hasAnyTech(state, defender.nationId, ['ru_homeland_defense_tech'])) {
    expectedMoraleDamage = Math.max(1, Math.round(expectedMoraleDamage * 0.85));
  }
  if (defTile.ownerNationId === defender.nationId && hasAnyTech(state, defender.nationId, ['ru_motherland_doctrine'])) {
    expectedMoraleDamage = Math.max(1, Math.round(expectedMoraleDamage * 0.85));
  }
  if (defCity) {
    if (defNation?.cityDefenseMoraleBonus) {
      expectedMoraleDamage = Math.round(expectedMoraleDamage * (1 - defNation.cityDefenseMoraleBonus));
    }
    if (defCity.specialization === 'fortress_city') {
      expectedMoraleDamage = Math.round(expectedMoraleDamage * 0.85);
    }
    if (state.nations[defender.nationId]?.homelandDefenseTurns > 0) {
      expectedMoraleDamage = Math.round(expectedMoraleDamage * 0.85);
      notes.push('Vatan Savunması -15% Moral Kaybı');
    }
  }

  expectedMoraleDamage = Math.max(2, Math.round(expectedMoraleDamage * variance)) + shellShock(state,attacker,defender);
  const shock = hitImpact(state, attacker, defender, expectedDamage);
  if (shock.cavalry) notes.push((shock.major ? 'Büyük darbe' : 'Normal darbe') + ' (tek vuruş eşiği: ' + shock.threshold + ' HP)');
  expectedMoraleDamage = moraleLoss(state,defender,expectedMoraleDamage + shock.damage);
  if (shock.damage) notes.push('🐎 Süvari Moral Şoku (+' + shock.damage + ')');
  // V4 §8.5 SİMETRİK KARŞI ATEŞ (Savunanın TÜM teknoloji, general, XP, moral, ikmal ve saldıranın arazi savunmasıyla!)
  const dist = hexDistance(attacker.coord, defender.coord);
  let counterReason = '';
  if (defDef.attack <= 0) counterReason = 'Silahsız birim';
  else if (defender.routedTurns > 0) counterReason = 'Bozgun hâlinde';
  else if (dist > defDef.range) counterReason = 'Menzil dışı (Topçu avantajı)';
  else if (defender.hp <= expectedDamage) counterReason = 'Saldırıda imha olur';

  const canCounter = counterReason === '';
  if (!canCounter && counterReason) notes.push(`Karşı ateş yok: ${counterReason}`);

  let expectedCounterDamage = 0;
  if (canCounter) {
    const survivingHpRatio = Math.max(0.1, (defender.hp - expectedDamage) / Math.max(1, defender.maxHp));
    const defHpFactor = COMBAT_V4.hpFloor + COMBAT_V4.hpScale * survivingHpRatio;
    const defMoraleFactor = getMoraleMultiplier(Math.max(0, defender.morale - expectedMoraleDamage));
    const defSupplyFactor = defender.supplyStatus === 'red' ? 0.8 : 1.0;
    const counterScale = shock.scale;
    notes.push('Karşı ateş %' + Math.round(100 * counterScale) + (shock.cavalry ? defender.stance === 'square' ? ' (Kare Düzeni)' : ' (Süvari hücumu)' : ''));

    let atkTerrainDef = 0;
    if (atkTile.terrain === 'forest') atkTerrainDef += 0.2;
    else if (atkTile.terrain === 'hill') atkTerrainDef += 0.25;
    const origin = atkTile.cityId && state.cities[atkTile.cityId];
    if (origin) {
      const fortified = origin.buildings.includes('star_fort') && (origin.fortHp ?? computeCityFortMaxHp(state, origin)) > 0;
      atkTerrainDef += cityDefensePercent(origin, fortified) / 100;
    }
    const atkEffectiveDef =
      atkProf.effectiveDefense * (1 + atkTerrainDef) * (attacker.stance === 'march' ? 0.7 : 1.0);

    let counterMod = 1.0;
    if (defGenSkills.includes('staff_precision')) counterMod *= 1.2;
    if (hasAnyTech(state, defender.nationId, ['inf_modern_tactics']) && (defDef.unitClass === 'infantry' || defDef.unitClass === 'skirmisher')) {
      counterMod *= 1.15;
    }
    if (hasAnyTech(state, defender.nationId, ['pr_blood_and_iron']) && defDef.unitClass === 'infantry' && defDef.tier >= 3) {
      counterMod *= 1.1;
    }

    expectedCounterDamage = Math.max(
      1,
      Math.round(
        defProf.effectiveAttack *
          defHpFactor *
          defMoraleFactor *
          defSupplyFactor *
          counterScale *
          counterMod *
          (100 / (100 + atkEffectiveDef))
      )
    );
  }

  const preview: CombatPreview = {
    expectedDamage,
    expectedCounterDamage,
    expectedMoraleDamage,
    flankingCount,
    canCounter,
    notes,
  };
  return { preview, shock };
}

/** Anti-farming XP ekleyici (aynı hedeften en fazla 30 XP!) + terfi tespiti */
function grantCombatXp(
  state: GameState,
  unit: Unit,
  targetId: string,
  baseXp: number
): { promotedLabel?: string; becameVeteran: boolean } {
  const beforeRank = getUnitRank(unit.xp);
  if (!unit.xpByTargetId) unit.xpByTargetId = {};
  const alreadyFromTarget = unit.xpByTargetId[targetId] ?? 0;
  const remainingCap = Math.max(0, COMBAT_V4.maxXpFromSameTarget - alreadyFromTarget);
  if (remainingCap <= 0) return { becameVeteran: false };

  const xpMult = hasAnyTech(state, unit.nationId, ['cmd_professional_officers']) ? 1.2 : 1.0;
  const gained = Math.min(remainingCap, Math.round(baseXp * xpMult));
  unit.xp += gained;
  unit.xpByTargetId[targetId] = alreadyFromTarget + gained;

  const afterRank = getUnitRank(unit.xp);
  if (afterRank.index > beforeRank.index) {
    unit.maxMorale += afterRank.moraleBonus - beforeRank.moraleBonus;
    unit.morale = Math.min(unit.maxMorale, unit.morale + 10);
    return {
      promotedLabel: afterRank.label,
      becameVeteran: beforeRank.index < 3 && afterRank.index >= 3,
    };
  }
  return { becameVeteran: false };
}

export interface ExtendedCombatResult extends CombatResult {
  fortDamage: number;
  attackerPromoted?: string;
  defenderPromoted?: string;
  attackerBecameVeteran?: boolean;
  defenderBecameVeteran?: boolean;
}

export function resolveCombat(
  state: GameState,
  attacker: Unit,
  defender: Unit,
  rng: () => number = Math.random
): ExtendedCombatResult {
  const {preview, shock} = calculateHit(state, attacker, defender, 0.92 + rng() * 0.16);
  const damageDealt = preview.expectedDamage;
  const moraleDamage = preview.expectedMoraleDamage;

  // §8.3 Yıldız Kale dayanıklılık hasarı
  let fortDamage = 0;
  const defTile = state.tiles[hexKey(defender.coord)];
  const defCity = defTile?.cityId ? state.cities[defTile.cityId] : null;
  if(defTile?.redoubt && defTile.redoubt.hp>0) {
    const hit=Math.ceil(damageDealt*(UNIT_TYPES[attacker.typeId].unitClass==='artillery'?1.75:0.45));
    defTile.redoubt.hp=Math.max(0,defTile.redoubt.hp-hit);
    // Oyuncu/AI yapımı kale veya kıyı bataryası tamamen yıkılınca haritadan silinir (aynı fiyattan yeniden kurulabilir)
    if (defTile.redoubt.hp <= 0 && !defTile.redoubt.name) {
      delete defTile.redoubt;
    }
  }
  if (defCity) {
    const maxF = computeCityFortMaxHp(state, defCity);
    if (defCity.fortMaxHp === undefined) defCity.fortMaxHp = maxF;
    if (defCity.fortHp === undefined) defCity.fortHp = maxF;
    if (defCity.fortHp > 0) {
      const atkDef = UNIT_TYPES[attacker.typeId];
      let fortMult = atkDef.unitClass === 'artillery' ? 1.65 : 0.7;
      if (hasAnyTech(state, attacker.nationId, ['art_siege_engineering'])) fortMult *= 1.2;
      if (hasAnyTech(state, attacker.nationId, ['ot_sublime_doctrine']) && atkDef.unitClass === 'artillery') fortMult *= 1.2;
      if ((attacker.activeBuffs?.grandBarrageTurns ?? 0) > 0) fortMult *= 1.3;
      fortDamage = Math.min(defCity.fortHp, Math.max(2, Math.round(damageDealt * 0.55 * fortMult)));
      defCity.fortHp = Math.max(0, defCity.fortHp - fortDamage);
    }
  }

  defender.hp = Math.max(0, defender.hp - damageDealt);
  defender.morale = Math.max(0, defender.morale - moraleDamage);
  attacker.hasAttacked = true;
  attacker.mpLeft = 0;

  // Tek saldırılık Süvari Hücumu buffını tüket
  if (attacker.activeBuffs?.cavalryChargeTurns) {
    attacker.activeBuffs.cavalryChargeTurns = 0;
  }

  // Check #6: Ücretsiz Vatan Savunması Milisleri üzerinden sınırsız XP farm engeli!
  const targetIsFreeMilitia = Boolean(defender.isHomelandMilitia);
  const attackerIsFreeMilitia = Boolean(attacker.isHomelandMilitia);
  const atkPromo =
    !targetIsFreeMilitia && !attackerIsFreeMilitia
      ? grantCombatXp(state, attacker, defender.id, 15)
      : { becameVeteran: false };
  if (attacker.generalId && !targetIsFreeMilitia) {
    awardGeneralXp(state, attacker.nationId, attacker.generalId, 16);
  }

  let counterDamage = 0;
  let defPromo: { promotedLabel?: string; becameVeteran: boolean } = { becameVeteran: false };
  const defDef = UNIT_TYPES[defender.typeId];
  const dist = hexDistance(attacker.coord, defender.coord);
  const canActuallyCounter =
    defender.hp > 0 && defender.routedTurns === 0 && defDef.attack > 0 && dist <= defDef.range;

  if (canActuallyCounter) {
    const baseCounter =
      preview.expectedCounterDamage > 0 ? preview.expectedCounterDamage : Math.max(1, Math.round(defDef.attack * 0.25));
    const cVar = 0.92 + rng() * 0.16;
    counterDamage = Math.max(1, Math.round(baseCounter * cVar));
    attacker.hp = Math.max(0, attacker.hp - counterDamage);
    attacker.morale = Math.max(0, attacker.morale - moraleLoss(state,attacker,Math.round(counterDamage * 0.35)+shellShock(state,defender,attacker)));
    defPromo =
      !attackerIsFreeMilitia && !targetIsFreeMilitia
        ? grantCombatXp(state, defender, attacker.id, 10)
        : { becameVeteran: false };
    if (defender.generalId && !attackerIsFreeMilitia) {
      awardGeneralXp(state, defender.nationId, defender.generalId, 12);
    }
  }

  const defenderDestroyed = defender.hp <= 0;
  const attackerDestroyed = attacker.hp <= 0;
  let defenderRouted = false;

  // §8.4 Ölüm & Zafer Moral Etkileri (Komşu kayıp -12, General kaybı -20, Galip +8)
  const applyDeathShock = (dead: Unit, killer: Unit): void => {
    const shock = dead.generalId ? COMBAT_V4.moraleLossGeneralDeath : COMBAT_V4.moraleLossAdjAllyDeath;
    for (const n of hexNeighbors(dead.coord)) {
      const ally = getUnitAt(state, n);
      if (ally && ally.nationId === dead.nationId && ally.id !== dead.id && ally.lastMoraleShockTurn !== state.turn) {
        ally.morale = Math.max(0, ally.morale - moraleLoss(state,ally,shock));
        ally.lastMoraleShockTurn = state.turn;
      }
    }
    if (killer.hp > 0) {
      killer.morale = Math.min(killer.maxMorale, killer.morale + COMBAT_V4.moraleGainKillEnemy);
    }
  };

  if (defenderDestroyed) applyDeathShock(defender, attacker);
  if (attackerDestroyed) applyDeathShock(attacker, defender);

  // §8.4 Koşullu Bozgun (Moral < 20 ve Kırılmaz İrade / Son Direniş yoksa!)
  const defSkills = defender.generalId ? getGeneralEffectiveSkills(state, defender.nationId, defender.generalId) : [];
  const routImmune = defender.stance === 'square' || defSkills.includes('unbreakable') || (defender.activeBuffs?.lastStandTurns ?? 0) > 0;
  if (!defenderDestroyed && defender.morale <= 0 && routImmune) {
    defender.morale = 10;
  }
  const shouldRout =
    !defenderDestroyed &&
    !routImmune &&
    (defender.morale <= 0 ||
      (shock.rout && (defender.morale < 35 || moraleDamage >= 22) && rng() < .35) ||
      (defender.morale < COMBAT_V4.lowMoraleRoutThreshold && rng() < (COMBAT_V4.lowMoraleRoutThreshold - defender.morale) * 0.04));

  if (shouldRout) {
    defender.routedTurns = 1;
    defenderRouted = true;
    const isNaval = defDef.unitClass === 'naval';
    const retreatCandidates = hexNeighbors(defender.coord).filter((c) => {
      const t = state.tiles[hexKey(c)];
      if (!t || getUnitAt(state, c)) return false;
      if (isNaval && t.terrain !== 'water') return false;
      if (!isNaval && t.terrain === 'water') return false;
      return hexDistance(c, attacker.coord) > hexDistance(defender.coord, attacker.coord);
    });
    if (retreatCandidates.length > 0) {
      defender.coord = retreatCandidates[0];
    }
  }

  if (defenderDestroyed) removeUnit(state, defender.id, attacker.nationId);
  if (attackerDestroyed) removeUnit(state, attacker.id, defender.nationId);

  const atkName = attacker.customName || UNIT_TYPES[attacker.typeId].name;
  const defName = defender.customName || UNIT_TYPES[defender.typeId].name;
  let summary = `${NATIONS[attacker.nationId].name} ${atkName} → ${NATIONS[defender.nationId].name} ${defName}: -${damageDealt} HP, -${moraleDamage} Moral`;
  if (fortDamage > 0) summary += ` (Kale -${fortDamage})`;
  if (shock.major && counterDamage > 0) summary += ' [Büyük darbe · Karşı ateş %' + Math.round(shock.scale*100) + ']';
  if (counterDamage > 0) summary += ` (Karşı ateş: -${counterDamage} HP)`;
  if (defenderDestroyed) summary += ' [İMHA!]';
  else if (defenderRouted) summary += ' [BOZGUN!]';
  if (atkPromo.promotedLabel) summary += ` [TERFİ: ${atkPromo.promotedLabel}!]`;

  return {
    attackerId: attacker.id,
    defenderId: defender.id,
    damageDealt,
    counterDamage,
    moraleDamage,
    fortDamage,
    defenderDestroyed,
    attackerDestroyed,
    defenderRouted,
    flankingCount: preview.flankingCount,
    attackerPromoted: atkPromo.promotedLabel,
    defenderPromoted: defPromo.promotedLabel,
    attackerBecameVeteran: atkPromo.becameVeteran,
    defenderBecameVeteran: defPromo.becameVeteran,
    summary,
  };
}

/** §7 Aktif General Yeteneğini Kullan */
export function executeGeneralActiveSkill(
  state: GameState,
  unit: Unit
): { ok: boolean; log?: string; effectText?: string } {
  if (!unit.generalId || unit.routedTurns > 0) return { ok: false };
  const gen = getGeneralDef(state, unit.generalId);
  if (!gen) return { ok: false };
  const rt = getGeneralRuntime(state, unit.nationId, gen.id);
  if (rt.activeSkillCooldown > 0) return { ok: false };

  const skill = getGeneralActiveSkill(gen.id);
  const cdRed =
    (rt.level >= 5 ? 1 : 0) + (hasAnyTech(state, unit.nationId, ['cmd_modern_command']) ? 1 : 0);
  rt.activeSkillCooldown = Math.max(2, skill.cooldown - cdRed);
  if (!unit.activeBuffs) unit.activeBuffs = {};

  if (skill.id === 'forced_march') {
    unit.mpLeft += 2;
    const army=armyOf(state,unit.id);
    if(army?.commanderUnitId===unit.id)for(const id of army.memberUnitIds){
      const member=state.units[id];
      if(!member || member.independentOrders || member.marchBonusUsedThisTurn || member.upgradingTo || member.routedTurns ||
        hexDistance(unit.coord,member.coord)>2)continue;
      const model=UNIT_TYPES[member.typeId];
      if(['infantry','skirmisher','cavalry'].includes(model.unitClass)||(model.unitClass==='artillery'&&model.tier===1)){
        member.mpLeft++;member.marchBonusUsedThisTurn=true;
      }
    }
  } else if (skill.id === 'last_stand') {
    unit.activeBuffs.lastStandTurns = 2;
    unit.morale = Math.min(unit.maxMorale, unit.morale + 12);
  } else if (skill.id === 'grand_barrage') {
    unit.activeBuffs.grandBarrageTurns = 1;
  } else if (skill.id === 'cavalry_charge') {
    unit.activeBuffs.cavalryChargeTurns = 1;
  } else if (skill.id === 'rally_banner') {
    unit.morale = Math.min(unit.maxMorale, unit.morale + 20);
    for (const n of hexNeighbors(unit.coord)) {
      const a = getUnitAt(state, n);
      if (a && a.nationId === unit.nationId) {
        a.morale = Math.min(a.maxMorale, a.morale + 20);
      }
    }
  } else if (skill.id === 'field_hospital') {
    unit.hp = Math.min(unit.maxHp, unit.hp + 15);
    for (const n of hexNeighbors(unit.coord)) {
      const a = getUnitAt(state, n);
      if (a && a.nationId === unit.nationId) {
        a.hp = Math.min(a.maxHp, a.hp + 15);
      }
    }
  }

  return {
    ok: true,
    effectText: `${skill.icon} ${skill.name}!`,
    log: `${skill.icon} ${gen.shortName} aktif yetenek kullandı: ${skill.name} (${skill.summary})`,
  };
}

/** §3.5 Seviye IV Topçu Özel Yeteneği — Ağır Bombardıman (Kale yıkımı + alan moral darbesi, 4t CD) */
export function executeHeavyArtilleryBarrage(
  state: GameState,
  unit: Unit,
  targetCoord: { q: number; r: number }
): { ok: boolean; log?: string; damage?: number } {
  const def = UNIT_TYPES[unit.typeId];
  if (!def || def.specialAbility !== 'heavy_bombardment') return { ok: false };
  if (unit.hasAttacked || unit.routedTurns > 0 || (unit.specialAbilityCooldown ?? 0) > 0) return { ok: false };
  const dist = hexDistance(unit.coord, targetCoord);
  if (dist < 1 || dist > def.range) return { ok: false };

  const targetUnit = getUnitAt(state, targetCoord);
  const tile = state.tiles[hexKey(targetCoord)];
  const city = tile?.cityId ? state.cities[tile.cityId] : null;
  const tabya=tile?.redoubt;
  const enemyFort=tabya && areAtWar(state,unit.nationId,tabya.nationId);
  if (!targetUnit && !enemyFort && (!city || !areAtWar(state, unit.nationId, city.nationId))) return { ok: false };
  if (targetUnit && !areAtWar(state, unit.nationId, targetUnit.nationId)) return { ok: false };

  const sublimeMult = hasAnyTech(state, unit.nationId, ['ot_sublime_doctrine']) ? 1.2 : 1.0;
  let totalDmg = 0;
  const siege = siegeBonus(state,unit);
  if(enemyFort && tabya){
    tabya.hp=Math.max(0,tabya.hp-35-siege);
    if (tabya.hp <= 0 && !tabya.name && tile) delete tile.redoubt;
  }
  if (city && (city.fortHp ?? 0) > 0) {
    const fDmg = Math.min(city.fortHp ?? 0, Math.round(35 * sublimeMult)+siege);
    city.fortHp = Math.max(0, (city.fortHp ?? 0) - fDmg);
    totalDmg += fDmg;
  }
  if (targetUnit) {
    const uDmg = Math.round(28 * sublimeMult);
    const shock = targetUnit.hp>1 ? shellShock(state,unit,targetUnit) : 0;
    targetUnit.hp = Math.max(1, targetUnit.hp - uDmg);
    targetUnit.morale = Math.max(0, targetUnit.morale - moraleLoss(state,targetUnit,shock + Math.round(28 * sublimeMult)));
    totalDmg += uDmg;
  }
  // Komşu düşmanlara şok dalgası (-12 Moral)
  for (const n of hexNeighbors(targetCoord)) {
    const adj = getUnitAt(state, n);
    if (adj && areAtWar(state, unit.nationId, adj.nationId)) {
      adj.morale = Math.max(0, adj.morale - moraleLoss(state,adj,12));
    }
  }

  unit.hasAttacked = true;
  unit.mpLeft = 0;
  unit.specialAbilityCooldown = 4;
  return {
    ok: true,
    damage: totalDmg,
    log: `💥 AĞIR BOMBARDIMAN! ${NATIONS[unit.nationId].name} ${def.name} hedef bölgeyi sarstı!`,
  };
}

/** Birliğin boş bir düşman şehrinin surlarına/savunmasına kuşatma saldırısı yapıp yapamayacağını kontrol eder */
export function canUnitAttackCity(state: GameState, attacker: Unit, city: import('../types.js').City): boolean {
  if (attacker.hasAttacked || attacker.routedTurns > 0 || attacker.upgradingTo) return false;
  if (attacker.nationId === city.nationId) return false;
  const def = UNIT_TYPES[attacker.typeId];
  if (!def || def.attack <= 0 || def.unitClass === 'depot') return false;
  // Ucuz eleme: hiçbir araştırma menzili 3'ün (veya birliğin kendi menzilinin) üstüne çıkarmaz
  const dist = hexDistance(attacker.coord, city.coord);
  if (dist < 1 || dist > Math.max(def.range, 3)) return false;
  if (!areAtWar(state, attacker.nationId, city.nationId)) return false;
  if (getUnitAt(state, city.coord)) return false; // Garnizon varsa normal birlik saldırısı yapılır
  const wallHp = city.fortHp ?? computeCityFortMaxHp(state, city);
  if (wallHp <= 0) return false;

  let range = def.range;
  if (def.unitClass === 'artillery' && hasAnyTech(state, attacker.nationId, ['art_rifled_guns', 'rifled_artillery', 'art_steel_guns', 'steel_rifled_guns'])) {
    range = Math.max(range, 3);
  }
  if (attacker.embarked) range = 1;
  return dist >= 1 && dist <= range;
}

/** Boş düşman şehrinin sur/savunma dayanıklılığına (fortHp) kuşatma/taarruz saldırısı uygular */
export function executeCitySiegeAttack(
  state: GameState,
  attacker: Unit,
  city: import('../types.js').City
): { fortDamage: number; attackerDamage: number; breached: boolean; log: string } {
  const def = UNIT_TYPES[attacker.typeId];
  const maxF = computeCityFortMaxHp(state, city);
  if (city.fortMaxHp === undefined) city.fortMaxHp = maxF;
  if (city.fortHp === undefined) city.fortHp = maxF;

  const dist = hexDistance(attacker.coord, city.coord);
  const hpFactor = 0.2 + 0.8 * (attacker.hp / Math.max(1, attacker.maxHp));
  const hungerMod = getHungerModifiers(state.nations[attacker.nationId]?.hunger ?? 0).attackFactor;

  let classMult = 0.95;
  if (def.unitClass === 'artillery') classMult = 1.75;
  else if (def.unitClass === 'naval') classMult = 0.9;
  else if (def.unitClass === 'cavalry') classMult = 0.45;
  if (attacker.embarked) classMult *= 0.45;

  if (def.unitClass === 'artillery' && hasAnyTech(state, attacker.nationId, ['art_siege_engineering', 'art_steel_guns', 'steel_rifled_guns'])) {
    classMult *= 1.2;
  }
  if ((attacker.activeBuffs?.grandBarrageTurns ?? 0) > 0) {
    classMult *= 1.3;
  }

  const rawWallDmg = def.attack * (1+nationalCombat(state,attacker,state.tiles[hexKey(city.coord)],true)) * hpFactor * hungerMod * classMult * 0.72 + siegeBonus(state, attacker);
  const fortDamage = Math.min(city.fortHp, Math.max(4, Math.round(rawWallDmg)));
  const prevHp = city.fortHp;
  city.fortHp = Math.max(0, city.fortHp - fortDamage);

  // Yakın mesafe taarruzunda şehir surlarından hafif garnizon ateşi (Topçu ve gemiler uzaktan hasar almaz!)
  let attackerDamage = 0;
  if (dist === 1 && def.unitClass !== 'artillery' && def.unitClass !== 'naval') {
    const baseRet = def.unitClass === 'cavalry' ? 8 : 5;
    attackerDamage = Math.max(2, Math.round(baseRet + prevHp * 0.12));
    attacker.hp = Math.max(1, attacker.hp - attackerDamage);
  }

  attacker.hasAttacked = true;
  attacker.mpLeft = 0;
  attacker.xp = Math.min(300, attacker.xp + 6);

  const breached = city.fortHp <= 0;
  const log = breached
    ? `💥 ${NATIONS[attacker.nationId].name} ${def.name}, ${city.name} surlarını yıktı (-${fortDamage} Sur HP)! Şehir artık işgal edilebilir!`
    : `🧱 ${NATIONS[attacker.nationId].name} ${def.name}, ${city.name} savunmasını vurdu (-${fortDamage} Sur HP → ${city.fortHp}/${city.fortMaxHp}${attackerDamage > 0 ? `, -${attackerDamage} can` : ''}).`;

  return { fortDamage, attackerDamage, breached, log };
}
