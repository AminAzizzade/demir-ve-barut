import { d2Icon, ensureDivanSprite } from './divanSprite.js';

/** Altın kaynak simgelerinin /assets/divan2/icons.webp içindeki sırası (4 sütun) */
const RES_INDEX = { gold: 0, food: 1, manpower: 2, industry: 3, science: 4 } as const;
export type ResourceIcon = keyof typeof RES_INDEX;
const RES_LABEL: Record<ResourceIcon, string> = { gold: 'altın', food: 'erzak', manpower: 'insan gücü', industry: 'sanayi', science: 'bilim' };

export function resIcon(res: ResourceIcon): string {
  const i = RES_INDEX[res];
  return `<span class="d2-pic icons res-i" style="background-size:400% 400%;background-position:${((i % 4) * 100) / 3}% ${(Math.floor(i / 4) * 100) / 3}%" aria-hidden="true"></span>`;
}

/** Maliyeti simge ve sayıyla yazar: kese 180, insan 65, çark 28, saat 2 tur */
export function costHtml(cost: Partial<Record<ResourceIcon, number>>, turns?: number): string {
  const parts = (Object.keys(cost) as ResourceIcon[])
    .filter((r) => cost[r])
    .map((r) => `<span title="${cost[r]} ${RES_LABEL[r]}">${resIcon(r)}${cost[r]}</span>`);
  if (turns) parts.push(`<span>${d2Icon('clock', 14)}${turns} tur</span>`);
  return `<span class="cost">${parts.join('')}</span>`;
}

/** Metinlerdeki emojinin yerine çizilecek simge. Boş olan hiç gösterilmez. */
export const ICON_OF: Record<string, string> = {
  '🏰': 'castle', '👥': 'users', '🛡': 'shield', '🧱': 'brick-wall', '💰': 'coins', '🪙': 'coins', '⚔': 'swords', '⬆': 'circle-arrow-up',
  '⚓': 'anchor', '🏗': 'construction', '🌾': 'wheat', '🏆': 'trophy', '🎯': 'target', '📜': 'scroll-text', '⚡': 'bolt', '🎓': 'graduation-cap',
  '⏳': 'hourglass', '☠': 'circle-x', '💀': 'circle-x', '🕊': 'feather', '🔥': 'flame', '👑': 'crown', '⚠': 'triangle-alert', '⚖': 'scale',
  '🏛': 'landmark', '⭐': 'star', '🌟': 'sparkles', '💬': 'mail', '✔': 'check', '✅': 'circle-check', '✉': 'mail', '✖': 'x',
  '🕯': 'flame', '🩹': 'heart', '📯': 'scroll', '🤝': 'handshake', '🚩': 'flag', '🌿': 'feather', '🌲': 'feather', '☀': 'sun', '🍂': 'wind',
  '❄': 'sparkles', '⚙': 'settings', '📚': 'book-open', '🟡': 'circle-alert', '💥': 'crosshair', '🧭': 'compass', '🌊': 'waves', '🏭': 'factory',
  '🔧': 'hammer', '🔨': 'hammer', '🔒': 'lock-keyhole', '💣': 'flame', '📋': 'list-checks', '🥾': 'footprints', '📦': 'package', '⛵': 'ship',
  '🚢': 'ship', '🪖': 'shield', '🐎': 'swords', '🎖': 'medal', '🏅': 'medal', '↩': 'undo-2', '🔴': 'circle-alert', '📘': 'book-open',
  '💔': 'heart', '🌐': 'globe', '🌍': 'globe', '💾': 'book-marked', '📖': 'book-open', '⏱': 'timer', '♟': 'layout-grid', '🔄': 'rotate-ccw',
  '🚪': 'circle-arrow-right', '👤': 'circle-user-round', '🟢': 'circle-check', '⚪': 'circle-dashed', '🔗': 'network', '▶': 'circle-play',
  '📂': 'library', '⏩': 'wind', '🗺': 'map', '🏹': 'crosshair', '🚂': 'train-front', '🚆': 'train-front', '🌙': 'moon', '🦅': 'crown',
  '🪶': 'feather', '🏦': 'wallet', '🚜': 'wheat', '🏚': 'building-2', '💧': 'waves', '🥫': 'package', '📐': 'pen-tool', '↔': 'arrow-right-left',
  '🚫': 'ban', '📤': 'arrow-up-right', '🏕': 'mountain', '⏸': 'circle-pause', '✝': '', '☦': '', '☪': '',
};
const EMOJI = new RegExp(`(${Object.keys(ICON_OF).join('|')})\\uFE0F?`, 'u');

/** Yazının içindeki emojileri aynı çizgi simgelerle değiştirir. Düğmelere bağlı olaylar bozulmaz. */
export function paintIcons(root: Element | null): void {
  if (!root || !EMOJI.test(root.textContent ?? '')) return;
  ensureDivanSprite();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const found: Text[] = [];
  while (walker.nextNode()) if (EMOJI.test(walker.currentNode.nodeValue ?? '')) found.push(walker.currentNode as Text);
  const holder = document.createElement('div');
  for (const text of found) {
    const parts = document.createDocumentFragment();
    // split, yakalanan emojileri de tek numaralı sıralarda verir
    (text.nodeValue ?? '').split(new RegExp(EMOJI, 'u')).forEach((part, i) => {
      if (i % 2 === 0) return void (part && parts.append(part));
      if (!ICON_OF[part]) return;
      // Sarmalayıcı kalmasın: panellerin span kuralları simgeyi bozar
      holder.innerHTML = d2Icon(ICON_OF[part], 16);
      const svg = holder.firstElementChild!;
      svg.classList.add('ic');
      parts.append(svg);
    });
    text.replaceWith(parts);
  }
}
