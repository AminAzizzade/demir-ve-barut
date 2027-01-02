import { NATIONS } from '../data/nations.js';
import type { OnlinePlayerInfo, OnlineRoomSnapshot } from '../net/multiplayer.js';
import { escapeHtml } from './html.js';

export type PlayerStatus = { text: string; kind: 'play' | 'ready' | 'wait' | 'lost' };

/** Oyuncunun şu anki durumu. Ülkesini yapay zekâ yönetiyorsa ve bağlıysa devleti yıkılmıştır. */
export function playerStatus(room: Pick<OnlineRoomSnapshot, 'mode' | 'activeNationId'>, p: OnlinePlayerInfo): PlayerStatus {
  if (!p.connected) return { text: p.bot ? 'Yapay zekâ oynuyor' : 'Bağlantısı koptu', kind: 'lost' };
  if (p.bot) return { text: 'Devleti yıkıldı', kind: 'lost' };
  if (room.mode === 'live') return p.ready ? { text: 'Hazır', kind: 'ready' } : { text: 'Oynuyor', kind: 'play' };
  return p.nationId === room.activeNationId ? { text: 'Sıra onda', kind: 'play' } : { text: 'Bekliyor', kind: 'wait' };
}

export function playerRows(room: OnlineRoomSnapshot): string {
  return room.players
    .map((p) => {
      const nation = p.nationId ? NATIONS[p.nationId] : null;
      const st = playerStatus(room, p);
      return `<button class="pl-row" data-player-nation="${escapeHtml(p.nationId ?? '')}" title="Haritada göster">
        <i class="pl-dot" style="background:${nation?.color ?? '#64748b'}"></i>
        <span class="pl-who"><strong>${escapeHtml(p.name)}${p.isMe ? ' (sen)' : ''}</strong><small>${nation?.name ?? 'Ülkesiz'}</small></span>
        <span class="pl-state ${st.kind}">${p.isMe && st.kind === 'play' && room.mode !== 'live' ? 'Sıra sende' : st.text}</span>
      </button>`;
    })
    .join('');
}

export function renderPlayers(room: OnlineRoomSnapshot | null, cb: { onPick: (nationId: string) => void; onClose: () => void }): void {
  const box = document.getElementById('players-box')!;
  box.classList.toggle('hidden', !room);
  if (!room) return;
  const scroll = box.querySelector('.pl-list')?.scrollTop ?? 0;
  box.innerHTML = `<div class="pl-head"><strong>Oyuncular</strong><button id="pl-close" aria-label="Oyuncuları kapat">✕</button></div>
    <div class="pl-list">${playerRows(room)}</div>`;
  box.querySelector('.pl-list')!.scrollTop = scroll;
  box.querySelector('#pl-close')!.addEventListener('click', cb.onClose);
  for (const row of box.querySelectorAll<HTMLElement>('[data-player-nation]')) {
    row.addEventListener('click', () => cb.onPick(row.dataset.playerNation!));
  }
}
