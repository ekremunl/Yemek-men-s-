// src/lib/scheduler.ts
//
// Aylık menü üreticisi (grup tabanlı, kuralsız):
//   1. Ana yemekler dört gruptan seçilir (bakliyat, et, etli sebze, tavuk).
//   2. Her hafta (Pzt–Paz) bu gruplar günlere EŞİT dağıtılır; her hafta farklı günlere düşer
//      (aynı grup geçen haftanın aynı gününe ve art arda günlere düşmemeye çalışır).
//   3. Öğle ve akşam ana yemeği aynı gün aynı gruptan olmaz.
//   4. Gruptan yemek seçerken "en uzun süredir seçilmemiş" yemek alınır: geçmiş aylar dahil, gruptaki diğer
//      yemekler seçilmeden aynı yemek tekrar edemez. Çorba/yan yemek/tamamlayıcı/ara öğün de kendi kategorisinde
//      aynı şekilde döner.
//   5. Tek kural: yasaklar (gün yasakları ve hafta sonu yasaklı yemekler).
//   6. Denge (yasak değil, "tercih": uygun aday yoksa gevşer):
//        a) Bakliyat haftada en fazla MAX_LEGUME_PER_WEEK kez ve art arda öğünlerde değil.
//        b) Ada göre benzer ana yemekler (ör. Mantarlı Tavuk Sote / Mantarlı Et Sote) komşu öğün ve günlerde yan yana gelmez.
//        c) Ana yemekle aynı bileşeni taşıyan çorba / yan yemek eşlik etmez; bakliyat günü bakliyatlı çorba / pilav seçilmez.
import type { DailyMenu, FoodItem, MainGroup, PlanSettings } from '@/types';
import { MAIN_GROUPS, MAIN_GROUP_LABEL, PLAN_VARIETY_EXPONENT } from '@/types';
import { areSimilar, isLegumeDish } from '@/lib/similarity';

const COURSES = [
  ['soup', 'soups'],
  ['mainCourse', 'mainCourses'],
  ['sideDish', 'sideDishes'],
  ['complement', 'complements'],
] as const;
type Slot = 'lunch' | 'dinner';
const SLOTS: Slot[] = ['lunch', 'dinner'];

/** Bir haftada (öğle + akşam toplam) en fazla kaç ana yemek bakliyat grubundan olabilir. */
export const MAX_LEGUME_PER_WEEK = 2;
/** Benzer adlı ana yemekler için tercih edilen asgari uzaklık (gün); yetmezse 1 güne iner. */
export const SIMILAR_WINDOW_DAYS = 2;

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], rng: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parts = (date: string) => date.split('-').map(Number) as [number, number, number];
/** Gün numarası (karşılaştırma ve "kaç gün önce" için). */
export const dayNumber = (date: string) => {
  const [y, m, d] = parts(date);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
};
const dowOf = (date: string) => {
  const [y, m, d] = parts(date);
  return new Date(y, m - 1, d, 12).getDay();
};
const isWeekendDate = (date: string) => {
  const dow = dowOf(date);
  return dow === 0 || dow === 6;
};
/** Haftanın Pazartesi'si (YYYY-MM-DD). */
export function mondayOf(date: string): string {
  const [y, m, d] = parts(date);
  const day = new Date(y, m - 1, d, 12);
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return dateKey(day.getFullYear(), day.getMonth(), day.getDate());
}

// ---------------------------------------------------------------------------
// Yasaklar
// ---------------------------------------------------------------------------

const MEAL_BAN_LABEL = { lunch: 'öğle yemeğinde', dinner: 'akşam yemeğinde' } as const;

/** Bir yasak listesinde (gün ya da öğün) bu yemek yasaklı mı? `where`: gerekçe metni öneki. */
function listBan(entries: string[], item: FoodItem, where: string): string | null {
  const exempt = entries.includes(`a:${item.id}`);
  for (const entry of entries) {
    if (entry === `d:${item.id}`) return `${where} yasaklı`;
    if (!exempt && entry.startsWith('g:') && item.category === 'mainCourses' && item.group === entry.slice(2)) {
      return `${where} ${MAIN_GROUP_LABEL[item.group as MainGroup].toLocaleLowerCase('tr-TR')} yasaklı`;
    }
  }
  return null;
}

