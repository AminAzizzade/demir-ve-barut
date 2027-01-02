import {UNIT_TYPES} from '../data/units.js';
import { AutoReinforceMode, Difficulty, GameState } from '../core/types.js';
import { NATIONS, PLAYABLE_NATION_IDS, PlayableNationId } from '../data/nations.js';
import { COMBAT_V4 } from '../data/balanceV4.js';
import { SCORE_RULES } from '../core/systems/standing.js';
import { escapeHtml } from './html.js';
import { paintIcons } from './icons.js';
import { OnlineMode, OnlineRoomSnapshot, OpenRoomSummary, SavedOnlineSession } from '../net/multiplayer.js';

/** Bitiş ekranının başlığı ve yazısı. Tur sınırı aşıldıysa sonucu puan, aşılmadıysa başkentler belirlemiştir. */
export function campaignEnding(state: GameState): { title: string; text: string } {
  const winner = NATIONS[state.winnerNationId!].name;
  const won = state.winnerNationId === state.playerNationId;
  if (state.maxTurns && state.turn > state.maxTurns) {
    const landless = !Object.values(state.cities).some((c) => c.nationId === state.playerNationId);
    return {
      title: `${winner} Seferi Kazandı${won ? '!' : ''}`,
      text: won
        ? 'Tur sınırı doldu ve en yüksek puanı siz aldınız. Puan; şehirlerden, ordulardan ve hazineden gelir.'
        : `${landless ? 'Bütün şehirlerinizi kaybettiniz. ' : ''}Tur sınırı doldu ve en yüksek puanı ${winner} aldı.${landless ? '' : ' Puan; şehirlerden, ordulardan ve hazineden gelir.'}`,
    };
  }
  return won
    ? { title: `${winner} Kıtaya Hükmetti!`, text: 'Bütün başkentler elinizde. Ordularınız ve diplomasiniz Avrupa tarihinde yeni bir çağ açtı.' }
    : { title: `${winner} Seferi Kazandı`, text: `Başkentiniz düştü ve bütün başkentleri ${winner} ele geçirdi. Yeni bir strateji ve daha sağlam ikmal hatlarıyla tekrar deneyebilirsiniz.` };
}

export type MainMenuScreen = 'none' | 'home' | 'setup' | 'online';
export type ScenarioId = 'grand_europe' | 'rhine_1806' | 'quick' | 'short';

export interface SaveMeta {
  nationName: string;
  year: number;
  turn: number;
  difficulty: Difficulty;
}

export interface MenuViewState {
  screen: MainMenuScreen;
  selectedEra:1|2|3|4;
  selectedScenario: ScenarioId;
  selectedNation: PlayableNationId;
  selectedDifficulty: Difficulty;
  pauseOpen: boolean;
  guideOpen: boolean;
  showHexGrid: boolean;
  saveMeta: SaveMeta | null;
  animSpeed: 0 | 1 | 2;
  onlineMode: OnlineMode;
  onlineTurnLimit: number;
  quickBusy: boolean;
  onlineRoom: OnlineRoomSnapshot | null;
  onlineOpenRooms: OpenRoomSummary[];
  onlineSavedSession: SavedOnlineSession | null;
  onlinePlayerName: string;
  onlineJoinCode: string;
  onlineStatusMsg: string;
}

const TURN_LIMIT_OPTIONS: [number, string][] = [[90, '90 saniye'], [180, '3 dakika'], [300, '5 dakika'], [0, 'Sınırsız']];

export interface MenuCallbacks {
  onGoSetup: () => void;
  onGoOnline: () => void;
  onGoHome: () => void;
  onOnlineCreateRoom: (playerName: string) => void;
  onOnlineJoinRoom: (code: string, playerName: string) => void;
  onOnlineReconnect: () => void;
  onOnlineRefreshRooms: () => void;
  onOnlineSelectNation: (nationId: string) => void;
  onOnlineStartGame: () => void;
  onOnlineLeaveRoom: () => void;
  onOnlineSendChat: (text: string) => void;
  onOnlineCopyInvite: (code: string) => void;
  onPickEra:(era:1|2|3|4)=>void;
  onPickScenario: (sc: ScenarioId) => void;
  onPickNation: (nation: PlayableNationId) => void;
  onPickOnlineMode: (mode: OnlineMode) => void;
  onPickTurnLimit: (seconds: number) => void;
  onPlayerName: (name: string) => void;
  /** `fresh`: eldeki maçı bırakıp yenisini arar */
  onQuickPlay: (fresh: boolean) => void;
  onPickDifficulty: (diff: Difficulty) => void;
  onStartCampaign: () => void;
  onContinueSave: () => void;
  onResumeGame: () => void;
  onSaveGame: () => void;
  onLoadGame: () => void;
  onToggleHexGrid: () => void;
  onCycleAnimSpeed: () => void;
  onCycleReinforce: () => void;
  onToggleGuide: () => void;
  onRestartCampaign: () => void;
  onReturnToMainMenu: () => void;
}

