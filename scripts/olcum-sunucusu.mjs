// Oyun sunucusunu ölçüm satırları yazarak çalıştırır: `#OLCUM {json}`. Oyunun kendisini değiştirmez.
// Doğrudan değil, scripts/mac-denemesi.mjs üzerinden kullanılır.
import { RoomManager } from '../server/rooms.mjs';

const say = (data) => console.log(`#OLCUM ${JSON.stringify(data)}`);

let depth = 0;
function measure(name, kind) {
  const original = RoomManager.prototype[name];
  RoomManager.prototype[name] = function (...args) {
    if (depth) return original.apply(this, args);
    depth++;
    const room = typeof args[0] === 'string' ? this.rooms.get(args[0]) : args[0];
    const turn = room?.engine?.state.turn;
    const cpu = process.cpuUsage();
    const start = performance.now();
    try {
      return original.apply(this, args);
    } finally {
      depth--;
      const used = process.cpuUsage(cpu);
      say({ kind: kind(args, room, turn), ms: performance.now() - start, cpuMs: (used.user + used.system) / 1000 });
    }
  };
}
// Son hazır oyuncunun `endTurn` komutu canlı turu da kapatır. Süre dolunca finishLiveRound ve expireTurn doğrudan çağrılır.
measure('handleAction', ([, , method], room, turn) =>
  method === 'endTurn' && (room?.mode === 'turn' || room?.engine.state.turn !== turn) ? 'turBitir' : 'komut');
measure('finishLiveRound', () => 'turBitir');
measure('expireTurn', () => 'turBitir');

setInterval(() => say({ kind: 'bellek', rssMb: process.memoryUsage().rss / 1048576 }), 1000).unref();

await import('../server.mjs');
