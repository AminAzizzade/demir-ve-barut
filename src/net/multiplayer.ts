import { Difficulty, GameState } from '../core/types.js';
import { VisualActionEvent } from '../core/engine.js';
import { ScenarioId } from '../ui/menus.js';

export interface OnlinePlayerInfo {
  name: string;
  nationId: string | null;
  connected: boolean;
  isHost: boolean;
  isMe: boolean;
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
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  createdAt: number;
}

export interface SavedOnlineSession {
  code: string;
  token: string;
  playerName: string;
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
  onState: (room: OnlineRoomSnapshot, state: GameState, visualEvents: VisualActionEvent[]) => void;
  onChat: (msg: OnlineChatMessage, room: OnlineRoomSnapshot) => void;
  onConnectionChange: (connected: boolean) => void;
}

export class MultiplayerClient {
  public code: string | null = null;
  public token: string | null = null;
  public room: OnlineRoomSnapshot | null = null;
  public connected = false;
  private es: EventSource | null = null;
  private handlers: MultiplayerHandlers;

  constructor(handlers: MultiplayerHandlers) {
    this.handlers = handlers;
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
    era: 1 | 2 | 3 | 4
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerName, scenario, difficulty, era }),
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
  ): Promise<{ ok: boolean; error?: string; reconnected?: boolean; state?: GameState | null }> {
    try {
      const cleanCode = code.trim().toUpperCase();
      const res = await fetch(`/api/rooms/${encodeURIComponent(cleanCode)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerName, token: existingToken }),
      });
      const data = await res.json();
      if (!data.ok) return { ok: false, error: data.error ?? 'Odaya katılınamadı.' };
      this.code = data.code;
      this.token = data.token;
      this.room = data.room;
      saveOnlineSession({ code: data.code, token: data.token, playerName: data.room?.myName ?? playerName });
      this.connectStream();
      if (data.state) {
        this.handlers.onState(data.room, data.state, []);
      } else {
        this.handlers.onRoom(data.room);
      }
      return { ok: true, reconnected: Boolean(data.reconnected), state: data.state ?? null };
    } catch {
      return { ok: false, error: 'Sunucuya bağlanılamadı.' };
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
      if (data.state) this.handlers.onState(data.room, data.state, []);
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
      this.room = data.room;
      if (data.state) {
        this.handlers.onState(data.room, data.state, data.visualEvents ?? []);
      }
      return { ok: true, result: data.result };
    } catch {
      return { ok: false, error: 'Sunucu yanıt vermedi.' };
    }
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
    this.connected = false;
    if (clearSaved) saveOnlineSession(null);
    this.handlers.onConnectionChange(false);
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

    es.onopen = () => {
      this.connected = true;
      this.handlers.onConnectionChange(true);
    };
    es.onerror = () => {
      this.connected = false;
      this.handlers.onConnectionChange(false);
    };
    es.addEventListener('sync', (ev) => {
      const data = JSON.parse((ev as MessageEvent).data);
      this.room = data.room;
      if (data.state) this.handlers.onState(data.room, data.state, data.visualEvents ?? []);
      else this.handlers.onRoom(data.room);
    });
    es.addEventListener('room', (ev) => {
      const data = JSON.parse((ev as MessageEvent).data);
      this.room = data.room;
      this.handlers.onRoom(data.room);
    });
    es.addEventListener('state', (ev) => {
      const data = JSON.parse((ev as MessageEvent).data);
      this.room = data.room;
      if (data.state) this.handlers.onState(data.room, data.state, data.visualEvents ?? []);
    });
    es.addEventListener('chat', (ev) => {
      const data = JSON.parse((ev as MessageEvent).data);
      this.room = data.room;
      this.handlers.onChat(data.msg, data.room);
    });
  }
}
