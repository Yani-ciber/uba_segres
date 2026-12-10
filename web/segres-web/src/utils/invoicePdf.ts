export type InvoicePdfRow = {
  id: number;
  date: string | null;
  report: string | null;
  machine: string | null;
  arrival: string | null;
  departure: string | null;
  restartTime: string | null;
  dayType: string;
  description: string | null;
  hourlyRate: number | null;
  time75: string | null;
  time100: string | null;
  amount75: number;
  amount100: number;
  solutionTime: string | null;
  total: number;
};

export type InvoicePdfSummary = {
  count: number;
  subtotal: number;
  tax: number;
  total: number;
  rateBreakdown: { hourlyRate: number; durationMinutes: number; standbyDays: number; amount: number }[];
};

// A4 portrait, measured in PDF points.
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 24;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const FONT_WIDTH = 0.26;
const WIN_ANSI: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86,
  0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c,
  0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
  0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

type BillingLine = {
  report: string;
  date: string;
  entry: string;
  exit: string;
  rate: number;
  duration: number;
  amount: number;
  standby: boolean;
};

function pdfHex(value: string): string {
  return `<${Array.from(value, character => {
    const code = character.codePointAt(0) ?? 0x3f;
    return (code <= 0xff ? code : WIN_ANSI[code] ?? 0x3f).toString(16).padStart(2, '0');
  }).join('')}>`;
}

function n(value: number): string { return Number(value.toFixed(2)).toString(); }
function centeredX(value: string, x: number, width: number, size: number): number {
  return x + Math.max(3, (width - value.length * size * FONT_WIDTH) / 2);
}
function dateLabel(value: string | null): string {
  if (!value) return 'Sin fecha';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
  return `${match[3]}-${months[Number(match[2]) - 1] ?? match[2]}-${match[1].slice(-2)}`;
}
function timeLabel(value: string | null): string { return value ? value.slice(0, 5) : ''; }
function minutes(value: string | null): number {
  if (!value) return 0;
  const match = /^(\d{1,3}):(\d{2})/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}
