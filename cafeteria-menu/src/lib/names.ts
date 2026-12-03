// src/lib/names.ts
// Yemek adlarından anlamlı sözcük kökü çıkarma (tekrar özeti ve benzerlik kontrolü ortak kullanır).

/** Ad benzerliği için yok sayılan, yemek türünü belirten genel sözcükler. */
export const GENERIC_WORDS = new Set([
  'çorbası', 'çorba', 'yemeği', 'salatası', 'salata', 'pilavı', 'pilav', 'kızartması', 'tatlısı', 'helvası',
  'böreği', 'meyvesi', 'mevsim', 'sade', 'şehriyeli', 'makarna', 'köftesi', 'güveç', 'sosu', 'tarator',
]);

export const lower = (text: string) => text.toLocaleLowerCase('tr-TR');

/** Ad içindeki anlamlı sözcüklerin ilk 5 harfi (ör. "Ispanak Yemeği" ve "Ispanaklı Börek" → "ıspan"). */
export function nameStems(name: string): string[] {
  return Array.from(
    new Set(
      lower(name)
        .split(/[^a-zçğıöşüâîû]+/)
        .filter((w) => w.length >= 5 && !GENERIC_WORDS.has(w))
        .map((w) => w.slice(0, 5)),
    ),
  );
}

