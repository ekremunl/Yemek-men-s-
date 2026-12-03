// src/components/planner/BalanceSummary.tsx
'use client';
import { useMemo, useState } from 'react';
import { ChevronDown, Scale } from 'lucide-react';
import { useAppStore } from '@/context/store';
import { analyzeBalance } from '@/lib/balance';
import { cn, getMonthMenus, MONTH_NAMES_TR } from '@/lib/utils';

/** "Menü dengesi": haftada çok bakliyat ya da adı benzeyen ana yemeklerin art arda gelmesi (elle düzenlemelerde de uyarır). */
export default function BalanceSummary() {
  const { menus, foodItems, currentYear, currentMonth } = useAppStore((s) => ({
    menus: s.menus, foodItems: s.foodItems, currentYear: s.currentYear, currentMonth: s.currentMonth,
  }));
  const [open, setOpen] = useState(false);
  const issues = useMemo(() => analyzeBalance(menus, foodItems, currentYear, currentMonth), [menus, foodItems, currentYear, currentMonth]);
  if (getMonthMenus(menus, currentYear, currentMonth).length === 0) return null;

  const legume = issues.filter((i) => i.type === 'legume');
  const similar = issues.filter((i) => i.type === 'similar');
  const ok = issues.length === 0;

  return (
    <section className="rounded-2xl border border-white/10 bg-white/5">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center gap-3 px-4 min-h-[3.25rem] text-left">
        <Scale className={cn('w-4 h-4 shrink-0', ok ? 'text-emerald-300' : 'text-amber-300')} />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold text-white">Menü dengesi · {MONTH_NAMES_TR[currentMonth]}</span>
          <span className={cn('block text-[11px] truncate', ok ? 'text-emerald-300/80' : 'text-amber-200/80')}>
            {ok ? 'Bakliyat ve benzer yemek dengesi iyi' : `${legume.length} bakliyat · ${similar.length} benzer yemek uyarısı`}
          </span>
        </span>
        <ChevronDown className={cn('w-4 h-4 text-white/40 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3">
          <p className="text-[11px] text-white/40">Bakliyat haftada en fazla 2 kez; adı benzeyen ana yemekler (ör. mantarlı tavuk sote / mantarlı et sote) art arda gelmemeli. Otomatik menü buna uyar; elle değiştirince burada uyarılır.</p>
          {ok ? <p className="text-xs text-emerald-300/80">Uyarı yok.</p> : (
            <ul className="space-y-1.5">
              {issues.map((i, idx) => (
                <li key={idx} className="rounded-lg bg-amber-400/5 border border-amber-400/20 px-3 py-2 text-xs text-amber-100/90 leading-relaxed">{i.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