function timeAt(value: number): string {
  const normalized = ((value % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
}
function isStandby(row: InvoicePdfRow): boolean {
  return stringLike(row.description).includes('STANDBY');
}
function stringLike(value: string | null): string {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, '').toUpperCase();
}
function money(value: number): string {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function toBillingLines(items: InvoicePdfRow[]): BillingLine[] {
  const groups = new Map<string, InvoicePdfRow[]>();
  for (const item of items) {
    const key = [item.date?.slice(0, 10) ?? '', item.report?.trim() ?? '', item.machine?.trim() ?? '', timeLabel(item.arrival), timeLabel(item.departure)].join('|');
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  const result: BillingLine[] = [];
  for (const group of groups.values()) {
    const exemplar = group[0];
    const report = (exemplar.report ?? '').trim().replace(/^\d+$/, match => match.padStart(6, '0'));
    const date = dateLabel(exemplar.date);
    const standbyRows = group.filter(isStandby);
    if (standbyRows.length) {
      const standby = standbyRows[0];
      result.push({ report, date, entry: 'Stand By', exit: '', rate: standby.hourlyRate ?? standby.total, duration: 0, amount: standby.total, standby: true });
      continue;
    }

    const tranches = group.flatMap(item => {
      const rowSegments: { rate: number; duration: number; amount: number }[] = [];
      const duration75 = minutes(item.time75);
      const duration100 = minutes(item.time100);
      if (duration75 > 0 || item.amount75 !== 0) rowSegments.push({ rate: 75, duration: duration75, amount: item.amount75 });
      if (duration100 > 0 || item.amount100 !== 0) rowSegments.push({ rate: 100, duration: duration100, amount: item.amount100 });
      if (!rowSegments.length && item.hourlyRate !== null) {
        rowSegments.push({ rate: item.hourlyRate, duration: minutes(item.solutionTime), amount: item.total });
      }
      return rowSegments;
    }).sort((left, right) => left.rate - right.rate);

    let cursor = minutes(exemplar.arrival);
    const endOfService = exemplar.departure ? minutes(exemplar.departure) : null;
    for (let index = 0; index < tranches.length; index++) {
      const tranche = tranches[index];
      const start = cursor;
      const calculatedEnd = start + tranche.duration;
      const isLast = index === tranches.length - 1;
      const end = isLast && endOfService !== null && calculatedEnd >= endOfService
        ? endOfService
        : calculatedEnd;
      result.push({
        report: index === 0 ? report : '',
        date: index === 0 ? date : '',
        entry: exemplar.arrival ? timeAt(start) : '',
        exit: exemplar.departure && isLast ? timeLabel(exemplar.departure) : tranche.duration ? timeAt(end) : '',
        rate: tranche.rate,
        duration: tranche.duration,
        amount: tranche.amount,
        standby: false,
      });
      cursor = end;
    }
  }
  return result;
}

export function downloadInvoicePdf(options: {
  items: InvoicePdfRow[];
  summary: InvoicePdfSummary;
  from: string;
  to: string;
  search: string;
  generatedAt: Date;
}): void {
  const pages: string[][] = [];
  let page: string[] = [];
  let cursor = 0;
  const text = (value: string, x: number, top: number, size = 8, bold = false, color = '0.10 0.16 0.22') => {
    page.push(`BT /${bold ? 'F2' : 'F1'} ${n(size)} Tf ${color} rg 1 0 0 1 ${n(x)} ${n(PAGE_HEIGHT - top)} Tm ${pdfHex(value)} Tj ET`);
  };
  const line = (x1: number, y1: number, x2: number, y2: number, color = '0 0 0', width = 0.65) => {
    page.push(`${color} RG ${n(width)} w ${n(x1)} ${n(PAGE_HEIGHT - y1)} m ${n(x2)} ${n(PAGE_HEIGHT - y2)} l S`);
  };
  const rect = (x: number, top: number, width: number, height: number, fill: string, stroke = '0 0 0') => {
    page.push(`${fill} rg ${stroke} RG 0.65 w ${n(x)} ${n(PAGE_HEIGHT - top - height)} ${n(width)} ${n(height)} re B`);
  };

  const periodLabel = () => {
    if (options.from && options.to) return `Periodo: ${dateLabel(options.from)} al ${dateLabel(options.to)}`;
    if (options.from) return `Desde ${dateLabel(options.from)}`;
    if (options.to) return `Hasta ${dateLabel(options.to)}`;
    return 'Todos los periodos';
  };
  const columnWidths = [CONTENT_WIDTH * 0.17, CONTENT_WIDTH * 0.17, CONTENT_WIDTH * 0.16, CONTENT_WIDTH * 0.16, CONTENT_WIDTH * 0.17, CONTENT_WIDTH * 0.17];
  const headers = ['R/S No.', 'Fecha de\natención', 'Hora de\nentrada', 'Hora de\nsalida', 'Importe x\nhoras', 'Total horas'];
  const startPage = (continued: boolean) => {
    page = [];
    pages.push(page);
    text('SEGRES', MARGIN, 29, 17, true, '0.08 0.16 0.24');
    text('REPORTE DE FACTURACIÓN DE SERVICIOS', 130, 26, 11, true, '0.10 0.18 0.26');
    text(`${periodLabel()}${options.search.trim() ? ` · Filtro: ${options.search.trim()}` : ''}${continued ? ' · Continuación' : ''}`, 130, 42, 7, false, '0.35 0.42 0.49');
    text('USD', PAGE_WIDTH - MARGIN - 40, 26, 9, true, '0.08 0.48 0.42');
    text(`Emitido: ${options.generatedAt.toLocaleDateString('es-PE')}`, PAGE_WIDTH - MARGIN - 76, 42, 6, false, '0.35 0.42 0.49');
    line(MARGIN, 53, PAGE_WIDTH - MARGIN, 53, '0.08 0.48 0.42', 1.2);

    const top = 63;
    const headerHeight = 30;
    rect(MARGIN, top, CONTENT_WIDTH, headerHeight, '0.96 0.97 0.98');
    let x = MARGIN;
    headers.forEach((header, index) => {
      const lines = header.split('\n');
      lines.forEach((label, lineIndex) => text(label, centeredX(label, x, columnWidths[index], 7.2), top + 12 + lineIndex * 9, 7.2, true, '0.12 0.19 0.26'));
      x += columnWidths[index];
    });
    cursor = top + headerHeight;
  };

  const rows = toBillingLines(options.items);
  startPage(false);
  const rowHeight = 25;
  const tableBottom = PAGE_HEIGHT - 128;
  for (const row of rows) {
    if (cursor + rowHeight > tableBottom) startPage(true);
    const top = cursor;
    const values = [row.report, row.date, row.entry, row.exit, money(row.rate), row.standby ? '' : `${String(Math.floor(row.duration / 60)).padStart(2, '0')}:${String(row.duration % 60).padStart(2, '0')}`];
    let x = MARGIN;
    const verticals = [MARGIN];
    columnWidths.forEach(width => { x += width; verticals.push(x); });
    rect(MARGIN, top, CONTENT_WIDTH, rowHeight, '1 1 1');
    for (let index = 0; index < columnWidths.length; index++) {
      // Stand By is shown centered across both time columns, as in the supplied reference.
      if (row.standby && index === 3) continue;
      if (row.standby && index === 2) {
        const label = 'Stand By';
        const span = columnWidths[2] + columnWidths[3];
        text(label, centeredX(label, verticals[2], span, 8), top + 16, 8, false);
      } else {
        const value = values[index];
        text(value, centeredX(value, verticals[index], columnWidths[index], 8), top + 16, 8, index === 4, index === 4 ? '0.10 0.18 0.26' : '0.16 0.20 0.24');
      }
    }
    verticals.slice(1, -1).forEach((xValue, index) => {
      if (row.standby && index === 2) return;
      line(xValue, top, xValue, top + rowHeight, '0 0 0', 0.65);
    });
    cursor += rowHeight;
  }

  const summaryHeight = Math.max(130, 95 + options.summary.rateBreakdown.length * 16);
  if (cursor + summaryHeight > PAGE_HEIGHT - 30) startPage(true);
  const summaryTop = cursor + 10;
  line(MARGIN, summaryTop, PAGE_WIDTH - MARGIN, summaryTop, '0 0 0', 0.85);
  const totalMinutes = options.summary.rateBreakdown.reduce((sum, item) => sum + item.durationMinutes, 0);
  text('Total horas', PAGE_WIDTH * 0.36, summaryTop + 17, 8, true);
  text(`${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`, PAGE_WIDTH - MARGIN - 58, summaryTop + 17, 8, true);

  let detailTop = summaryTop + 38;
  for (const rate of options.summary.rateBreakdown) {
    const isStandByRate = rate.standbyDays > 0;
    const durationLabel = isStandByRate
      ? `${rate.standbyDays} ${rate.standbyDays === 1 ? 'día' : 'días'} Stand By`
      : `${String(Math.floor(rate.durationMinutes / 60)).padStart(2, '0')}:${String(rate.durationMinutes % 60).padStart(2, '0')} horas de`;
    text(durationLabel, PAGE_WIDTH * 0.40, detailTop, 8);
    text(`USD ${money(rate.hourlyRate)}`, PAGE_WIDTH * 0.60, detailTop, 8);
    text(`US$    ${money(rate.amount)}`, PAGE_WIDTH - MARGIN - 136, detailTop, 8, true);
    detailTop += 16;
  }
  line(PAGE_WIDTH - MARGIN - 195, detailTop + 1, PAGE_WIDTH - MARGIN, detailTop + 1, '0 0 0', 1.1);
  text(`Subtotal US$ ${money(options.summary.subtotal)}`, PAGE_WIDTH - MARGIN - 195, detailTop + 15, 8, true);
  text(`IGV 18%  US$ ${money(options.summary.tax)}`, PAGE_WIDTH - MARGIN - 195, detailTop + 29, 7.5);
  text(`Total US$ ${money(options.summary.total)} (IGV incluido)`, PAGE_WIDTH - MARGIN - 195, detailTop + 44, 9, true, '0.08 0.42 0.38');

  const objects: string[] = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const pageIds = pages.map((_, index) => 5 + index * 2);
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  pages.forEach((content, index) => {
    const pageId = pageIds[index];
    content.push(`0.38 0.45 0.52 rg BT /F1 6 Tf 1 0 0 1 ${MARGIN} 18 Tm ${pdfHex('Detalle de servicios de mantenimiento · Importes en USD')} Tj ET`);
    content.push(`0.38 0.45 0.52 rg BT /F1 6 Tf 1 0 0 1 ${PAGE_WIDTH - MARGIN - 48} 18 Tm ${pdfHex(`Página ${index + 1} de ${pages.length}`)} Tj ET`);
    const stream = content.join('\n');
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const blob = new Blob([pdf], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateTag = options.from && options.to ? `${options.from}-${options.to}` : options.generatedAt.toISOString().slice(0, 10);
  link.href = url;
  link.download = `SEGRES-facturacion-${dateTag}.pdf`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type BilledPartPdfRow = {
  date: string | null;
  report: string | null;
  machine: string;
  code: string;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
};

export function downloadBilledPartsPdf(options: {
  items: BilledPartPdfRow[];
  summary: { lines: number; quantity: number; subtotal: number; tax: number; total: number };
  year: number;
  month: number;
  generatedAt: Date;
}): void {
  const pages: string[][] = [];
  let page: string[] = [];
  let cursor = 0;
  const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const text = (value: string, x: number, top: number, size = 7, bold = false, color = '0.10 0.16 0.22') => {
    page.push(`BT /${bold ? 'F2' : 'F1'} ${n(size)} Tf ${color} rg 1 0 0 1 ${n(x)} ${n(PAGE_HEIGHT - top)} Tm ${pdfHex(value)} Tj ET`);
  };
  const line = (x1: number, y1: number, x2: number, y2: number, color = '0 0 0', width = 0.6) => {
    page.push(`${color} RG ${n(width)} w ${n(x1)} ${n(PAGE_HEIGHT - y1)} m ${n(x2)} ${n(PAGE_HEIGHT - y2)} l S`);
  };
  const rect = (x: number, top: number, width: number, height: number, fill: string) => {
    page.push(`${fill} rg 0.55 G 0.55 w ${n(x)} ${n(PAGE_HEIGHT - top - height)} ${n(width)} ${n(height)} re B`);
  };
  const widths = [43, 43, 45, 70, 155, 42, 72, 77];
  const headers = ['FECHA', 'MÁQUINA', 'REPORTE', 'CÓDIGO', 'DESCRIPCIÓN', 'CANT.', 'IMPORTE UNIT.', 'IMPORTE USD'];
  const moneyValue = (value: number) => `USD ${money(value)}`;
  const startPage = (continued: boolean) => {
    page = [];
    pages.push(page);
    text('SEGRES', MARGIN, 29, 17, true, '0.08 0.16 0.24');
    text('REPORTE DE PIEZAS FACTURADAS', 130, 26, 11, true, '0.10 0.18 0.26');
    text(`${monthNames[options.month - 1]} ${options.year}${continued ? ' · Continuación' : ''}`, 130, 42, 7, false, '0.35 0.42 0.49');
    text(`Emitido: ${options.generatedAt.toLocaleDateString('es-PE')}`, PAGE_WIDTH - MARGIN - 80, 26, 6, false, '0.35 0.42 0.49');
    line(MARGIN, 53, PAGE_WIDTH - MARGIN, 53, '0.08 0.48 0.42', 1.2);
    if (!continued) {
      const boxes = [
        ['PIEZAS', String(options.summary.quantity)],
        ['SUBTOTAL', moneyValue(options.summary.subtotal)],
        ['IGV · 18%', moneyValue(options.summary.tax)],
        ['TOTAL CON IGV', moneyValue(options.summary.total)],
      ];
      const boxGap = 6;
      const boxWidth = (CONTENT_WIDTH - boxGap * 3) / 4;
      boxes.forEach(([label, value], index) => {
        const x = MARGIN + index * (boxWidth + boxGap);
        rect(x, 63, boxWidth, 36, index === 3 ? '0.93 0.97 0.96' : '0.97 0.98 0.99');
        text(label, x + 7, 75, 5.8, true, '0.38 0.46 0.54');
        text(value, x + 7, 90, 8, true, index === 3 ? '0.08 0.42 0.38' : '0.10 0.18 0.26');
      });
    }
    const headerTop = continued ? 63 : 109;
    rect(MARGIN, headerTop, CONTENT_WIDTH, 24, '0.94 0.96 0.97');
    let x = MARGIN;
    headers.forEach((label, index) => {
      text(label, x + 3, headerTop + 15, 5.7, true, '0.22 0.31 0.40');
      x += widths[index];
    });
    cursor = headerTop + 24;
  };

  startPage(false);
  const maxRowsBottom = PAGE_HEIGHT - 42;
  for (const item of options.items) {
    const rowHeight = 25;
    if (cursor + rowHeight > maxRowsBottom) startPage(true);
    const values = [dateLabel(item.date), item.machine, item.report ?? '', item.code, item.description, String(item.quantity), money(item.unitPrice), money(item.lineTotal)];
    let x = MARGIN;
    rect(MARGIN, cursor, CONTENT_WIDTH, rowHeight, '1 1 1');
    for (let index = 0; index < widths.length; index++) {
      const value = values[index];
      const maxChars = Math.max(5, Math.floor((widths[index] - 7) / (6.2 * FONT_WIDTH)));
      const shown = value.length > maxChars ? `${value.slice(0, maxChars - 1)}…` : value;
      text(shown, x + 3, cursor + 15, 6.2, index === 3 || index >= 6, index >= 6 ? '0.10 0.18 0.26' : '0.16 0.20 0.24');
      x += widths[index];
      if (index < widths.length - 1) line(x, cursor, x, cursor + rowHeight, '0.80 0.84 0.87', 0.45);
    }
    cursor += rowHeight;
  }

  pages.forEach((content, index) => {
    content.push(`0.38 0.45 0.52 rg BT /F1 6 Tf 1 0 0 1 ${MARGIN} 18 Tm ${pdfHex('Piezas con tarifa vigente · Precios en USD sin IGV en origen')} Tj ET`);
    content.push(`0.38 0.45 0.52 rg BT /F1 6 Tf 1 0 0 1 ${PAGE_WIDTH - MARGIN - 48} 18 Tm ${pdfHex(`Página ${index + 1} de ${pages.length}`)} Tj ET`);
  });
  const objects: string[] = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const pageIds = pages.map((_, index) => 5 + index * 2);
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  pages.forEach((content, index) => {
    const pageId = pageIds[index];
    const stream = content.join('\n');
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let id = 1; id < objects.length; id++) { offsets[id] = pdf.length; pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`; }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `SEGRES-piezas-facturadas-${options.year}-${String(options.month).padStart(2, '0')}.pdf`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
