import { Fragment, useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Download, Eye, EyeOff, FileSpreadsheet, FileText, Printer, Search } from 'lucide-react';
import { downloadBilledPartsPdf, downloadInvoicePdf } from '../utils/invoicePdf';
import './InvoicesPage.css';

type Invoice = { id: number; date: string | null; report: string | null; arrival: string | null; departure: string | null; restartTime: string | null; machine: string | null; serial: string | null; dayType: string; description: string | null; hourlyRate: number | null; time75: string | null; time100: string | null; amount75: number; amount100: number; solutionTime: string | null; total: number; currency: string };
type InvoicePageData = { items: Invoice[]; page: number; pageSize: number; total: number; summary: { count: number; subtotal: number; tax: number; total: number; currency: string; rateBreakdown: { hourlyRate: number; durationMinutes: number; standbyDays: number; amount: number }[] } };
const money = (amount: number) => `${amount < 0 ? '−' : ''}USD ${Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
const date = (value: string | null) => value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('es-PE') : 'Sin fecha';
const time = (value: string | null) => value ? value.slice(0, 5) : '—';
const csvCell = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;
const duration = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const isoToDisplayDate = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
};
const displayToIsoDate = (value: string) => {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const [, day, month, year] = match;
  const candidate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return candidate.getUTCFullYear() === Number(year) && candidate.getUTCMonth() === Number(month) - 1 && candidate.getUTCDate() === Number(day)
    ? `${year}-${month}-${day}` : null;
};

export default function InvoicesPage() {
  const [view, setView] = useState<'services' | 'parts'>('services');
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [search, setSearch] = useState('');
  const [page, setPage] = useState(1); const [data, setData] = useState<InvoicePageData | null>(null);
  const [error, setError] = useState(''); const [loading, setLoading] = useState(true); const [exporting, setExporting] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [printingPdf, setPrintingPdf] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true); setError('');
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: '5', q: search });
        if (from) params.set('from', from); if (to) params.set('to', to);
        const response = await fetch(`/api/facturas?${params}`, { signal: abort.signal });
        if (!response.ok) throw new Error('No se pudo cargar el registro de facturación.');
        setData(await response.json() as InvoicePageData);
      } catch (cause) { if (!abort.signal.aborted) { setData(null); setError(cause instanceof Error ? cause.message : 'Error de conexión.'); } }
      finally { if (!abort.signal.aborted) setLoading(false); }
    }, 160);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [from, to, search, page]);

  async function exportCsv() {
    setExporting(true);
    try {
      const all: Invoice[] = []; const pageSize = 100; const pages = Math.ceil((data?.total ?? 0) / pageSize);
      for (let current = 1; current <= pages; current++) {
        const params = new URLSearchParams({ page: String(current), pageSize: String(pageSize), q: search });
        if (from) params.set('from', from); if (to) params.set('to', to);
        const response = await fetch(`/api/facturas?${params}`);
        if (!response.ok) throw new Error('No se pudo preparar la exportación.');
        all.push(...(await response.json() as InvoicePageData).items);
      }
      const header = ['Fecha', 'Máquina', 'Serie', 'Reporte', 'Tipo de día', 'Llegada', 'Reinicio', 'Salida', 'Importe por hora/día USD', 'Tramo 75 (HH:MM)', 'Monto tramo 75 USD', 'Tramo 100 (HH:MM)', 'Monto tramo 100 USD', 'Hora solución', 'Importe de servicio USD'];
      const rows = all.map(item => [date(item.date), item.machine, item.serial, item.report, item.dayType, time(item.arrival), time(item.restartTime), time(item.departure), item.hourlyRate?.toFixed(2), item.time75, item.amount75.toFixed(2), item.time100, item.amount100.toFixed(2), item.solutionTime, item.total.toFixed(2)]);
      const blob = new Blob(['\uFEFF', [header, ...rows].map(row => row.map(csvCell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'SEGRES-facturacion.csv'; link.click(); URL.revokeObjectURL(url);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo exportar.'); }
    finally { setExporting(false); }
  }

  async function generatePdf() {
    if (!data?.total) return;
    setPrintingPdf(true); setError('');
    try {
      const all: Invoice[] = []; const pageSize = 100; const pages = Math.ceil(data.total / pageSize);
      let firstPage: InvoicePageData | null = null;
      for (let current = 1; current <= pages; current++) {
        const params = new URLSearchParams({ page: String(current), pageSize: String(pageSize), q: search });
        if (from) params.set('from', from); if (to) params.set('to', to);
        const response = await fetch(`/api/facturas?${params}`);
        if (!response.ok) throw new Error('No se pudo preparar el PDF de facturación.');
        const result = await response.json() as InvoicePageData;
        if (current === 1) firstPage = result;
        all.push(...result.items);
      }
      if (!firstPage || !all.length) throw new Error('No hay registros para generar el PDF.');
      downloadInvoicePdf({
        items: all.map(item => ({
          id: item.id, date: item.date, report: item.report, machine: item.machine,
          arrival: item.arrival, departure: item.departure, restartTime: item.restartTime,
          dayType: item.dayType, description: item.description, hourlyRate: item.hourlyRate,
          time75: item.time75, time100: item.time100, amount75: item.amount75,
          amount100: item.amount100, solutionTime: item.solutionTime, total: item.total,
        })),
        summary: firstPage.summary, from, to, search, generatedAt: new Date(),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo generar el PDF.');
    } finally { setPrintingPdf(false); }
  }

  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const first = data?.total ? (data.page - 1) * data.pageSize + 1 : 0; const last = data ? Math.min(data.page * data.pageSize, data.total) : 0;
  const summary = data?.summary;
  return <>
    <div className="welcome-row"><div><p className="eyebrow">FACTURACIÓN DE SERVICIOS</p><h1>Facturas de mantenimiento</h1><p className="muted">Reportes calculados con las reglas históricas de días y tramos.</p></div><div className={`invoice-export-actions${view === 'parts' ? ' invoice-actions-hidden' : ''}`}><button className="button button-secondary" disabled={!data?.total || printingPdf || loading} onClick={() => void generatePdf()}><Printer size={16}/>{printingPdf ? 'Preparando PDF…' : 'Generar PDF'}</button><button className="button button-primary" disabled={!data?.total || exporting} onClick={() => void exportCsv()}><Download size={16}/>{exporting ? 'Preparando…' : 'Exportar CSV'}</button></div></div>
    <section className="panel invoice-view-tabs" aria-label="Secciones de facturación"><button type="button" className={view === 'services' ? 'active' : ''} onClick={() => setView('services')}>Servicios</button><button type="button" className={view === 'parts' ? 'active' : ''} onClick={() => setView('parts')}>Piezas facturadas</button></section>
    {view === 'services' && <>    <div className="notice"><span className="notice-icon"><FileSpreadsheet size={18}/></span><div><strong>Facturación de mantenimientos</strong></div><span className="notice-state"><i className="state-good"/> USD</span></div>
    <div className="section-heading invoice-section-heading"><div><h2>Resumen del período</h2><p className="muted">El IGV se calcula al 18%, como en la vista anterior.</p></div><span className="invoice-count"><FileText size={15}/>{summary?.count ?? '—'} registros</span></div>
    <div className="metric-grid invoice-metrics">{[
      ['Subtotal', summary ? money(summary.subtotal) : '—', 'Importe de servicio'],
      ['IGV · 18%', summary ? money(summary.tax) : '—', 'Impuesto calculado'],
      ['Total facturado', summary ? money(summary.total) : '—', 'Subtotal más IGV'],
      ['Servicios', summary ? summary.count.toLocaleString('es-PE') : '—', 'Registros en el filtro'],
    ].map(([label, value, note]) => <article className="metric-card invoice-metric" key={label}><div className="metric-top"><span className="metric-icon"><FileText size={17}/></span><span className="metric-value">{value}</span></div><p className="metric-label">{label}</p><p className="metric-note">{note}</p></article>)}</div>
    {!!summary?.rateBreakdown.length && <section className="panel invoice-rate-summary"><div className="invoice-rate-summary-heading"><div><h2>Resumen por tarifa</h2><p>Horas facturables y días STAND BY del período filtrado.</p></div></div><div className="invoice-rate-summary-list"><div className="invoice-rate-summary-labels"><span>TIEMPO / SERVICIO</span><span>IMPORTE POR HORA / DÍA</span><span>TOTAL</span></div>{summary.rateBreakdown.map(rate => <div className="invoice-rate-summary-row" key={rate.hourlyRate}><strong>{rate.standbyDays > 0 ? `${rate.standbyDays} ${rate.standbyDays === 1 ? 'día' : 'días'} STAND BY` : `${duration(rate.durationMinutes)} horas facturables`}</strong><span>{money(rate.hourlyRate)} <small>{rate.standbyDays > 0 ? '/ día' : '/ hora'}</small></span><b>{money(rate.amount)}</b></div>)}</div></section>}
    <section className="panel machine-panel invoice-panel"><div className="panel-heading machine-toolbar invoice-toolbar"><div><h2>Detalle de servicios</h2><p className="muted">Busca por reporte o máquina y delimita las fechas.</p></div><div className="invoice-filters"><label className="table-search"><Search size={15}/><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Buscar reporte o máquina" aria-label="Buscar reporte o máquina"/></label><InvoiceDateFilter label="Fecha inicial" value={from} onChange={value => { setFrom(value); setPage(1); }}/><InvoiceDateFilter label="Fecha final" value={to} onChange={value => { setTo(value); setPage(1); }}/></div></div>
      {error ? <div className="table-message"><strong>No se pudo consultar facturación</strong><p>{error}</p></div> : <div className="table-scroll"><table className="data-table invoice-table"><thead><tr><th>FECHA</th><th>MÁQUINA</th><th>SERIE</th><th>REPORTE</th><th>TIPO DE DÍA</th><th>HORA SOLUCIÓN</th><th className="numeric-cell">IMPORTE X HORA</th><th className="numeric-cell">IMPORTE USD</th><th className="invoice-detail-heading">DETALLE</th></tr></thead><tbody>{loading ? Array.from({ length: 5 }, (_, index) => <tr key={index}><td colSpan={9}><div className="skeleton"/></td></tr>) : data?.items.length ? data.items.map(item => <Fragment key={item.id}><tr><td>{date(item.date)}</td><td><strong className="table-primary">{item.machine || '—'}</strong></td><td>{item.serial || '—'}</td><td><span className="report-code">{item.report || 'Sin reporte'}</span></td><td><span className={`invoice-day-pill ${item.dayType.toLocaleLowerCase('es-PE').normalize('NFD').replace(/[\u0300-\u036f]/g, '')}`}>{item.dayType}</span></td><td>{item.solutionTime || '—'}</td><td className="numeric-cell">{item.hourlyRate === null ? '—' : <>{money(item.hourlyRate)} <small className="invoice-rate-unit">{item.description?.replaceAll('_', '').toLocaleUpperCase('es-PE').includes('STANDBY') ? '/ día' : '/ hora'}</small></>}</td><td className={`numeric-cell invoice-total ${item.total < 0 ? 'invoice-credit' : ''}`}>{money(item.total)}</td><td className="invoice-detail-action-cell"><button type="button" className="invoice-expand-button" aria-expanded={expandedId === item.id} aria-controls={expandedId === item.id ? `invoice-detail-${item.id}` : undefined} aria-label={`${expandedId === item.id ? 'Ocultar' : 'Ver'} desglose del reporte ${item.report || ''}`} title="Ver desglose de facturación" onClick={() => setExpandedId(current => current === item.id ? null : item.id)}>{expandedId === item.id ? <EyeOff size={15}/> : <Eye size={15}/>}</button></td></tr>{expandedId === item.id && <tr id={`invoice-detail-${item.id}`} className="invoice-detail-row"><td colSpan={9}><div className="invoice-breakdown"><div><small>Hora de llegada</small><strong>{time(item.arrival)}</strong></div><div><small>Hora de reinicio</small><strong>{time(item.restartTime)}</strong></div><div><small>Hora de salida</small><strong>{time(item.departure)}</strong></div><div><small>Tramo 75</small><strong>{item.time75 || '—'}</strong><span>{money(item.amount75)}</span></div><div><small>Tramo 100</small><strong>{item.time100 || '—'}</strong><span>{money(item.amount100)}</span></div></div></td></tr>}</Fragment>) : <tr><td colSpan={9}><div className="empty-table"><span><FileText size={19}/></span><strong>No hay facturas en este período</strong><p>Cambia el rango de fechas o el término de búsqueda.</p></div></td></tr>}</tbody></table></div>}
      <div className="table-footer"><span>{data ? `Mostrando ${first}–${last} de ${data.total} servicios` : 'Cargando facturas…'}</span><div className="pagination"><button aria-label="Página anterior" disabled={!data || page <= 1 || loading} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={16}/></button><span className="page-indicator" aria-live="polite"><span className="page-current" aria-current="page">{data?.page ?? page}</span><span className="page-count">de {pageCount}</span></span><button aria-label="Página siguiente" disabled={!data || page >= pageCount || loading} onClick={() => setPage(value => value + 1)}><ChevronRight size={16}/></button></div></div>
    </section>
    </>}
    {view === 'parts' && <BilledPartsView/>}
  </>;
}

type BilledPart = { date: string | null; report: string | null; machine: string; code: string; description: string; quantity: number; unitPrice: number; lineTotal: number };
type BilledPartsPage = { items: BilledPart[]; page: number; pageSize: number; total: number; summary: { lines: number; quantity: number; subtotal: number; tax: number; total: number; currency: string } };
const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];

function BilledPartsView() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<BilledPartsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true); setError('');
      try {
        const params = new URLSearchParams({ year: String(year), month: String(month), page: String(page), pageSize: '5', q: search });
        const response = await fetch(`/api/facturas/repuestos?${params}`, { signal: abort.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('No se pudieron cargar las piezas facturadas.');
        setData(await response.json() as BilledPartsPage);
      } catch (cause) {
        if (!abort.signal.aborted) { setData(null); setError(cause instanceof Error ? cause.message : 'Error de conexión.'); }
      } finally { if (!abort.signal.aborted) setLoading(false); }
    }, 120);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [year, month, page, search]);

  async function exportPartsPdf() {
    if (!data?.total || exportingPdf) return;
    setExportingPdf(true); setError('');
    try {
      const all: BilledPart[] = [];
      const pageSize = 100;
      const pages = Math.ceil(data.total / pageSize);
      for (let current = 1; current <= pages; current++) {
        const params = new URLSearchParams({ year: String(year), month: String(month), page: String(current), pageSize: String(pageSize), q: search });
        const response = await fetch(`/api/facturas/repuestos?${params}`, { cache: 'no-store' });
        if (!response.ok) throw new Error('No se pudieron preparar las piezas para el PDF.');
        all.push(...(await response.json() as BilledPartsPage).items);
      }
      downloadBilledPartsPdf({ items: all, summary: data.summary, year, month, generatedAt: new Date() });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo generar el PDF de piezas.');
    } finally { setExportingPdf(false); }
  }

  const moneyValue = (value: number) => `USD ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const pageCount = Math.max(1, Math.ceil((data?.total ?? 0) / 5));
  const first = data?.total ? (page - 1) * 5 + 1 : 0;
  const last = Math.min(page * 5, data?.total ?? 0);

  return <>
    <div className="section-heading invoice-section-heading billed-parts-heading"><div><h2>Piezas facturadas · {monthNames[month - 1]} {year}</h2><p className="muted">Repuestos del catálogo facturable vinculados a un mantenimiento y su reporte.</p></div><div className="billed-parts-period"><label>Año<select value={year} onChange={event => { setYear(Number(event.target.value)); setPage(1); }}>{[2025, 2026, 2027].map(value => <option key={value} value={value}>{value}</option>)}</select></label><label>Mes<select value={month} onChange={event => { setMonth(Number(event.target.value)); setPage(1); }}>{monthNames.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}</select></label><button type="button" className="button button-secondary billed-parts-pdf" disabled={!data?.total || exportingPdf || loading} onClick={() => void exportPartsPdf()}><Printer size={15}/>{exportingPdf ? "Preparando PDF…" : "Generar PDF"}</button></div></div>
    <div className="metric-grid invoice-metrics billed-parts-metrics">{[
      ['Piezas utilizadas', data?.summary.quantity.toLocaleString('es-PE') ?? '—', 'Unidades registradas en el mes'],
      ['Subtotal', data ? moneyValue(data.summary.subtotal) : '—', 'Importe sin IGV'],
      ['IGV · 18%', data ? moneyValue(data.summary.tax) : '—', 'Impuesto calculado'],
      ['Total con IGV', data ? moneyValue(data.summary.total) : '—', `${data?.summary.lines.toLocaleString('es-PE') ?? '—'} líneas de repuesto`],
    ].map(([label, value, note]) => <article className="metric-card invoice-metric" key={label}><div className="metric-top"><span className="metric-icon"><FileText size={17}/></span><span className="metric-value">{value}</span></div><p className="metric-label">{label}</p><p className="metric-note">{note}</p></article>)}</div>
    <section className="panel machine-panel invoice-panel billed-parts-panel"><div className="panel-heading machine-toolbar invoice-toolbar"><div><h2>Detalle de piezas</h2><p className="muted">Solo se incluyen códigos con tarifa de facturación vigente para la fecha del mantenimiento.</p></div><div className="invoice-filters"><label className="table-search"><Search size={15}/><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Buscar código, reporte o máquina" aria-label="Buscar código, reporte o máquina"/></label></div></div>
      {error ? <div className="table-message" role="alert"><strong>No se pudo consultar piezas facturadas</strong><p>{error}</p></div> : <div className="table-scroll"><table className="data-table invoice-table billed-parts-table"><thead><tr><th>FECHA</th><th>MÁQUINA</th><th>REPORTE</th><th>CÓDIGO</th><th>DESCRIPCIÓN</th><th className="numeric-cell">CANTIDAD</th><th className="numeric-cell">IMPORTE UNITARIO</th><th className="numeric-cell">IMPORTE USD</th></tr></thead><tbody>{loading ? Array.from({ length: 5 }, (_, index) => <tr key={index}><td colSpan={8}><div className="skeleton"/></td></tr>) : data?.items.length ? data.items.map((item, index) => <tr key={`${item.report}-${item.code}-${index}`}><td>{date(item.date)}</td><td><strong className="table-primary">{item.machine}</strong></td><td><span className="report-code">{item.report || 'Sin reporte'}</span></td><td><strong>{item.code}</strong></td><td>{item.description}</td><td className="numeric-cell">{item.quantity}</td><td className="numeric-cell">{moneyValue(item.unitPrice)}</td><td className="numeric-cell invoice-total">{moneyValue(item.lineTotal)}</td></tr>) : <tr><td colSpan={8}><div className="empty-table"><span><FileText size={19}/></span><strong>No hay piezas facturadas en este mes</strong><p>Se muestran únicamente repuestos con tarifa vigente y asociados al reporte del mantenimiento.</p></div></td></tr>}</tbody></table></div>}
      <div className="table-footer"><span>{data ? `Mostrando ${first}–${last} de ${data.total} líneas` : 'Cargando piezas…'}</span><div className="pagination"><button aria-label="Página anterior" disabled={!data || page <= 1 || loading} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={16}/></button><span className="page-indicator"><span className="page-current">{page}</span><span className="page-count">de {pageCount}</span></span><button aria-label="Página siguiente" disabled={!data || page >= pageCount || loading} onClick={() => setPage(value => value + 1)}><ChevronRight size={16}/></button></div></div>
    </section>
  </>;
}
function InvoiceDateFilter({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [displayValue, setDisplayValue] = useState(isoToDisplayDate(value));
  const [invalid, setInvalid] = useState(false);
  const pickerRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!invalid) setDisplayValue(isoToDisplayDate(value));
  }, [invalid, value]);

  function updateText(next: string) {
    setDisplayValue(next);
    if (!next.trim()) { setInvalid(false); onChange(''); return; }
    const parsed = displayToIsoDate(next);
    setInvalid(!parsed);
    if (parsed) onChange(parsed);
  }

  function openPicker() {
    const picker = pickerRef.current;
    if (!picker) return;
    try { picker.showPicker(); } catch { picker.focus(); picker.click(); }
  }

  return <div className={`invoice-date${invalid ? ' invoice-date-invalid' : ''}`}>
    <input className="invoice-date-text" type="text" inputMode="numeric" value={displayValue} placeholder="dd/mm/aaaa" aria-label={label} aria-invalid={invalid}
      onChange={event => updateText(event.target.value)} onBlur={() => { if (invalid) { setDisplayValue(isoToDisplayDate(value)); setInvalid(false); } }}/>
    <button type="button" className="invoice-date-picker-button" aria-label={`Elegir ${label.toLocaleLowerCase('es-PE')}`} onClick={openPicker}><CalendarDays size={14}/></button>
    <input ref={pickerRef} className="invoice-date-native-picker" type="date" value={value} tabIndex={-1} aria-hidden="true" onChange={event => { setInvalid(false); onChange(event.target.value); setDisplayValue(isoToDisplayDate(event.target.value)); }}/>
  </div>;
}
