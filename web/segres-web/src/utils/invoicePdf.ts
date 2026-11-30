export type InvoicePdfRow = {
  id: number;
  date: string | null;
  report: string | null;
  machine: string | null;
  arrival: string | null;
  departure: string | null;
  dayType: string;
  description: string | null;
  hourlyRate: number | null;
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

const PAGE_WIDTH = 841.89;
const PAGE_HEIGHT = 595.28;
const MARGIN = 30;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const WIN_ANSI: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86,
  0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c,
  0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
  0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

function pdfHex(text: string): string {
  return `<${Array.from(text, character => {
    const code = character.codePointAt(0) ?? 0x3f;
    const byte = code <= 0xff ? code : WIN_ANSI[code] ?? 0x3f;
    return byte.toString(16).padStart(2, '0');
  }).join('')}>`;
}

function n(value: number): string { return Number(value.toFixed(2)).toString(); }
function money(value: number): string { return `${value < 0 ? '-USD ' : 'USD '}${Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }
function date(value: string | null): string {
  if (!value) return 'Sin fecha';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}
function time(value: string | null): string { return value ? value.slice(0, 5) : '—'; }
function isStandby(row: InvoicePdfRow): boolean {
  return row.description?.replaceAll('_', '').toLocaleUpperCase('es-PE').includes('STANDBY') ?? false;
}
function wrap(text: string, maxChars: number): string[] {
  const words = (text || '—').split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (word.length > maxChars) {
      if (line) { lines.push(line); line = ''; }
      for (let i = 0; i < word.length; i += maxChars) lines.push(word.slice(i, i + maxChars));
    } else if (!line) line = word;
    else if (`${line} ${word}`.length <= maxChars) line += ` ${word}`;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines.length ? lines : ['—'];
}

export function downloadInvoicePdf(options: {
  items: InvoicePdfRow[];
  summary: InvoicePdfSummary;
  from: string;
  to: string;
  search: string;
  generatedAt: Date;
}): void {
  const commands: string[][] = [];
  let page: string[] = [];
  let cursor = 0;
  const text = (value: string, x: number, top: number, size = 8, bold = false, color = '0.12 0.18 0.25') => {
    page.push(`BT /${bold ? 'F2' : 'F1'} ${n(size)} Tf ${color} rg 1 0 0 1 ${n(x)} ${n(PAGE_HEIGHT - top)} Tm ${pdfHex(value)} Tj ET`);
  };
  const rect = (x: number, top: number, width: number, height: number, fill: string, stroke?: string) => {
    page.push(`${fill} rg ${stroke ? `${stroke} RG 0.6 w` : ''} ${n(x)} ${n(PAGE_HEIGHT - top - height)} ${n(width)} ${n(height)} re ${stroke ? 'B' : 'f'}`);
  };
  const rule = (x1: number, top: number, x2: number, color = '0.84 0.88 0.91', weight = 0.55) => {
    page.push(`${color} RG ${n(weight)} w ${n(x1)} ${n(PAGE_HEIGHT - top)} m ${n(x2)} ${n(PAGE_HEIGHT - top)} l S`);
  };
  const beginPage = (continuation: boolean) => {
    page = [];
    commands.push(page);
    if (!continuation) {
      text('SEGRES', MARGIN, 39, 20, true, '0.06 0.14 0.23');
      text('GESTIÓN DE MANTENIMIENTO', MARGIN, 50, 5.5, false, '0.36 0.43 0.50');
      text('REPORTE DE FACTURACIÓN DE SERVICIOS', 126, 36, 11.5, true, '0.09 0.19 0.29');
      const period = options.from && options.to ? `${date(options.from)} — ${date(options.to)}` : options.from ? `Desde ${date(options.from)}` : options.to ? `Hasta ${date(options.to)}` : 'Todos los períodos';
      text(`Período: ${period}${options.search.trim() ? ` · Búsqueda: ${options.search.trim()}` : ''}`, 126, 50, 7, false, '0.36 0.43 0.50');
      text('USD', PAGE_WIDTH - MARGIN - 69, 36, 9, true, '0.09 0.48 0.43');
      text(`Emitido: ${options.generatedAt.toLocaleDateString('es-PE')}`, PAGE_WIDTH - MARGIN - 69, 50, 6, false, '0.36 0.43 0.50');
      rule(MARGIN, 62, PAGE_WIDTH - MARGIN, '0.13 0.53 0.48', 1.2);

      const gap = 7;
      const cardWidth = (CONTENT_WIDTH - gap * 3) / 4;
      const cardHeight = 37;
      const totals = [
        ['SERVICIOS', options.summary.count.toLocaleString('es-PE')],
        ['SUBTOTAL', money(options.summary.subtotal)],
        ['IGV · 18%', money(options.summary.tax)],
        ['TOTAL CON IGV', money(options.summary.total)],
      ];
      totals.forEach(([label, value], index) => {
        const x = MARGIN + index * (cardWidth + gap);
        const top = 72;
        const emphasized = index === 3;
        rect(x, top, cardWidth, cardHeight, emphasized ? '0.94 0.97 0.96' : '1 1 1', emphasized ? '0.62 0.80 0.76' : '0.85 0.89 0.92');
        text(label, x + 10, top + 13, 6.2, true, '0.40 0.47 0.54');
        text(value, x + 10, top + 29, 10.5, true, emphasized ? '0.08 0.43 0.39' : '0.09 0.19 0.29');
      });
      cursor = 117;

      if (options.summary.rateBreakdown.length) {
        text('Desglose por tarifa', MARGIN, cursor + 10, 9, true, '0.12 0.22 0.32');
        cursor += 17;
        const cols = [MARGIN + 8, MARGIN + CONTENT_WIDTH * 0.55, PAGE_WIDTH - MARGIN - 8];
        rect(MARGIN, cursor, CONTENT_WIDTH, 17, '0.95 0.96 0.97');
        text('TARIFA APLICADA', cols[0], cursor + 11, 6, true, '0.38 0.45 0.52');
        text('TIEMPO / DÍAS', cols[1], cursor + 11, 6, true, '0.38 0.45 0.52');
        text('IMPORTE', cols[2] - 38, cursor + 11, 6, true, '0.38 0.45 0.52');
        cursor += 17;
        for (const rate of options.summary.rateBreakdown) {
          const rateLabel = `${money(rate.hourlyRate)} / ${rate.standbyDays > 0 ? 'día' : 'hora'}`;
          const timeLabel = rate.standbyDays > 0 ? `${rate.standbyDays} ${rate.standbyDays === 1 ? 'día' : 'días'} STAND BY` : `${String(Math.floor(rate.durationMinutes / 60)).padStart(2, '0')}:${String(rate.durationMinutes % 60).padStart(2, '0')} horas`;
          text(rateLabel, cols[0], cursor + 12, 7);
          text(timeLabel, cols[1], cursor + 12, 7);
          text(money(rate.amount), cols[2] - 48, cursor + 12, 7, true);
          rule(MARGIN, cursor + 17, PAGE_WIDTH - MARGIN);
          cursor += 18;
        }
        cursor += 6;
      }
    } else {
      text('REPORTE DE FACTURACIÓN DE SERVICIOS · CONTINUACIÓN', MARGIN, 34, 9, true, '0.09 0.19 0.29');
      rule(MARGIN, 44, PAGE_WIDTH - MARGIN, '0.13 0.53 0.48', 1);
      cursor = 53;
    }

    const columns = [
      { title: 'FECHA', width: 65 }, { title: 'M\u00C1QUINA', width: 90 }, { title: 'REPORTE', width: 95 },
      { title: 'TIPO DE D\u00CDA', width: 75 }, { title: 'HORA INICIO', width: 55 }, { title: 'HORA SALIDA', width: 55 },
      { title: 'HORA SOLUCI\u00D3N', width: 75 }, { title: 'TARIFA', width: 115 }, { title: 'IMPORTE USD', width: CONTENT_WIDTH - 625 },
    ];
    rect(MARGIN, cursor, CONTENT_WIDTH, 20, '0.94 0.96 0.97');
    let x = MARGIN;
    for (const column of columns) {
      const headingX = column.title === 'IMPORTE USD' ? x + column.width - 53 : x + 3;
      text(column.title, headingX, cursor + 13, 5.8, true, '0.32 0.41 0.50');
      x += column.width;
    }
    cursor += 20;
    return { columns, maxBottom: PAGE_HEIGHT - 44 };
  };

  let layout = beginPage(false);
  for (const row of options.items) {
    const standby = isStandby(row);
    const values = [date(row.date), row.machine || '\u2014', row.report || 'Sin reporte', row.dayType || '\u2014', time(row.arrival), time(row.departure), row.solutionTime || '\u2014', row.hourlyRate === null ? '\u2014' : `${money(row.hourlyRate)} / ${standby ? 'd\u00EDa' : 'h'}`, money(row.total)];
    const cellLines = values.map((value, index) => wrap(value, Math.max(7, Math.floor((layout.columns[index].width - 6) / 3.6))));
    const lineCount = Math.max(...cellLines.map(lines => lines.length));
    const rowHeight = Math.max(20, 7.5 * lineCount + 8);
    if (cursor + rowHeight > layout.maxBottom) layout = beginPage(true);

    let x = MARGIN;
    cellLines.forEach((lines, index) => {
      const column = layout.columns[index];
      lines.forEach((line, lineIndex) => {
        const textX = index === 8 ? x + column.width - 3 - line.length * 3.5 : x + 3;
        text(line, textX, cursor + 9 + lineIndex * 8, 7, index === 8, index === 8 ? '0.13 0.24 0.34' : '0.25 0.34 0.43');
      });
      x += column.width;
    });
    cursor += rowHeight;
    rule(MARGIN, cursor, PAGE_WIDTH - MARGIN, '0.88 0.91 0.93', 0.4);
  }

  const objects: string[] = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const pageIds = commands.map((_, index) => 5 + index * 2);
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  commands.forEach((content, index) => {
    const pageId = pageIds[index];
    content.push(`0.38 0.45 0.52 rg BT /F1 6 Tf 1 0 0 1 ${MARGIN} 20 Tm ${pdfHex('Reporte informativo calculado según las reglas de facturación de SEGRES.')} Tj ET`);
    content.push(`0.38 0.45 0.52 rg BT /F1 6 Tf 1 0 0 1 ${PAGE_WIDTH - MARGIN - 69} 20 Tm ${pdfHex(`Página ${index + 1} de ${commands.length}`)} Tj ET`);
    const stream = content.join('\n');
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let pdfDocument = '%PDF-1.4\n';
  const offsets = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = pdfDocument.length;
    pdfDocument += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = pdfDocument.length;
  pdfDocument += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) pdfDocument += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  pdfDocument += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const blob = new Blob([pdfDocument], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateTag = options.from && options.to ? `${options.from}-${options.to}` : options.generatedAt.toISOString().slice(0, 10);
  link.href = url;
  link.download = `SEGRES-facturacion-${dateTag}.pdf`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
