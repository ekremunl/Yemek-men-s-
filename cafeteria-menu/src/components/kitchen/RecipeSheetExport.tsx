// src/components/kitchen/RecipeSheetExport.tsx
'use client';
import { useMemo, useState } from 'react';
import { FileText, Share2 } from 'lucide-react';
import { useAppStore } from '@/context/store';
import { buildRecipeSheet, SHEET_SECTION_ORDER, SHEET_SECTION_TITLES, sheetCounts, type SheetSectionKey } from '@/lib/recipeSheet';
import { cn } from '@/lib/utils';
import BottomSheet from '@/components/ui/BottomSheet';

/** Reçete föyü: kayıtlı reçeteler + reçetesiz yemekler için boş şablon, PDF olarak indirilir / paylaşılır. */
export default function RecipeSheetExport({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { foodItems, recipes, addToast } = useAppStore((s) => ({ foodItems: s.foodItems, recipes: s.recipes, addToast: s.addToast }));
  const [includeBlank, setIncludeBlank] = useState(true);
  const [sections, setSections] = useState<SheetSectionKey[]>(['soups', 'mainCourses', 'sideDishes', 'snacks']);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState<null | 'pdf' | 'share'>(null);

  const built = useMemo(() => buildRecipeSheet(foodItems, recipes, { includeBlank, sections }), [foodItems, recipes, includeBlank, sections]);
  const counts = sheetCounts(built);
  const toggle = (key: SheetSectionKey) => setSections((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));

  const makeFile = async () => {
    const { buildRecipeSheetPdf } = await import('@/lib/pdf');
    const blob = await buildRecipeSheetPdf(built, { label: label.trim() || undefined });
    return new File([blob], 'recete-foyu.pdf', { type: 'application/pdf' });
  };
  const download = async () => {
    setBusy('pdf');
    try {
      const file = await makeFile();
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url; a.download = file.name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch {
      addToast({ type: 'error', title: 'PDF oluşturulamadı', message: 'İlk kullanımda yazı tipi için internet gerekebilir.' });
    } finally { setBusy(null); }
  };
  const share = async () => {
    setBusy('share');
    try {
      const file = await makeFile();
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Reçete föyü' });
      else addToast({ type: 'info', title: 'Paylaşım desteklenmiyor', message: '"PDF indir" düğmesini kullanın.' });
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') addToast({ type: 'error', title: 'Paylaşılamadı', message: 'Bunun yerine PDF indirin.' });
    } finally { setBusy(null); }
  };

  const total = counts.filled + counts.blank;
  return (
    <BottomSheet open={open} onClose={onClose} title="Reçete föyü (PDF)">
      <div className="space-y-4">
        <p className="text-xs text-white/50">Her yemek için 1 kişilik miktarlar listelenir. Reçetesi olmayan yemekler boş satırlarla gelir; çıktı alıp elle doldurabilirsiniz.</p>

        <div>
          <p className="text-xs font-semibold text-white/60 mb-2">Bölümler</p>
          <div className="flex flex-wrap gap-1.5">
            {SHEET_SECTION_ORDER.filter((k) => k !== 'other').map((key) => (
              <button key={key} type="button" aria-pressed={sections.includes(key)} onClick={() => toggle(key)}
                className={cn('px-3 min-h-[2.5rem] rounded-full text-xs font-medium border', sections.includes(key) ? 'bg-indigo-600 border-indigo-500 text-white' : 'border-white/10 text-white/60 bg-white/5')}>
                {SHEET_SECTION_TITLES[key]}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 min-h-[3rem] text-sm text-white/80">
          <input type="checkbox" checked={includeBlank} onChange={(e) => setIncludeBlank(e.target.checked)} className="w-5 h-5 accent-emerald-500" />
          Reçetesi olmayanları boş şablon olarak ekle
        </label>

        <label className="block text-[11px] text-white/45 space-y-1">
          <span>Sağ üst etiket (isteğe bağlı, örn. EK-1)</span>
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="EK-1" className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2.5 text-white text-base placeholder-white/30" />
        </label>

        <p className="text-xs text-white/50">{counts.filled} reçeteli yemek{includeBlank ? ` + ${counts.blank} boş şablon` : ''}</p>

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={download} disabled={busy !== null || total === 0} className="min-h-[3rem] flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold disabled:opacity-40 active:bg-emerald-500">
            <FileText className="w-4 h-4" /> {busy === 'pdf' ? 'Hazırlanıyor…' : 'PDF indir'}
          </button>
          <button type="button" onClick={share} disabled={busy !== null || total === 0} className="min-h-[3rem] flex items-center justify-center gap-2 rounded-xl bg-slate-600 text-white text-sm font-semibold disabled:opacity-40 active:bg-slate-500">
            <Share2 className="w-4 h-4" /> {busy === 'share' ? 'Hazırlanıyor…' : 'PDF paylaş'}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
