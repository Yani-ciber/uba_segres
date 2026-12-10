import { useEffect, useMemo, useState } from 'react';
import { Activity, CalendarDays, Clock3, Download, Factory, Gauge, TrendingDown, Wrench } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChart from '../components/EChart';
import './ProductionPage.css';

type OkrMachineMonth = {
  machineId: number; machine: string; site: string; month: number;
  baselineScheduledHours: number; baselineCleaningHours?: number; baselineDowntimeHours: number; baselineAvailableHours: number;
  comparisonScheduledHours: number; comparisonCleaningHours?: number; comparisonDowntimeHours: number; comparisonAvailableHours: number;
  productionPerHour?: number | null;
};
type ProductionData = { baselineYear: number; comparisonYear: number; years: number[]; machineMonthly: OkrMachineMonth[] };
type MachineRate = { id: number; productionPerHour: number | null };
type ProductionRow = { machineId: number; machine: string; site: string; month: number; scheduled: number; cleaning: number; downtime: number; productiveHours: number; availableHours: number; rate: number | null; potentialUnits: number | null; lostUnits: number | null; estimatedUnits: number | null };

const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const format = (value: number, digits = 1) => value.toLocaleString('es-PE', { maximumFractionDigits: digits });
const hours = (value: number) => `${format(value)} h`;
const preciseHours = (value: number) => `${value.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} h`;
const units = (value: number) => format(value, 0);
const compactUnits = (value: number) => value >= 1_000_000
  ? `${format(value / 1_000_000, 1)} M`
  : value >= 1_000 ? `${format(value / 1_000, 1)} mil` : format(value, 0);

