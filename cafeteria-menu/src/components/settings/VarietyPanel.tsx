// src/components/settings/VarietyPanel.tsx
'use client';
import { useMemo } from 'react';
import { Shuffle } from 'lucide-react';
import { useAppStore } from '@/context/store';
import { MAIN_GROUPS, MAIN_GROUP_LABEL, type PlanVariety } from '@/types';
import { cn } from '@/lib/utils';

const OPTIONS: { value: PlanVariety; label: string; hint: string }[] = [
  { value: 'equal', label: 'Eşit gruplar', hint: 'Her gruba aynı pay. Küçük gruptaki yemekler sık tekrar eder.' },
  { value: 'balanced', label: 'Dengeli (önerilen)', hint: 'Yemeği çok olan gruba biraz daha fazla pay verir.' },
  { value: 'varied', label: 'Çeşitli', hint: 'Pay, yemek sayısıyla orantılı: her yemek yaklaşık aynı sıklıkta çıkar.' },
];

/** Menü üreticinin gruplara pay dağıtımı: eşit mi, yemek sayısına göre mi (tekrarı azaltır). */
export default function VarietyPanel() {
  const { variety, setPlanSettings, foodItems } = useAppStore((s) => ({
    variety: s.planSettings.variety ?? 'balanced', setPlanSettings: s.setPlanSettings, foodItems: s.foodItems,
  }));
  const counts = useMemo(
    () => MAIN_GROUPS.map((g) => ({ group: g, count: foodItems.filter((i) => i.category === 'mainCourses' && i.group === g).length })),
    [foodItems]
  );
  const largest = Math.max(...counts.map((c) => c.count), 0);
  const small = counts.filter((c) => c.count > 0 && c.count <= 5 && c.count * 2 < largest);

  return (
    <section className="rounded-2xl bg-white/5 border border-white/10 p-5 space-y-4">
      <div>
        <h3 className="flex items-center gap-2 text-base font-semibold text-white"><Shuffle className="w-4 h-4" /> Menü çeşitliliği</h3>
        <p className="text-xs text-white/45 mt-1">Aynı yemeğin sık gelmesinin asıl nedeni, küçük bir grubun (örn. 4 yemekli etli sebze) diğerleriyle eşit pay almasıdır.</p>
      </div>

      <div role="radiogroup" aria-label="Menü çeşitliliği" className="space-y-2">
        {OPTIONS.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={variety === o.value} onClick={() => setPlanSettings({ variety: o.value })}
            className={cn('w-full text-left rounded-xl border px-4 py-3 min-h-[3.25rem] transition-colors',
              variety === o.value ? 'border-indigo-400 bg-indigo-500/15' : 'border-white/10 bg-white/5 active:bg-white/10')}>
            <span className="block text-sm font-semibold text-white">{o.label}</span>
            <span className="block text-[11px] text-white/50 mt-0.5">{o.hint}</span>
          </button>
        ))}
      </div>

      <div>
        <p className="text-xs font-semibold text-white/60 mb-2">Havuzdaki ana yemek sayısı</p>
        <div className="flex flex-wrap gap-1.5">
          {counts.map(({ group, count }) => (
            <span key={group} className={cn('px-3 py-1.5 rounded-full text-xs border', small.some((s) => s.group === group) ? 'border-amber-400/40 bg-amber-400/10 text-amber-100' : 'border-white/10 bg-white/5 text-white/70')}>
              {MAIN_GROUP_LABEL[group]}: {count}
            </span>
          ))}
        </div>
        {small.length > 0 && (
          <p className="mt-2 text-[11px] text-amber-200/80 leading-relaxed">
            {small.map((s) => `${MAIN_GROUP_LABEL[s.group]} (${s.count})`).join(', ')} grubunda az yemek var. Bu gruba yeni yemek eklemek tekrarı en çok azaltan şeydir.
          </p>
        )}
      </div>
    </section>
  );
}
