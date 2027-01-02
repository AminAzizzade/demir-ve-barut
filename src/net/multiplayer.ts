import { Difficulty, GameState } from '../core/types.js';
import { VisualActionEvent } from '../core/engine.js';
import { ScenarioId } from '../ui/menus.js';
import { applyStatePatch, StatePatch } from './statePatch.js';

/** 'turn': herkes sırayla oynar. 'live': herkes aynı anda, süreli turlarda oynar. */
export type OnlineMode = 'turn' | 'live';

export interface OnlinePlayerInfo {
  name: string;
  nationId: string | null;
  connected: boolean;
  isHost: boolean;
  isMe: boolean;
  /** Canlı modda turunu bitirdi mi */
  ready: boolean;
  /** Ülkesini şu an yapay zekâ yönetiyor (bağlantısı koptu veya elendi) */
  bot: boolean;
}

export interface OnlineChatMessage {
  id: string;
  sender: string;
  nationId: string | null;
  text: string;
  ts: number;
}

export interface OnlineRoomSnapshot {
  code: string;
  scenario: ScenarioId;
  difficulty: Difficulty;
  era: 1 | 2 | 3 | 4;
  mode: OnlineMode;
  /** Sıra tabanlı modda tur süresi (saniye). 0: sınırsız */
  turnLimit: number;
  /** Hemen Oyna maçı: dileyen herkes katılabilir */
  quick: boolean;
  /** Turun kalan süresi. Süre işlemiyorsa null */
  roundMsLeft: number | null;
  status: 'lobby' | 'playing' | 'finished';
  version: number;
  isHost: boolean;
  myNationId: string | null;
  myName: string | null;
  playableNations: string[];
  players: OnlinePlayerInfo[];
  activeNationId: string | null;
  activePlayerName: string | null;
  isMyTurn: boolean;
  chat: OnlineChatMessage[];
}

export interface OpenRoomSummary {
  code: string;
  scenario: ScenarioId;
  difficulty: Difficulty;
  mode: OnlineMode;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  createdAt: number;
}

export interface SavedOnlineSession {
  code: string;
  token: string;
  playerName: string;
  /** Hemen Oyna maçı */
  quick?: boolean;
}

const MP_SESSION_KEY = 'demir_ve_barut_mp_session_v1';

export function loadSavedOnlineSession(): SavedOnlineSession | null {
  try {
    const raw = localStorage.getItem(MP_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.code && parsed?.token) return parsed;
  } catch {
    // ignore
  }
  return null;
}

