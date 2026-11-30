import { Fragment, useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Download, Eye, EyeOff, FileSpreadsheet, FileText, Printer, Search } from 'lucide-react';
import './InvoicesPage.css';

type Invoice = { id: number; date: string | null; report: string | null; arrival: string | null; departure: string | null; restartTime: string | null; machine: string | null; serial: string | null; dayType: string; description: string | null; hourlyRate: number | null; time75: string | null; time100: string | null; amount75: number; amount100: number; solutionTime: string | null; total: number; currency: string };
type InvoicePageData = { items: Invoice[]; page: number; pageSize: number; total: number; summary: { count: number; subtotal: number; tax: number; total: number; currency: string; rateBreakdown: { hourlyRate: number; durationMinutes: number; standbyDays: number; amount: number }[] } };
type InvoicePrintData = { items: Invoice[]; summary: InvoicePageData['summary']; generatedAt: Date };
const money = (amount: number) => `${amount < 0 ? '−' : ''}USD ${Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
const date = (value: string | null) => value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('es-PE') : 'Sin fecha';
const time = (value: string | null) => value ? value.slice(0, 5) : '—';
const csvCell = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;
const duration = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const isStandby = (item: Invoice) => item.description?.replaceAll('_', '').toLocaleUpperCase('es-PE').includes('STANDBY') ?? false;
const printDate = (value: Date) => value.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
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
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [search, setSearch] = useState('');
  const [page, setPage] = useState(1); const [data, setData] = useState<InvoicePageData | null>(null);
  const [error, setError] = useState(''); const [loading, setLoading] = useState(true); const [exporting, setExporting] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [printData, setPrintData] = useState<InvoicePrintData | null>(null); const [printingPdf, setPrintingPdf] = useState(false);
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

  useEffect(() => {
    if (!printData) return;
    const finish = () => { setPrintData(null); setPrintingPdf(false); };
    window.addEventListener('afterprint', finish);
    const frame = window.requestAnimationFrame(() => window.requestAnimationFrame(() => window.print()));
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener('afterprint', finish); };
  }, [printData]);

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
      setPrintData({ items: all, summary: firstPage.summary, generatedAt: new Date() });
    } catch (cause) {
      setPrintingPdf(false);
      setError(cause instanceof Error ? cause.message : 'No se pudo generar el PDF.');
    }
  }

  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const first = data?.total ? (data.page - 1) * data.pageSize + 1 : 0; const last = data ? Math.min(data.page * data.pageSize, data.total) : 0;
  const summary = data?.summary;
  return <>
    <div className="welcome-row"><div><p className="eyebrow">FACTURACIÓN DE SERVICIOS</p><h1>Facturas de mantenimiento</h1><p className="muted">Reportes calculados con las reglas históricas de días y tramos.</p></div><div className="invoice-export-actions"><button className="button button-secondary" disabled={!data?.total || printingPdf || loading} onClick={() => void generatePdf()}><Printer size={16}/>{printingPdf ? 'Preparando PDF…' : 'Generar PDF'}</button><button className="button button-primary" disabled={!data?.total || exporting} onClick={() => void exportCsv()}><Download size={16}/>{exporting ? 'Preparando…' : 'Exportar CSV'}</button></div></div>
    <div className="notice"><span className="notice-icon"><FileSpreadsheet size={18}/></span><div><strong>Facturación de mantenimientos</strong></div><span className="notice-state"><i className="state-good"/> USD</span></div>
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
    {printData && <InvoicePrintDocument data={printData} from={from} to={to} search={search}/>}
  </>;
}

function InvoicePrintDocument({ data, from, to, search }: { data: InvoicePrintData; from: string; to: string; search: string }) {
  const range = from && to ? `${date(from)} — ${date(to)}` : from ? `Desde ${date(from)}` : to ? `Hasta ${date(to)}` : 'Todos los períodos';
  return <article className="invoice-print-document" aria-label="Reporte de facturación para impresión">
    <header className="invoice-print-header">
      <div className="invoice-print-brand"><strong>SEGRES</strong><span>GESTIÓN DE MANTENIMIENTO</span></div>
      <div className="invoice-print-title"><h1>REPORTE DE FACTURACIÓN DE SERVICIOS</h1><p>Período: {range}{search.trim() ? ` · Búsqueda: ${search.trim()}` : ''}</p></div>
      <div className="invoice-print-meta"><strong>USD</strong><span>Emitido: {printDate(data.generatedAt)}</span></div>
    </header>
    <section className="invoice-print-totals" aria-label="Resumen de facturación">
      <div><span>SERVICIOS</span><strong>{data.summary.count.toLocaleString('es-PE')}</strong></div>
      <div><span>SUBTOTAL</span><strong>{money(data.summary.subtotal)}</strong></div>
      <div><span>IGV · 18%</span><strong>{money(data.summary.tax)}</strong></div>
      <div className="invoice-print-grand-total"><span>TOTAL CON IGV</span><strong>{money(data.summary.total)}</strong></div>
    </section>
    {!!data.summary.rateBreakdown.length && <section className="invoice-print-rates">
      <h2>Desglose por tarifa</h2>
      <table><thead><tr><th>Tarifa aplicada</th><th>Tiempo / días</th><th className="print-number">Importe</th></tr></thead><tbody>
        {data.summary.rateBreakdown.map(rate => <tr key={`${rate.hourlyRate}-${rate.standbyDays}`}>
          <td>{money(rate.hourlyRate)} / {rate.standbyDays > 0 ? 'día' : 'hora'}</td>
          <td>{rate.standbyDays > 0 ? `${rate.standbyDays} ${rate.standbyDays === 1 ? 'día' : 'días'} STAND BY` : `${duration(rate.durationMinutes)} horas`}</td>
          <td className="print-number">{money(rate.amount)}</td>
        </tr>)}
      </tbody></table>
    </section>}
    <table className="invoice-print-table"><thead><tr><th>FECHA</th><th>MÁQUINA / SERIE</th><th>REPORTE</th><th>TIPO DE DÍA</th><th>HORA SOLUCIÓN</th><th>TARIFA</th><th className="print-number">IMPORTE USD</th></tr></thead>
      <tbody>{data.items.map(item => <tr key={item.id}>
        <td>{date(item.date)}</td>
        <td><strong>{item.machine || '—'}</strong>{item.serial && <small>{item.serial}</small>}</td>
        <td>{item.report || 'Sin reporte'}</td>
        <td>{item.dayType}</td>
        <td>{item.solutionTime || '—'}</td>
        <td>{item.hourlyRate === null ? '—' : `${money(item.hourlyRate)} / ${isStandby(item) ? 'día' : 'h'}`}</td>
        <td className="print-number">{money(item.total)}</td>
      </tr>)}</tbody>
    </table>
    <footer className="invoice-print-footer"><span>Reporte informativo según las reglas de facturación configuradas en SEGRES.</span><span className="invoice-print-page-number"/></footer>
  </article>;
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
