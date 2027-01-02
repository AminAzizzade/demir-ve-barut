export interface HexCoord {
  q: number;
  r: number;
}

export type TerrainType = 'plains' | 'forest' | 'hill' | 'mountain' | 'water';

export type Stance = 'line' | 'square' | 'march';

export type SupplyStatus = 'green' | 'yellow' | 'red';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export type TaxLevel = 'low' | 'balanced' | 'war' | 'emergency';

export type AutoReinforceMode = 'all' | 'priority' | 'off';

export type Difficulty = 'easy' | 'normal' | 'hard' | 'imperial';

export type UnitClass = 'infantry' | 'skirmisher' | 'cavalry' | 'artillery' | 'depot' | 'naval';

export type EraNumber = 1 | 2 | 3 | 4;

export type TechBranch =
  | 'skirmisher'
  | 'infantry'
  | 'cavalry'
  | 'artillery'
  | 'naval'
  | 'command'
  | 'industry'
  | 'economy'
  | 'logistics'
  | 'science'
  | 'agriculture'
  | 'national';

export type ProductionFacilityKind =
  | 'city'
  | 'barracks'
  | 'cavalry_academy'
  | 'artillery_foundry'
  | 'shipyard'
  | 'logistics_center';

export type CitySpecializationId =
  | 'trade_hub'
  | 'industry_hub'
  | 'military_hub'
  | 'science_hub'
  | 'fortress_city'
  | 'naval_base'
  | 'agriculture_hub';

export interface TechDef {
  id: string;
  name: string;
  era: EraNumber;
  branch: TechBranch;
  scienceCost: number;
  goldCost?: number;
  /** Eski kayıt/kısa senaryo uyumu için referans süre */
  researchTurns: number;
  nationId?: string;
  requires?: string[];
  unlocksUnitIds?: string[];
  description: string;
}

export interface ActiveResearch {
  techId: string;
  /** V4 birikimli araştırma ilerlemesi */
  progress?: number;
  targetCost?: number;
  turnsRemaining: number;
  totalTurns: number;
}

export type BuildingId =
  | 'market'
  | 'barracks'
  | 'cavalry_academy'
  | 'foundry'
  | 'academy'
  | 'star_fort'
  | 'rail_station'
  | 'hospital'
  | 'factory'
  | 'university'
  | 'bank'
  | 'logistics_center'
  | 'war_academy'
  | 'farm'
  | 'advanced_farm'
  | 'granary'
  | 'central_warehouse'
  | 'irrigation'
  | 'food_processing';

export interface BuildingDef {
  /** Gold required to reach levels 2 through 7. */
  upgradeGoldCosts?: readonly [number, number, number, number, number, number];
  id: BuildingId;
  name: string;
  shortIcon: string;
  goldCost: number;
  industryCost: number;
  buildTurns: number;
  upkeep: number;
  goldBonus: number;
  manpowerBonus: number;
  industryBonus: number;
  scienceBonus: number;
  satisfactionDelta: number;
  defenseBonus: number;
  supplyRangeBonus: number;
  foodBonus?: number;
  foodStorageBonus?: number;
  foodMultiplier?: number;
  isAgricultural?: boolean;
  replacesBuildingId?: BuildingId;
  requiredTechId?: string;
  description: string;
}

export type GreatProjectId =
  | 'imperial_railways'
  | 'grand_war_academy'
  | 'imperial_shipyard'
  | 'national_industry_program'
  | 'grand_modernization'
  | 'capital_beautification'
  | 'national_agriculture_reform'
  | 'grand_university';

export interface ActiveGreatProject {
  projectId: GreatProjectId;
  turnsRemaining: number;
  totalTurns: number;
}

export interface ReserveUnit {
  id: string;
  typeId: string;
  nationId: string;
  customName?: string;
  hpRatio: number;
  xp: number;
  generalId?: string | null;
  storedTurn: number;
  recallingTurns: number;
  recallCityId?: string | null;
}

export interface FoodTradePact {
  id: string;
  partnerId: string;
  direction: 'import' | 'export';
  amountPerTurn: number;
  goldPerTurn: number;
  turnsRemaining: number;
}

export type AmbitionType =
  | 'territorial_expansion'
  | 'recover_core'
  | 'regional_dominance'
  | 'national_unification'
  | 'naval_dominance'
  | 'independence'
  | 'contain_rival'
  | 'economic_influence';

