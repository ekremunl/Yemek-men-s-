// Çalıştırma:  npx tsx src/lib/scheduler.test.ts
import assert from 'node:assert/strict';
import { scheduleMonth, banReason, mondayOf, MAX_LEGUME_PER_WEEK } from './scheduler';
import { SEED_DATA } from './seedData';
import { DEFAULT_PLAN_SETTINGS, MAIN_GROUPS, normalizePlanSettings } from '@/types';
import type { DailyMenu, FoodItem, MainGroup, PlanSettings } from '@/types';
import { areSimilar, isLegumeDish } from './similarity';

const byId = new Map(SEED_DATA.map((i) => [i.id, i]));
const groupOf = (id: string | null) => byId.get(id as string)?.group as MainGroup;
const dow = (date: string) => new Date(`${date}T12:00:00`).getDay();

const A = scheduleMonth({ items: SEED_DATA, year: 2026, month: 10, existingMenus: [], settings: { ...DEFAULT_PLAN_SETTINGS, variety: 'equal' }, seed: 1 });
assert.equal(A.menus.length, 30);
assert.ok(A.menus.every((m) => m.lunch.mainCourse && m.dinner.mainCourse && m.lunch.soup && m.snack));

// 1) Her gün öğle ve akşam ana yemek farklı gruptan.
A.menus.forEach((m) => assert.notEqual(groupOf(m.lunch.mainCourse), groupOf(m.dinner.mainCourse), m.date));

// 2) `equal` modunda tam (7 günlük) haftalarda gruplar eşit: en çok − en az ≤ 1, her öğünde.
const weeks = new Map<string, DailyMenu[]>();
A.menus.forEach((m) => weeks.set(mondayOf(m.date), [...(weeks.get(mondayOf(m.date)) ?? []), m]));
let full = 0;
weeks.forEach((days) => {
  if (days.length !== 7) return;
  full += 1;
  (['lunch', 'dinner'] as const).forEach((slot) => {
    const c: Record<string, number> = { bakliyat: 0, et: 0, etli_sebze: 0, tavuk: 0, diger: 0 };
    days.forEach((m) => (c[groupOf(m[slot].mainCourse)] += 1));
    const v = Object.values(c);
    assert.ok(Math.max(...v) - Math.min(...v) <= 1, `${days[0].date} ${slot}: ${JSON.stringify(c)}`);
  });
});
assert.ok(full >= 3);

// 3) Gruplar aynı günde sabit kalmaz: her grup ay içinde en az 2 farklı haftanın günü.
const lunchDows: Record<string, Set<number>> = { bakliyat: new Set(), et: new Set(), etli_sebze: new Set(), tavuk: new Set(), diger: new Set() };
A.menus.forEach((m) => lunchDows[groupOf(m.lunch.mainCourse)].add(dow(m.date)));
MAIN_GROUPS.forEach((g) => assert.ok(lunchDows[g].size >= 3, `${g} yalnızca ${lunchDows[g].size} farklı günde çıktı`));

// 4) Aylar arası rotasyon: gruptaki diğer yemekler seçilmeden aynı yemek tekrar etmez.
const B = scheduleMonth({ items: SEED_DATA, year: 2026, month: 11, existingMenus: A.menus, settings: DEFAULT_PLAN_SETTINGS, seed: 2 });
const seq: Record<string, string[]> = {};
[...A.menus, ...B.menus].forEach((m) =>
  (['lunch', 'dinner'] as const).forEach((slot) => {
    const id = m[slot].mainCourse!;
    (seq[groupOf(id)] ??= []).push(id);
  }),
);
MAIN_GROUPS.forEach((g) => {
  const size = SEED_DATA.filter((i) => i.category === 'mainCourses' && i.group === g).length;
  const s = seq[g];
  s.forEach((id, i) => {
    if (i === 0) return;
    const prev = s.lastIndexOf(id, i - 1);
    if (prev < 0) return;
    const between = new Set(s.slice(prev + 1, i));
    // Aynı yemek tekrar gelmeden önce grubun diğer yemeklerinin çoğu seçilmiş olmalı (gün içi/sıra payı: 1).
    assert.ok(between.size >= size - 2, `${g}: "${byId.get(id)!.name}" ${between.size}/${size - 1} yemekten sonra tekrar etti`);
  });
});