export function saveOnlineSession(session: SavedOnlineSession | null): void {
  try {
    if (!session) localStorage.removeItem(MP_SESSION_KEY);
    else localStorage.setItem(MP_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export interface MultiplayerHandlers {
  onRoom: (room: OnlineRoomSnapshot) => void;
  /** `actorNationId`: hamleyi yapan oyuncunun ülkesi. Tur geçişinde ve ilk yüklemede null */
  onState: (room: OnlineRoomSnapshot, state: GameState, visualEvents: VisualActionEvent[], actorNationId: string | null) => void;
  onChat: (msg: OnlineChatMessage, room: OnlineRoomSnapshot) => void;
  onConnectionChange: (connected: boolean) => void;
  /** Maç sunucuda artık yok (sona erdi veya sunucu yeniden başladı) */
  onRoomLost: () => void;
  /** Oyun çok sayıda sekmede açıldı, sunucu bu sekmeyi bıraktı */
  onReplaced: () => void;
}

/** Render'ın ücretsiz planı 15 dakika yeni istek gelmezse sunucuyu kapatır. Açık olay akışı istek sayılmaz. */
export const KEEP_AWAKE_MS = 4 * 60_000;

const NETWORK_ERROR = 'Sunucuya bağlanılamadı.';
const TOO_MANY = 429;
/** Sunucu 10 saniyede bir ses verir. Telefon ağ değiştirince tarayıcı kopan akışı dakikalarca fark etmeyebilir. */
export const SILENCE_MS = 25_000;
/** Akış susmuşsa düğmeler bundan uzun kilitli kalmaz */
const STATE_WAIT_MS = 2000;

export class MultiplayerClient {
  public code: string | null = null;
  public token: string | null = null;
  public room: OnlineRoomSnapshot | null = null;
  public connected = false;
  /** Maçtayken bağlantı koptu, yeniden bağlanılıyor */
  public lost = false;
  private heardAt = 0;
  /** Canlı turun bu cihazın saatine göre bitişi */
  public roundEndsAt: number | null = null;
  private raw: GameState | null = null;
  private rev = -1;
  private es: EventSource | null = null;
  private handlers: MultiplayerHandlers;

  constructor(handlers: MultiplayerHandlers) {
    this.handlers = handlers;
    window.setInterval(() => {
      // Menüde ve lobide istek gitmez, yoksa aylık ücretsiz süre boşa harcanır
      if (this.isActive() && this.room?.status === 'playing') void fetch('/healthz', { cache: 'no-store' }).catch(() => undefined);
    }, KEEP_AWAKE_MS);
    window.setInterval(() => {
      if (this.es && Date.now() - this.heardAt > SILENCE_MS) this.reconnect();
    }, 5000);
    window.addEventListener('offline', () => {
      if (this.es) this.setConnected(false);
    });
    window.addEventListener('online', () => {
      if (this.es && this.lost) this.reconnect();
    });
  }

  public isActive(): boolean {
    return Boolean(this.code && this.token && this.room);
  }

  public isPlaying(): boolean {
    return Boolean(this.isActive() && this.room && (this.room.status === 'playing' || this.room.status === 'finished'));
  }

  public isMyTurn(): boolean {
    return Boolean(this.isPlaying() && this.room?.isMyTurn);
  }

  public async listOpenRooms(): Promise<OpenRoomSummary[]> {
    try {
      const res = await fetch('/api/rooms', { cache: 'no-store' });
      const data = await res.json();
      return data?.ok ? (data.rooms ?? []) : [];
    } catch {
      return [];
    }
  }

  public async createRoom(
    playerName: string,
    scenario: ScenarioId,
    difficulty: Difficulty,
    era: 1 | 2 | 3 | 4,
    mode: OnlineMode,
    turnLimit: number
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerName, scenario, difficulty, era, mode, turnLimit }),
      });
      const data = await res.json();
      if (!data.ok) return { ok: false, error: data.error ?? 'Oda kurulamadı.' };
      this.code = data.code;
      this.token = data.token;
      this.room = data.room;
      saveOnlineSession({ code: data.code, token: data.token, playerName });
      this.connectStream();
      this.handlers.onRoom(data.room);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Sunucuya bağlanılamadı.' };
    }
  }

  public async joinRoom(
    code: string,
    playerName: string,
    existingToken?: string
  ): Promise<{ ok: boolean; error?: string; retry?: boolean; reconnected?: boolean; state?: GameState | null }> {
    try {
      const cleanCode = code.trim().toUpperCase();
      const res = await fetch(`/api/rooms/${encodeURIComponent(cleanCode)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerName, token: existingToken }),
      });
      const data = await res.json();
      if (!data.ok) return { ok: false, error: data.error ?? 'Odaya katılınamadı.', retry: res.status === TOO_MANY };
      this.code = data.code;
      this.token = data.token;
      this.room = data.room;
      saveOnlineSession({
        code: data.code,
        token: data.token,
        playerName: data.room?.myName ?? playerName,
        quick: Boolean(data.room?.quick),
      });
      this.connectStream();
      if (data.state) {
        this.receiveFull(data.room, data.state, data.rev);
      } else {
        this.handlers.onRoom(data.room);
      }
      return { ok: true, reconnected: Boolean(data.reconnected), state: data.state ?? null };
    } catch {
      return { ok: false, error: NETWORK_ERROR, retry: true };
    }
  }

  /** Açık bir maça girer, yoksa yeni maç açar. Yarım kalan Hemen Oyna maçı varsa ona döner. */
  public async quickPlay(playerName: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const saved = loadSavedOnlineSession();
      const res = await fetch('/api/quick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerName, code: saved?.code, token: saved?.token }),
      });
      const data = await res.json();
      if (!data.ok) return { ok: false, error: data.error ?? 'Maç bulunamadı.' };
      this.disconnect();
      this.code = data.code;
      this.token = data.token;
      this.room = data.room;
      saveOnlineSession({ code: data.code, token: data.token, playerName, quick: true });
      this.connectStream();
      this.receiveFull(data.room, data.state, data.rev);
      return { ok: true };
    } catch {
      return { ok: false, error: NETWORK_ERROR };
    }
  }

  /** Hemen Oyna maçını bırakır, ülke yapay zekâya geçer. */
  public async leaveQuick(): Promise<void> {
    const saved = loadSavedOnlineSession();
    this.disconnect(true);
    if (!saved?.quick) return;
    await fetch(`/api/rooms/${encodeURIComponent(saved.code)}/leave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: saved.token }),
    }).catch(() => undefined);
  }

  /** Sunucu akışı kalıcı olarak kapattı: ya sunucu yeniden başlıyor ya da maç artık yok. */
  private async recover(es: EventSource): Promise<void> {
    await new Promise((r) => window.setTimeout(r, 2500));
    if (this.es !== es || !this.code || !this.token) return;
    const res = await this.joinRoom(this.code, '', this.token);
    if (res.ok || this.es !== es) return;
    if (res.retry) void this.recover(es);
    else {
      this.disconnect(true);
      this.handlers.onRoomLost();
    }
  }

  public async selectNation(nationId: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.code || !this.token) return { ok: false, error: 'Aktif oda yok.' };
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(this.code)}/nation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: this.token, nationId }),
      });
      const data = await res.json();
      if (!data.ok) return { ok: false, error: data.error };
      this.room = data.room;
      this.handlers.onRoom(data.room);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Bağlantı hatası.' };
    }
  }

  public async startGame(): Promise<{ ok: boolean; error?: string }> {
    if (!this.code || !this.token) return { ok: false, error: 'Aktif oda yok.' };
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(this.code)}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: this.token }),
      });
      const data = await res.json();
      if (!data.ok) return { ok: false, error: data.error };
      this.room = data.room;
      this.receiveFull(data.room, data.state, data.rev);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Bağlantı hatası.' };
    }
  }

  public async sendAction(
    method: string,
    args: unknown[] = []
  ): Promise<{ ok: boolean; result?: unknown; error?: string }> {
    if (!this.code || !this.token) return { ok: false, error: 'Aktif oda yok.' };
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(this.code)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: this.token, method, args }),
      });
      const data = await res.json();
      if (!data.ok) return { ok: false, error: data.error };
      await this.waitForState(data.rev);
      return { ok: true, result: data.result };
    } catch {
      return { ok: false, error: 'Sunucu yanıt vermedi.' };
    }
  }

  /** Yeni durum akıştan, komutun yanıtından sonra gelebilir. O arada eski ekrana göre ikinci komut verilmesin diye beklenir. */
  private async waitForState(rev: number): Promise<void> {
    const until = Date.now() + STATE_WAIT_MS;
    while (this.rev < rev && this.code && Date.now() < until) await new Promise((r) => setTimeout(r, 20));
  }

  public async sendChat(text: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.code || !this.token) return { ok: false, error: 'Aktif oda yok.' };
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(this.code)}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: this.token, text }),
      });
      const data = await res.json();
      return data.ok ? { ok: true } : { ok: false, error: data.error };
    } catch {
      return { ok: false, error: 'Mesaj gönderilemedi.' };
    }
  }

  public disconnect(clearSaved = false): void {
    if (this.es) {
      this.es.close();
      this.es = null;
    }
    this.code = null;
    this.token = null;
    this.room = null;
    this.raw = null;
    this.rev = -1;
    this.roundEndsAt = null;
    this.connected = false;
    this.lost = false;
    if (clearSaved) saveOnlineSession(null);
    this.handlers.onConnectionChange(false);
  }

  private setRoom(room: OnlineRoomSnapshot): void {
    this.room = room;
    this.roundEndsAt = room.roundMsLeft === null ? null : Date.now() + room.roundMsLeft;
  }

  /** İstek yanıtı, olay akışından sonra gelmişse eskidir ve atlanır. */
  private receiveFull(room: OnlineRoomSnapshot, state: GameState | null, rev: number, force = false): void {
    if (!state || (!force && rev <= this.rev)) return;
    this.setRoom(room);
    this.raw = state;
    this.rev = rev;
    // Motor kendi kopyasını değiştirebilir. Farklar hep sunucudan gelen ham duruma uygulanır.
    this.handlers.onState(room, structuredClone(state), [], null);
  }

  private setConnected(on: boolean): void {
    this.connected = on;
    this.lost = !on;
    this.handlers.onConnectionChange(on);
  }

  private reconnect(): void {
    this.setConnected(false);
    this.connectStream();
  }

  private connectStream(): void {
    if (this.es) {
      this.es.close();
      this.es = null;
    }
    if (!this.code || !this.token) return;
    const url = `/api/rooms/${encodeURIComponent(this.code)}/events?token=${encodeURIComponent(this.token)}`;
    const es = new EventSource(url);
    this.es = es;
    this.heardAt = Date.now();
    for (const name of ['ping', 'sync', 'room', 'state', 'chat']) es.addEventListener(name, () => (this.heardAt = Date.now()));

    es.onopen = () => this.setConnected(true);
    es.onerror = () => {
      this.heardAt = Date.now(); // Tarayıcı zaten yeniden deniyor
      this.setConnected(false);
      if (es.readyState === EventSource.CLOSED) void this.recover(es);
    };
    // Aynı oyuncu başka sekmelerde açık. Yeniden bağlanmak onları kapatırdı.
    es.addEventListener('replaced', () => {
      this.disconnect();
      this.handlers.onReplaced();
    });
    es.addEventListener('sync', (ev) => {
      const data = JSON.parse((ev as MessageEvent).data);
      this.setRoom(data.room);
      if (data.state) this.receiveFull(data.room, data.state, data.rev, true);
      else this.handlers.onRoom(data.room);
    });
    es.addEventListener('room', (ev) => {
      const data = JSON.parse((ev as MessageEvent).data);
      this.setRoom(data.room);
      this.handlers.onRoom(data.room);
    });
    es.addEventListener('state', (ev) => {
      const data = JSON.parse((ev as MessageEvent).data);
      const patch = data.patch as StatePatch | undefined;
      if (!patch || !data.personal) return;
      if (patch.full) this.raw = {} as GameState;
      else if (!this.raw || patch.from !== this.rev) {
        this.connectStream(); // Arada bir fark kaçmış: tam durumu yeniden iste
        return;
      }
      applyStatePatch(this.raw, patch);
      Object.assign(this.raw, data.personal);
      this.rev = patch.to;
      this.setRoom(data.room);
      this.handlers.onState(data.room, structuredClone(this.raw), data.visualEvents ?? [], data.actorNationId ?? null);
    });
    es.addEventListener('chat', (ev) => {
      const data = JSON.parse((ev as MessageEvent).data);
      this.room = data.room;
      this.handlers.onChat(data.msg, data.room);
    });
  }
}