export interface NationalAmbition {
  id: string;
  nationId: string;
  targetNationId: string | null;
  targetCityIds: string[];
  targetRegionId: string | null;
  type: AmbitionType;
  tier: 'primary' | 'secondary' | 'imperial';
  title: string;
  description?: string;
  priority: number;
  progress: number;
  urgency: number;
  createdTurn: number;
  completed: boolean;
}

export type CrisisKind =
  | 'city_claim'
  | 'core_claim'
  | 'sphere_withdrawal'
  | 'stop_aggression'
  | 'release_vassal'
  | 'trade_embargo';

export type CrisisResponseChoice =
  | 'accept'
  | 'reject'
  | 'offer_gold'
  | 'counter_region'
  | 'call_ally_support';

export interface DiplomaticCrisis {
  id: string;
  initiatorId: string;
  targetId: string;
  kind: CrisisKind;
  targetCityId?: string;
  targetRegionId?: string;
  thirdPartyId?: string;
  title: string;
  description: string;
  stage?: 'claim' | 'pressure' | 'ultimatum';
  turnsRemaining: number;
  escalation: number;
  backingAllyIds: string[];
  createdTurn: number;
}

export interface ConstructionProject {
  targetLevel?: number;
  buildingId: BuildingId;
  turnsRemaining: number;
}

export interface ProductionOrder {
  unitTypeId: string;
  turnsRemaining: number;
  totalTurns: number;
}

export interface ArtilleryFacility {
  homeCityId?: string;
  id: string;
  name: string;
  nationId: string;
  coord: HexCoord;
  level: 1 | 2 | 3 | 4;
  hp: number;
  maxHp: number;
  /** Tesis kurulum veya seviye yükseltme inşaatı */
  construction?: { targetLevel: 1 | 2 | 3 | 4; turnsRemaining: number } | null;
  queue: ProductionOrder[];
  /** Çevre kareler doluysa tamamlanan topçu burada güvenle bekler */
  readyUnitTypeId?: string | null;
}

export interface UnitTypeDef {
  id: string;
  name: string;
  shortLabel: string;
  unitClass: UnitClass;
  tier: 1 | 2 | 3 | 4;
  isHeavy?: boolean;
  maxHp: number;
  attack: number;
  defense: number;
  range: number;
  maxMp: number;
  maxMorale: number;
  goldCost: number;
  manpowerCost: number;
  industryCost: number;
  upkeep: number;
  buildTurns?: number;
  canSquare: boolean;
  requiredTechId?: string;
  productionFacility: ProductionFacilityKind;
  minFacilityLevel?: 1 | 2 | 3 | 4;
  upgradesTo?: string;
  nationId?: string;
  specialAbility?: 'heavy_bombardment';
  /** V5 Erzak bakımı, elit kapasite işareti ve Vatan Savunması halk milisi */
  foodUpkeep?: number;
  isElite?: boolean;
  isHomelandMilitia?: boolean;
}

export type Religion = 'catholic' | 'protestant' | 'orthodox' | 'islam';

export type DoctrineId =
  | 'balance_of_power'
  | 'imperial_hegemon'
  | 'opportunist_staff'
  | 'metternich_status_quo'
  | 'straits_balance'
  | 'patient_attrition'
  | 'survival_client';

export type AIPosture = 'opportunistic' | 'recovery' | 'peace_seeking' | 'coalition_alert';

export type SphereId =
  | 'balkans_straits'
  | 'germany_rhine'
  | 'italy_med'
  | 'iberia_atlantic'
  | 'baltic_east'
  | 'continental_balance';

export type StrategicMode = 'offense' | 'defense' | 'economy';

export interface TreasuryBudget {
  totalGold: number;
  reserveFloor: number;
  spendableGold: number;
  militaryGold: number;
  economyGold: number;
  researchGold: number;
  militaryShare: number;
  economyShare: number;
  researchShare: number;
}

export interface StrategicDirective {
  turn: number;
  mode: StrategicMode;
  reason: string;
  budget: TreasuryBudget;
  primaryTargetEnemyId: string | null;
  primaryTargetCityId: string | null;
  bestWinChance: number;
  threatenedCityCount: number;
  armyIntegrity: number;
  /** Hazine fazlası var mı? (1500+ altın ve pozitif akış -> agresif yatırım, proje, donanma, batarya) */
  surplusTreasury?: boolean;
}

