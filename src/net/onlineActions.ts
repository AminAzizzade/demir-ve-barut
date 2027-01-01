import type { GameEngine } from '../core/engine.js';

/**
 * Online oyunda sunucuya gönderilen ve sunucunun kabul ettiği komutların tek listesi.
 * Hem istemci hem `server/rooms.mjs` bunu kullanır. Motorda olmayan bir ad derlemeyi durdurur.
 */
export const ONLINE_ACTIONS = [
  // Birlik ve muharebe
  'moveUnit', 'attackUnit', 'attackCity', 'setStance', 'embarkUnit', 'renameUnit',
  'useGeneralSkill', 'useArtilleryBarrage', 'buildRedoubt', 'buildCoastalBattery', 'upgradeRedoubt',
  'setAutoMarch', 'cancelAutoMarch', 'assignGeneral', 'unassignGeneral',
  'recruitUnit', 'moveUnitToReserve', 'recallReserveUnit', 'disbandUnit', 'startUnitUpgrade', 'setAutoReinforceMode',
  // Ordular
  'createArmy', 'renameArmy', 'disbandArmy', 'assignToArmy', 'removeFromArmy', 'setArmyCommander',
  'setArmyOption', 'toggleIndependentOrders', 'march', 'marchFollowers',
  // Ekonomi ve şehirler
  'startConstruction', 'demolishBuilding', 'setCityTax', 'setAllCitiesTax', 'upgradeCity', 'setCitySpecialization',
  'repairFort', 'upgradeShipyard', 'queueNavalUnit', 'buildArtilleryFacility', 'upgradeArtilleryFacility',
  'repairArtilleryFacility', 'queueArtillery', 'buyFood', 'sellFood', 'sendFoodAid', 'signFoodPact',
  'toggleAutoDevelopCities',
  // Araştırma ve projeler
  'researchTech', 'startGreatProject', 'selectDoctrine', 'triggerHomelandDefense',
  // Diplomasi
  'declareWar', 'toggleTradePact', 'signNonAggression', 'toggleMilitaryAccess', 'toggleAlliance', 'toggleGuarantee',
  'sendEnvoy', 'sendSubsidy', 'toggleEmbargo', 'initiateCrisis', 'respondCrisis', 'sendUltimatum', 'callAlly',
  'conveneCoalitionConference', 'signPeace', 'respondToOffer', 'dismissPeaceOffer', 'resolveEvent',
  // Tur
  'endTurn',
] as const satisfies readonly (keyof GameEngine)[];

/**
 * Sunucuya giden bir komutun sonucu hemen belli olmaz. Komut az önce gönderildiyse (veya reddedilip oyuncuya
 * bildirildiyse) arayüz dönen `false` değerini "koşullar sağlanmadı" diye yorumlamamalıdır.
 */
export const onlineCall = { handled: false };

export function markOnlineCallHandled(): void {
  onlineCall.handled = true;
  queueMicrotask(() => { onlineCall.handled = false; });
}
