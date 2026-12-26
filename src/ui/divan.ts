export const art = (key: string) => `/assets/divan/${key}.webp`;
export const icon = (key: string) => `<img class="di" alt="" src="${art(key)}">`;
export const signed = (n: number) => (n > 0 ? '+' : '') + n;
export const meter = (n: number) => `<div class="d-meter"><div style="width:${Math.min(100, Math.max(0,n))}%"></div></div>`;

export function heading(title: string, id: string, active: string, tabs: string[][]) {
  return `<header class="d-head"><strong>${icon(id==='dip'?'crest':'eagle')}${title}</strong>
    ${tabs.map(([key,name,pic])=>`<button data-${id}tab="${key}" aria-pressed="${active===key}">${icon(pic)}${name}</button>`).join('')}
    <button id="${id}-close" aria-label="Kapat">×</button></header>`;
}

// Keep the selected card visible when swapping a detail pane.
export function repaint(root: HTMLElement, render: () => void) {
  const positions = Array.from(root.querySelectorAll('.scroll-d'), el => [el.scrollLeft, el.scrollTop]);
  render();
  root.querySelectorAll('.scroll-d').forEach((el,i) => {
    if (positions[i]) el.scrollTo(positions[i][0], positions[i][1]);
  });
}