export interface NationGrandStrategy {
  primaryThreatId: string | null;
  secondaryThreatId: string | null;
  needsAlly: boolean;
  /** Kısa stratejik özet (Elçilik ekranında istihbarat olarak görünür) */
  agendaSummary: string;
}

export type AIPlanType =
  | 'contain_hegemon'
  | 'seek_alliance'
  | 'recover_economy'
  | 'restore_core'
  | 'seek_peace'
  | 'prepare_war'
  | 'expand_influence';

export interface AIPlan {
  type: AIPlanType;
  targetId: string;
  createdTurn: number;
  minimumDuration: number;
  expirationTurn: number;
  priority: number;
  confidence: number;
  /** Plan süresince savaş kararının son değerlendirildiği tur (her tur bağımsız zar atmayı önler) */
  lastWarRollTurn?: number;
}

export interface GuaranteePact {
  guarantorId: string;
  targetId: string;
  createdTurn: number;
}

export interface HegemonTracker {
  candidateId: string | null;
  streak: number;
  confirmedHegemonId: string | null;
}

export interface NationDoctrine {
  id: DoctrineId;
  name: string;
  summary: string;
  aggressiveness: number; // 0..1
  peaceReluctance: number; // 0..1 (yüksek = barışa zor ikna olur)
  threatSensitivity: number; // 0..1 (komşu/hegemon büyümesine duyarlılık)
  allyLoyalty: number; // 0..1
  historicRivals: string[];
  /** Ezeli düşmanlar — kalıcı ittifak kurulamaz, barışta bile ilişkiler soğuk kalır */
  permanentRivals?: string[];
  /** Doğal müttefikler — diplomaside güçlü yakınlaşma ve ittifak eğilimi */
  naturalAllies?: string[];
  /** Hayati nüfuz alanları — aynı alanda yarışan büyük güçler doğal olarak çatışır */
  spheres: SphereId[];
}

export interface DiplomaticFactor {
  label: string;
  value: number;
}

export interface NationDef {
  id: string;
  name: string;
  color: string;
  accentColor: string;
  textColor: string;
  skillName: string;
  skillSummary: string;
  religion: Religion;
  doctrine: NationDoctrine;
  armyFoodConsumptionDiscount?: number;
  infantryAttackBonus?: number;
  infantryDefenseBonus?: number;
  cavalryAttackBonus?: number;
  artilleryMoraleBonus?: number;
  cityDefenseMoraleBonus?: number;
  navalAttackBonus?: number;
  navalDefenseBonus?: number;
  navalCostDiscount?: number;
  navalUpkeepDiscount?: number;
  navalTechDiscount?: number;
  artilleryCommandTechDiscount?: number;
}

export interface NationEconomySummary {
  goldIncome: number;
  upkeep: number;
  netGold: number;
  manpowerIncome: number;
  industryIncome: number;
  scienceIncome: number;
  /** V5 Erzak ve açlık özeti */
  foodProduction?: number;
  foodConsumption?: number;
  netFood?: number;
  foodStorage?: number;
  foodRunwayTurns?: number | null;
  foodImport?: number;
  foodExport?: number;
  hunger?: number;
  hungerStage?: string;
  foodBreakdown?: Record<string, number>;
}

export interface GeneralRuntimeState {
  xp: number;
  level: 1 | 2 | 3 | 4 | 5;
  /** Yeniden atama bekleme süresi (en son söküldüğü tur; +2 tur bekleme) */
  unassignedTurn?: number;
  availableTurn?: number;
  fallen?: boolean;
  fallenTurn?: number;
  fallenByNationId?: string;
  /** Son atandığı tur (aynı turda 2. atama engeli) */
  lastAssignedTurn?: number;
  /** Aktif yetenek kalan bekleme turu */
  activeSkillCooldown: number;
  /** Seviye 3'te kazanılan ekstra pasif yetenek */
  bonusSkillId?: string;
}

export interface ResearchMilestoneState {
  infantryWins: number;
  artilleryFortAssists: number;
  navalWins: number;
  veteransCreated: number;
  capitalDefended: number;
  industryHubCreated: number;
  claimedIds: string[];
  /** Dal bazında biriken hızlandırma (%0..%30) */
  branchBoostPct: Record<string, number>;
}

