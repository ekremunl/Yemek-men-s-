// src/components/settings/PersonCountsEditor.tsx
'use client';
import { Users } from 'lucide-react';
import { useAppStore } from '@/context/store';
import type { PersonCounts } from '@/types';

const FIELDS: { key: keyof PersonCounts; label: string; hint: string }[] = [
  { key: 'lunch', label: 'Öğle', hint: 'Hafta içi' },
  { key: 'dinner', label: 'Akşam', hint: 'Hafta içi' },
  { key: 'snack', label: 'Ara öğün', hint: 'Hafta içi' },
  { key: 'weekend', label: 'Hafta sonu', hint: 'Cmt/Paz: tüm öğünler' },
];

/** Malzeme, mutfak raporu ve sipariş hesabında kullanılan kişi sayıları. */
export default function PersonCountsEditor({ compact = false }: { compact?: boolean }) {
  const { persons, setPersons } = useAppStore((s) => ({ persons: s.persons, setPersons: s.setPersons }));
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
      <p className="flex items-center gap-2 text-xs font-semibold text-white/60 mb-2"><Users className="w-4 h-4" /> Kişi sayısı</p>
      <div className="grid grid-cols-2 gap-3">
        {FIELDS.map(({ key, label, hint }) => (
          <label key={key} className="text-[11px] text-white/45 space-y-1 block">
            <span>{label}{!compact && <span className="text-white/30"> · {hint}</span>}</span>
            <input type="number" inputMode="numeric" min={0} value={persons[key]}
              onChange={(e) => setPersons({ [key]: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
              className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2.5 text-white text-base" />
          </label>
        ))}
      </div>
    </div>
  );
}