export default function ProductionPage() {
  const [data, setData] = useState<ProductionData | null>(null);
  const [rates, setRates] = useState<Map<number, number>>(new Map());
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [year, setYear] = useState(2026);
  const [month, setMonth] = useState('all');
  const [site, setSite] = useState('');
  const [machineId, setMachineId] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError('');
    // Match KPI1's current cutoff exactly. Its monthly detail is the source of scheduled and stopped hours.
    const query = new URLSearchParams({ baselineYear: '2025', comparisonYear: '2026', throughMonth: '11', maintenanceType: 'both' });
    Promise.all([
      fetch(`/api/analitica/okr-tiempo-correctivo?${query}`, { signal: abort.signal, cache: 'no-store' }),
      fetch('/api/maquinas?q=&page=1&pageSize=100', { signal: abort.signal, cache: 'no-store' }),
    ])
      .then(async ([response, machineResponse]) => {
        if (!response.ok) {
          const problem = await response.json().catch(() => null) as { detail?: string; title?: string } | null;
          throw new Error(problem?.detail || problem?.title || `No se pudieron cargar los datos de producción (HTTP ${response.status}).`);
        }
        const result = await response.json() as ProductionData;
        if (!Array.isArray(result.machineMonthly)) throw new Error('La respuesta del KPI1 no incluye el detalle mensual por máquina. Reinicia la API desde Modern y vuelve a cargar la página.');
        setData(result);
        if (machineResponse.ok) {
          const machinePage = await machineResponse.json() as { items?: MachineRate[] };
          setRates(new Map((machinePage.items ?? []).filter(machine => machine.productionPerHour != null && machine.productionPerHour > 0).map(machine => [machine.id, machine.productionPerHour!])));
        }
        if (!result.years.includes(year)) setYear(result.comparisonYear);
      })
      .catch(cause => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error de conexión.'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, []);

  const years = useMemo(() => data ? [...new Set([data.baselineYear, data.comparisonYear])].sort((a, b) => a - b) : [2025, 2026], [data]);
  const sites = useMemo(() => [...new Set(data?.machineMonthly.map(row => row.site) ?? [])].sort((a, b) => a.localeCompare(b, 'es')), [data]);
  const machines = useMemo(() => [...new Map((data?.machineMonthly ?? []).filter(row => !site || row.site === site).map(row => [row.machineId, { id: row.machineId, name: row.machine }])).values()].sort((a, b) => a.name.localeCompare(b.name, 'es')), [data, site]);
  const rows = useMemo<ProductionRow[]>(() => (data?.machineMonthly ?? [])
    .filter(row => !site || row.site === site)
    .filter(row => !machineId || String(row.machineId) === machineId)
    .filter(row => month === 'all' || row.month === Number(month))
    .map(row => {
      const baseline = year === data?.baselineYear;
      const scheduled = baseline ? row.baselineScheduledHours : row.comparisonScheduledHours;
      const downtime = baseline ? row.baselineDowntimeHours : row.comparisonDowntimeHours;
      const available = baseline ? row.baselineAvailableHours : row.comparisonAvailableHours;
      const reportedCleaning = baseline ? row.baselineCleaningHours : row.comparisonCleaningHours;
      // KPI1's net available hours are the authoritative scheduled-minus-cleaning-minus-stops value.
      const cleaning = reportedCleaning ?? Math.max(0, scheduled - downtime - available);
      const rate = row.productionPerHour ?? rates.get(row.machineId) ?? null;
      const productiveHours = Math.max(0, scheduled - cleaning);
      const netHours = Math.max(0, available);
      const potentialUnits = rate == null ? null : productiveHours * rate;
      const lostUnits = rate == null ? null : Math.min(downtime, productiveHours) * rate;
      const estimatedUnits = rate == null ? null : netHours * rate;
      return { machineId: row.machineId, machine: row.machine, site: row.site, month: row.month, scheduled, cleaning, downtime, productiveHours, availableHours: netHours, rate, potentialUnits, lostUnits, estimatedUnits };
    })
    .sort((a, b) => a.month - b.month || a.machine.localeCompare(b.machine, 'es')), [data, rates, site, machineId, month, year]);

  const totals = useMemo(() => rows.reduce((sum, row) => ({
    scheduled: sum.scheduled + row.scheduled, cleaning: sum.cleaning + row.cleaning,
    productive: sum.productive + row.availableHours, downtime: sum.downtime + row.downtime,
    potential: sum.potential + (row.potentialUnits ?? 0), lost: sum.lost + (row.lostUnits ?? 0),
    estimated: sum.estimated + (row.estimatedUnits ?? 0),
  }), { scheduled: 0, cleaning: 0, productive: 0, downtime: 0, potential: 0, lost: 0, estimated: 0 }), [rows]);
  const ratedMachineCount = new Set(rows.filter(row => row.rate != null).map(row => row.machineId)).size;

  const machineTotals = useMemo(() => {
    const aggregate = new Map<number, { machine: string; site: string; potential: number; estimated: number; lost: number; hasRate: boolean }>();
    rows.forEach(row => {
      const current = aggregate.get(row.machineId) ?? { machine: row.machine, site: row.site, potential: 0, estimated: 0, lost: 0, hasRate: false };
      current.potential += row.potentialUnits ?? 0;
      current.estimated += row.estimatedUnits ?? 0;
      current.lost += row.lostUnits ?? 0;
      current.hasRate ||= row.rate != null;
      aggregate.set(row.machineId, current);
    });
    return [...aggregate.entries()].map(([id, value]) => ({ id, ...value })).sort((a, b) => b.potential - a.potential);
  }, [rows]);

  const chart = useMemo<EChartsOption>(() => ({
    color: ['#18877e', '#d9903d'],
    tooltip: { trigger: 'axis', formatter: (params: unknown) => {
      const values = Array.isArray(params) ? params as { dataIndex: number; seriesName: string; value: number }[] : [];
      const machine = machineTotals[values[0]?.dataIndex ?? -1];
      if (!machine) return '';
      return [`<strong>${machine.machine} · ${machine.site}</strong>`, ...values.map(item => `${item.seriesName}: <b>${units(item.value)} unidades</b>`), `No producidas por paradas: <b>${units(machine.lost)} unidades</b>`].join('<br/>');
    } },
    legend: { show: false },
    grid: { left: 90, right: 28, top: 18, bottom: 30 },
    xAxis: { type: 'value', min: 0, name: 'Unidades estimadas', nameTextStyle: { color: '#8291a0', fontSize: 10 }, axisLabel: { color: '#8291a0', fontSize: 10, formatter: (value: number) => compactUnits(Number(value)) }, splitLine: { lineStyle: { color: '#edf1f4' } } },
    yAxis: { type: 'category', inverse: true, data: machineTotals.map(item => item.machine), axisLabel: { color: '#718296', fontSize: 11 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [
      { name: 'Capacidad antes de paradas', type: 'bar', barMaxWidth: 18, data: machineTotals.map(item => item.hasRate ? item.potential : null) },
      { name: 'Producción estimada', type: 'bar', barMaxWidth: 18, data: machineTotals.map(item => item.hasRate ? item.estimated : null) },
    ],
  }), [machineTotals]);

  const pageSize = 7;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const visibleRows = rows.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => setPage(1), [year, month, site, machineId]);

  const dcEstimated = rows.filter(row => row.machine.startsWith('DC')).reduce((sum, row) => sum + (row.estimatedUnits ?? 0), 0);
  const mcEstimated = rows.filter(row => row.machine.startsWith('MC')).reduce((sum, row) => sum + (row.estimatedUnits ?? 0), 0);
  const outputTotal = dcEstimated + mcEstimated;
  const dcShare = outputTotal > 0 ? dcEstimated / outputTotal * 100 : 0;
  const mcShare = outputTotal > 0 ? mcEstimated / outputTotal * 100 : 0;
  const period = month === 'all' ? `Todo ${year}` : `${months[Number(month) - 1]} ${year}`;

  const downloadCsv = () => {
    const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const headers = ['MES', 'MAQUINA', 'SEDE', 'HORAS PROGRAMADAS', 'LIMPIEZA Y CIERRE', 'HORAS PRODUCTIVAS ANTES DE PARADAS', 'HORAS DE PARADA', 'UNIDADES POR HORA', 'CAPACIDAD ESTIMADA ANTES DE PARADAS', 'UNIDADES NO PRODUCIDAS EST.', 'PRODUCCION ESTIMADA'];
    const csvRows = rows.map(row => [months[row.month - 1], row.machine, row.site, row.scheduled, row.cleaning, row.productiveHours, row.downtime, row.rate ?? '', row.potentialUnits ?? '', row.lostUnits ?? '', row.estimatedUnits ?? '']);
    const csv = '\uFEFF' + [headers, ...csvRows].map(line => line.map(value => quote(String(value))).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `produccion-estimada-${year}-${month === 'all' ? 'anual' : months[Number(month) - 1].toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return <div className="production-page">
    <div className="welcome-row production-heading"><div><p className="eyebrow">CAPACIDAD Y PRODUCCIÓN</p><h1>Producción teórica estimada</h1><p className="muted">Horas del KPI1 por máquina × producción por hora configurada.</p></div><button className="button button-primary" type="button" onClick={downloadCsv} disabled={loading || rows.length === 0}><Download size={15}/> Descargar CSV</button></div>
    <section className="panel production-info"><span className="production-info-icon"><Factory size={18}/></span><div><strong>Cómo se calcula</strong><p>Para cada mes y máquina usamos las horas programadas del KPI1, descontamos 70 minutos por turno para limpieza y cierre, y luego restamos las horas de parada válidas. Multiplicamos las horas netas por la producción por hora configurada en Máquinas. Es una capacidad teórica estimada, no producción real medida.</p></div><span className="production-period"><CalendarDays size={14}/>{period}</span></section>
    {error && <div className="table-message" role="alert"><strong>No se pudo cargar Producción</strong><p>{error}</p></div>}
    <section className="panel production-filter-panel"><label><span>Año</span><select value={year} onChange={event => setYear(Number(event.target.value))}>{years.map(value => <option key={value} value={value}>{value}</option>)}</select></label><label><span>Mes</span><select value={month} onChange={event => setMonth(event.target.value)}><option value="all">Todos los meses</option>{months.map((value, index) => <option key={value} value={index + 1}>{value}</option>)}</select></label><label><span>Sede</span><select value={site} onChange={event => { setSite(event.target.value); setMachineId(''); }}><option value="">Todas las sedes</option>{sites.map(value => <option key={value} value={value}>{value}</option>)}</select></label><label><span>Máquina</span><select value={machineId} onChange={event => setMachineId(event.target.value)}><option value="">Todas las máquinas</option>{machines.map(value => <option key={value.id} value={value.id}>{value.name}</option>)}</select></label></section>
    <div className="metric-grid production-metrics">
      <article className="metric-card"><div className="metric-top"><span className="metric-icon"><Clock3 size={17}/></span><span className="metric-value">{loading ? '…' : hours(totals.productive)}</span></div><p className="metric-label">Horas disponibles estimadas</p><p className="metric-note">Programadas menos limpieza, cierre y paradas del KPI1.</p></article>
      <article className="metric-card production-stop-card"><div className="metric-top"><span className="metric-icon"><Wrench size={17}/></span><span className="metric-value">{loading ? '…' : hours(totals.downtime)}</span></div><p className="metric-label">Horas de parada</p><p className="metric-note">Intervenciones con duración válida.</p></article>
      <article className="metric-card production-capacity-card"><div className="metric-top"><span className="metric-icon"><Gauge size={17}/></span><span className="metric-value">{loading ? '…' : units(totals.potential)}</span></div><p className="metric-label">Producción teórica programada</p><p className="metric-note">Horas programadas netas de limpieza × tasa; antes de paradas.</p></article>
      <article className="metric-card production-loss-card"><div className="metric-top"><span className="metric-icon"><TrendingDown size={17}/></span><span className="metric-value">{loading ? '…' : units(totals.lost)}</span></div><p className="metric-label">Producción potencial perdida</p><p className="metric-note">{format(ratedMachineCount, 0)} máquina(s) con tasa configurada.</p></article>
      <article className="metric-card production-output-card"><div className="metric-top"><span className="metric-icon"><Activity size={17}/></span><span className="metric-value">{loading ? '…' : units(totals.estimated)}</span></div><p className="metric-label">Producción teórica neta</p><p className="metric-note">Horas disponibles del KPI1 × unidades por hora.</p></article>
    </div>
    <section className="production-secondary-grid">
      <article className="panel production-chart-panel"><div className="panel-heading"><div><h2>Capacidad y producción por máquina</h2><p className="muted">{period} · {site || 'todas las sedes'}.</p></div></div>{loading ? <div className="analytics-no-data">Cargando producción…</div> : machineTotals.length ? <EChart option={chart} height={Math.min(450, Math.max(260, machineTotals.length * 42 + 70))} label={`Capacidad y producción estimada por máquina, ${period}`}/> : <div className="analytics-no-data">No hay máquinas para los filtros seleccionados.</div>}<div className="production-chart-legend"><span><i className="capacity-dot"/>Capacidad antes de paradas</span><span><i className="output-dot"/>Producción estimada</span></div></article>
      <article className="panel production-mix-panel"><div className="panel-heading"><div><h2>Producción estimada por proceso</h2><p className="muted">Distribución entre máquinas DC y MC.</p></div></div><strong className="production-mix-total">{loading ? '…' : units(outputTotal)} <small>unidades</small></strong><div className="production-mix-bar" aria-label={`DC ${format(dcShare)} por ciento, MC ${format(mcShare)} por ciento`}><span className="production-mix-dc" style={{ width: `${dcShare}%` }}>{dcShare >= 12 ? `${format(dcShare)}%` : ''}</span><span className="production-mix-mc" style={{ width: `${mcShare}%` }}>{mcShare >= 12 ? `${format(mcShare)}%` : ''}</span></div><div className="production-mix-breakdown"><div><strong>Personalización (DC)</strong><b>{loading ? '…' : units(dcEstimated)}</b><span>Unidades estimadas</span></div><div><strong>Ensobrado (MC)</strong><b>{loading ? '…' : units(mcEstimated)}</b><span>Unidades estimadas</span></div></div></article>
    </section>
    <section className="panel production-table-panel"><div className="panel-heading"><div><h2>Detalle por mes y máquina</h2><p className="muted">Horas netas después de paradas, pérdida teórica y producción estimada. Máximo 7 filas por página.</p></div><span className="production-row-count">{rows.length} registros</span></div><div className="table-scroll"><table className="data-table production-table"><thead><tr><th>MES</th><th>MÁQUINA / SEDE</th><th>HORAS NETAS DISPONIBLES</th><th>PARADAS</th><th>UNIDADES / H</th><th>CAPACIDAD POTENCIAL¹</th><th>NO PRODUCIDAS EST.²</th><th>PRODUCCIÓN ESTIMADA³</th></tr></thead><tbody>
      {loading ? <tr><td colSpan={8}><div className="skeleton"/></td></tr> : visibleRows.length ? visibleRows.map((row, index) => <tr key={`${row.machineId}-${row.month}-${index}`}><td>{months[row.month - 1]} {year}</td><td><strong className="table-primary">{row.machine}</strong><small>{row.site}</small></td><td title="Horas netas: después de limpieza, cierre y paradas">{preciseHours(row.availableHours)}</td><td className="production-stopped">{preciseHours(row.downtime)}</td><td>{row.rate == null ? <span className="production-no-rate">Sin tasa</span> : `${units(row.rate)} unid./h`}</td><td>{row.potentialUnits == null ? '—' : units(row.potentialUnits)}</td><td className="production-lost">{row.lostUnits == null ? '—' : units(row.lostUnits)}</td><td className="production-estimated">{row.estimatedUnits == null ? '—' : units(row.estimatedUnits)}</td></tr>) : <tr><td colSpan={8}><div className="empty-table"><strong>No hay datos para estos filtros</strong><p>Verifica el mes, la sede o la máquina seleccionados.</p></div></td></tr>}
      </tbody>{!loading && rows.length > 0 && <tfoot><tr><th colSpan={2}>Total del período</th><td>{preciseHours(totals.productive)}</td><td className="production-stopped">{preciseHours(totals.downtime)}</td><td>—</td><td>{units(totals.potential)}</td><td className="production-lost">{units(totals.lost)}</td><td className="production-estimated">{units(totals.estimated)}</td></tr></tfoot>}</table></div><div className="table-footer"><span>Mostrando {rows.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, rows.length)} de {rows.length} registros</span><div className="pagination"><button aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}>‹</button><span className="page-indicator"><span className="page-current">{page}</span><span className="page-count">de {pageCount}</span></span><button aria-label="Página siguiente" disabled={page >= pageCount} onClick={() => setPage(value => Math.min(pageCount, value + 1))}>›</button></div></div><div className="production-table-note">¹ (horas netas disponibles + paradas) × unidades/h. ² paradas × unidades/h. ³ capacidad potencial − unidades no producidas. Las horas netas descontaron también limpieza y cierre.</div></section>
  </div>;
}
