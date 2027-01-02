import { ActiveGameEvent, GameState } from '../core/types.js';
import { getRelation } from '../core/systems/diplomacy.js';

export interface EventTemplate {
  id: string;
  title: string;
  category: 'diplomacy' | 'economy' | 'military';
  description: string;
  canTrigger: (state: GameState, nationId: string) => boolean;
  choices: Array<{
    id: string;
    label: string;
    effectText: string;
    apply: (state: GameState, nationId: string) => string;
  }>;
}

export const EVENT_TEMPLATES: EventTemplate[] = [
  {
    id: 'ems_telegram_crisis',
    title: 'Diplomatik Telgraf Hakareti',
    category: 'diplomacy',
    description:
      'Sınır hattındaki diplomatik görüşmelerde rakip elçilikten sızan sert bir telgraf kamuoyunda büyük öfke yarattı. Rövanşizm ateşini körükleyebilir veya krizi yatıştırabilirsiniz.',
    canTrigger: (state, nationId) => {
      const n = state.nations[nationId];
      return n.revanchismPotential >= 35 && n.revanchismTurns === 0;
    },
    choices: [
      {
        id: 'provoke',
        label: 'Basına Sızdır ve Kışkırt',
        effectText: '10 tur Rövanşizm (+%15 Bilim & +200 insan gücü, Savaş Kabulü +15), ancak ilişki -30',
        apply: (state, nationId) => {
          const n = state.nations[nationId];
          n.revanchismTurns = 10;
          n.revanchismPotential = Math.max(0, n.revanchismPotential - 35);
          n.manpower += 200;
          n.warSupport = Math.min(100, n.warSupport + 15);
          const rel = getRelation(state, 'prussia', 'france');
          if (rel) rel.score = Math.max(-100, rel.score - 30);
          return '🔥 Diplomatik telgraf basına sızdırıldı! Rövanşizm dalgası (10 tur) başladı.';
        },
      },
      {
        id: 'demand_apology',
        label: 'Resmi Özür ve Tazminat İste',
        effectText: '+100 Altın diplomatik taviz, ilişki -10',
        apply: (state, nationId) => {
          state.nations[nationId].gold += 100;
          const rel = getRelation(state, 'prussia', 'france');
          if (rel) rel.score = Math.max(-100, rel.score - 10);
          return '📜 Rakip diplomatik krizi büyütmemek için 100 Altın taviz verdi.';
        },
      },
      {
        id: 'calm_down',
        label: 'Krizi Yatıştır',
        effectText: 'Tüm şehirlerde +6 Memnuniyet, ilişki +15, Rövanşizm potansiyeli -20',
        apply: (state, nationId) => {
          const n = state.nations[nationId];
          n.revanchismPotential = Math.max(0, n.revanchismPotential - 20);
          for (const c of Object.values(state.cities)) {
            if (c.nationId === nationId) c.satisfaction = Math.min(100, c.satisfaction + 6);
          }
          const rel = getRelation(state, 'prussia', 'france');
          if (rel) rel.score = Math.min(100, rel.score + 15);
          return '🕊 Kriz diplomatik yoldan yatıştırıldı. Halk ve ticaret çevreleri rahatladı.';
        },
      },
    ],
  },
  {
    id: 'european_congress',
    title: 'Avrupa Kongresi Arabuluculuğu',
    category: 'diplomacy',
    description:
      'Uzayan Ren Savaşı Avrupa ticaretini sarstı. Tarafsız büyük güçler ateşkes ve diplomatik arabuluculuk çağrısı yapıyor.',
    canTrigger: (state, nationId) => {
      const rel = getRelation(state, 'prussia', 'france');
      return Boolean(rel && rel.atWar && rel.warTurns >= 6 && state.nations[nationId].warSupport <= 65);
    },
    choices: [
      {
        id: 'accept_mediation',
        label: 'Kongreye Katıl (Barışa Hazırlan)',
        effectText: 'İlişki +20, Savaş Kabulü +10, +80 Altın ticaret desteği',
        apply: (state, nationId) => {
          state.nations[nationId].gold += 80;
          state.nations[nationId].warSupport = Math.min(100, state.nations[nationId].warSupport + 10);
          const rel = getRelation(state, 'prussia', 'france');
          if (rel) rel.score = Math.min(100, rel.score + 20);
          return '🏛 Avrupa Kongresi arabuluculuğu kabul edildi. Barış Masası için eliniz güçlendi.';
        },
      },
      {
        id: 'reject_mediation',
        label: 'Savaşa Devam Et (Masayı Reddet)',
        effectText: 'Savaş Kabulü -8, ancak tüm birliklere +10 Moral',
        apply: (state, nationId) => {
          state.nations[nationId].warSupport = Math.max(0, state.nations[nationId].warSupport - 8);
          for (const u of Object.values(state.units)) {
            if (u.nationId === nationId) u.morale = Math.min(u.maxMorale, u.morale + 10);
          }
          return '⚔ Avrupa Kongresi reddedildi! Ordu kararlılıkla cepheye kilitlendi (-8 Savaş Kabulü).';
        },
      },
    ],
  },
  {
    id: 'industrial_strike',
    title: 'Dökümhane İşçileri Greve Gitti',
    category: 'economy',
    description:
      'Sanayi üretiminin artmasıyla birlikte ağır çalışma şartları şehirlerde huzursuzluğa yol açtı.',
    canTrigger: (state, nationId) => {
      const cities = Object.values(state.cities).filter((c) => c.nationId === nationId);
      const foundries = cities.filter((c) => c.buildings.includes('foundry')).length;
      return foundries >= 1 && state.turn >= 4;
    },
    choices: [
      {
        id: 'improve_conditions',
        label: 'Ücretleri ve Şartları İyileştir',
        effectText: '-90 Altın, ancak tüm şehirlerde +10 Memnuniyet ve +15 Bilim',
        apply: (state, nationId) => {
          const n = state.nations[nationId];
          n.gold = Math.max(0, n.gold - 90);
          n.science += 15;
          for (const c of Object.values(state.cities)) {
            if (c.nationId === nationId) c.satisfaction = Math.min(100, c.satisfaction + 10);
          }
          return '🤝 İşçi reformları kabul edildi (-90 Altın, +10 Memnuniyet).';
        },
      },
      {
        id: 'suppress_strike',
        label: 'Grevi Sertçe Bastır',
        effectText: '+35 Sanayi Puanı, ancak tüm şehirlerde -10 Memnuniyet',
        apply: (state, nationId) => {
          state.nations[nationId].industry += 35;
          for (const c of Object.values(state.cities)) {
            if (c.nationId === nationId) c.satisfaction = Math.max(0, c.satisfaction - 10);
          }
          return '⚙ Grev bastırıldı (+35 Sanayi), ancak şehirlerde memnuniyet düştü.';
        },
      },
    ],
  },
  {
    id: 'brilliant_staff_officer',
    title: 'Parlak Kurmay Subayı Yükseliyor',
    category: 'military',
    description:
      'Cephedeki manevralarıyla dikkat çeken genç bir kurmay subayı ordu doktrinini yenilemek istiyor.',
    canTrigger: (state, _nationId) => state.turn >= 3,
    choices: [
      {
        id: 'send_academy',
        label: 'Harp Akademisine Ata',
        effectText: '+45 Bilim Puanı (Teknoloji ilerlemesi)',
        apply: (state, nationId) => {
          state.nations[nationId].science += 45;
          return '📘 Parlak kurmay subayı akademide ders vermeye başladı (+45 Bilim).';
        },
      },
      {
        id: 'frontline_command',
        label: 'Cephe Komutasına Gönder',
        effectText: 'Tüm aktif birliklere +15 Moral ve +10 HP takviye (-50 Altın)',
        apply: (state, nationId) => {
          const n = state.nations[nationId];
          n.gold = Math.max(0, n.gold - 50);
          for (const u of Object.values(state.units)) {
            if (u.nationId === nationId) {
              u.morale = Math.min(u.maxMorale, u.morale + 15);
              u.hp = Math.min(u.maxHp, u.hp + 10);
            }
          }
          return '⚔ Kurmay subayı cepheye atandı! Birlikler moral ve takviye kazandı.';
        },
      },
    ],
  },
  // ===== V4 §15 ARAŞTIRMA OLAYLARI (en az 10 tur aralıkla çıkar) =====
  {
    id: 'research_artillery_prototype',
    title: 'Yeni Topçu Prototipi',
    category: 'military',
    description:
      'Mühendislerimiz yüksek namlu basıncına dayanıklı yeni bir top prototipi geliştirdi. Seri üretime geçmek için ek bütçe veya saha denemesi gerekiyor.',
    canTrigger: (state, nationId) => {
      const n = state.nations[nationId];
      const active = n.activeResearch?.techId ?? '';
      return (
        state.turn >= 6 &&
        state.turn - (n.lastResearchEventTurn ?? -20) >= 10 &&
        active.startsWith('art_')
      );
    },
    choices: [
      {
        id: 'invest_proto',
        label: 'Ek Yatırım Yap',
        effectText: '-220 Altın, aktif araştırma +95 Bilim ilerler (~3 tur hızlanır)',
        apply: (state, nationId) => {
          const n = state.nations[nationId];
          n.gold = Math.max(0, n.gold - 220);
          n.lastResearchEventTurn = state.turn;
          if (n.activeResearch) n.activeResearch.progress = (n.activeResearch.progress ?? 0) + 95;
          return '💣 Topçu prototipine ek yatırım yapıldı (-220 Altın, araştırma ciddi biçimde hızlandı)!';
        },
      },
      {
        id: 'normal_pace',
        label: 'Normal Araştırmaya Devam Et',
        effectText: 'Ek maliyet yok, +15 Bilim saha notu',
        apply: (state, nationId) => {
          const n = state.nations[nationId];
          n.lastResearchEventTurn = state.turn;
          if (n.activeResearch) n.activeResearch.progress = (n.activeResearch.progress ?? 0) + 15;
          return '📜 Topçu mühendisleri standart takvimle çalışmayı sürdürüyor.';
        },
      },
      {
        id: 'send_proto_army',
        label: 'Prototipi Orduya Gönder',
        effectText: 'Mevcut topçulara +25 XP ve +10 Moral, ancak araştırma -45 Bilim gecikir',
        apply: (state, nationId) => {
          const n = state.nations[nationId];
          n.lastResearchEventTurn = state.turn;
          if (n.activeResearch) {
            n.activeResearch.progress = Math.max(0, (n.activeResearch.progress ?? 0) - 45);
          }
          for (const u of Object.values(state.units)) {
            if (u.nationId === nationId && u.typeId.includes('artillery')) {
              u.xp += 25;
              u.morale = Math.min(u.maxMorale, u.morale + 10);
            }
          }
          return '🔥 Prototip cepheye sevk edildi! Topçular +25 XP kazandı (araştırma biraz gecikti).';
        },
      },
    ],
  },
  {
    id: 'research_rifle_trials',
    title: 'Yeni Tüfek Sahra Denemesi',
    category: 'military',
    description:
      'Ordu müfettişleri yeni nişangâh ve fişek düzeneği üzerinde canlı atış tatbikatı yapmak istiyor.',
    canTrigger: (state, nationId) => {
      const n = state.nations[nationId];
      const active = n.activeResearch?.techId ?? '';
      return (
        state.turn >= 5 &&
        state.turn - (n.lastResearchEventTurn ?? -20) >= 10 &&
        active.startsWith('inf_')
      );
    },
    choices: [
      {
        id: 'fund_trials',
        label: 'Geniş Tatbikat Bütçesi Ayır',
        effectText: '-150 Altın, aktif piyade araştırması +80 Bilim ilerler',
        apply: (state, nationId) => {
          const n = state.nations[nationId];
          n.gold = Math.max(0, n.gold - 150);
          n.lastResearchEventTurn = state.turn;
          if (n.activeResearch) n.activeResearch.progress = (n.activeResearch.progress ?? 0) + 80;
          return '🪖 Sahra atış denemeleri büyük başarıyla tamamlandı (+80 Bilim ilerlemesi)!';
        },
      },
      {
        id: 'train_troops',
        label: 'Doğrudan Piyade Talimine Aktar',
        effectText: 'Tüm piyade birliklerine +15 XP, araştırma -25 Bilim',
        apply: (state, nationId) => {
          const n = state.nations[nationId];
          n.lastResearchEventTurn = state.turn;
          if (n.activeResearch) n.activeResearch.progress = Math.max(0, (n.activeResearch.progress ?? 0) - 25);
          for (const u of Object.values(state.units)) {
            if (u.nationId === nationId && (u.typeId.includes('infantry') || u.typeId.includes('guard'))) {
              u.xp += 15;
            }
          }
          return '⚔ Piyade alayları yeni talimle +15 XP kazandı.';
        },
      },
    ],
  },
  {
    id: 'research_naval_hull',
    title: 'Tersanede Zırhlı Gövde Deneyi',
    category: 'military',
    description:
      'Başmimarlarımız tersanede yeni meşe-demir kaplama tekniğiyle top güllesine dayanıklı bir gövde test etti.',
    canTrigger: (state, nationId) => {
      const n = state.nations[nationId];
      const active = n.activeResearch?.techId ?? '';
      return (
        state.turn >= 7 &&
        state.turn - (n.lastResearchEventTurn ?? -20) >= 10 &&
        active.startsWith('nav_')
      );
    },
    choices: [
      {
        id: 'fund_hull',
        label: 'Tersane Deneyini Destekle',
        effectText: '-180 Altın & -30 Sanayi, deniz araştırması +90 Bilim ilerler',
        apply: (state, nationId) => {
          const n = state.nations[nationId];
          n.gold = Math.max(0, n.gold - 180);
          n.industry = Math.max(0, n.industry - 30);
          n.lastResearchEventTurn = state.turn;
          if (n.activeResearch) n.activeResearch.progress = (n.activeResearch.progress ?? 0) + 90;
          return '⚓ Tersane zırh deneyi başarıyla sonuçlandı (+90 Bilim ilerlemesi)!';
        },
      },
      {
        id: 'keep_budget',
        label: 'Hazineyi Koru',
        effectText: 'Ek masraf yok, araştırma normal hızında sürer',
        apply: (state, nationId) => {
          state.nations[nationId].lastResearchEventTurn = state.turn;
          return '📜 Donanma araştırması standart bütçeyle devam ediyor.';
        },
      },
    ],
  },
  {
    id: 'research_steam_breakthrough',
    title: 'Buhar ve Sanayi Atılımı',
    category: 'economy',
    description:
      'Özel girişimciler ve mühendisler yeni bir yüksek basınçlı buhar kazanı patenti sundu.',
    canTrigger: (state, nationId) => {
      const n = state.nations[nationId];
      const active = n.activeResearch?.techId ?? '';
      return (
        state.turn >= 8 &&
        state.turn - (n.lastResearchEventTurn ?? -20) >= 10 &&
        (active.startsWith('ind_') || active.startsWith('eco_') || active.startsWith('sci_'))
      );
    },
    choices: [
      {
        id: 'buy_patent',
        label: 'Patenti Devletleştir ve Hızlandır',
        effectText: '-160 Altın, aktif araştırma +85 Bilim ve +40 Sanayi',
        apply: (state, nationId) => {
          const n = state.nations[nationId];
          n.gold = Math.max(0, n.gold - 160);
          n.industry += 40;
          n.lastResearchEventTurn = state.turn;
          if (n.activeResearch) n.activeResearch.progress = (n.activeResearch.progress ?? 0) + 85;
          return '⚙ Buhar patenti devletleştirildi (+85 Bilim ilerlemesi, +40 Sanayi)!';
        },
      },
      {
        id: 'free_market',
        label: 'Özel Sektöre Bırak',
        effectText: '+120 Altın vergi geliri, araştırma +20 Bilim',
        apply: (state, nationId) => {
          const n = state.nations[nationId];
          n.gold += 120;
          n.lastResearchEventTurn = state.turn;
          if (n.activeResearch) n.activeResearch.progress = (n.activeResearch.progress ?? 0) + 20;
          return '💰 Özel girişimciler büyüdü (+120 Altın, +20 Bilim).';
        },
      },
    ],
  },
];

export function toActiveEvent(tpl: EventTemplate): ActiveGameEvent {
  return {
    id: tpl.id,
    title: tpl.title,
    category: tpl.category,
    description: tpl.description,
    choices: tpl.choices.map((c) => ({ id: c.id, label: c.label, effectText: c.effectText })),
  };
}
