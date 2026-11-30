import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { Activity, AlertTriangle, BarChart3, ChevronLeft, ChevronRight, Clock3, Download, History as HistoryIcon, Search, ShieldCheck, Wrench, X } from 'lucide-react';
import './OperationsPage.css';

const EChart = lazy(() => import('../components/EChart'));
type Projection = {
  machine: string; code: string; lastChange: string | null; currentCounter: number | null;
  usefulLifeProduction: number | null; productionUsed: number | null; usePercent: number | null;
  productionForecast: string | null; medianLifeDays: number | null; durationForecast: string | null;
  productionState: string; durationState: string; confidence: string; changeCount: number;
  validCycleCount: number; lastCounterReading: string | null; averageProductionPerDay: number | null; dataQuality: string;
};
type PageData = {
  items: Projection[]; page: number; pageSize: number; total: number;
  summary: { total: number; urgent: number; preventive: number; operational: number; insufficientData: number; changeEvents: number; validCycles: number;
    stateCounts: { state: string; count: number }[]; highestUsage: { machine: string; code: string; usePercent: number; validCycleCount: number }[];
    upcomingChanges?: { machine: string; code: string; forecastDate: string; state: string }[]; machines: string[] };
};
type PieceChange = { changeId: number; changeDate: string; daysSincePreviousChange: number | null };
const date = (value: string | null) => value ? new Date(value).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Sin proyección';
const historyDate = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('es-PE', { day: '2-digit', month: 'long', year: 'numeric' });
const number = (value: number | null) => value == null ? '—' : Math.round(value).toLocaleString('es-PE');
const statusCode = (state: string) => {
  const normalized = state.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  if (normalized.startsWith('PR') && normalized.endsWith('XIMO')) return 'PROXIMO';
  if (normalized.startsWith('SIN')) return 'SIN-DATOS';
  return normalized.replaceAll(' ', '-');
};
const statusStyle = (state: string) => statusCode(state).toLowerCase();
const statusLabel = (state: string) => ({ 'OPERATIVO': 'Operativa', 'PROXIMO': 'Próxima', 'CAMBIO-YA': 'Cambiar ahora', 'URGENTE': 'Vencida', 'SIN-DATOS': 'Sin proyección', 'REVISAR-DATOS': 'Revisar contador' }[statusCode(state)] ?? state);
const isActionStatus = (state: string) => ['OPERATIVO', 'PROXIMO', 'CAMBIO-YA', 'URGENTE'].includes(statusCode(state));
const nextForecast = (item: Projection) => {
  const production = item.productionForecast ? new Date(item.productionForecast) : null;
  const duration = item.durationForecast ? new Date(item.durationForecast) : null;
  if (!production && !duration) return null;
  if (production && duration) return production <= duration ? { value: item.productionForecast, basis: 'Por producción' } : { value: item.durationForecast, basis: 'Por tiempo' };
  return production ? { value: item.productionForecast, basis: 'Por producción' } : { value: item.durationForecast, basis: 'Por tiempo' };
};
const daysUntil = (value: string) => {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  const now = new Date();
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
};
const forecastColor = (state: string) => ({
  'OPERATIVO': '#23866f', 'PROXIMO': '#d69a36', 'CAMBIO-YA': '#d66a45', 'URGENTE': '#bb4351'
}[statusCode(state)] ?? '#8392a3');