/**
 * Bu yemek bu tarihte yasaklıysa nedenini, değilse null döner.
 * `meal` verilirse o öğüne özel yasaklar (`settings.mealBans`) da denetlenir; verilmezse yalnızca gün yasakları.
 */
export function banReason(item: FoodItem, date: string, settings: PlanSettings, meal?: Slot): string | null {
  const dow = dowOf(date);
  const day = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'][dow];
  return (
    listBan(settings.dayBans?.[String(dow)] ?? [], item, `${day} günü`) ??
    (meal ? listBan(settings.mealBans?.[meal] ?? [], item, MEAL_BAN_LABEL[meal]) : null)
  );
}

// ---------------------------------------------------------------------------
// Eşlikçi yasağı ("yanında olmasın")
// ---------------------------------------------------------------------------

const normName = (name: string) => name.toLocaleLowerCase('tr-TR').trim().replace(/\s+/g, ' ');

/**
 * `item`, `main` ana yemeğinin yanına gelmemesi istenen yemeklerden biri mi?
 * Yasak kimliğe bağlıdır; ancak havuzda aynı ad iki kategoride bulunabilir (ör. yan yemek \"Turşu\" ve tamamlayıcı \"Turşu\").
 * Bu yüzden yasaklı yemekle AYNI ADI taşıyan kayıtlar da yasak sayılır.
 */
export function isBannedCompanion(main: FoodItem | undefined, item: FoodItem, byId: Map<string, FoodItem>): boolean {
  const ids = main?.bannedCompanions;
  if (!main || !ids?.length) return false;
  if (ids.includes(item.id)) return true;
  const name = normName(item.name);
  return ids.some((id) => {
    const banned = byId.get(id);
    return banned !== undefined && banned.id !== item.id && normName(banned.name) === name;
  });
}

// ---------------------------------------------------------------------------
// Döngü (rotasyon) belleği
// ---------------------------------------------------------------------------

class Rotation {
  private last = new Map<string, number>();
  private uses = new Map<string, number>();
  constructor(private rng: () => number) {}

  mark(id: string | null | undefined, date: string) {
    if (!id) return;
    const n = dayNumber(date);
    if (n >= (this.last.get(id) ?? -Infinity)) this.last.set(id, n);
    this.uses.set(id, (this.uses.get(id) ?? 0) + 1);
  }

  markMenu(menu: DailyMenu) {
    SLOTS.forEach((slot) => COURSES.forEach(([field]) => this.mark(menu[slot][field], menu.date)));
    this.mark(menu.snack, menu.date);
  }

  /** En uzun süredir kullanılmayan önce; eşitlikte az kullanılan; sonra rastgele. */
  pick(candidates: FoodItem[]): FoodItem | undefined {
    if (candidates.length === 0) return undefined;
    const keyed = candidates.map((item) => ({
      item,
      last: this.last.get(item.id) ?? -Infinity,
      uses: this.uses.get(item.id) ?? 0,
      r: this.rng(),
    }));
    keyed.sort((a, b) => a.last - b.last || a.uses - b.uses || a.r - b.r);
    return keyed[0].item;
  }
}

// ---------------------------------------------------------------------------
// Haftalık grup planı
// ---------------------------------------------------------------------------

type GroupPlan = Map<string, MainGroup | undefined>; // `${date}|${slot}` → grup