// 5) Gün yasağı: Pazartesi tavuk yok. Hafta sonu: bakliyat grubu + tek tek yemek yasağı.
const chickenPackaged = SEED_DATA.find((i) => i.group === 'tavuk')!;
const weekendList = ['g:bakliyat', ...SEED_DATA.filter((i) => i.group === 'tavuk' && i.id !== chickenPackaged.id).map((i) => `d:${i.id}`)];
const settings: PlanSettings = {
  dayBans: { '1': ['g:tavuk'], '6': weekendList, '0': weekendList },
};
for (const seed of [1, 2, 3]) {
  const R = scheduleMonth({ items: SEED_DATA, year: 2026, month: 10, existingMenus: [], settings, seed });
  assert.ok(!R.warnings.some((w) => /yasak yok sayıldı/.test(w)));
  R.menus.forEach((m) => {
    (['lunch', 'dinner'] as const).forEach((slot) => {
      const g = groupOf(m[slot].mainCourse);
      if (dow(m.date) === 1) assert.notEqual(g, 'tavuk', `${m.date} Pazartesi tavuk`);
      if ([0, 6].includes(dow(m.date))) {
        assert.notEqual(g, 'bakliyat', `${m.date} hafta sonu bakliyat`);
        if (g === 'tavuk') assert.equal(m[slot].mainCourse, chickenPackaged.id, `${m.date}: hafta sonu yalnızca izinli tavuk`);
      }
    });
  });
}
const legume = SEED_DATA.find((i) => i.group === 'bakliyat')!;
assert.ok(banReason(legume, '2026-11-07', settings)); // Cumartesi
assert.equal(banReason(legume, '2026-11-04', settings), null); // Çarşamba

// 5b) İstisna: tavuk grubu hafta sonu yasak, yalnızca bir (paketli) tavuk yemeği serbest.
{
  const exceptionList = ['g:tavuk', `a:${chickenPackaged.id}`];
  const exceptionSettings: PlanSettings = { dayBans: { '6': exceptionList, '0': exceptionList } };
  const others = SEED_DATA.filter((i) => i.group === 'tavuk' && i.id !== chickenPackaged.id);
  assert.equal(banReason(chickenPackaged, '2026-11-07', exceptionSettings), null);
  others.forEach((i) => assert.ok(banReason(i, '2026-11-07', exceptionSettings), i.name));
  assert.equal(banReason(others[0], '2026-11-04', exceptionSettings), null, 'hafta içi yasak yok');
  for (const seed of [1, 2, 3, 4]) {
    const R = scheduleMonth({ items: SEED_DATA, year: 2026, month: 10, existingMenus: [], settings: exceptionSettings, seed });
    R.menus.forEach((m) =>
      (['lunch', 'dinner'] as const).forEach((slot) => {
        if ([0, 6].includes(dow(m.date)) && groupOf(m[slot].mainCourse) === 'tavuk') {
          assert.equal(m[slot].mainCourse, chickenPackaged.id, `${m.date}: hafta sonu yalnızca istisna tavuk`);
        }
      }),
    );
  }
}

// 6) Kilitli gün aynen korunur; çevresi onunla aynı yemeği seçmez.
const locked = A.menus[10];
const L = scheduleMonth({ items: SEED_DATA, year: 2026, month: 10, existingMenus: A.menus, frozenDates: [locked.date], settings: DEFAULT_PLAN_SETTINGS, seed: 9 });
assert.deepEqual(L.menus.find((m) => m.date === locked.date), locked);
assert.equal(L.menus.length, 30);

// 7) Grubu olmayan / boş grup: uyarı verilir, menü yine üretilir.
const noTavuk = SEED_DATA.map((i) => (i.group === 'tavuk' ? { ...i, group: undefined } : i));
const N = scheduleMonth({ items: noTavuk, year: 2026, month: 10, existingMenus: [], settings: DEFAULT_PLAN_SETTINGS, seed: 1 });
assert.ok(N.warnings.some((w) => /Tavuk yemekleri/.test(w)));
assert.ok(N.menus.every((m) => groupOf(m.lunch.mainCourse) !== 'tavuk'));

