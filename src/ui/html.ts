const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

const written = new WeakMap<HTMLElement, string>();

/** İçeriği yalnızca değiştiyse yazar. Yazdıysa true döner: düğmeler yenilenmiştir, olayları yeniden bağlanmalıdır. */
export function setHtml(el: HTMLElement, html: string): boolean {
  if (written.get(el) === html) return false;
  written.set(el, html);
  el.innerHTML = html;
  return true;
}

/** İçerik başka yoldan değiştirildi: sonraki setHtml yeniden yazar */
export function forgetHtml(el: HTMLElement): void {
  written.delete(el);
}

/** Oyuncuların yazdığı metinleri innerHTML içine koymadan önce zararsız hâle getirir. */
export function escapeHtml(text: unknown): string {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c]);
}