interface PlanContext {
  groupsActive: MainGroup[];
  available: (date: string, group: MainGroup, slot: Slot) => boolean;
  rng: () => number;
  groupCount: Record<MainGroup, number>;
  /** Öğün bazında şimdiye kadar planlanan grup sayıları (pay dengesi için). */
  slotCount: Record<Slot, Record<MainGroup, number>>;
  /** Bu hafta için gruba pay ağırlığı (havuz büyüklüğü ^ üs); eşit modda hepsi 1. */
  weight: Record<Slot, Record<MainGroup, number>>;
  /** Pay dağıtımı: 0 = eşit, >0 = yemek sayısı fazla gruba daha fazla pay. */
  varietyExp: number;
  /** Önceki haftanın (gün-of-hafta → grup) atamaları: aynı güne aynı grup düşmemeye çalışılır. */
  previousWeek: Record<Slot, Map<number, MainGroup>>;
  /** Önceki haftanın son günü (Pazar) grupları: Pazartesi ile art arda aynı olmasın. */
  previousLast: Record<Slot, MainGroup | undefined>;
}

/** Bir hafta ve öğün için gün → grup dizisini seçer (eşit dağılım + çeşitlilik). */
function planWeekSlot(
  days: string[],
  slot: Slot,
  ctx: PlanContext,
  lunchOf: Map<string, MainGroup | undefined>,
  legumeCap: number
): (MainGroup | undefined)[] {
  const n = days.length;
  const groups = ctx.groupsActive;
  const k = groups.length;
  if (k === 0) return days.map(() => undefined);

  // Hedef sayılar: n gün k gruba eşit; artanlar şimdiye kadar en az kullanılan gruplara.
  // Bakliyat bu öğünde `legumeCap`i aşamaz (haftalık sınır); fazlası diğer gruplara dağılır.
  const capOf = (g: MainGroup) => (g === 'bakliyat' ? legumeCap : Infinity);
  const byDebt = shuffled(groups, ctx.rng).sort((a, b) => ctx.groupCount[a] - ctx.groupCount[b]);
  const target = Object.fromEntries(groups.map((g) => [g, 0])) as Record<MainGroup, number>;
  // Eşit modda yalnız bu haftanın payı; ağırlıklı modda geçmiş paylar da hesaba katılır (yuvarlama hatası birikmesin).
  const w = ctx.weight[slot];
  const need = (g: MainGroup) => (ctx.varietyExp === 0 ? target[g] : (ctx.slotCount[slot][g] + target[g]) / w[g]);
  for (let i = 0; i < n; i++) {
    let eligible = byDebt.filter((g) => target[g] < capOf(g));
    if (eligible.length === 0) eligible = byDebt; // yalnızca bakliyat varsa sınır uygulanamaz
    const least = Math.min(...eligible.map(need));
    target[eligible.find((g) => need(g) === least) as MainGroup] += 1;
  }
  const multiset: MainGroup[] = groups.flatMap((g) => Array(target[g]).fill(g));
  /** i. günün komşu (d = ±1) günü gerçekten ertesi/önceki takvim günü mü? */
  const adjacent = (i: number, d: -1 | 1) => i + d >= 0 && i + d < n && dayNumber(days[i + d]) - dayNumber(days[i]) === d;

  const valid = (arr: MainGroup[]) =>
    arr.every((g, i) => ctx.available(days[i], g, slot) && (slot === 'lunch' || lunchOf.get(days[i]) !== g));
  const score = (arr: MainGroup[]) => {
    let s = 0;
    arr.forEach((g, i) => {
      const dow = dowOf(days[i]);
      if (ctx.previousWeek[slot].get(dow) === g) s += 3; // geçen haftanın aynı günü
      const before = i > 0 ? arr[i - 1] : ctx.previousLast[slot];
      if (before === g) s += 2; // art arda aynı grup
      // Hafta geçişi: Pazartesi öğle, bir önceki Pazar akşamıyla aynı gruptan olmasın.
      if (slot === 'lunch' && i === 0 && ctx.previousLast.dinner === g) s += g === 'bakliyat' ? 4 : 1;
      if (slot === 'dinner') {
        // Akşam, komşu günlerin öğle grubuyla çakışmasın; bakliyat için daha sert.
        ([-1, 1] as const).forEach((d) => {
          if (adjacent(i, d) && lunchOf.get(days[i + d]) === g) s += g === 'bakliyat' ? 4 : 1;
        });
      }
    });
    return s;
  };

  let best: MainGroup[] | null = null;
  let bestScore = Infinity;
  for (let attempt = 0; attempt < 600; attempt++) {
    const arr = shuffled(multiset, ctx.rng);
    if (!valid(arr)) {
      // Onarım: geçersiz konumları geçerli bir komşuyla takas etmeyi dene.
      for (let i = 0; i < n; i++) {
        const ok = (g: MainGroup, idx: number) => ctx.available(days[idx], g, slot) && (slot === 'lunch' || lunchOf.get(days[idx]) !== g);
        if (ok(arr[i], i)) continue;
        for (let j = 0; j < n; j++) {
          if (j !== i && ok(arr[j], i) && ok(arr[i], j)) {
            [arr[i], arr[j]] = [arr[j], arr[i]];
            break;
          }
        }
      }
      if (!valid(arr)) continue;
    }
    const sc = score(arr);
    if (sc < bestScore) {
      best = arr;
      bestScore = sc;
      if (sc === 0) break;
    }
  }
  if (best) return best;

  // Eşit dağılım mümkün değil (yasaklar yüzünden): gün gün, en az kullanılan uygun gruptan seç.
  const local = Object.fromEntries(MAIN_GROUPS.map((g) => [g, 0])) as Record<MainGroup, number>;
  return days.map((date) => {
    const options = shuffled(groups, ctx.rng)
      .filter((g) => ctx.available(date, g, slot) && (slot === 'lunch' || lunchOf.get(date) !== g))
      .filter((g, _i, all) => g !== 'bakliyat' || local.bakliyat < legumeCap || all.every((x) => x === 'bakliyat'))
      .sort((a, b) => local[a] - local[b] || ctx.groupCount[a] - ctx.groupCount[b]);
    const g = options[0];
    if (g) local[g] += 1;
    return g;
  });
}

