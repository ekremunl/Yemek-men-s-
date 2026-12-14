// Çalıştırma:  npx tsx src/lib/mutfak-shopping.test.ts
import assert from 'node:assert/strict';
import { computeIngredients, headcountFor } from './shopping';
import { buildRecipeSheet, formatSheetQty, sheetCounts, sheetRowLabel, toKg, toSheetUnit } from './recipeSheet';
import { matchRecipes, normalizeName, parseMutfakBackup, parseNameList } from './mutfak';
import { autoLines, cardLines, emptyKitchenDay, normalizeKitchenDay, recipesForMeal } from './kitchen';
import { ingredientToOrderItem, orderToText, updateOrderItemAt } from './order';
import { evaluateCandidates, createEmptyDailyMenu } from './menu';
import { SEED_DATA } from './seedData';
import type { FoodItem, LinkedRecipe } from '@/types';

const recipes: Record<string, LinkedRecipe> = {
  r1: { id: 'r1', name: 'Kırmızı Mercimek Çorbası', ings: [{ name: 'Mercimek', amt: 40, unit: 'g' }, { name: 'Un', amt: 6, unit: 'g' }] },
  r2: { id: 'r2', name: 'Kıymalı Makarna', ings: [{ name: 'Makarna', amt: 80, unit: 'g' }, { name: 'mercimek', amt: 10, unit: 'g' }] },
};
const items: FoodItem[] = [
  { id: 'a', name: 'Mercimek Çorbası', category: 'soups', recipeId: 'r1' },
  { id: 'b', name: 'Makarna', category: 'sideDishes', recipeId: 'r2' },
  { id: 'c', name: 'Sütlaç', category: 'complements' },
];
const day = createEmptyDailyMenu('2026-11-02');
day.lunch.soup = 'a'; day.lunch.sideDish = 'b'; day.dinner.soup = 'a'; day.lunch.complement = 'c';

// Malzeme: öğle 100, akşam 50 kişi
const rep = computeIngredients([day], items, recipes, { lunch: 100, dinner: 50, snack: 80, weekend: 50 }, '2026-11-02', '2026-11-02');
const merc = rep.lines.find((l) => l.name === 'Mercimek')!;
assert.equal(merc.qty, 7, '40×100 + 40×50 + 10×100 = 7000 g = 7 kg');
assert.equal(merc.unit, 'kg');
assert.equal(rep.lines.find((l) => l.name.toLowerCase() === 'makarna')!.qty, 8);
assert.equal(rep.unlinked[0].name, 'Sütlaç');
assert.equal(rep.countedDishes, 3);

// Aralık dışı gün sayılmaz
assert.equal(computeIngredients([day], items, recipes, { lunch: 1, dinner: 1, snack: 1, weekend: 1 }, '2026-12-01', '2026-12-02').lines.length, 0);

// Eşleştirme
assert.equal(normalizeName('  Mercimek   Çorbası! '), 'mercimek çorbası');
const m = matchRecipes(items.slice(0, 1), Object.values(recipes))[0];
assert.equal(m.exact, undefined);
assert.equal(m.suggestions[0].id, 'r1', 'benzer ad önerilir');

