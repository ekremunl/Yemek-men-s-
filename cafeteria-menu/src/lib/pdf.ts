// src/lib/pdf.ts
// Gerçek PDF dosyası üretir (yazdırma penceresine bağlı değildir; mobilde de çalışır).
// Türkçe karakterler için küçültülmüş DejaVu Sans yazı tipi /public/fonts altından yüklenir.
import type { DailyMenu, FoodItem } from '@/types';
import { formatSheetQty, sheetRowLabel, type SheetEntry, type SheetSection, type SheetUnit } from '@/lib/recipeSheet';
import { MEAL_COURSE_FIELDS } from '@/lib/menu';
import { DAY_NAMES_TR_FULL, MONTH_NAMES_TR, createLocalDate, getCalendarDateKey, getDaysInMonth } from '@/lib/utils';

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

async function fetchFontBase64(file: string): Promise<string> {
  const response = await fetch(`${BASE}/fonts/${file}`);
  if (!response.ok) throw new Error('Yazı tipi yüklenemedi');
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  }
  return btoa(binary);
}

/**
 * Aylık menü PDF'i: e-okul pansiyon yemek menüsü düzeni.
 * Dikey A4, sütunlar: Tarih | Öğle | Akşam | Ara Öğün. Her hücrede yemekler büyük harfle, virgülle yan yana.
 * Kahvaltı, okul/müdür adları ve imza alanı yoktur. Tek sayfaya sığması için yazı boyutu otomatik seçilir.
 */
export async function buildMonthPdf(
  year: number,
  month: number,
  menus: DailyMenu[],
  foodItems: FoodItem[]
): Promise<Blob> {
  const [{ jsPDF }, autoTableModule, regular, bold] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    fetchFontBase64('DejaVuSans.ttf'),
    fetchFontBase64('DejaVuSans-Bold.ttf'),
  ]);
  const autoTable = autoTableModule.default;

  const itemById = new Map(foodItems.map((i) => [i.id, i]));
  const upper = (text: string) => text.toLocaleUpperCase('tr-TR');
  const mealText = (ids: (string | null | undefined)[]) => {
    const names = ids.map((id) => (id ? itemById.get(id)?.name ?? '' : '')).filter(Boolean);
    return names.length ? `${upper(names.join(', '))}.` : '';
  };

  const pad = (n: number) => String(n).padStart(2, '0');
  const body = Array.from({ length: getDaysInMonth(year, month) }, (_, i) => {
    const day = i + 1;
    const menu = menus.find((m) => m.date === getCalendarDateKey(year, month, day));
    const dow = createLocalDate(year, month, day).getDay();
    return [
      `${pad(day)} ${MONTH_NAMES_TR[month]} ${year}\n${DAY_NAMES_TR_FULL[(dow + 6) % 7]}`,
      mealText(menu ? MEAL_COURSE_FIELDS.map((f) => menu.lunch[f]) : []),
      mealText(menu ? MEAL_COURSE_FIELDS.map((f) => menu.dinner[f]) : []),
      mealText([menu?.snack]),
    ];
  });

  const startY = 24;
  const bottom = 8;
  const rowHeight = Math.min(12, (297 - startY - bottom) / (body.length + 1));

  const render = (fontSize: number) => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.addFileToVFS('DejaVuSans.ttf', regular);
    doc.addFileToVFS('DejaVuSans-Bold.ttf', bold);
    doc.addFont('DejaVuSans.ttf', 'DejaVu', 'normal');
    doc.addFont('DejaVuSans-Bold.ttf', 'DejaVu', 'bold');
    doc.setFont('DejaVu', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(0, 0, 0);
    doc.text(`${MONTH_NAMES_TR[month]} Ayı Pansiyon Yemek Menüsü`, 105, 16, { align: 'center' });

    autoTable(doc, {
      head: [['Tarih', 'Öğle', 'Akşam', 'Ara Öğün']],
      body,
      startY,
      margin: { left: 10, right: 10, top: 10, bottom },
      theme: 'grid',
      tableWidth: 190,
      styles: {
        font: 'DejaVu', fontSize, cellPadding: { top: 1.2, bottom: 1.2, left: 1.6, right: 1.4 },
        overflow: 'linebreak', valign: 'middle', lineColor: [0, 0, 0], lineWidth: 0.2, textColor: [0, 0, 0],
        minCellHeight: rowHeight,
      },
      headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: 'bold', fontSize: fontSize + 0.5 },
      columnStyles: { 0: { cellWidth: 30, fontStyle: 'bold' }, 1: { cellWidth: 66 }, 2: { cellWidth: 66 }, 3: { cellWidth: 28 } },
    });
    return doc;
  };

  // Tek sayfaya sığan en büyük yazı boyutunu seç.
  let doc = render(8);
  for (const size of [7.5, 7, 6.5, 6, 5.5]) {
    if (doc.getNumberOfPages() === 1) break;
    doc = render(size);
  }
  return doc.output('blob');
}