export default function OperationsPage() {
  const [search, setSearch] = useState(''); const [states, setStates] = useState<string[]>([]); const [machines, setMachines] = useState<string[]>([]); const [page, setPage] = useState(1);
  const [data, setData] = useState<PageData | null>(null); const [error, setError] = useState(''); const [loading, setLoading] = useState(true); const [exporting, setExporting] = useState(false);
  const [historyTarget, setHistoryTarget] = useState<Pick<Projection, 'machine' | 'code'> | null>(null);
  const [historyItems, setHistoryItems] = useState<PieceChange[]>([]); const [historyLoading, setHistoryLoading] = useState(false); const [historyError, setHistoryError] = useState('');
  useEffect(() => {
    const abort = new AbortController(); setLoading(true); setError('');
    const timer = window.setTimeout(() => {
      const query = new URLSearchParams({ q: search, state: states.join(','), machine: machines.join(','), page: String(page), pageSize: '5' });
      fetch(`/api/operaciones/proyecciones?${query}`, { signal: abort.signal }).then(async response => {
        if (!response.ok) throw new Error('No se pudieron consultar las proyecciones de piezas.');
        setData(await response.json() as PageData);
      }).catch(cause => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error de conexión.'); })
        .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    }, 120);
    return () => { window.clearTimeout(timer); abort.abort(); };
  }, [search, states, machines, page]);

  useEffect(() => {
    if (!historyTarget) return;
    const abort = new AbortController(); setHistoryLoading(true); setHistoryError(''); setHistoryItems([]);
    const query = new URLSearchParams({ machine: historyTarget.machine, code: historyTarget.code });
    fetch(`/api/operaciones/proyecciones/historial?${query}`, { signal: abort.signal })
      .then(async response => { if (!response.ok) throw new Error('No se pudo consultar el historial de esta pieza.'); setHistoryItems(await response.json() as PieceChange[]); })
      .catch(cause => { if (!abort.signal.aborted) setHistoryError(cause instanceof Error ? cause.message : 'Error al cargar el historial.'); })
      .finally(() => { if (!abort.signal.aborted) setHistoryLoading(false); });
    return () => abort.abort();
  }, [historyTarget]);

  const toggleState = (value: string) => setStates(current => current.includes(value) ? current.filter(item => item !== value) : [...current, value]);
  const toggleMachine = (value: string) => setMachines(current => current.includes(value) ? current.filter(item => item !== value) : [...current, value]);
  const availableStates = [
    { value: 'OPERATIVO', label: 'Operativa' }, { value: 'PRÓXIMO', label: 'Próxima' },
    { value: 'CAMBIO YA', label: 'Cambiar ahora' }, { value: 'URGENTE', label: 'Vencida' }
  ];

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const first = data?.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const last = data ? Math.min(data.page * data.pageSize, data.total) : 0;
  const distributionOption = useMemo<EChartsOption>(() => {
    const counts = data?.summary.stateCounts ?? [];
    const groups = [
      { name: 'Operativa', states: ['OPERATIVO'], color: '#23866f' },
      { name: 'Próxima', states: ['PRÓXIMO'], color: '#d69a36' },
      { name: 'Cambiar ahora', states: ['CAMBIO YA'], color: '#d66a45' },
      { name: 'Vencida', states: ['URGENTE'], color: '#bb4351' }
    ];
    return {
    color: groups.map(x => x.color), tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
    legend: { bottom: 0, textStyle: { color: '#718096', fontSize: 10 } },
    series: [{ type: 'pie', radius: ['54%', '76%'], center: ['50%', '44%'], avoidLabelOverlap: true,
      itemStyle: { borderColor: '#fff', borderWidth: 3, borderRadius: 5 }, label: { show: true, formatter: '{c}', color: '#41556a', fontSize: 11 },
      data: groups.map(group => ({ name: group.name, value: counts.filter(x => group.states.some(status => statusCode(status) === statusCode(x.state))).reduce((sum, x) => sum + x.count, 0), itemStyle: { color: group.color } })).filter(x => x.value > 0) }]
    };
  }, [data?.summary.stateCounts]);
  const upcomingOption = useMemo<EChartsOption>(() => {
    const items = (data?.summary.upcomingChanges ?? []).filter(item => daysUntil(item.forecastDate) >= -30);
    const points = items.map(item => ({ ...item, days: daysUntil(item.forecastDate) })).reverse();
    const values = points.map(item => item.days);
    const minDays = Math.min(-7, ...values);
    const maxDays = Math.max(7, ...values);
    const dayLabel = (days: number) => days < 0 ? `${Math.abs(days)} d vencida` : days === 0 ? 'Hoy' : `${days} d`;
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (params: unknown) => {
        const point = Array.isArray(params) ? params[0] as { dataIndex?: number } : {};
        const item = points[point.dataIndex ?? -1];
        if (!item) return '';
        const forecastDate = new Date(`${item.forecastDate.slice(0, 10)}T12:00:00`).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
        return `${item.machine} · ${item.code}<br/>Fecha estimada: ${forecastDate}<br/>${statusLabel(item.state)} · ${dayLabel(item.days)}`;
      } },
      grid: { left: 8, right: 36, top: 8, bottom: 8, containLabel: true },
      xAxis: { type: 'value', min: minDays, max: maxDays, axisLabel: { formatter: (value: number) => value === 0 ? 'Hoy' : value < 0 ? `${Math.abs(value)} d vencida` : `${value} d`, color: '#8795a5', fontSize: 9 }, splitLine: { lineStyle: { color: '#edf1f4' } } },
      yAxis: { type: 'category', data: points.map(x => `${x.machine} · ${x.code}`), axisLabel: { color: '#5e7083', fontSize: 9 }, axisLine: { show: false }, axisTick: { show: false } },
      series: [{ type: 'bar', data: points.map(item => ({ value: item.days, itemStyle: { color: forecastColor(item.state), borderRadius: item.days < 0 ? [6, 0, 0, 6] : [0, 6, 6, 0] } })), barMaxWidth: 14, showBackground: true, backgroundStyle: { color: '#f1f4f6', borderRadius: 7 }, label: { show: true, position: 'right', color: '#5e7083', fontSize: 9, formatter: '{c} d' }, markLine: { symbol: 'none', lineStyle: { color: '#8b98a7', type: 'dashed' }, label: { formatter: 'Hoy', color: '#718096', fontSize: 9 }, data: [{ xAxis: 0 }] } }]
    };
  }, [data?.summary.upcomingChanges]);
  async function exportCsv() {
    setExporting(true);
    try {
      const all: Projection[] = []; const totalPages = Math.ceil((data?.total ?? 0) / 100);
      for (let current = 1; current <= totalPages; current++) {
        const query = new URLSearchParams({ q: search, state: states.join(','), machine: machines.join(','), page: String(current), pageSize: '100' });
        const response = await fetch(`/api/operaciones/proyecciones?${query}`);
        if (!response.ok) throw new Error('No se pudo preparar la exportación.');
        all.push(...(await response.json() as PageData).items);
      }
      const cell = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;
      const rows = [['Maquina', 'Pieza', 'Cambios registrados', 'Ciclos validos', 'Ultimo cambio', 'Contador actual', 'Ultima lectura', 'Uso estimado desde cambio', 'Calidad de dato', 'Vida preventiva', 'Uso preventivo %', 'Proyeccion por produccion', 'Mediana de vida dias', 'Cambio por duracion', 'Estado produccion', 'Confianza'], ...all.map(x => [x.machine, x.code, x.changeCount, x.validCycleCount, x.lastChange, x.currentCounter, x.lastCounterReading, x.productionUsed, x.dataQuality, x.usefulLifeProduction, x.usePercent, x.productionForecast, x.medianLifeDays, x.durationForecast, x.productionState, x.confidence])];
      const blob = new Blob(['\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `proyecciones-piezas-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(link.href);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo exportar el historial.'); }
    finally { setExporting(false); }
  }

  return <>
    <div className="welcome-row"><div><p className="eyebrow">OPERACIONES · VIDA ÚTIL</p><h1>Cambios y proyección de piezas</h1><p className="muted">Ciclos históricos, desgaste por producción y próximas fechas estimadas.</p></div><div className="operation-actions"><span className="operation-source"><Activity size={15}/> Historial de cambios</span><button className="button button-quiet" onClick={() => void exportCsv()} disabled={exporting || !data?.total}><Download size={15}/>{exporting ? 'Preparando…' : 'Exportar CSV'}</button></div></div>
    <div className="notice operation-notice"><span className="notice-icon"><ShieldCheck size={18}/></span><div><strong>Proyección basada en ciclos históricos válidos</strong></div></div>
    <div className="metric-grid operation-kpis">
      <article className="metric-card"><div className="metric-top"><span className="metric-icon"><Wrench size={17}/></span><span className="metric-value">{data?.summary.total ?? '—'}</span></div><p className="metric-label">Piezas proyectadas</p><p className="metric-note">Pieza y máquina</p></article>
      <article className="metric-card operation-alert-card"><div className="metric-top"><span className="metric-icon"><AlertTriangle size={17}/></span><span className="metric-value">{data?.summary.urgent ?? '—'}</span></div><p className="metric-label">Cambio prioritario</p><p className="metric-note">Urgente o cambio ya</p></article>
      <article className="metric-card operation-warn-card"><div className="metric-top"><span className="metric-icon"><Clock3 size={17}/></span><span className="metric-value">{data?.summary.preventive ?? '—'}</span></div><p className="metric-label">Próximo preventivo</p><p className="metric-note">Alcanzó el umbral preventivo</p></article>
      <article className="metric-card"><div className="metric-top"><span className="metric-icon"><Activity size={17}/></span><span className="metric-value">{number(data?.summary.validCycles ?? null)}</span></div><p className="metric-label">Ciclos válidos</p><p className="metric-note">De {number(data?.summary.changeEvents ?? null)} cambios registrados</p></article>
    </div>
    <div className="operation-charts">
      <section className="panel operation-chart-panel"><div className="panel-heading"><div><h2>Prioridad de cambio</h2><p className="muted">Cuatro niveles accionables; los casos sin datos se indican aparte.</p></div><span className="operation-chart-icon"><BarChart3 size={16}/></span></div>{data ? <Suspense fallback={<div className="analytics-no-data">Preparando grafica...</div>}><EChart option={distributionOption} height={224} label="Distribucion de proyecciones por prioridad"/></Suspense> : <div className="analytics-no-data">Cargando distribucion...</div>}{data && data.summary.insufficientData > 0 && <p className="operation-data-note">{data.summary.insufficientData} piezas requieren lectura o historial valido.</p>}</section>
      <section className="panel operation-chart-panel"><div className="panel-heading"><div><h2>Próximos cambios estimados</h2><p className="muted">Próximas fechas estimadas · se ocultan las vencidas hace más de 30 días.</p></div><span className="operation-chart-icon"><Activity size={16}/></span></div>{data?.summary.upcomingChanges?.length ? <Suspense fallback={<div className="analytics-no-data">Preparando gráfica…</div>}><EChart option={upcomingOption} height={224} label="Próximos cambios de piezas por días hasta la fecha estimada"/></Suspense> : <div className="analytics-no-data">No hay cambios próximos ni vencidos dentro de los últimos 30 días.</div>}</section>
    </div>
    <section className="panel operation-panel">
      <div className="panel-heading operation-toolbar"><div><h2>Seguimiento de vida útil</h2><p className="muted">Los cambios y ciclos muestran cuánta historia respalda cada estimación.</p></div><div className="operation-filters"><label className="table-search"><Search size={15}/><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Buscar máquina o pieza" aria-label="Buscar máquina o pieza"/></label><details className="machine-multiselect"><summary aria-label="Seleccionar máquinas">{machines.length === 0 ? 'Todas las maquinas' : `${machines.length} maquinas seleccionadas`}</summary><div className="state-multiselect-menu"><button type="button" className="state-clear" onClick={() => { setMachines([]); setPage(1); }}>Mostrar todas</button>{(data?.summary.machines ?? []).map(name => <label key={name}><input type="checkbox" checked={machines.includes(name)} onChange={() => { toggleMachine(name); setPage(1); }}/><span>{name}</span></label>)}</div></details><details className="state-multiselect"><summary aria-label="Seleccionar prioridades">{states.length === 0 ? 'Todos los estados' : `${states.length} seleccionados`}</summary><div className="state-multiselect-menu"><button type="button" className="state-clear" onClick={() => { setStates([]); setPage(1); }}>Mostrar todos</button>{availableStates.map(item => <label key={item.value}><input type="checkbox" checked={states.includes(item.value)} onChange={() => { toggleState(item.value); setPage(1); }}/><span>{item.label}</span></label>)}</div></details></div></div>
      {error ? <div className="table-message"><strong>Error al cargar proyecciones</strong><p>{error}</p></div> : <div className="table-scroll"><table className="data-table projection-table"><thead><tr><th>MÁQUINA / PIEZA</th><th>ÚLTIMO CAMBIO</th><th>USO / VIDA PREVENTIVA</th><th>RESTANTE PREVENTIVO</th><th>CAMBIO ESTIMADO</th><th>ESTADO</th><th>HISTORIAL</th></tr></thead><tbody>{loading ? Array.from({ length: 5 }, (_, i) => <tr key={i}><td colSpan={7}><div className="skeleton"/></td></tr>) : data?.items.length ? data.items.map(item => { const forecast = nextForecast(item); const used = item.productionUsed; const life = item.usefulLifeProduction; const remaining = used == null || life == null ? null : life - used; const style = statusStyle(item.productionState); return <tr key={`${item.machine}-${item.code}`}> <td><strong className="table-primary">{item.machine}</strong><small className="table-subtext">{item.code}</small></td><td>{date(item.lastChange)}</td><td><div className={`projection-life ${style}`}><div className="projection-life-values"><strong>{number(used)} / {number(life)}</strong><span>{item.usePercent == null ? 'Sin estimación' : `${item.usePercent.toFixed(0)}% de vida preventiva`}</span></div><div className="projection-progress"><span><i style={{ width: `${Math.min(item.usePercent ?? 0, 100)}%` }}/></span></div></div></td><td>{remaining == null ? 'Sin estimación' : remaining >= 0 ? `${number(remaining)} antes del umbral` : <strong className="projection-overdue">Superada por {number(Math.abs(remaining))}</strong>}</td><td>{forecast ? date(forecast.value) : 'Sin fecha estimada'}</td><td>{isActionStatus(item.productionState) ? <div className="projection-status-main"><span className={`projection-state ${style}`} title={item.dataQuality}>{statusLabel(item.productionState)}</span></div> : <span className="projection-state projection-state-empty" title={item.dataQuality}>—</span>}</td><td className="projection-history-cell"><button type="button" className="projection-history-button" aria-label={`Ver historial ${item.machine} ${item.code}`} title="Ver historial de cambios" onClick={() => setHistoryTarget({ machine: item.machine, code: item.code })}><HistoryIcon size={16}/></button></td></tr>; }) : <tr><td colSpan={7}><div className="empty-table"><span><Wrench size={19}/></span><strong>No hay proyecciones disponibles</strong><p>Las piezas necesitan cambios registrados y lecturas de contador consistentes.</p></div></td></tr>}</tbody></table></div>}
      <div className="table-footer"><span>{data ? `Mostrando ${first}–${last} de ${data.total} proyecciones` : 'Cargando historial…'}</span><div className="pagination"><button aria-label="Página anterior" disabled={!data || page <= 1 || loading} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={16}/></button><span className="page-indicator" aria-live="polite"><span className="page-current" aria-current="page">{data?.page ?? page}</span><span className="page-count">de {pages}</span></span><button aria-label="Página siguiente" disabled={!data || page >= pages || loading} onClick={() => setPage(value => value + 1)}><ChevronRight size={16}/></button></div></div>
    </section>
    {historyTarget && <div className="piece-history-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setHistoryTarget(null); }}>
      <section className="piece-history-dialog piece-history-dates-dialog" role="dialog" aria-modal="true" aria-labelledby="piece-history-title">
        <header className="piece-history-header"><div><p className="eyebrow">HISTORIAL DE CAMBIOS</p><h2 id="piece-history-title">{historyTarget.code} · {historyTarget.machine}</h2><p className="muted">Fechas de reemplazo y días transcurridos entre cada cambio.</p></div><button type="button" className="icon-button" aria-label="Cerrar historial" onClick={() => setHistoryTarget(null)}><X size={18}/></button></header>
        {historyLoading ? <div className="piece-history-message">Cargando historial…</div> : historyError ? <div className="table-message"><strong>No se pudo cargar el historial</strong><p>{historyError}</p></div> : historyItems.length ? <><p className="piece-history-count">{historyItems.length} fechas de cambio</p><ol className="piece-history-list piece-history-dates-list">{historyItems.map(item => <li key={item.changeId}><span className="piece-history-dot"/><article className="piece-history-entry piece-history-date-entry"><div><small>Fecha del cambio</small><strong>{historyDate(item.changeDate)}</strong></div><span className="piece-history-interval">{item.daysSincePreviousChange == null ? 'Primer cambio registrado' : `${item.daysSincePreviousChange} ${item.daysSincePreviousChange === 1 ? 'día' : 'días'} desde el cambio anterior`}</span></article></li>)}</ol></> : <div className="piece-history-message">No hay fechas de cambio registradas para esta pieza.</div>}
      </section>
    </div>}  </>;
}