// Mutfak günlük rapor: menü (bağlı reçeteler) + elle eklenen reçete + doğrudan tüketim, öğüne göre kişi sayısı
const itemMap = new Map(items.map((i) => [i.id, i]));
const kd = emptyKitchenDay({ lunch: 100, dinner: 50, snack: 80, weekend: 50 });
kd.meals.ogle = ['r2']; // elle eklenen (menüde zaten var → tekrarlanmaz)
kd.meals.kahvalti = ['r2'];
kd.direkt.push({ name: 'Süt', amt: 2000, unit: 'ml', meal: 'ogle' });
const ogle = autoLines(kd, 'ogle', day, itemMap, recipes);
assert.equal(ogle.find((l) => l.name === 'Makarna')!.qty, 8, 'makarna 80g × 100 = 8 kg (tekrar yok)');
assert.equal(ogle.find((l) => l.name === 'Süt')!.qty, 2);
assert.equal(ogle.find((l) => l.name === 'Süt')!.unit, 'L');
assert.deepEqual(recipesForMeal(kd, 'ogle', day, itemMap, recipes).unlinked, ['Sütlaç']);
const aksam = autoLines(kd, 'aksam', day, itemMap, recipes); // akşam: 50 kişi
assert.equal(aksam.find((l) => l.name === 'Mercimek')!.qty, 2);
const kahvalti = autoLines(kd, 'kahvalti', day, itemMap, recipes);
assert.equal(kahvalti.length, 2, 'kahvaltıda yalnızca elle eklenen r2 var');
// Elle düzenlenmiş rapor otomatik hesabın yerini alır
kd.report.ogle = [{ name: 'X', qty: 1, unit: 'kg' }];
assert.equal(cardLines(kd, 'ogle', day, itemMap, recipes)[0].name, 'X');
// Eski Mutfaktakip günü (eksik alanlarla) güvenle normalize edilir
const old = normalizeKitchenDay({ lunch: 10, meals: { ogle: ['r1'] } } as never, { lunch: 1, dinner: 2, snack: 3, weekend: 4 });
assert.equal(old.lunch, 10); assert.equal(old.dinner, 2); assert.deepEqual(old.meals.aksam, []); assert.deepEqual(old.firin, []);

// Sipariş: birim dönüşümü ve metin
assert.deepEqual(ingredientToOrderItem({ name: 'Un', qty: 600, unit: 'g' }), { name: 'Un', qty: 0.6, unit: 'kg' });
assert.deepEqual(ingredientToOrderItem({ name: 'Süt', qty: 2.5, unit: 'L' }), { name: 'Süt', qty: 2.5, unit: 'L' });
assert.equal(ingredientToOrderItem({ name: 'Yumurta', qty: 30, unit: 'adet' }).unit, 'Adet');
assert.ok(orderToText([{ name: 'Un', qty: 2, unit: 'kg' }]).includes('2 kg'));
assert.deepEqual(parseNameList('Un, Şeker\nTuz;Un'), ['Un', 'Şeker', 'Tuz']);

// Yedek doğrulama
assert.throws(() => parseMutfakBackup('{"foo":1}'));
assert.equal(parseMutfakBackup(JSON.stringify({ recipes: [recipes.r1], days: {} })).recipes.length, 1);

// Tek yemek değiştirme: öneriler kurallara uyar, mevcut seçim hariç
const ev = evaluateCandidates(SEED_DATA, [], '2026-11-04', 'lunch', 'mainCourse', { dayBans: {} });
assert.ok(ev.ranked.length > 0);
assert.ok(ev.ranked.every((id) => SEED_DATA.find((f) => f.id === id)!.category === 'mainCourses'));
// Kişi sayıları: ara öğün 80; hafta sonu (Cmt/Paz) tüm öğünler 50
const P = { lunch: 100, dinner: 90, snack: 80, weekend: 50 };
assert.equal(headcountFor(P, '2026-11-04', 'lunch'), 100); // Çarşamba
assert.equal(headcountFor(P, '2026-11-04', 'dinner'), 90);
assert.equal(headcountFor(P, '2026-11-04', 'snack'), 80);
for (const d of ['2026-11-07', '2026-11-08']) ['lunch', 'dinner', 'snack'].forEach((m) => assert.equal(headcountFor(P, d, m as 'lunch'), 50, `${d} ${m}`)); // Cmt, Paz
const snackRecipes: Record<string, LinkedRecipe> = { k: { id: 'k', name: 'Kek', ings: [{ name: 'Un', amt: 10, unit: 'g' }] } };
const snackItems: FoodItem[] = [{ id: 'k1', name: 'Kek', category: 'snacks', recipeId: 'k' }];
const mk = (date: string) => { const m = createEmptyDailyMenu(date); m.snack = 'k1'; return m; };
assert.equal(computeIngredients([mk('2026-11-04')], snackItems, snackRecipes, P, '2026-11-04', '2026-11-04').lines[0].qty, 800, 'hafta içi ara öğün 80 kişi: 800 g');
assert.equal(computeIngredients([mk('2026-11-07')], snackItems, snackRecipes, P, '2026-11-07', '2026-11-07').lines[0].qty, 500, 'hafta sonu 50 kişi: 500 g');
// Mutfak günü: hafta içi/sonu başlangıç sayıları ve ara öğün
const wd = emptyKitchenDay(P, '2026-11-04'); const we = emptyKitchenDay(P, '2026-11-07');
assert.deepEqual([wd.lunch, wd.dinner, wd.snack], [100, 90, 80]);
assert.deepEqual([we.lunch, we.dinner, we.snack], [50, 50, 50]);
wd.meals.ara = ['k'];
assert.equal(autoLines(wd, 'ara', undefined, new Map(), snackRecipes)[0].qty, 800, 'ara öğün kartı ara öğün sayısını (80) kullanır');
assert.equal(normalizeKitchenDay({ lunch: 7 } as never, P, '2026-11-04').snack, 7, 'eski kayıt: ara öğün öğle sayısını izler');