// 8) Beşinci grup: etsiz sebze / diğer (balık, hamur işi…) menüye girer.
assert.ok(SEED_DATA.some((i) => i.group === 'diger'));
assert.ok(A.menus.some((m) => groupOf(m.lunch.mainCourse) === 'diger' || groupOf(m.dinner.mainCourse) === 'diger'));

// 9) Eşlikçi yasağı: mantı yanında makarna/spagetti/erişte gelmez.
{
  const manti = SEED_DATA.find((i) => i.name === 'Mantı')!;
  const pastas = SEED_DATA.filter((i) => i.category !== 'mainCourses' && /makarna|spagetti|erişte|şehriye/i.test(i.name));
  assert.ok(pastas.length >= 2, 'örnek havuzda makarna türü yan yemek olmalı');
  const pool = SEED_DATA.map((i) => (i.id === manti.id ? { ...i, bannedCompanions: pastas.map((p) => p.id) } : i));
  const banned = new Set(pastas.map((p) => p.id));
  let mantiMeals = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    for (const month of [9, 10, 11]) {
      const R = scheduleMonth({ items: pool, year: 2026, month, existingMenus: [], settings: DEFAULT_PLAN_SETTINGS, seed });
      assert.ok(!R.warnings.some((w) => /yanına gelmesin/.test(w)), 'havuz yeterli: yasak yok sayılmamalı');
      R.menus.forEach((m) =>
        (['lunch', 'dinner'] as const).forEach((slot) => {
          if (m[slot].mainCourse !== manti.id) return;
          mantiMeals += 1;
          [m[slot].soup, m[slot].sideDish, m[slot].complement].forEach((id) => assert.ok(!id || !banned.has(id), `${m.date} ${slot}: mantı yanında ${byId.get(id!)?.name}`));
        }),
      );
    }
  }
  assert.ok(mantiMeals >= 3, 'mantı en az birkaç kez seçilmeli');
}

// 5) Denge: bakliyat haftada en fazla 2 kez; benzer adlı ana yemekler yan yana gelmez; bakliyat gününde bakliyatlı çorba/pilav yok.
{
  const pool = [
    ...SEED_DATA,
    { id: 'x1', name: 'Mantarlı Tavuk Sote', category: 'mainCourses' as const, group: 'tavuk' as const },
    { id: 'x2', name: 'Mantarlı Et Sote', category: 'mainCourses' as const, group: 'et' as const },
  ];
  const poolById = new Map(pool.map((i) => [i.id, i]));
  const grp = (id: string | null) => poolById.get(id as string)?.group;
  for (let seed = 1; seed <= 25; seed++) {
    let menus: DailyMenu[] = [];
    for (const month of [9, 10, 11]) {
      const r = scheduleMonth({ items: pool, year: 2026, month, existingMenus: menus, settings: DEFAULT_PLAN_SETTINGS, seed: seed * 7 + month });
      menus = [...menus.filter((m) => !r.menus.some((x) => x.date === m.date)), ...r.menus];
    }
    menus.sort((a, b) => a.date.localeCompare(b.date));

    const byWeek = new Map<string, DailyMenu[]>();
    menus.forEach((m) => byWeek.set(mondayOf(m.date), [...(byWeek.get(mondayOf(m.date)) ?? []), m]));
    byWeek.forEach((days, monday) => {
      if (days.length !== 7) return;
      const legumes = days.flatMap((m) => [m.lunch.mainCourse, m.dinner.mainCourse]).filter((id) => grp(id) === 'bakliyat').length;
      assert.ok(legumes <= MAX_LEGUME_PER_WEEK, `seed ${seed}, ${monday} haftası: bakliyat ${legumes}×`);
    });

    // Ardışık öğünlerde (öğle→akşam→ertesi öğle…) Mantarlı Tavuk Sote ile Mantarlı Et Sote yan yana olmaz.
    const seq = menus.flatMap((m) => [m.lunch.mainCourse, m.dinner.mainCourse]);
    for (let i = 1; i < seq.length; i++) {
      const pair = new Set([seq[i - 1], seq[i]]);
      assert.ok(!(pair.has('x1') && pair.has('x2')), `seed ${seed}: mantarlı tavuk/et sote art arda geldi`);
    }
    menus.forEach((m) => {
      const legumeDay = grp(m.lunch.mainCourse) === 'bakliyat' || grp(m.dinner.mainCourse) === 'bakliyat';
      if (!legumeDay) return;
      [m.lunch.soup, m.dinner.soup, m.lunch.sideDish, m.dinner.sideDish].forEach((id) =>
        assert.ok(!poolById.get(id as string)?.tags?.includes('legume'), `seed ${seed} ${m.date}: bakliyat gününde bakliyatlı çorba/pilav`)
      );
    });
  }
}