export interface NationRuntime {
  /** Yalnızca online istemcide: başka bir oyuncunun ülkesi, gizli alanları boş gelir */
  masked?: boolean;
  goldenAgeTurns?: number;
  id: string;
  gold: number;
  manpower: number;
  industry: number;
  science: number;
  isAI: boolean;
  era: EraNumber;
  unlockedTechs: string[];
  activeResearch: ActiveResearch | null;
  /** V4 Araştırma hafızası (değiştirilince ilerleme korunur; peşin altın tek kez ödenir) */
  techProgress?: Record<string, number>;
  paidTechIds?: string[];
  researchMilestones?: ResearchMilestoneState;
  lastResearchEventTurn?: number;
  /** V4 Ekonomi: İflas sayacı, otomatik ücretli takviye ve otomatik şehir geliştirme */
  bankruptcyTurns?: number;
  autoReinforceMode?: AutoReinforceMode;
  autoDevelopCities?: boolean;
  /** V5 Beşinci kaynak Erzak, Açlık (0..100), Yedek Ordu, Projeler, Doktrin ve Millî Hedefler */
  food?: number;
  hunger?: number;
  criticalHungerTurns?: number;
  reserves?: ReserveUnit[];
  foodPacts?: FoodTradePact[];
  foodBoughtThisTurn?: number;
  foodSoldThisTurn?: number;
  embargoedNations?: string[];
  completedProjects?: GreatProjectId[];
  activeProject?: ActiveGreatProject | null;
  selectedDoctrineId?: string | null;
  ambitions?: NationalAmbition[];
  lastAmbitionEvalTurn?: number;
  lastMajorActionTurn?: number;
  homelandDefenseWarKey?: string | null;
  warStartPower?: Record<string, number>;
  capitalFallenTurns?: number;
  v5Stats?: {
    demobilizedCount: number;
    reserveUsedCount: number;
    reserveRecalledCount?: number;
    homelandTriggeredCount: number;
    militiaSpawnedCount: number;
    foodCrisesCount: number;
    foodRecoveredCount: number;
    foodBought?: number;
    foodSold?: number;
    projectsCompleted?: number;
    ambitionsCompleted: number;
    crisesStarted: number;
    crisesResolvedPeacefully?: number;
    crisesEscalatedToWar?: number;
  };
  /** V4 Generallerin XP, rütbe ve aktif yetenek durumları */
  generalStates?: Record<string, GeneralRuntimeState>;
  /** Faz 4: Savaş psikolojisi ve diplomasi */
  activeResearches?: ActiveResearch[];
  warSupport: number; // 0..100
  revanchismPotential: number; // 0..100
  revanchismTurns: number; // Aktif rövanşizm süresi
  homelandDefenseTurns: number; // Aktif Vatan Savunması süresi
  homelandDefenseUsed: boolean;
  reparationsPayingTurns: number;
  reparationsTargetId: string | null;
  hiredGenerals?: string[];
  /** Realpolitik: Avrupa genelinde diplomatik itibar (0..100), himaye hamîsi, AI duruşu, Üst Akıl ve Çok Turlu Plan */
  reputation?: number;
  overlordId?: string | null;
  /** Vasallığın kurulduğu tur (ilk 10 tur vasallık bozulamaz) */
  vassalizedTurn?: number;
  /** Üst üste haraç ödenemeyen tur sayısı (2 turda vasallık bozulur, hamî üzerine yürüyebilir) */
  vassalMissedTributeTurns?: number;
  /** Haraç/savaş ihlaliyle kopulan eski hamî kimliği (hamîye güçlü savaş iştahı verir) */
  vassalBreachAgainst?: string | null;
  aiPosture?: AIPosture;
  grandStrategy?: NationGrandStrategy;
  /** Hiyerarşik Üst Akıl direktifi (Mod: Saldırı/Savunma/Ekonomi + Bütçe Dağıtımı) */
  strategicDirective?: StrategicDirective;
  currentPlan?: AIPlan | null;
  /** Tur başı zafer savaş desteği kazanımı tavanı için sayaç */
  warSupportGainThisTurn?: number;
  /** Son dönemde fethedilen/ilhak edilen şehir ivmesi (Kıtasal Hegemonya Endeksi %10 bileşeni) */
  recentExpansionScore?: number;
  lastSummary: NationEconomySummary;
}

