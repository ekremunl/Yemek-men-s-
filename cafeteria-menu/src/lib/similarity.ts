// src/lib/similarity.ts
// Yemek adı benzerliği: "Mantarlı Tavuk Sote" ile "Mantarlı Et Sote" gibi yemeklerin art arda gelmesini önlemek için.
// Ad içindeki anlamlı sözcüklerin köküne bakar (bkz. nameStems); ek bir veri girmek gerekmez.
import type { FoodItem } from '@/types';
import { nameStems } from '@/lib/names';

/** 4 harfli ama ayırt edici sözcükler (nameStems 5+ harf arar). */
const SHORT_KEYWORDS = ['sote'];

/**
 * Benzerlik sayılmayan sözcük kökleri: et türü ve pişirme biçimi zaten ana yemek GRUBUNUN bilgisidir
 * (ör. iki tavuk yemeği "tavuk" ortak diye benzer sayılmaz; fark yaratan "mantarlı", "sote", "fasulye" gibi bileşen / yemek türüdür).
 */
const IGNORED_STEMS = new Set(['tavuk', 'dana', 'kuzu', 'hindi', 'kıyma', 'ızgar', 'fırın', 'pilic', 'piliç', 'kebap', 'kebab']);

/** Genel sözcük sayılıp benzerlikte yok sayılan ama öğün içinde tekrar etmemesi gereken tür sözcükleri. */
const TYPE_WORDS = ['salata', 'pilav', 'makarna'];

const lower = (text: string) => text.toLocaleLowerCase('tr-TR');

/** Yemeğin ayırt edici anahtarları (ad kökleri + varsa baskın bileşenler). */
export function dishKeys(item: Pick<FoodItem, 'name' | 'mainIngredients'>): Set<string> {
  const keys = new Set<string>(nameStems(item.name).filter((k) => !IGNORED_STEMS.has(k)));
  const words = lower(item.name).split(/[^a-zçğıöşüâîû]+/);
  SHORT_KEYWORDS.forEach((k) => words.includes(k) && keys.add(k));
  // Garnitür türü: "Mevsim Salata" ile "Salata", "Sade Pirinç Pilavı" ile "Mısırlı Pilav", "Makarna" ile "Salçalı Makarna" aynı tür sayılır.
  TYPE_WORDS.forEach((t) => words.some((w) => w.startsWith(t)) && keys.add(`tür:${t}`));
  (item.mainIngredients ?? []).forEach((ing) => nameStems(ing).filter((k) => !IGNORED_STEMS.has(k)).forEach((k) => keys.add(k)));
  return keys;
}

/** İki yemeğin ortak anahtarları (boşsa benzer değildir). */
export function sharedKeys(a: Pick<FoodItem, 'name' | 'mainIngredients'>, b: Pick<FoodItem, 'name' | 'mainIngredients'>): string[] {
  const kb = dishKeys(b);
  return Array.from(dishKeys(a)).filter((k) => kb.has(k));
}

/** Aynı yemek ya da adı benzeyen (ortak anahtarı olan) yemekler. */
export function areSimilar(a: FoodItem, b: FoodItem): boolean {
  if (a.id === b.id) return true;
  return sharedKeys(a, b).length > 0;
}

const LEGUME_NAME = /fasulye|nohut|mercimek|barbunya|bakla|bezelye|börülce/;

/** Yemek bakliyat içeriyor mu (çorba / pilav dahil)? Etiket ya da ada bakılır. */
export function isLegumeDish(item: Pick<FoodItem, 'name' | 'tags' | 'group'>): boolean {
  if (item.group === 'bakliyat') return true;
  if (item.tags?.includes('legume')) return true;
  // Etiket eksik olabilir (ör. "Nohutlu Pilav" yalnız "pilav" etiketli): ada her zaman bakılır. Taze fasulye bakliyat sayılmaz.
  return LEGUME_NAME.test(lower(item.name)) && !/taze fasulye/.test(lower(item.name));
}