// 6) Cumartesi ve Pazar ayrı yasaklar; eski ortak "hafta sonu" listesi iki güne kopyalanır.
{
  const sat = SEED_DATA.find((i) => i.group === 'bakliyat')!;
  const split: PlanSettings = { dayBans: { '6': [`d:${sat.id}`] } };
  assert.ok(banReason(sat, '2026-11-07', split), 'Cumartesi yasak');
  assert.equal(banReason(sat, '2026-11-08', split), null, 'Pazar serbest');
  assert.ok(banReason(sat, '2026-11-07', split)!.startsWith('Cumartesi'), 'gerekçe günü adıyla söyler');
  const legacy = normalizePlanSettings({ dayBans: { '1': ['g:tavuk'], '6': ['g:et'] }, weekendBans: ['g:bakliyat'] });
  assert.deepEqual(legacy.dayBans, { '1': ['g:tavuk'], '6': ['g:et', 'g:bakliyat'], '0': ['g:bakliyat'] });
  assert.equal('weekendBans' in legacy, false);
  assert.deepEqual(normalizePlanSettings(null), { dayBans: {}, mealBans: { lunch: [], dinner: [] }, variety: 'balanced' });
}

// 7) Öğüne özel yasaklar: yalnızca o öğünde geçerli; diğer öğünde yemek çıkabilir.
{
  const legumeItem = SEED_DATA.find((i) => i.group === 'bakliyat')!;
  const soup = SEED_DATA.find((i) => i.category === 'soups')!;
  const mealSettings: PlanSettings = {
    dayBans: {},
    mealBans: { lunch: ['g:tavuk', `d:${soup.id}`], dinner: ['g:bakliyat'] },
  };
  // banReason: öğün verilmezse yalnızca gün yasakları; verilirse öğün listesi de
  assert.equal(banReason(legumeItem, '2026-11-04', mealSettings), null);
  assert.equal(banReason(legumeItem, '2026-11-04', mealSettings, 'lunch'), null, 'bakliyat öğlen serbest');
  assert.equal(banReason(legumeItem, '2026-11-04', mealSettings, 'dinner'), 'akşam yemeğinde bakliyat yemekleri yasaklı');
  assert.ok(banReason(soup, '2026-11-04', mealSettings, 'lunch')!.includes('öğle yemeğinde'));
  assert.equal(banReason(soup, '2026-11-04', mealSettings, 'dinner'), null, 'çorba akşam serbest');

  let legumeAtLunch = 0;
  let chickenAtDinner = 0;
  let soupAtDinner = 0;
  for (const seed of [1, 2, 3, 4, 5]) {
    const R = scheduleMonth({ items: SEED_DATA, year: 2026, month: 10, existingMenus: [], settings: mealSettings, seed });
    assert.ok(!R.warnings.some((w) => /yasak yok sayıldı/.test(w)), `seed ${seed}: yasak yok sayıldı`);
    R.menus.forEach((m) => {
      assert.notEqual(groupOf(m.dinner.mainCourse), 'bakliyat', `${m.date}: akşam bakliyat`);
      assert.notEqual(groupOf(m.lunch.mainCourse), 'tavuk', `${m.date}: öğle tavuk`);
      assert.notEqual(m.lunch.soup, soup.id, `${m.date}: öğle ${soup.name}`);
      if (groupOf(m.lunch.mainCourse) === 'bakliyat') legumeAtLunch++;
      if (groupOf(m.dinner.mainCourse) === 'tavuk') chickenAtDinner++;
      if (m.dinner.soup === soup.id) soupAtDinner++;
    });
  }
  assert.ok(legumeAtLunch > 0, 'bakliyat öğle yemeğinde hâlâ çıkabilmeli');
  assert.ok(chickenAtDinner > 0, 'tavuk akşam yemeğinde hâlâ çıkabilmeli');
  assert.ok(soupAtDinner > 0, 'öğlen yasak çorba akşam çıkabilmeli');
  // Eski kayıtlar (mealBans yok) sorunsuz çalışır
  assert.equal(banReason(legumeItem, '2026-11-04', { dayBans: {} }, 'dinner'), null);
  assert.deepEqual(normalizePlanSettings({ dayBans: {}, mealBans: { dinner: ['g:et', 'g:et'] } }).mealBans, { lunch: [], dinner: ['g:et'] });
  assert.equal(normalizePlanSettings({ dayBans: {}, variety: 'varied' }).variety, 'varied');
  assert.equal(normalizePlanSettings({ dayBans: {}, variety: 'bozuk' as never }).variety, 'balanced');
}

