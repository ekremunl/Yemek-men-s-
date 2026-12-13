// src/types/index.ts

export type CategoryKey = 'soups' | 'mainCourses' | 'sideDishes' | 'complements' | 'snacks';

export type MainMealKey = 'lunch' | 'dinner';
export type PlannerMealKey = MainMealKey | 'snack';
export type MealCourseField = 'soup' | 'mainCourse' | 'sideDish' | 'complement';

export interface FoodItem {
  id: string;
  name: string;
  category: CategoryKey;
  tags?: string[];
  /** Aynı öğünde bu etiketleri taşıyan yemeklerle birlikte seçilmez (otomatik menü motoru). */
  incompatibleWithTags?: string[];
  /** Baskın bileşenler (ör. ['mercimek']). Aynı öğünde çakışan bileşen engellenir. */
  mainIngredients?: string[];
  /**
   * Yalnızca ana yemekler için: yanına önerilen çorba / yan yemek / tamamlayıcıların kimlikleri.
   * Otomatik menü, her kategoride bu listeden birini tercih eder (kurallara aykırı değilse).
   */
  suggestedCompanions?: string[];
  /** Porsiyon başına kalori (kcal). Elle girilir. */
  calories?: number;
  /**
   * Yalnızca ana yemekler: bu yemeğin YANINA gelmemesi gereken yemeklerin kimlikleri (ör. mantı → makarna).
   * Aynı öğünde birlikte seçilmezler.
   */
  bannedCompanions?: string[];
  /** Yalnızca ana yemekler: hangi gruba ait (bakliyat, et, etli sebze, tavuk, etsiz sebze/diğer). Grubu olmayan ana yemek menüye otomatik alınmaz. */
  group?: MainGroup;
  /**
   * (Kullanımdan kalktı) Yalnızca ana yemekler: bu yemek en az kaç gün arayla çıksın (ör. 14 = iki haftada bir).
   * Boşsa genel ana yemek aralığı (Ayarlar → Menü Kuralları) geçerlidir.
   */
  repeatGapDays?: number;
  /** Mutfaktakip reçete kimliği (varsa malzeme listesi bu reçeteden hesaplanır). */
  recipeId?: string;
}

/** Mutfaktakip reçetesindeki bir malzeme (miktar KİŞİ BAŞI). */
export interface RecipeIngredient {
  name: string;
  amt: number;
  unit: string;
}

/** Mutfaktakip'ten alınan reçetenin yerel kopyası. */
export interface LinkedRecipe {
  id: string;
  name: string;
  cat?: string;
  ings: RecipeIngredient[];
}

/** Ana yemek grupları: menü üretici bu gruplardan seçer ve günlere eşit dağıtır. */
export type MainGroup = 'bakliyat' | 'et' | 'etli_sebze' | 'tavuk' | 'diger';

export const MAIN_GROUPS: MainGroup[] = ['bakliyat', 'et', 'etli_sebze', 'tavuk', 'diger'];

export const MAIN_GROUP_LABEL: Record<MainGroup, string> = {
  bakliyat: 'Bakliyat yemekleri',
  et: 'Et yemekleri',
  etli_sebze: 'Etli sebze yemekleri',
  tavuk: 'Tavuk yemekleri',
  diger: 'Etsiz sebze / diğer',
};

/**
 * Yasak listesi öğesi:
 *  - "g:<grup>"       o grubun tüm ana yemekleri yasak
 *  - "d:<yemekKimliği>" tek yemek yasak
 *  - "a:<yemekKimliği>" istisna: grup yasağı olsa bile bu yemek serbest (ör. tavuk grubu yasak, paketli tavuk serbest)
 */
export type BanEntry = string;

/** Gün yasakları: her haftanın günü için ayrı liste. */
export interface PlanSettings {
  /** Anahtar: JS getDay() ("1" = Pazartesi … "5" = Cuma, "6" = Cumartesi, "0" = Pazar). */
  dayBans: Record<string, BanEntry[]>;
  /** Öğüne göre yasaklar: her gün, yalnızca o öğünde (öğle ya da akşam) geçerlidir. */
  mealBans?: Record<'lunch' | 'dinner', BanEntry[]>;
  /**
   * Gruplara pay dağıtımı: `equal` her gruba eşit; `balanced` (varsayılan) yemek sayısı fazla gruba biraz daha fazla pay;
   * `varied` yemek sayısıyla orantılı (her yemek yaklaşık aynı sıklıkta çıkar). Küçük gruplar böylece sık tekrar etmez.
   */
  variety?: PlanVariety;
}

export type PlanVariety = 'equal' | 'balanced' | 'varied';
export const PLAN_VARIETY_EXPONENT: Record<PlanVariety, number> = { equal: 0, balanced: 0.5, varied: 1 };

