// src/lib/balance.ts
// Ay menüsünün dengesi: haftalık bakliyat sayısı ve ada göre benzer yemeklerin yan yana gelmesi.
// Otomatik üretici bunlara uyar; elle düzenlenen menülerde ihlalleri göstermek için kullanılır.
import type { DailyMenu, FoodItem } from '@/types';
import { MAIN_MEAL_KEYS } from '@/lib/menu';
import { dayNumber, MAX_LEGUME_PER_WEEK, mondayOf } from '@/lib/scheduler';
import { sharedKeys } from '@/lib/similarity';

export type BalanceIssueType = 'legume' | 'similar';

export interface BalanceIssue {
  type: BalanceIssueType;
  message: string;
  /** İlgili tarihler (sıralı). */
  dates: string[];
}

const MEAL_LABEL = { lunch: 'öğle', dinner: 'akşam' } as const;

export function analyzeBalance(menus: DailyMenu[], items: FoodItem[], year: number, month: number): BalanceIssue[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const sorted = [...menus].sort((a, b) => a.date.localeCompare(b.date));
  const issues: BalanceIssue[] = [];

  // 1) Haftalık bakliyat sayısı
  const weeks = new Map<string, { date: string; meal: 'lunch' | 'dinner'; name: string }[]>();
  sorted.forEach((m) =>
    MAIN_MEAL_KEYS.forEach((meal) => {
      const main = m[meal].mainCourse ? byId.get(m[meal].mainCourse as string) : undefined;
      if (main?.group !== 'bakliyat') return;
      const key = mondayOf(m.date);
      weeks.set(key, [...(weeks.get(key) ?? []), { date: m.date, meal, name: main.name }]);
    })
  );
  weeks.forEach((hits, monday) => {
    if (hits.length <= MAX_LEGUME_PER_WEEK || !hits.some((h) => h.date.startsWith(prefix))) return;
    issues.push({
      type: 'legume',
      message: `${monday} haftasında bakliyat ${hits.length} kez (önerilen en fazla ${MAX_LEGUME_PER_WEEK}): ${hits.map((h) => `${h.name} (${h.date.slice(8)}. ${MEAL_LABEL[h.meal]})`).join(', ')}`,
      dates: hits.map((h) => h.date),
    });
  });

  // 2) Art arda gelen benzer ana yemekler (öğle → akşam → ertesi öğle …)
  const seq = sorted.flatMap((m) =>
    MAIN_MEAL_KEYS.map((meal) => ({ date: m.date, meal, item: m[meal].mainCourse ? byId.get(m[meal].mainCourse as string) : undefined }))
  );
  for (let i = 1; i < seq.length; i++) {
    const a = seq[i - 1];
    const b = seq[i];
    if (!a.item || !b.item || a.item.id === b.item.id) continue;
    if (dayNumber(b.date) - dayNumber(a.date) > 1) continue; // arada boş gün varsa art arda değil
    if (!a.date.startsWith(prefix) && !b.date.startsWith(prefix)) continue;
    const shared = sharedKeys(a.item, b.item);
    if (shared.length === 0) continue;
    issues.push({
      type: 'similar',
      message: `${a.item.name} (${a.date.slice(5)} ${MEAL_LABEL[a.meal]}) ile ${b.item.name} (${b.date.slice(5)} ${MEAL_LABEL[b.meal]}) art arda`,
      dates: [a.date, b.date],
    });
  }
  return issues;
}
