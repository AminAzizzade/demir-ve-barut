import {UNIT_TYPES} from '../data/units.js';
/**
 * Asker portreleri:
 * Mevcut sınıf çizimleri ve simge yedekleri.
 * Dosya henüz yoksa şık 19. yy kartografik yedek rozet görünür.
 */

const FALLBACK_META: Record<string, { bg: string; icon: string; badge: string }> = {
  // Milis (Sv.I-III)
  militia: { bg: 'linear-gradient(135deg,#5b5041,#2e2820)', icon: '🪖', badge: 'M1' },
  trained_militia: { bg: 'linear-gradient(135deg,#6b5d47,#362e23)', icon: '🪖', badge: 'M2' },
  national_guard: { bg: 'linear-gradient(135deg,#7a6544,#3d3221)', icon: '🛡', badge: 'M3' },

  // Piyade (Sv.I-IV)
  line_infantry: { bg: 'linear-gradient(135deg,#1e3a6e,#0f1f3d)', icon: '⚔', badge: 'P1' },
  trained_infantry: { bg: 'linear-gradient(135deg,#1e488f,#11264d)', icon: '⚔', badge: 'P2' },
  rifled_infantry: { bg: 'linear-gradient(135deg,#1d4ed8,#172554)', icon: '🎖', badge: 'P3' },
  guard_infantry: { bg: 'linear-gradient(135deg,#1d4ed8,#713f12)', icon: '👑', badge: 'P4' },

  // Avcı Piyadesi (Sv.I-IV)
  skirmisher: { bg: 'linear-gradient(135deg,#244d36,#10261a)', icon: '🎯', badge: 'A1' },
  trained_marksman: { bg: 'linear-gradient(135deg,#1f6340,#0f3320)', icon: '🎯', badge: 'A2' },
  sharpshooter: { bg: 'linear-gradient(135deg,#15803d,#0d3b1e)', icon: '🏹', badge: 'A3' },
  elite_jaeger: { bg: 'linear-gradient(135deg,#166534,#713f12)', icon: '⭐', badge: 'A4' },

  // Hafif Süvari (Sv.I-IV)
  light_cavalry: { bg: 'linear-gradient(135deg,#6b341b,#33180c)', icon: '♞', badge: 'H1' },
  hussar: { bg: 'linear-gradient(135deg,#853f1e,#3b1b0c)', icon: '♞', badge: 'H2' },
  lancer: { bg: 'linear-gradient(135deg,#9a3412,#431407)', icon: '⚡', badge: 'H3' },
  elite_cavalry: { bg: 'linear-gradient(135deg,#b45309,#451a03)', icon: '👑', badge: 'H4' },

  // Ağır Süvari (Sv.I-IV)
  heavy_cavalry: { bg: 'linear-gradient(135deg,#475569,#1e293b)', icon: '🛡', badge: 'S1' },
  armored_cavalry: { bg: 'linear-gradient(135deg,#64748b,#1e293b)', icon: '🛡', badge: 'S2' },
  cuirassier: { bg: 'linear-gradient(135deg,#64748b,#0f172a)', icon: '⚔', badge: 'S3' },
  imperial_cavalry: { bg: 'linear-gradient(135deg,#94a3b8,#713f12)', icon: '👑', badge: 'S4' },

  // Topçu (Sv.I-IV)
  light_artillery: { bg: 'linear-gradient(135deg,#785218,#38250a)', icon: '💣', badge: 'T1' },
  field_artillery: { bg: 'linear-gradient(135deg,#925e18,#42290a)', icon: '💣', badge: 'T2' },
  rifled_artillery: { bg: 'linear-gradient(135deg,#475569,#1e293b)', icon: '🔥', badge: 'T3' },
  steel_artillery: { bg: 'linear-gradient(135deg,#334155,#7c2d12)', icon: '💥', badge: 'T4' },

  // İkmal (Sv.I-III)
  supply_wagon: { bg: 'linear-gradient(135deg,#4e5e3e,#252e1c)', icon: '📦', badge: 'İ1' },
  supply_depot: { bg: 'linear-gradient(135deg,#3f6212,#1a2e05)', icon: '📦', badge: 'İ2' },
  advanced_logistics: { bg: 'linear-gradient(135deg,#4d7c0f,#1e3a1e)', icon: '🚂', badge: 'İ3' },

  // Hafif & Ağır Savaş Gemileri (Sv.I-IV)
  corvette: { bg: 'linear-gradient(135deg,#0369a1,#0c4a6e)', icon: '⛵', badge: 'G1' },
  frigate: { bg: 'linear-gradient(135deg,#1d4ed8,#1e3a5f)', icon: '⛵', badge: 'G2' },
  steam_frigate: { bg: 'linear-gradient(135deg,#0e7490,#164e63)', icon: '🚢', badge: 'G3' },
  armored_cruiser: { bg: 'linear-gradient(135deg,#334155,#0e7490)', icon: '⚓', badge: 'G4' },
  ship_of_the_line: { bg: 'linear-gradient(135deg,#1e3a8a,#0f172a)', icon: '⚓', badge: 'H1' },
  grand_ship_of_line: { bg: 'linear-gradient(135deg,#1e40af,#172554)', icon: '⚓', badge: 'H2' },
  steam_battleship: { bg: 'linear-gradient(135deg,#334155,#1e3a8a)', icon: '🚢', badge: 'H3' },
  ironclad: { bg: 'linear-gradient(135deg,#475569,#713f12)', icon: '🚢', badge: 'H4' },

  // 16 Ulusal Özel Birlik
  ot_hassa_infantry: { bg: 'linear-gradient(135deg,#15803d,#713f12)', icon: '🌙', badge: 'HS' },
  ot_imperial_artillery: { bg: 'linear-gradient(135deg,#14532d,#92400e)', icon: '💥', badge: 'ŞT' },
  fr_old_guard: { bg: 'linear-gradient(135deg,#1d4ed8,#991b1b)', icon: '🦅', badge: 'EM' },
  fr_guard_cavalry: { bg: 'linear-gradient(135deg,#1e40af,#a16207)', icon: '♞', badge: 'İS' },
  uk_redcoats: { bg: 'linear-gradient(135deg,#b91c1c,#713f12)', icon: '👑', badge: 'RC' },
  uk_royal_ironclad: { bg: 'linear-gradient(135deg,#991b1b,#1e293b)', icon: '⚓', badge: 'KZ' },
  pr_landwehr: { bg: 'linear-gradient(135deg,#1e293b,#334155)', icon: '🦅', badge: 'LW' },
  pr_prussian_guard: { bg: 'linear-gradient(135deg,#0f172a,#a16207)', icon: '👑', badge: 'PM' },
  ru_cossack_cavalry: { bg: 'linear-gradient(135deg,#0f766e,#7c2d12)', icon: '♞', badge: 'KZ' },
  ru_imperial_grenadiers: { bg: 'linear-gradient(135deg,#115e59,#713f12)', icon: '💣', badge: 'GR' },
  au_grenzer: { bg: 'linear-gradient(135deg,#b45309,#451a03)', icon: '🎯', badge: 'GN' },
  au_hungarian_hussars: { bg: 'linear-gradient(135deg,#ca8a04,#7c2d12)', icon: '⚡', badge: 'MH' },
  sp_tercio_guard: { bg: 'linear-gradient(135deg,#b45309,#991b1b)', icon: '⚔', badge: 'TG' },
  sw_carolean_guard: { bg: 'linear-gradient(135deg,#1d4ed8,#ca8a04)', icon: '⚔', badge: 'KR' },
  rh_bavarian_jaeger: { bg: 'linear-gradient(135deg,#166534,#1e3a8a)', icon: '🎯', badge: 'RJ' },
  it_bersaglieri: { bg: 'linear-gradient(135deg,#15803d,#b91c1c)', icon: '🪶', badge: 'BR' },
};

export function renderUnitPortraitHTML(typeId: string, size: 'sm' | 'md' | 'lg' = 'md'): string {
  const cls=UNIT_TYPES[typeId]?.unitClass;
  const portrait=/militia/.test(typeId)?'militia':/guard/.test(typeId)?'guard':
    ({infantry:'soldier',artillery:'cannon',cavalry:'light',naval:'ship',depot:'logistics_center',skirmisher:'skirmisher'} as Record<string,string>)[cls]??'soldier';
  const meta = FALLBACK_META[typeId] ?? {
    bg: 'linear-gradient(135deg,#334155,#0f172a)',
    icon: '⚔',
    badge: 'BR',
  };
  return `
    <div class="unit-portrait portrait-${size}" style="background:${meta.bg}">
      <img
        src="/assets/divan/${portrait}.webp"
        alt="${typeId}"
        class="portrait-img"
        onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"
      />
      <div class="portrait-fallback">
        <span class="pf-icon">${meta.icon}</span>
        <span class="pf-code">${meta.badge}</span>
      </div>
    </div>
  `;
}