export type CasusBelliId =
  | 'defensive_ally'
  | 'guarantee_defense'
  | 'vassal_obligation'
  | 'core_recovery'
  | 'coalition'
  | 'independence'
  | 'treaty_breach'
  | 'trade_dispute'
  | 'sphere_clash'
  | 'unprovoked'
  | 'ally_betrayal';

export type WarJoinKind = 'primary' | 'ally' | 'coalition' | 'vassal' | 'guarantee' | 'ultimatum';

export interface CoalitionState {
  id: string;
  targetId: string;
  leaderId: string;
  memberIds: string[];
  formedTurn: number;
  /** Üyelerin koalisyon savaşına katkısı (Ortak Barış Konferansı için) */
  warContribution?: Record<string, number>;
}

export interface DiplomaticRelation {
  nationA: string;
  nationB: string;
  score: number; // -100..+100 (Dostluk / İlişki)
  /** 4 eksenli hafıza: ikili güven (0..100), A'nın B'ye ve B'nin A'ya yarattığı tehdit (0..100) */
  trust?: number;
  threatAB?: number;
  threatBA?: number;
  /** Barış ağırlığına göre ölçeklenen savaş yarası (0..55) */
  warScar?: number;
  /** Tur başı en fazla 1 diplomatik adım + elçi/sübvansiyon bekleme süreleri */
  lastActionTurn?: number;
  lastEnvoyTurn?: number;
  lastSubsidyTurn?: number;
  envoyUses?: number;
  /** Antlaşma/ticaret ihlali hafızası (hangi tura kadar CB geçerli) */
  breachByAUntil?: number;
  breachByBUntil?: number;
  tradeDisputeByAUntil?: number;
  tradeDisputeByBUntil?: number;
  atWar: boolean;
  /** Savaşı kim başlattı (Savunma vs. Saldırı savaşı ayrımı — müttefik katılımında asıl saldırgan korunur!) */
  warInitiatorId?: string | null;
  casusBelli?: CasusBelliId | null;
  readyAtDeclaration?: boolean;
  warJoinKind?: WarJoinKind | null;
  /** Son şehir fethinin yapıldığı tur */
  lastCityCaptureTurn?: number;
  truceTurns: number;
  tradePact: boolean;
  nonAggressionTurns: number;
  militaryAccess?: boolean;
  /** Süreli askerî geçiş hakkı (0/undefined = süresiz veya kapalı) */
  militaryAccessTurns?: number;
  allied: boolean;
  warTurns: number;
  /** nationA lehine pozitif, nationB lehine negatif (-100..+100) */
  warScore: number;
}

export interface PeaceDemand {
  id: string;
  tier: 1 | 2 | 3 | 4;
  label: string;
  cost: number;
  kind: 'loot' | 'reparations' | 'annex_city' | 'regime_pressure' | 'vassalize' | 'liberate_vassal';
  cityId?: string;
  vassalId?: string;
}

/** Online oyunda sırasını bekleyen bir insan oyuncunun yanıtlayacağı kararlar */
export interface PlayerInbox {
  pendingOffer?: PendingDiplomaticOffer | null;
  pendingCrisis?: DiplomaticCrisis | null;
  activeEvent?: ActiveGameEvent | null;
}

export interface PendingDiplomaticOffer {
  id: string;
  fromNationId: string;
  kind: 'peace' | 'trade' | 'alliance' | 'non_aggression' | 'military_access' | 'ultimatum' | 'call_to_arms';
  title: string;
  message: string;
  peaceWinnerId?: string;
  demandIds?: string[];
  ultimatumGold?: number;
  targetEnemyId?: string;
  isDefensiveCall?: boolean;
  isGuaranteeCall?: boolean;
  militaryAccessFee?: number;
  militaryAccessTurns?: number;
  /** Online oyunda başka bir oyuncunun gönderdiği teklif */
  fromHuman?: boolean;
  ultimatumDemand?: 'tribute' | 'vassalize';
}

export interface GameEventChoice {
  id: string;
  label: string;
  effectText: string;
}

export interface ActiveGameEvent {
  id: string;
  title: string;
  category: 'diplomacy' | 'economy' | 'military' | 'research';
  description: string;
  choices: GameEventChoice[];
}