// Sipariş: ürün adı düzenleme
const base = [{ name: 'Domates', qty: 5, unit: 'kg' }, { name: 'Salatalık', qty: 3, unit: 'kg' }, { name: 'Un', qty: 2, unit: 'kg' }];
assert.deepEqual(updateOrderItemAt(base, 0, { name: '  Salkım   Domates ' })[0], { name: 'Salkım Domates', qty: 5, unit: 'kg' }, 'ad kırpılır, miktar/birim korunur');
assert.equal(updateOrderItemAt(base, 0, { name: '   ' }), base, 'boş ad reddedilir');
const merged = updateOrderItemAt(base, 0, { name: 'salatalık' });
assert.equal(merged.length, 2, 'aynı ad + birim varsa kalemler birleşir');
assert.deepEqual(merged[0], { name: 'Salatalık', qty: 8, unit: 'kg' });
assert.equal(updateOrderItemAt(base, 0, { name: 'Salatalık', unit: 'Adet' }).length, 3, 'farklı birim ayrı kalem kalır');
assert.deepEqual(updateOrderItemAt(base, 2, { name: 'Un', qty: 4 })[2], { name: 'Un', qty: 4, unit: 'kg' }, 'yalnızca miktar da düzenlenir');
// Reçete föyü
// kg'a çevirme: g ve ml → kg, kg/L aynen, adet/paket olduğu gibi
assert.equal(formatSheetQty({ amt: 10, unit: 'g' }), '0,010');
assert.equal(formatSheetQty({ amt: 10, unit: 'g' }, 190), '1,900');
assert.equal(formatSheetQty({ amt: 10, unit: 'g' }, 83), '0,830');
assert.equal(formatSheetQty({ amt: 30, unit: 'ml' }, 83), '2,490', '1 ml = 1 gr kabul edilir');
assert.equal(formatSheetQty({ amt: 0.5, unit: 'kg' }, 10), '5,000');
assert.equal(formatSheetQty({ amt: 0.5, unit: 'g' }), '0,0005', 'çok küçük miktar yuvarlanıp sıfırlanmaz');
assert.equal(formatSheetQty({ amt: 0.125, unit: 'adet' }, 190), '23,75');
assert.equal(formatSheetQty({ amt: 0.125, unit: 'adet' }), '0,125');
assert.equal(sheetRowLabel({ name: 'Limon', unit: 'adet' }), 'Limon (ad)');
assert.equal(sheetRowLabel({ name: 'Un', unit: 'g' }), 'Un');
assert.equal(formatSheetQty({ amt: 2, unit: 'paket' }), '2');
assert.equal(sheetRowLabel({ name: 'Maya', unit: 'paket' }), 'Maya (paket)');
assert.deepEqual(toKg(1500, 'g'), { value: 1.5, unit: 'kg' });
// gram seçimi: g aynen, kg/L ×1000, ml = gr, adet/paket olduğu gibi
assert.equal(formatSheetQty({ amt: 10, unit: 'g' }, 1, 'g'), '10');
assert.equal(formatSheetQty({ amt: 10, unit: 'g' }, 190, 'g'), '1900');
assert.equal(formatSheetQty({ amt: 30, unit: 'ml' }, 83, 'g'), '2490');
assert.equal(formatSheetQty({ amt: 0.5, unit: 'kg' }, 1, 'g'), '500');
assert.equal(formatSheetQty({ amt: 2, unit: 'L' }, 1, 'g'), '2000');
assert.equal(formatSheetQty({ amt: 0.5, unit: 'g' }, 1, 'g'), '0,5');
assert.equal(formatSheetQty({ amt: 0.125, unit: 'adet' }, 190, 'g'), '23,75', 'adet gram seçiminde de değişmez');
assert.equal(formatSheetQty({ amt: 10, unit: 'g' }, 190), '1,900', 'birim verilmezse kg');
assert.deepEqual(toSheetUnit(2, 'kg', 'g'), { value: 2000, unit: 'g' });
{
  const mkItem = (id: string, name: string, category: FoodItem['category'], recipeId?: string, group?: FoodItem['group']): FoodItem => ({ id, name, category, recipeId, group });
  const items: FoodItem[] = [
    mkItem('s1', 'Domates Çorbası', 'soups'),
    mkItem('s2', 'Ezogelin Çorbası', 'soups', 'r1'),
    mkItem('s3', 'Ezogelin Çorbası', 'soups'), // aynı ad: tek kez
    mkItem('m1', 'Kuru Fasulye', 'mainCourses', undefined, 'bakliyat'),
    mkItem('m2', 'Et Sote', 'mainCourses', 'r2', 'et'),
    mkItem('m3', 'Ayrı Ana', 'mainCourses', 'r2', 'et'), // aynı reçete: tek kez
  ];
  const rs: Record<string, LinkedRecipe> = {
    r1: { id: 'r1', name: 'Ezogelin Çorbası', cat: 'Çorba', ings: [{ name: 'Mercimek', amt: 20, unit: 'g' }] },
    r2: { id: 'r2', name: 'Et Sote', cat: 'Ana Yemek', ings: [{ name: 'Dana eti', amt: 60, unit: 'g' }] },
    r3: { id: 'r3', name: 'Sütlaç', cat: 'Tatlı', ings: [{ name: 'Süt', amt: 100, unit: 'ml' }] }, // havuzda yok → tamamlayıcılar
  };
  const withBlank = buildRecipeSheet(items, rs, { includeBlank: true });
  assert.deepEqual(withBlank.map((s) => s.title), ['ÇORBALAR', 'ANA YEMEKLER', 'TAMAMLAYICILAR']);
  assert.deepEqual(withBlank[0].groups[0].entries.map((e) => [e.title, e.blank]), [['Ezogelin Çorbası', false], ['Domates Çorbası', true]], 'reçeteli önce, boş şablon sonra');
  assert.deepEqual(withBlank[1].groups.map((g) => g.title), ['BAKLİYAT YEMEKLERİ', 'ET YEMEKLERİ'].map((t) => withBlank[1].groups.find((g) => g.title === t)?.title));
  assert.deepEqual(sheetCounts(withBlank), { filled: 3, blank: 2 });
  const onlyFilled = buildRecipeSheet(items, rs, { includeBlank: false });
  assert.deepEqual(sheetCounts(onlyFilled), { filled: 3, blank: 0 });
  assert.deepEqual(buildRecipeSheet(items, rs, { includeBlank: true, sections: ['soups'] }).map((s) => s.key), ['soups']);
}
// Öğün yasağı elle seçimde de gerekçeyle görünür
{
  const banned = SEED_DATA.find((i) => i.category === 'soups')!;
  const settingsMeal = { dayBans: {}, mealBans: { lunch: [], dinner: [`d:${banned.id}`] } };
  const dinner = evaluateCandidates(SEED_DATA, [], '2026-11-04', 'dinner', 'soup', settingsMeal);
  const lunch = evaluateCandidates(SEED_DATA, [], '2026-11-04', 'lunch', 'soup', settingsMeal);
  assert.equal(dinner.violations[banned.id], 'Akşam yemeğinde yasaklı');
  assert.equal(lunch.violations[banned.id], undefined, 'öğlen aynı çorba serbest');
}
console.log('mutfak/shopping testleri geçti');
