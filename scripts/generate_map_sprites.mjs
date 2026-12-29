import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('demir-ve-barut/assets/map_sprites');
fs.mkdirSync(outDir, { recursive: true });

const wrap = (inner, vb = '0 0 128 128') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="128" height="128">${inner}</svg>`;

const SPRITES = {
  // ===== 1. AVRUPA ŞEHRİ (Seviye 1-2: Taş sur, kırmızı kiremit çatılar, saat kulesi) =====
  'city_euro_town.svg': wrap(`
    <defs>
      <linearGradient id="wallL" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f2ead9"/><stop offset="100%" stop-color="#cfc3a8"/></linearGradient>
      <linearGradient id="wallR" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#c4b79b"/><stop offset="100%" stop-color="#988b72"/></linearGradient>
      <linearGradient id="roofR" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#c85a3e"/><stop offset="100%" stop-color="#8b3320"/></linearGradient>
      <linearGradient id="roofL" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#df7254"/><stop offset="100%" stop-color="#a8442c"/></linearGradient>
      <linearGradient id="spire" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#5d7285"/><stop offset="100%" stop-color="#314150"/></linearGradient>
    </defs>
    <!-- Soft ground shadow -->
    <ellipse cx="66" cy="96" rx="46" ry="16" fill="rgba(16,24,32,0.34)"/>
    <!-- Back buildings -->
    <polygon points="34,74 34,52 54,46 54,70" fill="url(#wallL)" stroke="#3b352c" stroke-width="1.5"/>
    <polygon points="54,46 70,52 70,74 54,70" fill="url(#wallR)" stroke="#3b352c" stroke-width="1.5"/>
    <polygon points="30,53 52,36 74,53 54,49" fill="url(#roofL)" stroke="#3b352c" stroke-width="1.5"/>
    <!-- Church / clock tower -->
    <rect x="64" y="34" width="16" height="42" fill="url(#wallL)" stroke="#3b352c" stroke-width="1.5"/>
    <rect x="74" y="34" width="8" height="42" fill="url(#wallR)" stroke="#3b352c" stroke-width="1.2"/>
    <polygon points="62,35 73,12 84,35" fill="url(#spire)" stroke="#232c35" stroke-width="1.5"/>
    <circle cx="72" cy="43" r="3" fill="#fde68a" stroke="#3b352c" stroke-width="1"/>
    <!-- Right townhouse -->
    <rect x="80" y="54" width="18" height="24" fill="url(#wallR)" stroke="#3b352c" stroke-width="1.5"/>
    <polygon points="77,55 89,42 101,55" fill="url(#roofR)" stroke="#3b352c" stroke-width="1.5"/>
    <!-- Front stone rampart wall -->
    <path d="M22,94 L22,72 L31,72 L31,77 L39,77 L39,72 L48,72 L48,77 L56,77 L56,72 L72,72 L72,77 L80,77 L80,72 L89,72 L89,77 L97,77 L97,72 L106,72 L106,94 Z" fill="url(#wallL)" stroke="#363028" stroke-width="1.8" stroke-linejoin="round"/>
    <polygon points="76,72 106,72 106,94 76,94" fill="rgba(68,58,44,0.22)"/>
    <!-- Corner bastion towers -->
    <rect x="18" y="66" width="14" height="30" rx="2" fill="url(#wallL)" stroke="#363028" stroke-width="1.6"/>
    <polygon points="16,67 25,56 34,67" fill="url(#roofL)" stroke="#363028" stroke-width="1.4"/>
    <rect x="96" y="66" width="14" height="30" rx="2" fill="url(#wallR)" stroke="#363028" stroke-width="1.6"/>
    <polygon points="94,67 103,56 112,67" fill="url(#roofR)" stroke="#363028" stroke-width="1.4"/>
    <!-- Arched city gate -->
    <path d="M55,94 L55,82 A9,9 0 0,1 73,82 L73,94 Z" fill="#2d261e" stroke="#4a4035" stroke-width="1.5"/>
    <line x1="64" y1="73" x2="64" y2="94" stroke="#52463a" stroke-width="1.2"/>
  `),

  // ===== 2. AVRUPA BAŞKENTİ (Seviye 3-4: Görkemli katedral kubbesi, ikiz kuleler, saray burçları) =====
  'city_euro_capital.svg': wrap(`
    <defs>
      <linearGradient id="cwL" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f7f1e3"/><stop offset="100%" stop-color="#d2c5aa"/></linearGradient>
      <linearGradient id="cwR" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#c6b89c"/><stop offset="100%" stop-color="#96886f"/></linearGradient>
      <linearGradient id="domeB" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#6b8ba4"/><stop offset="100%" stop-color="#2c4356"/></linearGradient>
      <linearGradient id="roofC" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#d66548"/><stop offset="100%" stop-color="#8b3320"/></linearGradient>
    </defs>
    <ellipse cx="64" cy="98" rx="52" ry="18" fill="rgba(14,22,30,0.38)"/>
    <!-- Grand cathedral dome in center -->
    <rect x="44" y="42" width="40" height="36" fill="url(#cwL)" stroke="#332e26" stroke-width="1.6"/>
    <path d="M44,44 C44,20 84,20 84,44 Z" fill="url(#domeB)" stroke="#233240" stroke-width="1.6"/>
    <rect x="61" y="16" width="6" height="9" fill="#e5d9be" stroke="#332e26" stroke-width="1.2"/>
    <polygon points="60,16 64,8 68,16" fill="#eab308" stroke="#713f12" stroke-width="1"/>
    <!-- Twin flanking spires -->
    <rect x="28" y="38" width="14" height="42" fill="url(#cwL)" stroke="#332e26" stroke-width="1.5"/>
    <polygon points="26,39 35,17 44,39" fill="url(#domeB)" stroke="#233240" stroke-width="1.5"/>
    <rect x="86" y="38" width="14" height="42" fill="url(#cwR)" stroke="#332e26" stroke-width="1.5"/>
    <polygon points="84,39 93,17 102,39" fill="url(#domeB)" stroke="#233240" stroke-width="1.5"/>
    <!-- Side palace wings -->
    <rect x="18" y="56" width="22" height="24" fill="url(#cwL)" stroke="#332e26" stroke-width="1.5"/>
    <polygon points="15,57 29,46 42,57" fill="url(#roofC)" stroke="#332e26" stroke-width="1.4"/>
    <rect x="88" y="56" width="22" height="24" fill="url(#cwR)" stroke="#332e26" stroke-width="1.5"/>
    <polygon points="86,57 99,46 113,57" fill="url(#roofC)" stroke="#332e26" stroke-width="1.4"/>
    <!-- Grand imperial fortress rampart -->
    <path d="M14,96 L14,72 L24,72 L24,78 L33,78 L33,72 L43,72 L43,78 L52,78 L52,72 L76,72 L76,78 L85,78 L85,72 L95,72 L95,78 L104,78 L104,72 L114,72 L114,96 Z" fill="url(#cwL)" stroke="#302a22" stroke-width="1.8" stroke-linejoin="round"/>
    <polygon points="78,72 114,72 114,96 78,96" fill="rgba(64,54,40,0.24)"/>
    <!-- Golden triumphal gatehouse -->
    <rect x="52" y="68" width="24" height="28" fill="url(#cwL)" stroke="#302a22" stroke-width="1.6"/>
    <path d="M57,96 L57,82 A7,7 0 0,1 71,82 L71,96 Z" fill="#261f18"/>
    <polygon points="50,69 64,58 78,69" fill="url(#roofC)" stroke="#302a22" stroke-width="1.4"/>
    <circle cx="64" cy="66" r="2.6" fill="#facc15"/>
  `),

  // ===== 3. OSMANLI ŞEHRİ (Seviye 1-2: Kurşun kubbe, zarif minare, taş kale) =====
  'city_ottoman_town.svg': wrap(`
    <defs>
      <linearGradient id="owL" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f5ecd8"/><stop offset="100%" stop-color="#d2c2a2"/></linearGradient>
      <linearGradient id="owR" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#c9b896"/><stop offset="100%" stop-color="#9c8a6a"/></linearGradient>
      <linearGradient id="mdome" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#8ca0ad"/><stop offset="100%" stop-color="#485a66"/></linearGradient>
      <linearGradient id="oroof" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#cf6c46"/><stop offset="100%" stop-color="#8e3c22"/></linearGradient>
    </defs>
    <ellipse cx="64" cy="96" rx="46" ry="16" fill="rgba(16,24,32,0.34)"/>
    <!-- Mosque dome & sanctuary -->
    <rect x="44" y="48" width="38" height="28" fill="url(#owL)" stroke="#3c3428" stroke-width="1.5"/>
    <path d="M46,50 C46,28 80,28 80,50 Z" fill="url(#mdome)" stroke="#2b3842" stroke-width="1.6"/>
    <line x1="63" y1="26" x2="63" y2="33" stroke="#eab308" stroke-width="2"/>
    <circle cx="63" cy="24" r="2.5" fill="#facc15"/>
    <!-- Slender Ottoman minaret -->
    <rect x="83" y="24" width="7" height="52" fill="url(#owL)" stroke="#3c3428" stroke-width="1.4"/>
    <rect x="81" y="34" width="11" height="3.5" fill="#d8c8a8" stroke="#3c3428" stroke-width="1"/>
    <polygon points="82,24 86.5,11 91,24" fill="#4f6370" stroke="#2b3842" stroke-width="1.3"/>
    <!-- Left Anatolian house -->
    <rect x="26" y="56" width="20" height="22" fill="url(#owL)" stroke="#3c3428" stroke-width="1.4"/>
    <polygon points="23,57 36,46 49,57" fill="url(#oroof)" stroke="#3c3428" stroke-width="1.4"/>
    <!-- Stone fortress walls -->
    <path d="M20,94 L20,72 L29,72 L29,77 L37,77 L37,72 L46,72 L46,77 L54,77 L54,72 L74,72 L74,77 L82,77 L82,72 L91,72 L91,77 L99,77 L99,72 L108,72 L108,94 Z" fill="url(#owL)" stroke="#383024" stroke-width="1.8" stroke-linejoin="round"/>
    <polygon points="74,72 108,72 108,94 74,94" fill="rgba(72,58,38,0.22)"/>
    <!-- Pointed Ottoman arch gate -->
    <path d="M55,94 L55,83 Q64,73 73,83 L73,94 Z" fill="#2b231a" stroke="#4f4334" stroke-width="1.5"/>
  `),

  // ===== 4. OSMANLI BAŞKENTİ (İstanbul: Selatin camii, 4 ince minare, Topkapı surları) =====
  'city_ottoman_capital.svg': wrap(`
    <defs>
      <linearGradient id="ocL" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f8f0dc"/><stop offset="100%" stop-color="#d5c4a1"/></linearGradient>
      <linearGradient id="ocR" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#cab690"/><stop offset="100%" stop-color="#968362"/></linearGradient>
      <linearGradient id="idome" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#96abb8"/><stop offset="55%" stop-color="#5d7280"/><stop offset="100%" stop-color="#354652"/></linearGradient>
    </defs>
    <ellipse cx="64" cy="98" rx="52" ry="18" fill="rgba(14,22,30,0.38)"/>
    <!-- Four imperial minarets -->
    <rect x="22" y="26" width="6" height="50" fill="url(#ocL)" stroke="#383024" stroke-width="1.3"/>
    <polygon points="21,26 25,13 29,26" fill="#465a68" stroke="#26333d" stroke-width="1.2"/>
    <rect x="35" y="20" width="6.5" height="54" fill="url(#ocL)" stroke="#383024" stroke-width="1.3"/>
    <polygon points="34,20 38.25,7 42.5,20" fill="#465a68" stroke="#26333d" stroke-width="1.2"/>
    <rect x="86.5" y="20" width="6.5" height="54" fill="url(#ocR)" stroke="#383024" stroke-width="1.3"/>
    <polygon points="85.5,20 89.75,7 94,20" fill="#465a68" stroke="#26333d" stroke-width="1.2"/>
    <rect x="100" y="26" width="6" height="50" fill="url(#ocR)" stroke="#383024" stroke-width="1.3"/>
    <polygon points="99,26 103,13 107,26" fill="#465a68" stroke="#26333d" stroke-width="1.2"/>
    <!-- Imperial multi-dome mosque -->
    <rect x="38" y="48" width="52" height="28" fill="url(#ocL)" stroke="#383024" stroke-width="1.5"/>
    <path d="M36,52 C36,38 54,38 54,52 Z" fill="url(#idome)" stroke="#26333d" stroke-width="1.4"/>
    <path d="M74,52 C74,38 92,38 92,52 Z" fill="url(#idome)" stroke="#26333d" stroke-width="1.4"/>
    <path d="M44,48 C44,20 84,20 84,48 Z" fill="url(#idome)" stroke="#26333d" stroke-width="1.7"/>
    <line x1="64" y1="16" x2="64" y2="26" stroke="#eab308" stroke-width="2.2"/>
    <circle cx="64" cy="14" r="3" fill="#facc15" stroke="#854d0e" stroke-width="0.8"/>
    <!-- Imperial Theodosian / Topkapi stone ramparts -->
    <path d="M14,96 L14,72 L24,72 L24,78 L33,78 L33,72 L43,72 L43,78 L52,78 L52,72 L76,72 L76,78 L85,78 L85,72 L95,72 L95,78 L104,78 L104,72 L114,72 L114,96 Z" fill="url(#ocL)" stroke="#332b20" stroke-width="1.8" stroke-linejoin="round"/>
    <polygon points="78,72 114,72 114,96 78,96" fill="rgba(68,54,34,0.24)"/>
    <!-- Imperial Bab-ı Hümayun gate -->
    <rect x="52" y="68" width="24" height="28" fill="url(#ocL)" stroke="#332b20" stroke-width="1.6"/>
    <path d="M56,96 L56,82 Q64,72 72,82 L72,96 Z" fill="#261e16"/>
    <path d="M53,68 C53,58 75,58 75,68 Z" fill="url(#idome)" stroke="#26333d" stroke-width="1.4"/>
    <circle cx="64" cy="59" r="2.4" fill="#facc15"/>
  `),

  // ===== 5. HAT PİYADESİ (3'lü süngülü Napolyon piyade mangası) =====
  'unit_infantry.svg': wrap(`
    <defs>
      <linearGradient id="coatB" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#305688"/><stop offset="100%" stop-color="#172c4a"/></linearGradient>
      <linearGradient id="steel" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#f1f5f9"/><stop offset="100%" stop-color="#64748b"/></linearGradient>
    </defs>
    ${[
      { x: 38, y: 66, s: 0.92 },
      { x: 88, y: 68, s: 0.92 },
      { x: 63, y: 74, s: 1.02 },
    ]
      .map(
        (m) => `
      <g transform="translate(${m.x},${m.y}) scale(${m.s})">
        <ellipse cx="0" cy="30" rx="14" ry="5" fill="rgba(15,23,42,0.34)"/>
        <!-- Legs & boots -->
        <rect x="-8" y="8" width="6" height="16" rx="2" fill="#ece8dc" stroke="#2c3440" stroke-width="1.2"/>
        <rect x="2" y="8" width="6" height="16" rx="2" fill="#dcd6c6" stroke="#2c3440" stroke-width="1.2"/>
        <rect x="-9" y="21" width="7" height="8" rx="1.5" fill="#1e242c"/>
        <rect x="2" y="21" width="7" height="8" rx="1.5" fill="#1e242c"/>
        <!-- Uniform coat -->
        <path d="M-11,-14 L11,-14 L13,10 L-13,10 Z" fill="url(#coatB)" stroke="#111a28" stroke-width="1.5"/>
        <!-- White crossbelts + brass buckle -->
        <line x1="-9" y1="-13" x2="9" y2="9" stroke="#f8fafc" stroke-width="3"/>
        <line x1="9" y1="-13" x2="-9" y2="9" stroke="#f8fafc" stroke-width="3"/>
        <rect x="-3" y="-3" width="6" height="5" fill="#eab308" stroke="#713f12" stroke-width="0.9"/>
        <!-- Epaulettes -->
        <ellipse cx="-11" cy="-12" rx="4" ry="2.6" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.9"/>
        <ellipse cx="11" cy="-12" rx="4" ry="2.6" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.9"/>
        <!-- Head -->
        <circle cx="0" cy="-22" r="7.5" fill="#f1c59d" stroke="#5c3d28" stroke-width="1.2"/>
        <!-- Tall Shako hat + plume -->
        <path d="M-8,-26 L-9,-42 L9,-42 L8,-26 Z" fill="#1c222b" stroke="#0b0f14" stroke-width="1.3"/>
        <ellipse cx="0" cy="-26" rx="9" ry="2.4" fill="#11161d"/>
        <circle cx="0" cy="-34" r="2.6" fill="#facc15"/>
        <path d="M0,-42 Q4,-51 1,-54 Q-3,-50 0,-42 Z" fill="#ef4444"/>
        <!-- Musket + fixed bayonet -->
        <line x1="8" y1="8" x2="18" y2="-36" stroke="#6b4226" stroke-width="3.2" stroke-linecap="round"/>
        <line x1="16" y1="-27" x2="21" y2="-52" stroke="url(#steel)" stroke-width="2.2" stroke-linecap="round"/>
      </g>`
      )
      .join('')}
  `),

  // ===== 6. AVCI / KESKİN NİŞANCI (Koyu orman yeşili nişancılar) =====
  'unit_skirmisher.svg': wrap(`
    <defs>
      <linearGradient id="coatG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#3e6b48"/><stop offset="100%" stop-color="#1e3a25"/></linearGradient>
    </defs>
    ${[
      { x: 38, y: 68, s: 0.90 },
      { x: 88, y: 66, s: 0.90 },
      { x: 63, y: 75, s: 1.0 },
    ]
      .map(
        (m) => `
      <g transform="translate(${m.x},${m.y}) scale(${m.s})">
        <ellipse cx="0" cy="29" rx="14" ry="5" fill="rgba(15,23,42,0.34)"/>
        <rect x="-8" y="8" width="6" height="16" rx="2" fill="#3a453c" stroke="#1c241e" stroke-width="1.2"/>
        <rect x="2" y="8" width="6" height="16" rx="2" fill="#2d362f" stroke="#1c241e" stroke-width="1.2"/>
        <rect x="-9" y="21" width="7" height="7" rx="1.5" fill="#181c19"/>
        <rect x="2" y="21" width="7" height="7" rx="1.5" fill="#181c19"/>
        <path d="M-11,-14 L11,-14 L13,10 L-13,10 Z" fill="url(#coatG)" stroke="#112215" stroke-width="1.5"/>
        <line x1="-8" y1="-13" x2="8" y2="9" stroke="#1b241d" stroke-width="3"/>
        <circle cx="0" cy="-22" r="7.2" fill="#f1c59d" stroke="#5c3d28" stroke-width="1.2"/>
        <!-- Light infantry shako + green plume -->
        <path d="M-8,-26 L-8,-39 L8,-39 L8,-26 Z" fill="#1f2922" stroke="#0c120e" stroke-width="1.3"/>
        <path d="M2,-39 Q7,-47 4,-50 Q0,-46 2,-39 Z" fill="#4ade80"/>
        <!-- Aimed rifle -->
        <line x1="-4" y1="-6" x2="26" y2="-14" stroke="#5c3921" stroke-width="3.2" stroke-linecap="round"/>
        <line x1="14" y1="-11" x2="31" y2="-16" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round"/>
      </g>`
      )
      .join('')}
  `),

  // ===== 7. SÜVARİ (2 atlı hüssar/zırhlı süvari — kılıç çekmiş hücumda) =====
  'unit_cavalry.svg': wrap(`
    <defs>
      <linearGradient id="horse1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#9e6238"/><stop offset="100%" stop-color="#5c3318"/></linearGradient>
      <linearGradient id="horse2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#7c4b2a"/><stop offset="100%" stop-color="#422410"/></linearGradient>
      <linearGradient id="armor" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#e2e8f0"/><stop offset="100%" stop-color="#64748b"/></linearGradient>
    </defs>
    ${[
      { x: 46, y: 66, s: 0.88, h: 'horse2' },
      { x: 74, y: 74, s: 0.98, h: 'horse1' },
    ]
      .map(
        (m) => `
      <g transform="translate(${m.x},${m.y}) scale(${m.s})">
        <ellipse cx="0" cy="30" rx="26" ry="8" fill="rgba(15,23,42,0.34)"/>
        <!-- Galloping horse legs -->
        <path d="M-16,10 L-26,28 M-8,12 L-14,30 M10,12 L18,28 M16,10 L28,24" stroke="#3e2210" stroke-width="4.5" stroke-linecap="round"/>
        <!-- Horse tail -->
        <path d="M-22,2 Q-34,6 -32,18" fill="none" stroke="#23140a" stroke-width="4.5" stroke-linecap="round"/>
        <!-- Horse body & neck & head -->
        <ellipse cx="0" cy="6" rx="22" ry="11" fill="url(#${m.h})" stroke="#2d180b" stroke-width="1.6"/>
        <path d="M13,0 L24,-18 L31,-14 L25,-4 L19,7 Z" fill="url(#${m.h})" stroke="#2d180b" stroke-width="1.5"/>
        <!-- Saddle blanket -->
        <path d="M-10,-4 L10,-4 L12,10 L-12,10 Z" fill="#b91c1c" stroke="#facc15" stroke-width="1.4"/>
        <!-- Rider torso (cuirass / dolman) -->
        <path d="M-7,-24 L9,-24 L10,-4 L-8,-4 Z" fill="url(#armor)" stroke="#1e293b" stroke-width="1.5"/>
        <circle cx="1" cy="-31" r="6.5" fill="#f1c59d" stroke="#5c3d28" stroke-width="1.2"/>
        <!-- Plumed cavalry helmet -->
        <path d="M-6,-34 C-6,-44 8,-44 8,-34 Z" fill="#eab308" stroke="#713f12" stroke-width="1.3"/>
        <path d="M-1,-42 Q-12,-48 -14,-35" fill="none" stroke="#dc2626" stroke-width="4" stroke-linecap="round"/>
        <!-- Raised cavalry saber -->
        <path d="M9,-18 L24,-40 Q28,-46 25,-50" fill="none" stroke="#f1f5f9" stroke-width="2.8" stroke-linecap="round"/>
      </g>`
      )
      .join('')}
  `),

  // ===== 8. SAHRA TOPÇUSU (Pirinç top namlusu, ahşap tekerlek, topçu neferi) =====
  'unit_artillery.svg': wrap(`
    <defs>
      <linearGradient id="brass" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fde08d"/><stop offset="50%" stop-color="#c9932e"/><stop offset="100%" stop-color="#7c5212"/></linearGradient>
      <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#9a6b3d"/><stop offset="100%" stop-color="#5a391b"/></linearGradient>
    </defs>
    <ellipse cx="64" cy="94" rx="44" ry="13" fill="rgba(15,23,42,0.34)"/>
    <!-- Artillery crewman behind gun -->
    <g transform="translate(36,68) scale(0.95)">
      <rect x="-6" y="8" width="5" height="16" fill="#27364d"/>
      <rect x="2" y="8" width="5" height="16" fill="#1e2a3d"/>
      <path d="M-10,-14 L10,-14 L11,10 L-11,10 Z" fill="#1e3a5f" stroke="#0f172a" stroke-width="1.4"/>
      <line x1="-8" y1="-12" x2="8" y2="8" stroke="#f8fafc" stroke-width="2.5"/>
      <circle cx="0" cy="-21" r="6.8" fill="#f1c59d" stroke="#5c3d28" stroke-width="1.2"/>
      <path d="M-7,-25 L-8,-38 L8,-38 L7,-25 Z" fill="#1a202c"/>
      <path d="M0,-38 Q4,-45 1,-48" stroke="#ef4444" stroke-width="3" fill="none" stroke-linecap="round"/>
    </g>
    <!-- Wooden gun trail & carriage -->
    <polygon points="32,88 76,66 82,74 38,94" fill="url(#wood)" stroke="#331e0c" stroke-width="1.6"/>
    <!-- Back wheel -->
    <circle cx="72" cy="76" r="17" fill="none" stroke="#4a2e16" stroke-width="4"/>
    <!-- Gleaming bronze cannon barrel -->
    <path d="M52,62 L106,52 L108,61 L54,73 Z" fill="url(#brass)" stroke="#4f330a" stroke-width="1.6"/>
    <circle cx="51" cy="67" r="5" fill="url(#brass)" stroke="#4f330a" stroke-width="1.4"/>
    <ellipse cx="107" cy="56.5" rx="2.5" ry="5" fill="#291a06"/>
    <!-- Front spoked wheel -->
    <circle cx="78" cy="80" r="19" fill="none" stroke="#7c5029" stroke-width="4.5"/>
    <circle cx="78" cy="80" r="19" fill="none" stroke="#2c190a" stroke-width="1.4"/>
    <circle cx="78" cy="80" r="4.5" fill="#eab308" stroke="#4f330a" stroke-width="1.3"/>
    ${[0, 45, 90, 135, 180, 225, 270, 315]
      .map((a) => {
        const rad = (a * Math.PI) / 180;
        return `<line x1="78" y1="80" x2="${(78 + Math.cos(rad) * 17).toFixed(1)}" y2="${(80 + Math.sin(rad) * 17).toFixed(1)}" stroke="#5c391b" stroke-width="2.2"/>`;
      })
      .join('')}
  `),

  // ===== 9. FIRKATEYN (3 direkli yelkenli savaş gemisi) =====
  'unit_frigate.svg': wrap(`
    <defs>
      <linearGradient id="hull" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#7c4e2a"/><stop offset="100%" stop-color="#3a210f"/></linearGradient>
      <linearGradient id="sail" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fffdf7"/><stop offset="100%" stop-color="#d8ccb4"/></linearGradient>
    </defs>
    <ellipse cx="64" cy="100" rx="46" ry="11" fill="rgba(8,24,38,0.42)"/>
    <!-- Masts -->
    <line x1="42" y1="28" x2="42" y2="86" stroke="#4a2e16" stroke-width="3"/>
    <line x1="65" y1="16" x2="65" y2="88" stroke="#4a2e16" stroke-width="3.6"/>
    <line x1="88" y1="28" x2="88" y2="86" stroke="#4a2e16" stroke-width="3"/>
    <line x1="94" y1="80" x2="118" y2="66" stroke="#4a2e16" stroke-width="2.8"/>
    <!-- Billowing sails -->
    <path d="M29,44 Q43,39 54,44 Q58,58 53,72 Q42,68 28,72 Q33,58 29,44 Z" fill="url(#sail)" stroke="#6b5e4c" stroke-width="1.4"/>
    <path d="M51,28 Q66,22 79,28 Q84,48 78,72 Q65,67 50,72 Q56,48 51,28 Z" fill="url(#sail)" stroke="#6b5e4c" stroke-width="1.5"/>
    <path d="M77,42 Q90,37 101,42 Q105,56 100,72 Q89,68 76,72 Q81,56 77,42 Z" fill="url(#sail)" stroke="#6b5e4c" stroke-width="1.4"/>
    <path d="M92,46 L114,66 L95,72 Z" fill="url(#sail)" stroke="#6b5e4c" stroke-width="1.3"/>
    <!-- Timber hull + ochre gunport stripe -->
    <path d="M20,78 L104,78 L112,86 L96,98 L30,98 L18,86 Z" fill="url(#hull)" stroke="#231207" stroke-width="1.8"/>
    <path d="M22,84 L106,84 L104,90 L24,90 Z" fill="#d9a441"/>
    ${[32, 44, 56, 68, 80, 92].map((x) => `<rect x="${x}" y="85.5" width="4.5" height="3.2" fill="#1e120a"/>`).join('')}
  `),

  // ===== 10. KALYON (3 güverteli dev hat harp gemisi — Ship of the Line) =====
  'unit_ship_of_line.svg': wrap(`
    <defs>
      <linearGradient id="hull2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#6e4220"/><stop offset="100%" stop-color="#2c1709"/></linearGradient>
      <linearGradient id="sail2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ffffff"/><stop offset="100%" stop-color="#d4c6aa"/></linearGradient>
    </defs>
    <ellipse cx="64" cy="104" rx="52" ry="12" fill="rgba(8,24,38,0.46)"/>
    <!-- Tall 3 masts -->
    <line x1="38" y1="18" x2="38" y2="88" stroke="#3e2410" stroke-width="3.4"/>
    <line x1="64" y1="8" x2="64" y2="90" stroke="#3e2410" stroke-width="4.2"/>
    <line x1="90" y1="20" x2="90" y2="88" stroke="#3e2410" stroke-width="3.4"/>
    <line x1="98" y1="78" x2="122" y2="62" stroke="#3e2410" stroke-width="3"/>
    <!-- Double-tier towering sails -->
    <path d="M25,24 Q38,19 50,24 Q53,36 49,44 Q38,40 25,44 Z" fill="url(#sail2)" stroke="#635645" stroke-width="1.3"/>
    <path d="M22,46 Q38,40 52,46 Q56,60 51,74 Q38,69 22,74 Z" fill="url(#sail2)" stroke="#635645" stroke-width="1.4"/>
    <path d="M49,14 Q64,9 79,14 Q83,28 78,40 Q64,36 49,40 Z" fill="url(#sail2)" stroke="#635645" stroke-width="1.4"/>
    <path d="M46,42 Q64,36 82,42 Q87,58 81,74 Q64,69 46,74 Z" fill="url(#sail2)" stroke="#635645" stroke-width="1.5"/>
    <path d="M77,26 Q90,21 102,26 Q105,38 101,46 Q90,42 77,46 Z" fill="url(#sail2)" stroke="#635645" stroke-width="1.3"/>
    <path d="M75,48 Q90,42 104,48 Q108,60 103,74 Q90,69 75,74 Z" fill="url(#sail2)" stroke="#635645" stroke-width="1.4"/>
    <path d="M96,42 L119,62 L98,70 Z" fill="url(#sail2)" stroke="#635645" stroke-width="1.3"/>
    <!-- Massive 3-deck timber hull + gilded stern -->
    <path d="M14,72 L28,74 L106,76 L116,85 L100,102 L26,102 L14,88 Z" fill="url(#hull2)" stroke="#1f1006" stroke-width="2"/>
    <rect x="15" y="74" width="10" height="16" fill="#eab308" stroke="#713f12" stroke-width="1.2"/>
    <path d="M24,81 L108,82 L106,87 L24,86 Z" fill="#e0ab43"/>
    <path d="M25,90 L104,91 L102,96 L26,95 Z" fill="#e0ab43"/>
    ${[30, 41, 52, 63, 74, 85, 96]
      .map(
        (x) =>
          `<rect x="${x}" y="82.5" width="4.5" height="3.2" fill="#1a0e06"/><rect x="${x}" y="91.5" width="4.5" height="3.2" fill="#1a0e06"/>`
      )
      .join('')}
  `),
};

for (const [name, svg] of Object.entries(SPRITES)) {
  fs.writeFileSync(path.join(outDir, name), svg.trim(), 'utf8');
}
console.log(`Generated ${Object.keys(SPRITES).length} 2.5D map sprites in ${outDir}`);