export const DEFAULT_PLAN_SETTINGS: PlanSettings = { dayBans: {}, mealBans: { lunch: [], dinner: [] }, variety: 'balanced' };

/**
 * Kayıtlı / yedeklenmiş ayarları güncel biçime getirir.
 * Eski sürümlerdeki ortak "hafta sonu yasakları" (`weekendBans`) Cumartesi ve Pazar listelerine kopyalanır.
 */
export function normalizePlanSettings(
  raw?: { dayBans?: Record<string, BanEntry[]>; weekendBans?: BanEntry[]; mealBans?: Partial<Record<'lunch' | 'dinner', BanEntry[]>>; variety?: PlanVariety } | null
): PlanSettings {
  const dayBans: Record<string, BanEntry[]> = {};
  Object.entries(raw?.dayBans ?? {}).forEach(([day, entries]) => {
    if (entries?.length) dayBans[day] = Array.from(new Set(entries));
  });
  const legacy = raw?.weekendBans ?? [];
  if (legacy.length) ['6', '0'].forEach((day) => (dayBans[day] = Array.from(new Set([...(dayBans[day] ?? []), ...legacy]))));
  const mealBans = { lunch: Array.from(new Set(raw?.mealBans?.lunch ?? [])), dinner: Array.from(new Set(raw?.mealBans?.dinner ?? [])) };
  return { dayBans, mealBans, variety: raw?.variety && raw.variety in PLAN_VARIETY_EXPONENT ? raw.variety : 'balanced' };
}

/** Malzeme / üretim listesi için kişi sayıları. */
export interface PersonCounts {
  /** Hafta içi öğle yemeği kişi sayısı. */
  lunch: number;
  /** Hafta içi akşam yemeği kişi sayısı. */
  dinner: number;
  /** Hafta içi ara öğün kişi sayısı. */
  snack: number;
  /** Cumartesi ve Pazar: tüm öğünler (öğle, akşam, ara öğün) için kişi sayısı. */
  weekend: number;
}

export const DEFAULT_PERSONS: PersonCounts = { lunch: 100, dinner: 100, snack: 80, weekend: 50 };

export interface FourCourseMeal {
  soup: string | null;
  mainCourse: string | null;
  sideDish: string | null;
  complement: string | null;
}

export interface DailyMenu {
  date: string; // ISO date string YYYY-MM-DD
  lunch: FourCourseMeal;
  dinner: FourCourseMeal;
  snack: string | null; // FoodItem id
}

export interface ConflictEntry {
  date: string;
  mealKey: MainMealKey;
}

export interface ConflictWarning {
  itemId: string;
  itemName: string;
  conflictType: 'daily' | 'weekly' | 'monthly';
  conflicts: ConflictEntry[];
}

export interface CategoryMeta {
  key: CategoryKey;
  label: string;
  labelTR: string;
  color: string;
  accent: string;
  icon: string;
}

export type ViewMode = 'calendar' | 'list';
export type ActiveTab = 'planner' | 'pool' | 'kitchen' | 'order' | 'settings';

// --- MUTFAK (günlük tüketim raporu) -----------------------------------------

export type KitchenMealKey = 'kahvalti' | 'ogle' | 'aksam' | 'ara';
export type KitchenCardKey = KitchenMealKey | 'firin';

/** Raporda / günlük hesapta bir malzeme satırı. */
export interface KitchenLine {
  name: string;
  qty: number;
  unit: string;
}

/** Mutfaktakip `kt_days` kaydıyla uyumludur (içe aktarma doğrudan çalışır). */
export type KitchenBasis = 'lunch' | 'dinner' | 'snack';

export interface KitchenDay {
  lunch: number;
  dinner: number;
  /** Ara öğün kişi sayısı (eski kayıtlarda yoksa öğle sayısı kullanılır). */
  snack?: number;
  /** Her öğünün hangi kişi sayısını kullandığı. */
  basis: Record<KitchenMealKey, KitchenBasis>;
  /** Menüden gelenlere EK olarak elle seçilen reçeteler. */
  meals: Record<KitchenMealKey, string[]>;
  /** Fırın ürünleri (ekmek, simit…). */
  firin: { name: string; amt: number; unit: string }[];
  /** Öğüne eklenen doğrudan tüketim ürünleri (süt, meyve suyu…). */
  direkt: { name: string; amt: number; unit: string; meal?: KitchenMealKey }[];
  /** Elle düzenlenen rapor kartları (yoksa menüden hesaplanır). */
  report: Partial<Record<KitchenCardKey, KitchenLine[]>>;
}

// --- SİPARİŞ ------------------------------------------------------------------

export const ORDER_UNITS = ['Adet', 'kg', 'L', 'Paket', 'Kutu', 'Koli', 'Çuval'] as const;
export type OrderUnit = (typeof ORDER_UNITS)[number];

export interface OrderItem {
  name: string;
  qty: number;
  unit: string;
}