export const REINFORCE_LABEL: Record<AutoReinforceMode, string> = {
  all: 'Bütün ordular',
  priority: 'Yalnızca yaralı ve seçkinler',
  off: 'Kapalı',
};

export const NEXT_REINFORCE: Record<AutoReinforceMode, AutoReinforceMode> = { all: 'priority', priority: 'off', off: 'all' };

const SPEED_LABEL = { 0: 'Kapalı', 1: 'Normal', 2: 'Hızlı' } as const;

const DIFF_LABELS: Record<Difficulty, { name: string; desc: string }> = {
  easy: { name: 'Kolay', desc: 'AI -%15 gelir • Rahat öğrenme' },
  normal: { name: 'Normal (Adil)', desc: 'AI %0 • Eşit kurallar' },
  hard: { name: 'Zor', desc: 'AI +%10 gelir • Baskıcı cephe' },
  imperial: { name: 'İmparatorluk', desc: 'AI +%20 gelir, +%10 bilim' },
};

export function renderMenus(state: GameState, mv: MenuViewState, cb: MenuCallbacks): void {
  const mainEl = document.getElementById('main-menu-overlay')!;
  const pauseEl = document.getElementById('pause-modal')!;
  const guideEl = document.getElementById('guide-modal')!;
  const overEl = document.getElementById('gameover-modal')!;

  // 1) Ana Menü & Ülke Seçim Ekranı
  if (mv.screen === 'none') {
    mainEl.classList.add('hidden');
  } else {
    mainEl.classList.remove('hidden');
    if (mv.screen === 'home') {
      mainEl.innerHTML = `
        <div class="menu-shell">
          <div class="menu-emblem">⚔</div>
          <h1 class="menu-title">DEMİR VE BARUT</h1>
          <div class="menu-era">1789 – 1870 • Napolyon Savaşları & Sanayi Çağı</div>
          <p class="menu-tagline">
            Dört çağ boyunca devletini yönet, ordularını hazırla ve Avrupa’nın sınırlarını değiştir.
          </p>
          <div class="menu-actions">
            <div class="quick-play">
              <input id="mm-name" type="text" maxlength="24" value="${escapeHtml(mv.onlinePlayerName)}" placeholder="Komutan adın" aria-label="Komutan adın" />
              <button id="mm-quick" class="btn end-turn-btn menu-big-btn" ${mv.quickBusy ? 'disabled' : ''}>
                ${mv.quickBusy ? '⏳ Maç aranıyor…' : mv.onlineSavedSession?.quick ? '⚡ Maçına Dön' : '⚡ Hemen Oyna'}
                <small class="btn-sub">Büyük Avrupa • Herkes aynı anda • 40 tur</small>
              </button>
              ${mv.onlineSavedSession?.quick && !mv.quickBusy ? '<button id="mm-quick-new" class="btn small secondary">Maçı bırak, yenisini bul</button>' : ''}
            </div>
            ${mv.onlineStatusMsg ? `<div class="online-notice">${escapeHtml(mv.onlineStatusMsg)}</div>` : ''}
            <button id="mm-new" class="btn cmd-btn menu-big-btn">⚔ Tek Kişilik Sefer</button>
            <button id="mm-online" class="btn cmd-btn menu-big-btn">
              🌐 Online Çok Oyunculu
              <small class="btn-sub">Oda kur • Arkadaşla oyna • Kalan ülkeler AI</small>
            </button>
            <button id="mm-continue" class="btn cmd-btn menu-big-btn" ${mv.saveMeta ? '' : 'disabled'}>
              💾 Kayıtlı Oyuna Devam Et
              ${
                mv.saveMeta
                  ? `<small class="btn-sub">${mv.saveMeta.nationName} • ${mv.saveMeta.year} • Tur ${mv.saveMeta.turn}</small>`
                  : '<small class="btn-sub">Henüz kayıt yok</small>'
              }
            </button>
            <button id="mm-guide" class="btn secondary menu-big-btn">📖 Komuta Rehberi</button>
          </div>
          <div class="menu-footer">Büyük Avrupa · Ren Sınırı · Kısa Sefer · Hızlı Muharebe · Online Odalar</div>
        </div>
      `;

      const nameEl = document.getElementById('mm-name') as HTMLInputElement;
      nameEl.addEventListener('input', () => cb.onPlayerName(nameEl.value));
      nameEl.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') cb.onQuickPlay(false);
      });
      document.getElementById('mm-quick')?.addEventListener('click', () => cb.onQuickPlay(false));
      document.getElementById('mm-quick-new')?.addEventListener('click', () => cb.onQuickPlay(true));
      document.getElementById('mm-new')?.addEventListener('click', cb.onGoSetup);
      document.getElementById('mm-online')?.addEventListener('click', cb.onGoOnline);
      document.getElementById('mm-continue')?.addEventListener('click', cb.onContinueSave);
      document.getElementById('mm-guide')?.addEventListener('click', cb.onToggleGuide);
    } else if (mv.screen === 'online') {
      const room = mv.onlineRoom;
      if (!room) {
        const openHtml = mv.onlineOpenRooms.length
          ? mv.onlineOpenRooms
              .map(
                (r) => `
                <div class="online-room-row">
                  <div>
                    <strong>${r.code}</strong> · ${escapeHtml(r.hostName)}
                    <small class="muted">${r.scenario === 'grand_europe' ? 'Büyük Avrupa 1806' : r.scenario === 'short' ? 'Kısa Sefer' : r.scenario === 'quick' ? 'Hızlı Muharebe' : 'Ren Sınırı'} • ${r.mode === 'live' ? '⏱ Canlı' : '♟ Sıra tabanlı'} • ${r.playerCount}/${r.maxPlayers} oyuncu</small>
                  </div>
                  <button class="btn small cmd-btn" data-join-code="${r.code}">Katıl</button>
                </div>`
              )
              .join('')
          : '<div class="muted" style="padding:8px 0">Şu an açık lobi yok — yeni oda kurup kodunu arkadaşınla paylaşabilirsin.</div>';

        mainEl.innerHTML = `
          <div class="menu-shell setup-shell online-shell">
            <div class="setup-top">
              <div>
                <h2>🌐 Online Çok Oyunculu</h2>
                <div class="muted">Canlı veya sıra tabanlı oyna. Boş kalan ülkeleri yapay zekâ yönetir, kopunca kaldığın yerden devam edersin.</div>
              </div>
              <button id="online-back" class="btn secondary small">← Ana Menü</button>
            </div>

            ${mv.onlineStatusMsg ? `<div class="online-notice">${escapeHtml(mv.onlineStatusMsg)}</div>` : ''}

            ${
              mv.onlineSavedSession
                ? `<div class="online-reconnect-bar">
                    <span>🔄 Önceki oda kaydı bulundu: <strong>${escapeHtml(mv.onlineSavedSession.code)}</strong> (${escapeHtml(mv.onlineSavedSession.playerName)})</span>
                    <button id="online-reconnect" class="btn small end-turn-btn">Kaldığım Odaya Bağlan</button>
                  </div>`
                : ''
            }

            <div class="online-grid">
              <section class="online-box">
                <div class="subhead">1. Yeni Oda Kur</div>
                <label class="online-field">
                  <span>Komutan Adın</span>
                  <input id="online-name" type="text" maxlength="24" value="${escapeHtml(mv.onlinePlayerName)}" placeholder="Örn: Ahmet Paşa" />
                </label>
                <div class="online-mini-picks">
                  <button data-pick-mode="live" class="btn small ${mv.onlineMode === 'live' ? 'active' : ''}">⏱ Canlı</button>
                  <button data-pick-mode="turn" class="btn small ${mv.onlineMode === 'turn' ? 'active' : ''}">♟ Sıra Tabanlı</button>
                </div>
                <small class="muted">${mv.onlineMode === 'live' ? 'Herkes aynı anda oynar. Tur 60 saniye sürer.' : 'Oyuncular sırayla oynar. Her turun süresi:'}</small>
                ${mv.onlineMode === 'turn' ? `<div class="online-mini-picks">${TURN_LIMIT_OPTIONS.map(([sec, label]) => `<button data-pick-limit="${sec}" class="btn small ${mv.onlineTurnLimit === sec ? 'active' : ''}">${label}</button>`).join('')}</div>` : ''}
                <div class="online-mini-picks">
                  <button data-pick-sc="grand_europe" class="btn small ${mv.selectedScenario === 'grand_europe' ? 'active' : ''}">Büyük Avrupa</button>
                  <button data-pick-sc="short" class="btn small ${mv.selectedScenario === 'short' ? 'active' : ''}">Kısa Sefer</button>
                  <button data-pick-sc="rhine_1806" class="btn small ${mv.selectedScenario === 'rhine_1806' ? 'active' : ''}">Ren Sınırı</button>
                </div>
                <div class="online-mini-picks">
                  ${(['easy', 'normal', 'hard'] as Difficulty[])
                    .map(
                      (d) =>
                        `<button data-pick-diff="${d}" class="btn small ${mv.selectedDifficulty === d ? 'active' : ''}">${DIFF_LABELS[d].name}</button>`
                    )
                    .join('')}
                </div>
                <button id="online-create" class="btn end-turn-btn" style="width:100%;margin-top:8px">🏰 Oda Kur ve Kod Al</button>
              </section>

              <section class="online-box">
                <div class="subhead">2. Oda Koduyla Katıl</div>
                <label class="online-field">
                  <span>6 Haneli Oda Kodu</span>
                  <input id="online-code" type="text" maxlength="8" value="${escapeHtml(mv.onlineJoinCode)}" placeholder="Örn: A7K9M2" style="text-transform:uppercase;letter-spacing:2px;font-weight:700" />
                </label>
                <button id="online-join" class="btn cmd-btn" style="width:100%;margin-top:6px">🚪 Odaya Katıl</button>
                <div class="subhead" style="margin-top:14px;display:flex;justify-content:space-between;align-items:center">
                  <span>Açık Odalar</span>
                  <button id="online-refresh" class="btn small secondary">↻ Yenile</button>
                </div>
                <div class="online-rooms-list">${openHtml}</div>
              </section>
            </div>
          </div>
        `;

        const readName = () => (document.getElementById('online-name') as HTMLInputElement)?.value.trim() || 'Komutan';
        document.getElementById('online-back')?.addEventListener('click', cb.onGoHome);
        document.getElementById('online-reconnect')?.addEventListener('click', cb.onOnlineReconnect);
        document.getElementById('online-refresh')?.addEventListener('click', cb.onOnlineRefreshRooms);
        document.getElementById('online-create')?.addEventListener('click', () => cb.onOnlineCreateRoom(readName()));
        document.getElementById('online-join')?.addEventListener('click', () => {
          const code = (document.getElementById('online-code') as HTMLInputElement)?.value.trim() ?? '';
          cb.onOnlineJoinRoom(code, readName());
        });
        mainEl.querySelectorAll<HTMLButtonElement>('[data-pick-mode]').forEach((b) =>
          b.addEventListener('click', () => cb.onPickOnlineMode(b.dataset.pickMode as OnlineMode))
        );
        mainEl.querySelectorAll<HTMLButtonElement>('[data-pick-limit]').forEach((b) =>
          b.addEventListener('click', () => cb.onPickTurnLimit(Number(b.dataset.pickLimit)))
        );
        mainEl.querySelectorAll<HTMLButtonElement>('[data-join-code]').forEach((b) =>
          b.addEventListener('click', () => cb.onOnlineJoinRoom(b.dataset.joinCode!, readName()))
        );
        mainEl.querySelectorAll<HTMLButtonElement>('[data-pick-sc]').forEach((b) =>
          b.addEventListener('click', () => cb.onPickScenario(b.dataset.pickSc as ScenarioId))
        );
        mainEl.querySelectorAll<HTMLButtonElement>('[data-pick-diff]').forEach((b) =>
          b.addEventListener('click', () => cb.onPickDifficulty(b.dataset.pickDiff as Difficulty))
        );
      } else {
        const takenByOther = new Map<string, string>();
        for (const p of room.players) {
          if (p.nationId && !p.isMe) takenByOther.set(p.nationId, p.name);
        }
        const nationCards = room.playableNations
          .map((nid) => {
            const def = NATIONS[nid];
            if (!def) return '';
            const ownerName = takenByOther.get(nid);
            const isMine = room.myNationId === nid;
            return `<button class="btn nation-card online-nation-btn ${isMine ? 'active' : ''}" data-online-nation="${nid}" ${ownerName ? 'disabled' : ''}>
              <span class="nation-swatch" style="background:${def.color}"></span>
              <div>
                <strong>${def.name}</strong>
                <small>${isMine ? '✔ Seçimin' : ownerName ? `👤 ${escapeHtml(ownerName)}` : 'Boş (AI)'}</small>
              </div>
            </button>`;
          })
          .join('');

        const playersHtml = room.players
          .map((p) => {
            const nName = p.nationId ? NATIONS[p.nationId]?.name ?? p.nationId : 'Seçmedi';
            return `<div class="online-player-row">
              <span>${p.connected ? '🟢' : '⚪'} <strong>${escapeHtml(p.name)}</strong> ${p.isHost ? '👑' : ''} ${p.isMe ? '(Sen)' : ''}</span>
              <span class="muted">${nName}</span>
            </div>`;
          })
          .join('');

        const chatHtml = room.chat
          .slice(-20)
          .map((m) => `<div class="online-chat-line"><strong>${escapeHtml(m.sender)}:</strong> ${escapeHtml(m.text)}</div>`)
          .join('');

        mainEl.innerHTML = `
          <div class="menu-shell setup-shell online-shell">
            <div class="setup-top">
              <div>
                <h2>🏰 Oda Lobisi · <span style="color:#facc15;letter-spacing:2px">${room.code}</span></h2>
                <div class="muted">${room.players.length} oyuncu • ${room.mode === 'live' ? '⏱ Canlı: herkes aynı anda oynar, tur 60 saniye' : `♟ Sıra tabanlı: ${TURN_LIMIT_OPTIONS.find(([sec]) => sec === room.turnLimit)?.[1] ?? ''}`} • Seçilmeyen ülkeleri yapay zekâ yönetir</div>
              </div>
              <div style="display:flex;gap:8px">
                <button id="online-copy-invite" class="btn small cmd-btn">🔗 Davet Linkini Kopyala</button>
                <button id="online-leave" class="btn small secondary">Odadan Ayrıl</button>
              </div>
            </div>

            ${mv.onlineStatusMsg ? `<div class="online-notice">${escapeHtml(mv.onlineStatusMsg)}</div>` : ''}

            <div class="online-lobby-grid">
              <section class="online-box">
                <div class="subhead">Ülkeni Seç</div>
                <div class="online-nation-grid">${nationCards}</div>
              </section>
              <section class="online-box" style="display:flex;flex-direction:column;gap:8px">
                <div class="subhead">Odadaki Komutanlar</div>
                <div class="online-players-list">${playersHtml}</div>
                <div class="subhead">Lobi Sohbeti</div>
                <div class="online-chat-box" id="lobby-chat-box">${chatHtml}</div>
                <form id="lobby-chat-form" class="online-chat-form">
                  <input id="lobby-chat-input" type="text" maxlength="200" placeholder="Mesaj yaz..." />
                  <button type="submit" class="btn small cmd-btn">Gönder</button>
                </form>
                ${
                  room.isHost
                    ? `<button id="online-start" class="btn end-turn-btn" style="width:100%;margin-top:4px">⚔ Seferi Başlat</button>`
                    : `<div class="muted" style="text-align:center;padding:6px">⏳ Oda kurucusunun seferi başlatması bekleniyor...</div>`
                }
              </section>
            </div>
          </div>
        `;

        document.getElementById('online-copy-invite')?.addEventListener('click', () => cb.onOnlineCopyInvite(room.code));
        document.getElementById('online-leave')?.addEventListener('click', cb.onOnlineLeaveRoom);
        document.getElementById('online-start')?.addEventListener('click', cb.onOnlineStartGame);
        mainEl.querySelectorAll<HTMLButtonElement>('[data-online-nation]').forEach((b) =>
          b.addEventListener('click', () => cb.onOnlineSelectNation(b.dataset.onlineNation!))
        );
        document.getElementById('lobby-chat-form')?.addEventListener('submit', (ev) => {
          ev.preventDefault();
          const inp = document.getElementById('lobby-chat-input') as HTMLInputElement;
          const txt = inp?.value.trim();
          if (txt) {
            cb.onOnlineSendChat(txt);
            inp.value = '';
          }
        });
        const chatBox = document.getElementById('lobby-chat-box');
        if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;
      }
    } else {
      const availableNations: readonly PlayableNationId[] =
        mv.selectedScenario === 'rhine_1806' ? ['prussia', 'france'] : PLAYABLE_NATION_IDS;
      const nid=mv.selectedNation, country=NATIONS[nid],era=mv.selectedEra;
      const resources={quick:[500+120*era,550,140+40*era],short:[460,520,120],rhine_1806:[380,450,90],
        grand_europe:[nid==='britain'?540:420,['ottoman','russia'].includes(nid)?640:nid==='britain'?380:480,nid==='britain'?140:100]}[mv.selectedScenario];

      const nationTechSummary: Record<PlayableNationId, string> = {
        prussia: 'Kriegsakademie → Zollverein → Dreyse İğneli Tüfek',
        france: 'Code Napoléon → Grande Batterie → Kolordu Lojistiği',
        britain: 'Kraliyet Donanması → Buharlı Dokuma → Altın Standardı',
        ottoman: 'Nizam-ı Cedid → Tanzimat Fermanı → Boğaz Topçusu',
        austria: 'Metternich → Çift Monarşi → Alpler Savunma Hattı',
        russia: 'Kış Lojistiği → Kazak Akınları → Sanayi Reformu',
      };

      mainEl.innerHTML = `
        <div class="menu-shell setup-shell">
          <div class="setup-top">
            <div>
              <h2>⚔ Sefer Hazırlığı</h2>
              <div class="muted">Haritayı, oynayacağın büyük gücü ve yapay zekâ zorluğunu seç.</div>
            </div>
            <button id="setup-back" class="btn secondary small">← Geri</button>
          </div>

          <div class="setup-grid"><section><div class="subhead">1. Senaryo Haritası</div>
          <div class="scenario-grid">
            <button data-pick-sc="grand_europe" class="btn card-btn ${mv.selectedScenario === 'grand_europe' ? 'active' : ''}">
              <div class="card-btn-top"><strong>🌍 Büyük Avrupa Fethi (1806)</strong><span>11 devlet · 1806</span></div>
              <div class="card-btn-sub">6 Büyük Güç + İspanya, İtalya, Ren Konfederasyonu ve İsveç — Tarihi Generaller dahil!</div>
            </button>
            <button data-pick-sc="rhine_1806" class="btn card-btn ${mv.selectedScenario === 'rhine_1806' ? 'active' : ''}">
              <div class="card-btn-top"><strong>⚔ Ren Sınırı Düellosu (1806)</strong><span>2 Ülke • 16×11</span></div>
              <div class="card-btn-sub">Prusya vs Fransa hızlı taktik muharebe haritası.</div>
            </button>
            <button data-pick-sc="short" class="btn card-btn ${mv.selectedScenario==='short'?'active':''}"><strong>Kısa Sefer</strong><small>Orta Avrupa · 40 tur</small></button>
            <button data-pick-sc="quick" class="btn card-btn ${mv.selectedScenario==='quick'?'active':''}"><strong>Hızlı Muharebe</strong><small>İki devlet · Çağ seçimi</small></button>
          </div>
          ${mv.selectedScenario==='quick'?[1,2,3,4].map(e=>`<button class="btn" data-era="${e}" aria-pressed="${e===era}">Çağ ${e}</button>`).join(''):''}
          <div class="subhead">2. Ülke Seçimi (${availableNations.length} Oynanabilir Güç)</div>
          <div class="nation-grid ${availableNations.length > 2 ? 'six-grid' : ''}">
            ${availableNations
              .map((nid) => {
                const n = NATIONS[nid];
                const selected = mv.selectedNation === nid;
                return `
                  <button data-pick-nation="${nid}" class="nation-card ${selected ? 'selected' : ''}">
                    <div class="nation-card-head">
                      <span class="nation-swatch" style="background:${n.color}"></span>
                      <strong>${n.name}</strong>
                      ${selected ? '<span class="selected-pill">SEÇİLİ</span>' : ''}
                    </div>
                    <div class="nation-skill">⭐ ${n.skillName}</div>

                  </button>
                `;
              })
              .join('')}
          </div>

          </section><section><article class="card dossier"><h2>${country.name}</h2><b>${country.doctrine.name}</b>
          <p>${country.skillSummary}</p><p>${nationTechSummary[nid]}</p>
          <div>${Object.values(UNIT_TYPES).filter(u=>u.nationId===nid).map(u=>`<span class="badge">${u.name}</span>`).join(' ')}</div>
          <p>💰 ${resources[0]} altın　👥 ${resources[1]} insan gücü　⚙ ${resources[2]} sanayi</p></article>
          <div class="subhead">3. Yapay Zekâ Zorluğu</div>
          <div class="diff-grid">
            ${(['easy', 'normal', 'hard', 'imperial'] as Difficulty[])
              .map((d) => {
                const info = DIFF_LABELS[d];
                return `
                  <button data-pick-diff="${d}" class="btn diff-btn ${mv.selectedDifficulty === d ? 'active' : ''}">
                    <strong>${info.name}</strong>
                    <small>${info.desc}</small>
                  </button>
                `;
              })
              .join('')}
          </div>

          </section></div><button id="setup-start" class="btn end-turn-btn full-btn" style="margin-top:14px; padding:11px">
            ⚔ ${NATIONS[mv.selectedNation].name} ile Seferi Başlat ▶
          </button>
        </div>
      `;

      mainEl.querySelectorAll<HTMLButtonElement>('[data-era]').forEach(b=>b.onclick=()=>cb.onPickEra(Number(b.dataset.era) as 1|2|3|4));
      document.getElementById('setup-back')?.addEventListener('click', cb.onGoHome);
      document.getElementById('setup-start')?.addEventListener('click', cb.onStartCampaign);
      mainEl.querySelectorAll<HTMLButtonElement>('button[data-pick-sc]').forEach((b) => {
        b.addEventListener('click', () => cb.onPickScenario(b.dataset.pickSc as ScenarioId));
      });
      mainEl.querySelectorAll<HTMLButtonElement>('button[data-pick-nation]').forEach((b) => {
        b.addEventListener('click', () => cb.onPickNation(b.dataset.pickNation as PlayableNationId));
      });
      mainEl.querySelectorAll<HTMLButtonElement>('button[data-pick-diff]').forEach((b) => {
        b.addEventListener('click', () => cb.onPickDifficulty(b.dataset.pickDiff as Difficulty));
      });
    }
  }

  // 2) Oyun İçi Sistem / Duraklatma Menüsü
  if (!mv.pauseOpen || mv.screen !== 'none') {
    pauseEl.classList.add('hidden');
  } else {
    pauseEl.classList.remove('hidden');
    pauseEl.innerHTML = `
      <div class="modal-card pause-card">
        <div class="modal-header">
          <div>
            <h2>☰ Oyun Menüsü</h2>
            <div class="muted">${NATIONS[state.playerNationId].name} • ${state.year} • Tur ${state.turn} • ${DIFF_LABELS[state.difficulty].name}</div>
          </div>
          <button id="pm-resume-x" class="btn secondary small">✕</button>
        </div>
        <div class="pause-actions">
          <button id="pm-resume" class="btn end-turn-btn full-btn">▶ Oyuna Dön</button>
          <button id="pm-save" class="btn cmd-btn full-btn">💾 Oyunu Kaydet</button>
          <button id="pm-load" class="btn secondary full-btn" ${mv.saveMeta ? '' : 'disabled'}>📂 Kayıttan Yükle</button>
          <button id="pm-speed" class="btn secondary full-btn">⏩ Animasyon hızı: <strong>${SPEED_LABEL[mv.animSpeed]}</strong></button>
          <button id="pm-reinforce" class="btn secondary full-btn">✚ Otomatik takviye: <strong>${REINFORCE_LABEL[state.nations[state.playerNationId].autoReinforceMode ?? 'all']}</strong></button>
          <button id="pm-grid" class="btn secondary full-btn">🗺 Altıgen Izgara: <strong>${mv.showHexGrid ? 'Solgun (Açık)' : 'Gizli (Saf Harita)'}</strong></button>
          <button id="pm-guide" class="btn secondary full-btn">📖 Komuta Rehberi</button>
          <button id="pm-restart" class="btn secondary full-btn">↺ Seferi Yeniden Başlat</button>
          <button id="pm-home" class="btn danger full-btn">🏛 Ana Menüye Dön</button>
        </div>
      </div>
    `;
    document.getElementById('pm-resume')?.addEventListener('click', cb.onResumeGame);
    document.getElementById('pm-resume-x')?.addEventListener('click', cb.onResumeGame);
    document.getElementById('pm-save')?.addEventListener('click', cb.onSaveGame);
    document.getElementById('pm-load')?.addEventListener('click', cb.onLoadGame);
    document.getElementById('pm-speed')?.addEventListener('click', cb.onCycleAnimSpeed);
    document.getElementById('pm-reinforce')?.addEventListener('click', cb.onCycleReinforce);
    document.getElementById('pm-grid')?.addEventListener('click', cb.onToggleHexGrid);
    document.getElementById('pm-guide')?.addEventListener('click', cb.onToggleGuide);
    document.getElementById('pm-restart')?.addEventListener('click', cb.onRestartCampaign);
    document.getElementById('pm-home')?.addEventListener('click', cb.onReturnToMainMenu);
  }

  // 3) Komuta Rehberi Modalı
  if (!mv.guideOpen) {
    guideEl.classList.add('hidden');
  } else {
    guideEl.classList.remove('hidden');
    guideEl.innerHTML = `
      <div class="modal-card" style="width:760px">
        <div class="modal-header">
          <div>
            <h2>📖 Komuta Rehberi — Demir ve Barut</h2>
            <div class="muted">Önce nasıl kazanıldığı, altında ayrıntılar</div>
          </div>
          <button id="guide-close" class="btn secondary small">Kapat ✕</button>
        </div>
        <div class="guide-grid">
          <div class="dip-box">
            <div class="subhead" style="margin-top:0">🏆 Nasıl kazanılır</div>
            <p class="guide-p">• <strong>Tur sınırı varsa:</strong> Son turun sonunda en yüksek puanlı ülke kazanır. Canlı maç ve Kısa Sefer 40, Ren Sınırı 25, Hızlı Muharebe 15 turdur.</p>
            <p class="guide-p">• <strong>Puan:</strong> Şehir seviyesi başına ${SCORE_RULES.cityLevel}, başkent başına ${SCORE_RULES.capital}, canı tam birlik başına ${SCORE_RULES.healthyUnit}, her ${SCORE_RULES.goldPerPoint} altına 1.</p>
            <p class="guide-p">• <strong>Her oyunda:</strong> Bütün başkentleri alan hemen kazanır. Başkenti düşen ülke, şehri ve ordusu kaldıkça 3 tur daha direnir.</p>
            <p class="guide-p">Hedefin ve sıran haritanın sol üstünde yazar.</p>
          </div>
          <div class="dip-box">
            <div class="subhead" style="margin-top:0">📋 Bir turda ne yapılır</div>
            <p class="guide-p">1. <strong>Ordular:</strong> Orduya, sonra mavi kareye tıkla. Kırmızı halkalı düşmana tıklarsan saldırır.</p>
            <p class="guide-p">2. <strong>Araştırma:</strong> Teknoloji ekranında bir araştırma seçili olsun.</p>
            <p class="guide-p">3. <strong>Şehirler:</strong> Bina kur, asker al. Şehirde ordu varken asker alınamaz, önce orduyu çıkar.</p>
            <p class="guide-p">4. <strong>Diplomasi:</strong> Gelen teklifleri yanıtla, gerekirse barış iste.</p>
            <p class="guide-p">5. <strong>Turu bitir.</strong> Canlı maçta süre dolunca tur kendiliğinden biter.</p>
          </div>
          <div class="dip-box">
            <div class="subhead" style="margin-top:0">⚔ Savaş & Duruşlar</div>
            <p class="guide-p">• <strong>Karşı Ateş:</strong> Yakın çatışmada savunan tam güçle karşılık verir. Süvari tek vuruşta savunanın canının %30’unu alırsa karşılık %60’a iner. 2–3 kareden vuran topçuya piyade karşılık veremez.</p>
            <p class="guide-p">• <strong>Kare Düzeni:</strong> Süvariden %${Math.round((1 - COMBAT_V4.squareVsCavalryDamageMult) * 100)} daha az, topçudan %${Math.round((COMBAT_V4.squareVsArtilleryDamageMult - 1) * 100)} daha çok hasar alır.</p>
            <p class="guide-p">• <strong>Çevirme & Bozgun:</strong> 2 yönden sarılan birlik %10, 3 veya daha çok yönden sarılan %20 fazla hasar alır. Moral ${COMBAT_V4.lowMoraleRoutThreshold}’nin altında bozgun başlayabilir, 0’da birlik kontrol dışı geri çekilir.</p>
            <p class="guide-p">• <strong>Temas (yalnızca canlı maç):</strong> Savaştığın bir düşman kara birliğine bitişik birlik temastadır. Turda en çok 1 kare yürür ve ayrılırken canının %10’unu kaybeder. Saldırmak bedelsizdir.</p>
          </div>
          <div class="dip-box">
            <div class="subhead" style="margin-top:0">📦 3’lü İkmal & Arazi Fethi</div>
            <p class="guide-p">• <strong>Stok (3/3):</strong> İkmal hattı kesilince ilk 2 tur can kaybı olmaz (Sarı). 3. turda Kırmızı yıpranma başlar.</p>
            <p class="guide-p">• <strong>Adım Adım Fetih:</strong> Süvari ve piyadeler yürüdükleri rota üzerindeki her ara kareyi ele geçirir.</p>
            <p class="guide-p">• <strong>Yeni Üsler:</strong> Ele geçirilen şehir 2 turda (liman 1 turda) yeni ikmal üssüne dönüşür.</p>
          </div>
          <div class="dip-box">
            <div class="subhead" style="margin-top:0">🏛 Şehir, Vergi & Teknoloji</div>
            <p class="guide-p">• <strong>Vergi Dengesi:</strong> Savaş/Olağanüstü vergi nakit getirir ama memnuniyet %30’un altına inerse isyan çıkabilir.</p>
            <p class="guide-p">• <strong>4 Çağ İlerleme:</strong> Bilim puanıyla Çağ I → II → III → IV teknolojilerini ve ulusuna özel gelişmeleri aç.</p>
          </div>
          <div class="dip-box">
            <div class="subhead" style="margin-top:0">🕊 Realpolitik & Kriz Kartları</div>
            <p class="guide-p">• <strong>Barış Kredisi:</strong> Savaş kazanımlarıyla kredi biriktir; 4 kademeli Barış Masasında şehir ilhakı veya tazminat seç.</p>
            <p class="guide-p">• <strong>Vatan Savunması & Rövanşizm:</strong> Koşullar sağlandığında açılır; önemli diplomatik krizlerle kışkırtılabilir.</p>
          </div>
        </div>
      </div>
    `;
    document.getElementById('guide-close')?.addEventListener('click', cb.onToggleGuide);
  }

  // 4) Zafer / Mağlubiyet Ekranı
  if (!state.winnerNationId || mv.screen !== 'none') {
    overEl.classList.add('hidden');
  } else {
    const won = state.winnerNationId === state.playerNationId;
    const player = state.nations[state.playerNationId];
    const ownedCities = Object.values(state.cities).filter((c) => c.nationId === state.playerNationId).length;
    const ending = campaignEnding(state);
    overEl.classList.remove('hidden');
    overEl.innerHTML = `
      <div class="modal-card gameover-card">
        <div class="gameover-badge ${won ? 'win' : 'lose'}">${won ? '🏆 ZAFER' : '☠ MAĞLUBİYET'}</div>
        <h2>${ending.title}</h2>
        <p class="event-desc">${ending.text}</p>
        <div class="stat-grid-3" style="margin:14px 0">
          <div class="mini-stat"><span>Toplam Tur</span><strong>${state.turn} (${state.year})</strong></div>
          <div class="mini-stat"><span>Şehirleriniz</span><strong>${ownedCities} / ${Object.keys(state.cities).length}</strong></div>
          <div class="mini-stat"><span>Teknoloji</span><strong>${player.unlockedTechs.length} (Çağ ${player.era})</strong></div>
        </div>
        <div class="btn-row" style="justify-content:center; margin-top:14px">
          ${mv.onlineRoom ? '<button id="go-quick" class="btn end-turn-btn">⚡ Yeni Maç Bul</button>' : '<button id="go-restart" class="btn end-turn-btn">↺ Tekrar Oyna</button>'}
          <button id="go-home" class="btn secondary">🏛 Ana Menüye Dön</button>
        </div>
      </div>
    `;
    document.getElementById('go-restart')?.addEventListener('click', cb.onRestartCampaign);
    document.getElementById('go-quick')?.addEventListener('click', () => cb.onQuickPlay(true));
    document.getElementById('go-home')?.addEventListener('click', cb.onReturnToMainMenu);
  }

  for (const el of [mainEl, pauseEl, guideEl, overEl]) if (!el.classList.contains('hidden')) paintIcons(el);
}