// 8) Çeşitlilik: küçük grup (4 yemek) eşit payla sık tekrar eder; dengeli / çeşitli modlar payı havuza göre ayarlar.
{
  const sized: Record<MainGroup, number> = { bakliyat: 5, et: 12, tavuk: 15, etli_sebze: 4, diger: 8 };
  const mains = MAIN_GROUPS.flatMap((g) => Array.from({ length: sized[g] }, (_, i) => ({ id: `${g}${i}`, name: `${g} yemeği ${i}`, category: 'mainCourses' as const, group: g })));
  const pool = [...mains, ...SEED_DATA.filter((i) => i.category !== 'mainCourses')];
  const measure = (variety: 'equal' | 'balanced' | 'varied') => {
    let maxUses = 0;
    let smallGroup = 0;
    let total = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const R = scheduleMonth({ items: pool, year: 2027, month: 0, existingMenus: [], settings: { dayBans: {}, variety }, seed });
      const uses = new Map<string, number>();
      R.menus.forEach((m) =>
        (['lunch', 'dinner'] as const).forEach((slot) => {
          const id = m[slot].mainCourse!;
          uses.set(id, (uses.get(id) ?? 0) + 1);
          total += 1;
          if (id.startsWith('etli_sebze')) smallGroup += 1;
        })
      );
      maxUses = Math.max(maxUses, ...Array.from(uses.values()));
    }
    return { maxUses, smallShare: smallGroup / total };
  };
  const equal = measure('equal');
  const balanced = measure('balanced');
  const varied = measure('varied');
  assert.ok(equal.maxUses >= 4, `eşit modda küçük grup sık tekrar eder (en çok ${equal.maxUses})`);
  assert.ok(balanced.maxUses < equal.maxUses, `dengeli (${balanced.maxUses}) < eşit (${equal.maxUses})`);
  assert.ok(varied.maxUses <= balanced.maxUses, `çeşitli (${varied.maxUses}) ≤ dengeli (${balanced.maxUses})`);
  assert.ok(varied.maxUses <= 3, `çeşitli modda bir yemek ayda en çok 3 kez (bulunan ${varied.maxUses})`);
  assert.ok(varied.smallShare < balanced.smallShare && balanced.smallShare < equal.smallShare, 'küçük grubun payı: çeşitli < dengeli < eşit');
  // Varsayılan (ayar yok) = dengeli
  const implicit = scheduleMonth({ items: pool, year: 2027, month: 0, existingMenus: [], settings: { dayBans: {} }, seed: 3 });
  const explicit = scheduleMonth({ items: pool, year: 2027, month: 0, existingMenus: [], settings: { dayBans: {}, variety: 'balanced' }, seed: 3 });
  assert.deepEqual(implicit.menus, explicit.menus);
}