export interface HexTile {
  provinceCityId?: string;
  redoubt?: { hp:number; maxHp:number; level:1|2|3|4; nationId:string; name?:string; kind?:'fort'|'coastal_battery' };
  coord: HexCoord;
  terrain: TerrainType;
  /** Altıgen kenarlarından akan nehirler (HEX_DIRECTIONS indeksleri 0..5) */
  riverEdges: number[];
  /** Dar boğaz nehir kenarından karşı denize doğrudan gemi geçiş bağlantıları (hexKey listesi) */
  navalStraitLinks?: string[];
  ownerNationId: string | null;
  cityId: string | null;
  hasRailroad: boolean;
}

export interface City {
  id: string;
  name: string;
  coord: HexCoord;
  nationId: string;
  coreNationId: string;
  /** Barış antlaşmasıyla tescillenmiş yasal sahip (savaş içi işgalde değişmez; ikinci savaşta eski ilhakların iadesini önler). */
  legalOwnerId?: string;
  level: number;
  isPort: boolean;
  isCapital: boolean;
  occupationTurns: number;
  /** Şehir son el değiştirdiği tur (kısa süreli geri al-ver savaş desteği sömürüsünü engeller) */
  lastCaptureTurn?: number;
  /** Faz 2: Şehir yönetimi */
  satisfaction: number; // 0..100
  taxLevel: TaxLevel;
  buildings: BuildingId[];
  buildingLevels?: Partial<Record<BuildingId, number>>;
  construction: ConstructionProject | null;
  maxSlots: number;
  /** V4 Şehir uzmanlığı (Sv.3+, bina slotu tüketmez) */
  specialization?: CitySpecializationId | null;
  /** V4 Yıldız Kale dayanıklılık havuzu */
  fortHp?: number;
  fortMaxHp?: number;
  /** V4 Kıyı / Liman Tersanesi (0..4) ve gemi üretim kuyruğu */
  shipyardLevel?: 0 | 1 | 2 | 3 | 4;
  shipyardConstruction?: { targetLevel: 1 | 2 | 3 | 4; turnsRemaining: number } | null;
  navalQueue?: ProductionOrder[];
  readyNavalUnitTypeId?: string | null;
  /** V5 Şehir nüfusu, taşıma kapasitesi ve çok turlu şehir seviye yükseltmesi */
  population?: number;
  maxPopulation?: number;
  levelUpgrade?: { targetLevel: number; turnsRemaining: number; totalTurns: number } | null;
}

export interface ArmyFront {
  id:string;
  nationId:string;
  enemyId:string;
  targetCityId:string;
  armyIds:string[];
  bestDistance:number;
  lastProgressTurn:number;
}
export interface CommandedArmy {
  frontId?:string|null;
  id:string; name:string; nationId:string; domain:'land'|'naval';
  commanderUnitId:string|null; memberUnitIds:string[];
  formation:'balanced'|'offensive'|'defensive'|'siege'|'march';
  movementMode:'together'|'balanced'|'independent';
  controlMode:'follow'|'manual'|'hold'|'auto_battle';
  targetCityId:string|null; targetCoord:HexCoord|null;
  createdTurn:number; lastProgressTurn:number;
}
export interface Unit {
  independentOrders?:boolean;
  manualOverrideTurn?:number;
  autoMarchTarget?: HexCoord | null;
  /** Kara birliği küçük bir ücretle nakliye gemisine binip denize açıldı mı? */
  embarked?: boolean;
  landingTargetId?: string;
  returningToCoast?: boolean;
  id: string;
  typeId: string;
  nationId: string;
  coord: HexCoord;
  hp: number;
  maxHp: number;
  morale: number;
  maxMorale: number;
  mpLeft: number;
  maxMp: number;
  hasAttacked: boolean;
  stance: Stance;
  supplyStock: number;
  supplyStatus: SupplyStatus;
  supplyPath: HexCoord[];
  routedTurns: number;
  xp: number;
  generalId?: string | null;
  /** V4 Birlik özelleştirme, 1 turluk modernizasyon, geçici yetenek buffları ve anti-exploit sayaçları */
  customName?: string;
  upgradingTo?: { targetTypeId: string; turnsRemaining: number } | null;
  marchBonusUsedThisTurn?: boolean;
  researchMp?: number;
  activeBuffs?: {
    lastStandTurns?: number;
    grandBarrageTurns?: number;
    cavalryChargeTurns?: number;
    doctrineBoostTurns?: number;
  };
  specialAbilityCooldown?: number;
  xpByTargetId?: Record<string, number>;
  lastMoraleShockTurn?: number;
  /** V5 Halk milisi ve hareket/gemi modernizasyon takibi */
  isHomelandMilitia?: boolean;
  expiresOnTurn?: number;
  homeCityId?: string;
  homeMp?:boolean;
  /** Canlı modda temastan ayrıldığı tur. O tur bir daha yürüyemez */
  leftContactTurn?: number;
  mpSpentThisTurn?: number;
  modernizingShipyardCityId?: string;
}

