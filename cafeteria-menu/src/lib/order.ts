// src/lib/order.ts
import type { OrderItem } from '@/types';
import type { IngredientLine } from '@/lib/shopping';

/** Reçete birimini sipariş birimine çevirir: g→kg, ml→L, adet→Adet; bilinmeyenler Adet olur. */
export function ingredientToOrderItem(line: IngredientLine): OrderItem {
  const up = (q: number) => Math.ceil(q * 100) / 100;
  switch (line.unit) {
    case 'g': return { name: line.name, qty: up(line.qty / 1000), unit: 'kg' };
    case 'kg': return { name: line.name, qty: up(line.qty), unit: 'kg' };
    case 'ml': return { name: line.name, qty: up(line.qty / 1000), unit: 'L' };
    case 'L': return { name: line.name, qty: up(line.qty), unit: 'L' };
    case 'paket': return { name: line.name, qty: up(line.qty), unit: 'Paket' };
    case 'kutu': return { name: line.name, qty: up(line.qty), unit: 'Kutu' };
    default: return { name: line.name, qty: up(line.qty), unit: 'Adet' };
  }
}

export const fmtOrderQty = (q: number) => (Number.isInteger(q) ? String(q) : String(parseFloat(q.toFixed(2))).replace('.', ','));

export function orderToText(items: OrderItem[], date = new Date()): string {
  const dateStr = date.toLocaleDateString('tr-TR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const lines = items.map((o) => `  ${fmtOrderQty(o.qty)} ${o.unit.padEnd(6)} ${o.name}`);
  const rule = '─'.repeat(32);
  return `HAFTALIK SİPARİŞ\n${dateStr}\n${rule}\n${lines.join('\n')}\n${rule}\nToplam: ${items.length} ürün`;
}

/**
 * Listedeki `index`. kalemin adını, miktarını ve/veya birimini değiştirir; yeni bir liste döner (girdi değişmez).
 * - Geçersiz miktar (≤ 0, sayı değil), boş ad ya da geçersiz indeks: liste aynen döner.
 * - Ad baştaki/sondaki boşluklardan arındırılır, art arda boşluklar teke iner.
 * - Miktar 2 ondalığa yuvarlanır.
 * - Ad ya da birim değişince aynı ürün + birim zaten listedeyse iki kalem birleşir (miktarlar toplanır).
 */
export function updateOrderItemAt(items: OrderItem[], index: number, patch: { name?: string; qty?: number; unit?: string }): OrderItem[] {
  const current = items[index];
  if (!current) return items;
  const name = patch.name === undefined ? current.name : patch.name.trim().replace(/\s+/g, ' ');
  if (!name) return items;
  const qty = patch.qty === undefined ? current.qty : Math.round(patch.qty * 100) / 100;
  if (!Number.isFinite(qty) || qty <= 0) return items;
  const unit = patch.unit ?? current.unit;
  const same = (a: OrderItem) => a.name.toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR') && a.unit === unit;
  const twin = items.findIndex((o, i) => i !== index && same(o));
  if (twin >= 0) {
    return items
      .map((o, i) => (i === twin ? { ...o, qty: Math.round((o.qty + qty) * 100) / 100 } : o))
      .filter((_, i) => i !== index);
  }
  return items.map((o, i) => (i === index ? { ...o, name, qty, unit } : o));
}
