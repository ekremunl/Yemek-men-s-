// src/lib/recipeSheet.ts
// Reçete föyü verisi: kayıtlı reçeteler (1 kişilik miktarlar) + reçetesi olmayan havuz yemekleri (boş şablon).
// Düzen: kategori bölümleri (Çorbalar, Ana yemekler…) → (ana yemeklerde) gruplar → yemek blokları.
import type { CategoryKey, FoodItem, LinkedRecipe, MainGroup } from '@/types';
import { MAIN_GROUPS, MAIN_GROUP_LABEL } from '@/types';
import { normalizeName } from '@/lib/mutfak';

export type SheetSectionKey = CategoryKey | 'other';

export const SHEET_SECTION_TITLES: Record<SheetSectionKey, string> = {
  soups: 'ÇORBALAR',
  mainCourses: 'ANA YEMEKLER',
  sideDishes: 'YAN YEMEKLER',
  complements: 'TAMAMLAYICILAR',
  snacks: 'ARA ÖĞÜNLER',
  other: 'DİĞER REÇETELER',
};
export const SHEET_SECTION_ORDER: SheetSectionKey[] = ['soups', 'mainCourses', 'sideDishes', 'complements', 'snacks', 'other'];

export interface SheetRow {
  name: string;
  /** 1 kişilik miktar ve reçetedeki birim (g, ml, adet…). */
  amt: number;
  unit: string;
}
export interface SheetEntry {
  title: string;
  rows: SheetRow[];
  /** Reçetesi olmayan, elle doldurulacak boş şablon. */
  blank: boolean;
}
export interface SheetGroup {
  title?: string;
  entries: SheetEntry[];
}
export interface SheetSection {
  key: SheetSectionKey;
  title: string;
  groups: SheetGroup[];
}

export interface RecipeSheetOptions {
  /** Reçetesi olmayan havuz yemeklerini boş şablon olarak ekle. */
  includeBlank: boolean;
  /** Yalnızca bu bölümler (boşsa hepsi). */
  sections?: SheetSectionKey[];
}

const UNIT_LABEL: Record<string, string> = { adet: 'ad' };

/** Föyde miktarların yazılacağı ağırlık birimi. */
export type SheetUnit = 'kg' | 'g';
export const SHEET_UNIT_LABEL: Record<SheetUnit, string> = { kg: 'Kilogram (kg)', g: 'Gram (gr)' };

/**
 * Miktarı seçilen ağırlık birimine (kg ya da gr) çevirir. Sıvılar için 1 ml = 1 gr, 1 L = 1 kg kabul edilir.
 * adet, paket, kutu, dilim gibi tartıya çevrilemeyen birimler olduğu gibi kalır.
 */
export function toSheetUnit(amt: number, unit: string, target: SheetUnit = 'kg'): { value: number; unit: string } {
  const grams = unit === 'g' || unit === 'ml' ? amt : unit === 'kg' || unit === 'L' ? amt * 1000 : null;
  if (grams === null) return { value: amt, unit: UNIT_LABEL[unit] ?? unit };
  return target === 'kg' ? { value: grams / 1000, unit: 'kg' } : { value: grams, unit: 'g' };
}

/** Geriye dönük uyumluluk: kg'a çevirir. */
export const toKg = (amt: number, unit: string) => toSheetUnit(amt, unit, 'kg');

/**
 * Satırın `portions` kişilik miktarı, yalnız sayı: kg için 3-4 ondalıkla ("1,900"), gr için en çok 2 ondalıkla ("1900", "0,5"),
 * tartıya çevrilemeyen birimler için en çok 3 ondalıkla ("23,75").
 */
export function formatSheetQty(row: Pick<SheetRow, 'amt' | 'unit'>, portions = 1, target: SheetUnit = 'kg'): string {
  const { value, unit } = toSheetUnit(row.amt * portions, row.unit, target);
  const digits =
    unit === 'kg' ? { minimumFractionDigits: 3, maximumFractionDigits: 4 } : unit === 'g' ? { maximumFractionDigits: 2 } : { maximumFractionDigits: 3 };
  return new Intl.NumberFormat('tr-TR', { ...digits, useGrouping: false }).format(value);
}

/** Satır etiketi: tartıya çevrilemeyen birimler ada eklenir ("Limon (ad)"), kg / gr olanlar yalnız ad. */
export function sheetRowLabel(row: Pick<SheetRow, 'name' | 'unit'>): string {
  const { unit } = toSheetUnit(0, row.unit);
  return unit === 'kg' ? row.name : `${row.name} (${unit})`;
}