export interface CombatPreview {
  expectedDamage: number;
  expectedCounterDamage: number;
  expectedMoraleDamage: number;
  flankingCount: number;
  canCounter: boolean;
  notes: string[];
}

export interface CombatResult {
  attackerId: string;
  defenderId: string;
  damageDealt: number;
  counterDamage: number;
  moraleDamage: number;
  defenderDestroyed: boolean;
  attackerDestroyed: boolean;
  defenderRouted: boolean;
  flankingCount: number;
  summary: string;
}

export interface GameState {
  customGenerals?: Record<string, import('../data/generals.js').GeneralDef>;
  fronts?:Record<string,ArmyFront>;
  armies?:Record<string,CommandedArmy>;
  decisionLog?:Record<string,unknown>[];
  turn: number;
  year: number;
  season: Season;
  difficulty: Difficulty;
  activeNationId: string;
  playerNationId: string;
  turnOrder: string[];
  winnerNationId: string | null;
  cols: number;
  rows: number;
  /** V4 Senaryo temposu ('short' = 30t Ren Sınırı, 'grand' = 256t Büyük Avrupa) */
  scenarioScale?: 'short' | 'grand';
  /** V5 Oyun modu ('grand_europe' | 'short_campaign' | 'quick_battle') */
  scenarioMode?: 'grand_europe' | 'short_campaign' | 'quick_battle';
  maxTurns?: number;
  tiles: Record<string, HexTile>;
  cities: Record<string, City>;
  facilities?: Record<string, ArtilleryFacility>;
  units: Record<string, Unit>;
  nations: Record<string, NationRuntime>;
  relations: Record<string, DiplomaticRelation>;
  coalition?: CoalitionState | null;
  guarantees?: GuaranteePact[];
  hegemonTracker?: HegemonTracker;
  /** V5 Çok turlu diplomatik krizler */
  activeCrises?: DiplomaticCrisis[];
  pendingCrisis?: DiplomaticCrisis | null;
  activeEvent: ActiveGameEvent | null;
  pendingOffer?: PendingDiplomaticOffer | null;
  triggeredEventIds: string[];
  /** Yalnızca online oyunda: insanların yönettiği ülkeler. Tek kişilik oyunda tanımsızdır. */
  humanNationIds?: string[];
  /** Yalnızca canlı online maçta: temas kuralı geçerlidir (`contact.ts`) */
  liveMode?: boolean;
  /** Yalnızca online oyunda: sırası gelmemiş insanların bekleyen kararları */
  inboxes?: Record<string, PlayerInbox>;
  /** Yalnızca online oyunda: oyuncuların birbirine gönderdiği ve sırada bekleyen teklifler (alıcıya göre) */
  offerQueue?: Record<string, PendingDiplomaticOffer[]>;
  /** V14 Bilim Yarışı: Her teknolojiyi ve çağı Avrupa'da ilk keşfeden devlet */
  firstTechDiscoverers?: Record<string, string>;
  firstEraDiscoverers?: Partial<Record<EraNumber, string>>;
  logs: string[];
  /** `logs` ile aynı sırada: kaydın yazıldığı tur */
  logTurns?: number[];
  /** Yalnızca online oyunda, `logs` ile aynı sırada: kaydı görebilen ülkeler. null: herkes */
  logOwners?: (string[] | null)[];
  /** Yalnızca online istemcide: sunucunun gizli alanlardan hesapladığı ve herkese gösterilen değerler (`net/playerView.ts`) */
  /** Yalnızca online oyunda: oyuncunun kendi puanı ve sırası. Rakibin altını gizli olduğu için sunucu hesaplar. */
  standing?: import('./systems/standing.js').Standing;
  publicPowers?: Record<string, number>;
  publicRankings?: Record<string, import('./systems/diplomacy.js').HegemonRankingEntry>;
  /** Her teknolojiyi kaç devletin tamamladığı (araştırma indirimi için) */
  techSpread?: Record<string, number>;
}