// ---------------------------------------------------------------------------
// Ana fonksiyon
// ---------------------------------------------------------------------------

export interface ScheduleInput {
  items: FoodItem[];
  year: number;
  /** 0 tabanlı ay. */
  month: number;
  /** Kayıtlı tüm menüler (geçmiş aylar döngü belleği için kullanılır). */
  existingMenus: DailyMenu[];
  /** Aynen korunacak günler (kilitli / kapsam dışı). */
  frozenDates?: string[];
  settings: PlanSettings;
  seed?: number;
}

export interface ScheduleResult {
  /** Ayın tüm günleri için menü (dondurulmuş günlerde mevcut menü). */
  menus: DailyMenu[];
  warnings: string[];
  seed: number;
}

const emptyMenu = (date: string): DailyMenu => ({
  date,
  lunch: { soup: null, mainCourse: null, sideDish: null, complement: null },
  dinner: { soup: null, mainCourse: null, sideDish: null, complement: null },
  snack: null,
});

export function scheduleMonth(input: ScheduleInput): ScheduleResult {
  const { items, year, month, existingMenus, settings } = input;
  const seed = input.seed ?? Math.floor(Math.random() * 1_000_000);
  const rng = mulberry32(seed);
  const frozen = new Set(input.frozenDates ?? []);
  const warnings: string[] = [];
  const byId = new Map(items.map((i) => [i.id, i]));

  const dayCount = new Date(year, month + 1, 0).getDate();
  const monthDates = Array.from({ length: dayCount }, (_, i) => dateKey(year, month, i + 1));
  const firstDate = monthDates[0];

  // --- Havuzlar ---------------------------------------------------------------
  const pool = (cat: string) => items.filter((i) => i.category === cat);
  const mainsByGroup = (g: MainGroup) => items.filter((i) => i.category === 'mainCourses' && i.group === g);
  const groupsActive = MAIN_GROUPS.filter((g) => mainsByGroup(g).length > 0);
  const ungrouped = items.filter((i) => i.category === 'mainCourses' && !i.group).length;
  MAIN_GROUPS.filter((g) => !groupsActive.includes(g)).forEach((g) =>
    warnings.push(`"${MAIN_GROUP_LABEL[g]}" grubunda yemek yok; o günler diğer gruplardan dolduruldu.`)
  );
  if (ungrouped > 0) warnings.push(`${ungrouped} ana yemeğin grubu seçilmediği için menüye alınmadı (Havuz'dan grup seçin).`);

  // --- Döngü belleği: önceki aylar + dondurulmuş günler ---------------------------
  const rotation = new Rotation(rng);
  existingMenus.filter((m) => m.date < firstDate).sort((a, b) => a.date.localeCompare(b.date)).forEach((m) => rotation.markMenu(m));
  const keptByDate = new Map(existingMenus.filter((m) => frozen.has(m.date)).map((m) => [m.date, m]));
  const keptUse = new Map<number, Set<string>>();
  keptByDate.forEach((m, date) => {
    const ids = new Set<string>();
    SLOTS.forEach((s) => COURSES.forEach(([f]) => m[s][f] && ids.add(m[s][f] as string)));
    if (m.snack) ids.add(m.snack);
    keptUse.set(dayNumber(date), ids);
  });
  const nearKept = (id: string, date: string) => {
    const n = dayNumber(date);
    for (let d = -2; d <= 2; d++) if (d !== 0 && keptUse.get(n + d)?.has(id)) return true;
    return false;
  };

  // --- Haftalık grup planı -----------------------------------------------------
  const plan: GroupPlan = new Map();
  const groupCount = Object.fromEntries(MAIN_GROUPS.map((g) => [g, 0])) as Record<MainGroup, number>;
  const zeroCounts = () => Object.fromEntries(MAIN_GROUPS.map((g) => [g, 0])) as Record<MainGroup, number>;
  const slotCount: Record<Slot, Record<MainGroup, number>> = { lunch: zeroCounts(), dinner: zeroCounts() };
  const varietyExp = PLAN_VARIETY_EXPONENT[settings.variety ?? 'balanced'];
  const weeks = new Map<string, string[]>();
  monthDates.forEach((date) => {
    if (frozen.has(date)) return;
    const key = mondayOf(date);
    weeks.set(key, [...(weeks.get(key) ?? []), date]);
  });

  const groupOfMenuMain = (menu: DailyMenu | undefined, slot: Slot): MainGroup | undefined => {
    const id = menu?.[slot].mainCourse;
    return id ? byId.get(id)?.group : undefined;
  };
  const menuByDate = new Map(existingMenus.map((m) => [m.date, m]));
  const availableOn = (date: string, group: MainGroup, slot: Slot) =>
    mainsByGroup(group).some((i) => !banReason(i, date, settings, slot));

  let prevWeekAssign: Record<Slot, Map<number, MainGroup>> = { lunch: new Map(), dinner: new Map() };
  let prevLast: Record<Slot, MainGroup | undefined> = { lunch: undefined, dinner: undefined };
  // İlk hafta için: önceki günlerin (kayıtlı menülerin) grupları
  {
    const firstMonday = mondayOf(firstDate);
    const lastWeekMonday = dayNumber(firstMonday) - 7;
    for (let n = lastWeekMonday; n < dayNumber(firstMonday); n++) {
      const d = new Date(n * 86_400_000);
      const key = dateKey(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      SLOTS.forEach((slot) => {
        const g = groupOfMenuMain(menuByDate.get(key), slot);
        if (g) prevWeekAssign[slot].set(dowOf(key), g);
      });
    }
    SLOTS.forEach((slot) => {
      const sunday = new Date((dayNumber(firstMonday) - 1) * 86_400_000);
      prevLast[slot] = groupOfMenuMain(menuByDate.get(dateKey(sunday.getUTCFullYear(), sunday.getUTCMonth(), sunday.getUTCDate())), slot);
    });
  }

  const dateOfNumber = (n: number) => {
    const d = new Date(n * 86_400_000);
    return dateKey(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  };
  /** Haftanın bu üretimde değişmeyecek günlerindeki (önceki ay / kilitli) bakliyat ana yemekleri. */
  const fixedLegumeCount = (monday: string, planned: string[]) => {
    let count = 0;
    for (let k = 0; k < 7; k++) {
      const date = dateOfNumber(dayNumber(monday) + k);
      if (planned.includes(date) || !(date < firstDate || frozen.has(date))) continue;
      SLOTS.forEach((slot) => {
        if (groupOfMenuMain(menuByDate.get(date), slot) === 'bakliyat') count += 1;
      });
    }
    return count;
  };

  Array.from(weeks.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([monday, days]) => {
      const weekCap = Math.max(0, Math.min(MAX_LEGUME_PER_WEEK - fixedLegumeCount(monday, days), Math.ceil((MAX_LEGUME_PER_WEEK * days.length) / 7)));
      // Tek sayıda hak varsa öğle mi akşam mı alacağı rastgele; kalan hak akşama geçer.
      const lunchCap = weekCap % 2 === 1 ? (rng() < 0.5 ? (weekCap + 1) / 2 : (weekCap - 1) / 2) : weekCap / 2;
      // Haftanın ilk planlanan gününden bir önceki gün: bu üretimde planlandıysa plan, değilse kayıtlı / kilitli menü.
      // (Hafta iki aya yayılıyorsa ya da ilk gün kilitliyse bu Pazar değil, gerçekten bir önceki gündür.)
      const prevDate = dateOfNumber(dayNumber(days[0]) - 1);
      const groupOn = (slot: Slot) => plan.get(`${prevDate}|${slot}`) ?? groupOfMenuMain(menuByDate.get(prevDate), slot);
      prevLast = { lunch: groupOn('lunch'), dinner: groupOn('dinner') };
      // Gruba pay ağırlığı: bu öğünde bu haftanın günlerinden en az birinde seçilebilecek farklı yemek sayısı ^ üs.
      const weight = { lunch: zeroCounts(), dinner: zeroCounts() };
      SLOTS.forEach((slot) =>
        MAIN_GROUPS.forEach((g) => {
          const pool = mainsByGroup(g).filter((item) => days.some((date) => !banReason(item, date, settings, slot))).length;
          weight[slot][g] = Math.max(1, pool) ** varietyExp;
        })
      );
      const ctx: PlanContext = { groupsActive, available: availableOn, rng, groupCount, slotCount, weight, varietyExp, previousWeek: prevWeekAssign, previousLast: prevLast };
      const lunchOf = new Map<string, MainGroup | undefined>();
      const thisWeek: Record<Slot, Map<number, MainGroup>> = { lunch: new Map(), dinner: new Map() };
      let legumeUsed = 0;
      SLOTS.forEach((slot) => {
        const assigned = planWeekSlot(days, slot, ctx, lunchOf, slot === 'lunch' ? lunchCap : Math.max(0, weekCap - legumeUsed));
        legumeUsed += assigned.filter((g) => g === 'bakliyat').length;
        days.forEach((date, i) => {
          const g = assigned[i];
          plan.set(`${date}|${slot}`, g);
          if (slot === 'lunch') lunchOf.set(date, g);
          if (g) {
            groupCount[g] += 1;
            slotCount[slot][g] += 1;
            thisWeek[slot].set(dowOf(date), g);
          }
        });
      });
      prevWeekAssign = thisWeek;
    });

  // --- Yemek seçimi (gün gün) --------------------------------------------------
  // Komşu günlerdeki ana yemekler (benzerlik kontrolü): önceki ay, kilitli günler ve bu üretimde seçilenler.
  const lastDate = monthDates[monthDates.length - 1];
  const mainsByDay = new Map<number, FoodItem[]>();
  const recordMain = (date: string, item: FoodItem | undefined) => {
    if (!item) return;
    const n = dayNumber(date);
    mainsByDay.set(n, [...(mainsByDay.get(n) ?? []), item]);
  };
  existingMenus
    .filter((m) => m.date < firstDate || m.date > lastDate || frozen.has(m.date))
    .forEach((m) => SLOTS.forEach((slot) => recordMain(m.date, byId.get(m[slot].mainCourse as string))));
  /** `date`in ±`window` gün çevresindeki (aynı gün dahil) ana yemekler. */
  const nearMains = (date: string, window: number): FoodItem[] => {
    const n = dayNumber(date);
    const out: FoodItem[] = [];
    for (let d = -window; d <= window; d++) out.push(...(mainsByDay.get(n + d) ?? []));
    return out;
  };

  let banRelaxed = 0;
  let companionRelaxed = 0;
  const bannedPicked = new Set<string>();
  const outMenus: DailyMenu[] = [];

  monthDates.forEach((date) => {
    if (frozen.has(date)) {
      const kept = keptByDate.get(date);
      if (kept) {
        rotation.markMenu(kept);
        outMenus.push(kept);
      }
      return;
    }
    const menu = emptyMenu(date);
    const usedToday = new Set<string>();

    /** `blocked`: bu öğünün ana yemeğinin yanına gelmesi istenmeyen yemekleri tanır (elle girilen yasak listesi). */
    /**
     * `prefer`: sırayla denenen "tercih" süzgeçleri (en katıdan gevşeğe). İlk dolu çıkan süzgeçteki adaylardan
     * rotasyonla seçilir; hiçbiri uymazsa süzgeçsiz aday havuzuna dönülür (denge, yasak değil tercihtir).
     */
    // Şu an yemeği seçilen öğün (öğüne özel yasaklar için); ara öğünde tanımsızdır.
    let activeSlot: Slot | undefined;
    // Günün öğünlerinde seçilen çorba / garnitür (öbür öğünle aynı türü seçmemek için).
    const chosenToday: Partial<Record<Slot, Partial<Record<'soup' | 'sideDish', FoodItem>>>> = {};
    const choose = (
      candidates: FoodItem[],
      blocked?: (item: FoodItem) => boolean,
      prefer: ((item: FoodItem) => boolean)[] = []
    ): FoodItem | undefined => {
      const free = candidates.filter((i) => !usedToday.has(i.id));
      const fitting = blocked ? free.filter((i) => !blocked(i)) : free;
      const allowed = fitting.filter((i) => !banReason(i, date, settings, activeSlot));
      for (const ok of prefer) {
        const preferred = allowed.filter(ok);
        if (preferred.length === 0) continue;
        const spacedPreferred = preferred.filter((i) => !nearKept(i.id, date));
        return rotation.pick(spacedPreferred.length ? spacedPreferred : preferred);
      }
      const spaced = allowed.filter((i) => !nearKept(i.id, date));
      const hit = rotation.pick(spaced.length ? spaced : allowed);
      if (hit) return hit;
      // Yasaksız aday bu gün başka öğünde kullanıldığı için tükendiyse: aynı yemeği ikinci kez kullanmak, yasağı çiğnemekten iyidir.
      if (blocked) {
        const reuse = candidates.filter((i) => usedToday.has(i.id) && !blocked(i) && !banReason(i, date, settings, activeSlot));
        const again = rotation.pick(reuse);
        if (again) return again;
      }
      // Her aday yasak ya da eşlikçi yasağındaysa: önce yalnızca gün yasağına uy, olmazsa hepsini yok say.
      const noCompanion = free.filter((i) => !banReason(i, date, settings, activeSlot));
      const second = rotation.pick(noCompanion);
      if (second) {
        companionRelaxed += 1;
        return second;
      }
      const relaxed = rotation.pick(free);
      if (relaxed) banRelaxed += 1;
      return relaxed;
    };

    SLOTS.forEach((slot) => {
      activeSlot = slot;
      // Önce ana yemek (yanına gelmeyecek yemekler buna göre belirlenir), sonra diğer kurslar.
      const g = plan.get(`${date}|${slot}`);
      const anyGrouped = items.filter((i) => i.category === 'mainCourses' && i.group);
      // Benzer adlı ana yemek komşu günlerde olmasın: önce ±SIMILAR_WINDOW_DAYS, olmazsa ±1 gün.
      const notNear = (window: number) => {
        const near = nearMains(date, window);
        return (i: FoodItem) => !near.some((m) => areSimilar(i, m));
      };
      const similarityTiers = [notNear(SIMILAR_WINDOW_DAYS), notNear(1)];
      const main = choose(g ? mainsByGroup(g) : [], undefined, similarityTiers) ?? choose(anyGrouped, undefined, similarityTiers);
      const blocked = main?.bannedCompanions?.length ? (i: FoodItem) => isBannedCompanion(main, i, byId) : undefined;
      if (main) {
        menu[slot].mainCourse = main.id;
        usedToday.add(main.id);
        rotation.mark(main.id, date);
        recordMain(date, main);
      }
      // Eşlikçiler (tercih, yasak değil): aynı öğünde adı benzeyen yemek olmasın (iki salata, mercimek köftesi + mercimek çorbası…),
      // günün öbür öğünündeki çorba / garnitürle aynı tür olmasın (iki pirinç pilavı, iki makarna), bakliyat gününde bakliyatlı çorba / pilav seçilmesin.
      const legumeDay = plan.get(`${date}|lunch`) === 'bakliyat' || plan.get(`${date}|dinner`) === 'bakliyat' || main?.group === 'bakliyat';
      const mealPicked: FoodItem[] = main ? [main] : [];
      const otherSlot: Slot = slot === 'lunch' ? 'dinner' : 'lunch';
      chosenToday[slot] = {};
      const notSimilarTo = (list: (FoodItem | undefined)[]) => (i: FoodItem) => !list.some((x) => x && areSimilar(i, x));
      const notLegumeOnLegumeDay = (i: FoodItem) => !(legumeDay && isLegumeDish(i));
      COURSES.filter(([field]) => field !== 'mainCourse').forEach(([field, cat]) => {
        const sameMeal = notSimilarTo(mealPicked);
        const otherMeal = notSimilarTo(field === 'soup' || field === 'sideDish' ? [chosenToday[otherSlot]?.[field]] : []);
        const companionTiers = [
          (i: FoodItem) => sameMeal(i) && otherMeal(i) && notLegumeOnLegumeDay(i),
          (i: FoodItem) => sameMeal(i) && notLegumeOnLegumeDay(i),
          sameMeal,
        ];
        const chosen = choose(pool(cat), blocked, companionTiers);
        if (chosen && main && blocked?.(chosen)) bannedPicked.add(`${main.name} → ${chosen.name}`);
        if (chosen) {
          menu[slot][field] = chosen.id;
          usedToday.add(chosen.id);
          rotation.mark(chosen.id, date);
          mealPicked.push(chosen);
          if (field === 'soup' || field === 'sideDish') chosenToday[slot]![field] = chosen;
        }
      });
    });
    activeSlot = undefined;
    const snack = choose(pool('snacks'));
    if (snack) {
      menu.snack = snack.id;
      rotation.mark(snack.id, date);
    }
    outMenus.push(menu);
  });

  if (companionRelaxed > 0) {
    const examples = Array.from(bannedPicked).slice(0, 4).join(', ');
    warnings.push(`${companionRelaxed} yemek yerinde "yanına gelmesin" yasağına uyacak aday kalmadı; yasak yok sayıldı${examples ? ` (${examples})` : ''}. Havuzda ilgili kategoride daha fazla yemek olsun ya da o ana yemeğin yasak listesini daraltın.`);
  }
  if (banRelaxed > 0) warnings.push(`${banRelaxed} yemek yeri için tüm adaylar yasaklıydı; yasak yok sayıldı. Yasak listelerini ya da havuzu gözden geçirin.`);
  return { menus: outMenus, warnings, seed };
}