// ---------------------------------------------------------------------------
// Günlük mutfak raporu (tek A4 sayfa, iki sütun)
// ---------------------------------------------------------------------------

export interface DayReportData {
  dateLabel: string;
  headcounts: { lunch: number; dinner: number; snack?: number };
  summary: { label: string; names: string[] }[];
  cards: { label: string; rows: { name: string; qty: number; unit: string }[] }[];
}

const fmtQty = (q: number) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(q);

export async function buildDayReportPdf(data: DayReportData): Promise<Blob> {
  const [{ jsPDF }, regular, bold] = await Promise.all([import('jspdf'), fetchFontBase64('DejaVuSans.ttf'), fetchFontBase64('DejaVuSans-Bold.ttf')]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.addFileToVFS('DejaVuSans.ttf', regular);
  doc.addFileToVFS('DejaVuSans-Bold.ttf', bold);
  doc.addFont('DejaVuSans.ttf', 'DejaVu', 'normal');
  doc.addFont('DejaVuSans-Bold.ttf', 'DejaVu', 'bold');

  const M = 10;
  const W = 210 - M * 2;
  doc.setFont('DejaVu', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 107, 92);
  doc.text('GÜNLÜK RAPOR', M, 12);
  doc.setFontSize(16);
  doc.setTextColor(20, 30, 30);
  doc.text('Günlük Tüketim Raporu', M, 19);
  doc.setFontSize(10);
  doc.text(data.dateLabel, 210 - M, 13, { align: 'right' });
  doc.setFont('DejaVu', 'normal');
  doc.setFontSize(8);
  doc.text(`Öğle: ${data.headcounts.lunch} · Akşam: ${data.headcounts.dinner}${data.headcounts.snack !== undefined ? ` · Ara: ${data.headcounts.snack}` : ''} kişi`, 210 - M, 18, { align: 'right' });
  doc.setDrawColor(20, 30, 30);
  doc.setLineWidth(0.5);
  doc.line(M, 22, 210 - M, 22);

  // Menü özeti (4 sütun)
  let y = 27;
  const colW = W / 4;
  let summaryH = 0;
  data.summary.forEach((s, i) => {
    const x = M + i * colW;
    doc.setFont('DejaVu', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 107, 92);
    doc.text(s.label.replace(' Yemeği', '').toUpperCase(), x, y);
    doc.setFont('DejaVu', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(20, 30, 30);
    const text = s.names.length ? s.names.join(', ') : '—';
    const lines = doc.splitTextToSize(text, colW - 3) as string[];
    doc.text(lines, x, y + 4);
    summaryH = Math.max(summaryH, 4 + lines.length * 3.2);
  });
  y += summaryH + 4;
  doc.setDrawColor(200, 210, 205);
  doc.setLineWidth(0.2);
  doc.line(M, y - 2, 210 - M, y - 2);

  // Kartları iki sütuna dengeli böl (sıra korunur)
  const cards = data.cards;
  const weights = cards.map((c) => c.rows.length + 3);
  const total = weights.reduce((a, b) => a + b, 0);
  let split = 1, best = Infinity, acc = 0;
  weights.forEach((w, i) => {
    acc += w;
    const diff = Math.abs(acc - (total - acc));
    if (diff < best) { best = diff; split = i + 1; }
  });
  const columns = [cards.slice(0, split), cards.slice(split)];

  const available = 297 - M - y;
  const heightFor = (lh: number) =>
    Math.max(...columns.map((col) => col.reduce((sum, c) => sum + lh * 1.5 + Math.max(1, c.rows.length) * lh + 3, 0)));
  let lh = 5.2;
  while (lh > 2.6 && heightFor(lh) > available) lh -= 0.2;
  const fontSize = Math.min(9, lh * 1.75);
  const gap = 6;
  const cw = (W - gap) / 2;

  columns.forEach((col, ci) => {
    const x0 = M + ci * (cw + gap);
    let cy = y + 2;
    col.forEach((card) => {
      doc.setFont('DejaVu', 'bold');
      doc.setFontSize(fontSize + 1.5);
      doc.setTextColor(20, 30, 30);
      doc.text(`${card.label}`, x0, cy + lh);
      doc.setFont('DejaVu', 'normal');
      doc.setFontSize(fontSize - 1);
      doc.setTextColor(110, 120, 120);
      doc.text(`${card.rows.length} kalem`, x0 + cw, cy + lh, { align: 'right' });
      cy += lh * 1.5;
      doc.setDrawColor(20, 30, 30);
      doc.setLineWidth(0.3);
      doc.line(x0, cy - lh * 0.35, x0 + cw, cy - lh * 0.35);
      doc.setFontSize(fontSize);
      doc.setTextColor(20, 30, 30);
      if (card.rows.length === 0) {
        doc.setTextColor(150, 160, 160);
        doc.text('Kayıt yok', x0, cy + lh * 0.6);
        cy += lh;
      }
      card.rows.forEach((row) => {
        const qty = `${fmtQty(row.qty)} ${row.unit}`;
        doc.setFont('DejaVu', 'bold');
        const qw = doc.getTextWidth(qty);
        doc.setFont('DejaVu', 'normal');
        let name = row.name || '—';
        while (name.length > 3 && doc.getTextWidth(name) > cw - qw - 3) name = name.slice(0, -2);
        if (name !== (row.name || '—')) name += '…';
        doc.text(name, x0, cy + lh * 0.6);
        doc.setFont('DejaVu', 'bold');
        doc.text(qty, x0 + cw, cy + lh * 0.6, { align: 'right' });
        doc.setDrawColor(225, 230, 226);
        doc.setLineWidth(0.15);
        doc.line(x0, cy + lh * 0.85, x0 + cw, cy + lh * 0.85);
        cy += lh;
      });
      cy += 3;
    });
  });

  return doc.output('blob');
}

// ---------------------------------------------------------------------------
// Reçete föyü: kategori başlıkları, iki sütun, her yemek için "1 prs" miktarları.
// Reçetesi olmayan yemekler boş çizgili satırlarla gelir (elle doldurulur).
// ---------------------------------------------------------------------------

export interface RecipeSheetPdfOptions {
  /** Her sayfanın sağ üstündeki etiket (örn. "EK-1"); boşsa yazılmaz. */
  label?: string;
  /** Miktar sütunları (kişi/porsiyon sayıları). Varsayılan: yalnız 1 prs. */
  portions?: number[];
  /** Miktarların yazılacağı birim: kilogram (varsayılan) ya da gram. */
  unit?: SheetUnit;
}

export async function buildRecipeSheetPdf(sections: SheetSection[], options: RecipeSheetPdfOptions = {}): Promise<Blob> {
  const [{ jsPDF }, regular, bold] = await Promise.all([import('jspdf'), fetchFontBase64('DejaVuSans.ttf'), fetchFontBase64('DejaVuSans-Bold.ttf')]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.addFileToVFS('DejaVuSans.ttf', regular);
  doc.addFileToVFS('DejaVuSans-Bold.ttf', bold);
  doc.addFont('DejaVuSans.ttf', 'DejaVu', 'normal');
  doc.addFont('DejaVuSans-Bold.ttf', 'DejaVu', 'bold');
  doc.setTextColor(0, 0, 0);

  const PAGE_W = 210;
  const MARGIN_X = 16;
  const TOP = 16;
  const BOTTOM = 285;
  const GAP = 14;
  const COL_W = (PAGE_W - 2 * MARGIN_X - GAP) / 2;
  const COL_X = [MARGIN_X, MARGIN_X + COL_W + GAP];
  const ROW_H = 4.2;
  const portions = options.portions?.length ? options.portions : [1];
  const unit: SheetUnit = options.unit ?? 'kg';
  const NUM_W = portions.length >= 4 ? 13 : 16; // her miktar sütununun genişliği (mm); sütun çoğalınca daralır
  const NAME_W = COL_W - portions.length * NUM_W - 2;
  /** j. miktar sütununun sağ kenarı. */
  const numRight = (x: number, j: number) => x + COL_W - (portions.length - 1 - j) * NUM_W;
  const BLANK_ROWS = 8;
  const upper = (t: string) => t.toLocaleUpperCase('tr-TR');

  let page = 0;
  let y = TOP;

  const underlined = (text: string, x: number, yy: number, size: number) => {
    doc.setFont('DejaVu', 'bold');
    doc.setFontSize(size);
    doc.text(text, x, yy);
    doc.setLineWidth(0.25);
    doc.line(x, yy + 0.7, x + doc.getTextWidth(text), yy + 0.7);
  };

  const pageHeader = (title: string, subtitle?: string) => {
    y = TOP;
    underlined(title, MARGIN_X, y, 10);
    if (options.label) {
      doc.setFont('DejaVu', 'bold');
      doc.setFontSize(10);
      doc.text(options.label, PAGE_W - MARGIN_X, y, { align: 'right' });
    }
    y += 8;
    if (subtitle) {
      underlined(subtitle, MARGIN_X, y, 9);
      y += 7;
    }
  };

  const newPage = (title: string, subtitle?: string) => {
    if (page > 0) doc.addPage();
    page += 1;
    pageHeader(title, subtitle);
  };

  /** Bir yemek bloğunun yüksekliği (başlık + satırlar; uzun adlar sarılır). */
  const measure = (entry: SheetEntry): { height: number; lines: { text: string[]; qty: string[] }[]; title: string[] } => {
    doc.setFont('DejaVu', 'bold');
    doc.setFontSize(8.5);
    const title = doc.splitTextToSize(upper(entry.title), NAME_W) as string[];
    doc.setFont('DejaVu', 'normal');
    doc.setFontSize(8);
    const lines = entry.rows.map((r) => ({ text: doc.splitTextToSize(sheetRowLabel(r), NAME_W) as string[], qty: portions.map((p) => formatSheetQty(r, p, unit)) }));
    const rowsHeight = entry.blank ? BLANK_ROWS * (ROW_H + 1) : lines.reduce((sum, l) => sum + l.text.length * ROW_H, 0);
    return { height: title.length * 4 + 3 + rowsHeight, lines, title };
  };

  const drawEntry = (entry: SheetEntry, x: number, top: number, m: ReturnType<typeof measure>) => {
    let yy = top;
    doc.setFont('DejaVu', 'bold');
    doc.setFontSize(8.5);
    m.title.forEach((line, i) => {
      doc.text(line, x, yy);
      if (i === m.title.length - 1) {
        doc.setLineWidth(0.25);
        doc.line(x, yy + 0.7, x + doc.getTextWidth(line), yy + 0.7);
      }
      yy += 4;
    });
    doc.setFontSize(7.5);
    portions.forEach((p, j) => doc.text(`${p} prs`, numRight(x, j), top, { align: 'right' }));
    yy += 1.5;
    doc.setFont('DejaVu', 'normal');
    doc.setFontSize(8);
    if (entry.blank) {
      doc.setDrawColor(150, 150, 150);
      doc.setLineWidth(0.15);
      for (let i = 0; i < BLANK_ROWS; i++) {
        yy += ROW_H + 1;
        doc.line(x, yy, x + COL_W, yy);
      }
      doc.setDrawColor(0, 0, 0);
    } else {
      m.lines.forEach((line) => {
        line.text.forEach((t, i) => {
          doc.text(t, x, yy);
          if (i === 0) line.qty.forEach((q, j) => doc.text(q, numRight(x, j), yy, { align: 'right' }));
          yy += ROW_H;
        });
      });
    }
  };

  sections.forEach((section) => {
    let first = true;
    section.groups.forEach((group) => {
      const subtitle = group.title;
      // Bölüm ilk kez açılırken ya da sığmayınca yeni sayfa; alt başlık sonraki sayfalarda tekrarlanır.
      const ensure = (needed: number) => {
        if (first) {
          newPage(section.title, subtitle);
          first = false;
        } else if (y + needed > BOTTOM) {
          newPage(section.title, subtitle);
        }
      };
      if (first) ensure(0);
      else if (subtitle) {
        // Alt başlık, ilk yemek satırıyla birlikte sığmıyorsa yeni sayfada başlasın (başlık sayfa sonunda kalmasın).
        const firstRow = Math.max(...group.entries.slice(0, 2).map((e) => measure(e).height));
        if (y + 7 + firstRow > BOTTOM) newPage(section.title, subtitle);
        else {
          underlined(subtitle, MARGIN_X, y, 9);
          y += 7;
        }
      }
      for (let i = 0; i < group.entries.length; i += 2) {
        const pair = group.entries.slice(i, i + 2);
        const measured = pair.map(measure);
        const rowHeight = Math.max(...measured.map((m) => m.height));
        ensure(rowHeight);
        pair.forEach((entry, k) => drawEntry(entry, COL_X[k], y, measured[k]));
        y += rowHeight + 7;
      }
    });
  });

  if (page === 0) newPage('REÇETE FÖYÜ');

  // Sayfa numaraları (sağ alt)
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setFont('DejaVu', 'normal');
    doc.setFontSize(8);
    doc.text(String(p), PAGE_W - MARGIN_X, 291, { align: 'right' });
    doc.setFontSize(6.5);
    doc.text(`Miktarlar ${unit === 'kg' ? 'kg' : 'gram'} cinsindendir (1 ml = 1 gr kabul edilmiştir); adet, paket gibi birimler malzeme adının yanında belirtilmiştir.`, MARGIN_X, 291);
  }
  return doc.output('blob');
}