/** Reçete kategorisinden (serbest metin) bölüm tahmini: havuzda karşılığı olmayan reçeteler için. */
export function sectionForRecipeCategory(cat: string | undefined): SheetSectionKey {
  const c = (cat ?? '').toLocaleLowerCase('tr-TR');
  if (c.includes('çorba')) return 'soups';
  if (c.includes('ana')) return 'mainCourses';
  if (c.includes('pilav') || c.includes('makarna') || c.includes('yan')) return 'sideDishes';
  if (c.includes('salata') || c.includes('tatlı') || c.includes('tamam')) return 'complements';
  if (c.includes('ara')) return 'snacks';
  return 'other';
}

/** Reçeteliler önce (A-Z), reçetesiz boş şablonlar sonra (A-Z). */
const byTitle = (a: SheetEntry, b: SheetEntry) => Number(a.blank) - Number(b.blank) || a.title.localeCompare(b.title, 'tr');

const recipeEntry = (recipe: LinkedRecipe): SheetEntry => ({
  title: recipe.name,
  blank: false,
  rows: recipe.ings.map((i) => ({ name: i.name, amt: i.amt, unit: i.unit })),
});

export function buildRecipeSheet(items: FoodItem[], recipes: Record<string, LinkedRecipe>, options: RecipeSheetOptions): SheetSection[] {
  const wanted = options.sections?.length ? new Set(options.sections) : null;
  // bölüm → grup anahtarı → girişler
  const bucket = new Map<SheetSectionKey, Map<string, SheetEntry[]>>();
  const seen = new Map<SheetSectionKey, Set<string>>();
  const usedRecipeIds = new Set<string>();

  const add = (section: SheetSectionKey, group: string, entry: SheetEntry, dedupeKey: string) => {
    const keys = seen.get(section) ?? new Set<string>();
    if (keys.has(dedupeKey)) return;
    keys.add(dedupeKey);
    seen.set(section, keys);
    const groups = bucket.get(section) ?? new Map<string, SheetEntry[]>();
    groups.set(group, [...(groups.get(group) ?? []), entry]);
    bucket.set(section, groups);
  };
  const groupKey = (item: FoodItem) => (item.category === 'mainCourses' ? item.group ?? '' : '');

  const nameKey = (title: string) => `n:${normalizeName(title)}`;
  // 1) Havuz yemeğine bağlı reçeteler
  items.forEach((item) => {
    const recipe = item.recipeId ? recipes[item.recipeId] : undefined;
    if (!recipe) return;
    usedRecipeIds.add(recipe.id);
    add(item.category, groupKey(item), recipeEntry(recipe), `r:${recipe.id}`);
    seen.get(item.category)?.add(nameKey(item.name));
    seen.get(item.category)?.add(nameKey(recipe.name));
  });
  // 2) Havuzdaki hiçbir yemeğe bağlı olmayan reçeteler (ör. eski uygulamadan gelenler)
  Object.values(recipes).forEach((recipe) => {
    if (usedRecipeIds.has(recipe.id)) return;
    const section = sectionForRecipeCategory(recipe.cat);
    add(section, '', recipeEntry(recipe), `r:${recipe.id}`);
    seen.get(section)?.add(nameKey(recipe.name));
  });
  // 3) Reçetesi olmayan havuz yemekleri: boş şablon (aynı adlı reçeteli yemek varsa eklenmez)
  if (options.includeBlank) {
    items.forEach((item) => {
      if (item.recipeId && recipes[item.recipeId]) return;
      add(item.category, groupKey(item), { title: item.name, rows: [], blank: true }, nameKey(item.name));
    });
  }

  return SHEET_SECTION_ORDER.filter((key) => (!wanted || wanted.has(key)) && bucket.has(key)).map((key) => {
    const groups = bucket.get(key)!;
    const ordered: SheetGroup[] = [];
    if (key === 'mainCourses') {
      MAIN_GROUPS.forEach((g: MainGroup) => groups.has(g) && ordered.push({ title: MAIN_GROUP_LABEL[g].toLocaleUpperCase('tr-TR'), entries: groups.get(g)!.sort(byTitle) }));
      if (groups.has('')) ordered.push({ title: ordered.length ? 'DİĞER' : undefined, entries: groups.get('')!.sort(byTitle) });
    } else {
      ordered.push({ entries: (groups.get('') ?? []).sort(byTitle) });
    }
    return { key, title: SHEET_SECTION_TITLES[key], groups: ordered };
  });
}

export function sheetCounts(sections: SheetSection[]): { filled: number; blank: number } {
  const entries = sections.flatMap((s) => s.groups.flatMap((g) => g.entries));
  return { filled: entries.filter((e) => !e.blank).length, blank: entries.filter((e) => e.blank).length };
}