// 9) Öğün / gün içi çeşitlilik: aynı gün aynı tür garnitür yok, aynı öğünde iki salata yok, bakliyat gününde "Nohutlu Pilav" yok.
{
  assert.ok(areSimilar({ id: 'a', name: 'Mevsim Salata', category: 'sideDishes' }, { id: 'b', name: 'Salata', category: 'complements' }));
  assert.ok(areSimilar({ id: 'a', name: 'Sade Pirinç Pilavı', category: 'sideDishes' }, { id: 'b', name: 'Mısırlı Pilav', category: 'sideDishes' }));
  assert.ok(areSimilar({ id: 'a', name: 'Makarna', category: 'sideDishes' }, { id: 'b', name: 'Salçalı Makarna', category: 'sideDishes' }));
  assert.ok(!areSimilar({ id: 'a', name: 'Makarna', category: 'sideDishes' }, { id: 'b', name: 'Bulgur Pilavı', category: 'sideDishes' }));
  assert.ok(isLegumeDish({ name: 'Nohutlu Pilav', tags: ['rice'] }), 'etiketi olsa da ada bakılır');
  assert.ok(!isLegumeDish({ name: 'Etli Taze Fasulye', tags: [] }), 'taze fasulye bakliyat sayılmaz');

  const mk = (name: string, category: FoodItem['category'], group?: MainGroup): FoodItem => ({ id: `${category}:${name}`, name, category, group, tags: category === 'sideDishes' ? ['rice'] : undefined });
  const mains: Record<MainGroup, string[]> = {
    bakliyat: ['Nohut Yemeği', 'Barbunya Yemeği', 'Yeşil Mercimek Yemeği', 'Kuru Fasulye'],
    et: ['Tas Kebabı', 'Gulaş', 'Orman Kebabı', 'Et Sote', 'Macar Kebabı', 'Hünkar Beğendi'],
    tavuk: ['Tavuk Döner', 'Tavuk Tantuni', 'Fırın Tavuk', 'Tavuk Nugget', 'Köri Soslu Tavuk', 'Piliç Kroket'],
    etli_sebze: ['Etli Türlü', 'Etli Bezelye', 'Etli Patates', 'Etli Taze Fasulye'],
    diger: ['Mantı', 'Karnabahar Graten', 'Sebze Graten', 'Patates Oturtma'],
  };
  const poolV = [
    ...MAIN_GROUPS.flatMap((g) => mains[g].map((n) => mk(n, 'mainCourses', g))),
    ...['Yayla Çorbası', 'Tarhana Çorbası', 'Mercimek Çorbası', 'Ezogelin Çorbası', 'Düğün Çorbası', 'Yarma Çorbası'].map((n) => mk(n, 'soups')),
    ...['Makarna', 'Salçalı Makarna', 'Mevsim Salata', 'Sade Pirinç Pilavı', 'Şehriyeli Pirinç Pilavı', 'Mısırlı Pilav', 'Bulgur Pilavı', 'Nohutlu Pilav'].map((n) => mk(n, 'sideDishes')),
    ...['Yoğurt', 'Ayran', 'Salata', 'Turşu'].map((n) => mk(n, 'complements')),
    ...['Revani', 'Kek'].map((n) => mk(n, 'snacks')),
  ];
  const idMap = new Map(poolV.map((i) => [i.id, i]));
  const nameOf = (id: string | null) => idMap.get(id as string)?.name ?? '';
  const kind = (n: string) => (/makarna/i.test(n) ? 'makarna' : /pirinç/i.test(n) ? 'pirinç' : /bulgur/i.test(n) ? 'bulgur' : /pilav/i.test(n) ? 'pilav' : n);
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const R = scheduleMonth({ items: poolV, year: 2027, month: 0, existingMenus: [], settings: { dayBans: {} }, seed });
    R.menus.forEach((m) => {
      assert.notEqual(kind(nameOf(m.lunch.sideDish)), kind(nameOf(m.dinner.sideDish)), `seed ${seed} ${m.date}: aynı gün aynı tür garnitür`);
      (['lunch', 'dinner'] as const).forEach((slot) =>
        assert.ok(!(/salata/i.test(nameOf(m[slot].sideDish)) && /salata/i.test(nameOf(m[slot].complement))), `seed ${seed} ${m.date} ${slot}: çift salata`)
      );
      const legumeDay = [m.lunch.mainCourse, m.dinner.mainCourse].some((id) => idMap.get(id as string)?.group === 'bakliyat');
      if (legumeDay) assert.ok(!/nohut/i.test(nameOf(m.lunch.sideDish) + nameOf(m.dinner.sideDish)), `seed ${seed} ${m.date}: bakliyat gününde nohutlu pilav`);
    });
  }
}

console.log('zamanlayıcı testleri geçti');
