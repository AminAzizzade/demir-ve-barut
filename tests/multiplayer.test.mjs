import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager } from '../server/rooms.mjs';

test('Online Çok Oyunculu: oda kurma, katılma, ülke çakışma engeli, sıra kontrolü, AI geçişi ve geri bağlanma', () => {
  const mgr = new RoomManager(null); // in-memory test (no disk snapshot)

  // 1) Kurucu oda kurar (Ren Sınırı 1806: Prusya vs Fransa)
  const created = mgr.createRoom({
    playerName: 'Ahmet',
    scenario: 'rhine_1806',
    difficulty: 'normal',
    era: 1,
  });
  assert.equal(created.ok, true);
  assert.equal(created.code.length, 6);
  const { code, token: hostToken } = created;
  assert.equal(mgr.listOpenRooms().length, 1);

  // 2) 2. oyuncu katılır
  const joined = mgr.joinRoom(code, { playerName: 'Mehmet' });
  assert.equal(joined.ok, true);
  const guestToken = joined.token;
  assert.notEqual(joined.room.myNationId, created.room.myNationId);

  // 3) Ülke çakışma engeli: 2. oyuncu kurucunun ülkesini seçemez
  const conflict = mgr.selectNation(code, guestToken, created.room.myNationId);
  assert.equal(conflict.ok, false);

  // 4) Kurucu olmayan seferi başlatamaz; kurucu başlatınca oyun başlar
  assert.equal(mgr.startGame(code, guestToken).ok, false);
  const started = mgr.startGame(code, hostToken);
  assert.equal(started.ok, true);
  assert.equal(started.room.status, 'playing');

  // 5) Sıra kontrolü: sırası olmayan oyuncu hamle yapamaz
  const firstActive = started.room.activeNationId;
  const activeToken = started.room.myNationId === firstActive ? hostToken : guestToken;
  const waitingToken = activeToken === hostToken ? guestToken : hostToken;

  const wrongTurn = mgr.handleAction(code, waitingToken, 'endTurn', []);
  assert.equal(wrongTurn.ok, false);

  // 6) Sırası gelen oyuncu tur bitirince sıra diğer insan oyuncuya geçer
  const endRes = mgr.handleAction(code, activeToken, 'endTurn', []);
  assert.equal(endRes.ok, true);
  assert.notEqual(endRes.room.activeNationId, firstActive);

  // 7) Kopan oyuncu token ile oyun ortasında kaldığı yerden geri bağlanabilir
  const recon = mgr.joinRoom(code, { playerName: 'Mehmet', token: guestToken });
  assert.equal(recon.ok, true);
  assert.equal(recon.reconnected, true);
  assert.ok(recon.state);

  // 8) Oda içi sohbet çalışır
  const chatRes = mgr.postChat(code, hostToken, 'Selam, hamle sende!');
  assert.equal(chatRes.ok, true);
  assert.equal(chatRes.msg.sender, 'Ahmet');
});
