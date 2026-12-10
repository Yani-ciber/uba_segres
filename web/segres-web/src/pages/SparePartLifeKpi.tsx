import { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, CircleHelp, Clock3, Eye, Target, Wrench, X } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChart from '../components/EChart';
import './OkrPage.css';

type StateCount = { state: string; count: number };
type Forecast = { machine: string; code: string; lastChange: string | null; lastChangeReport: string | null; reviewDate: string | null; expectedChangeDate: string | null; counterStartAtLastChange: number | null; counterAtLastChange: number | null; counterUsedBetweenChanges: number | null; medianLifeDays: number | null; averageCycleDays: number | null; cycleVariabilityPercent: number | null; confidence: string; state: string; changeCount: number; validCycleCount: number };
type ForecastSummary = { machine: string; code: string; forecastDate: string; state: string };
type ChangeHistory = { changeId: number; report: string | null; changeDate: string; counterStart: number | null; counterEnd: number | null; counterUsedSincePreviousChange: number | null; daysSincePreviousChange: number | null };
type ProjectionIssue = { code: string; title: string; explanation: string; count: number; examples: { machine: string; code: string; changeCount: number; validCycleCount: number }[] };
type PriorityExample = { machine: string; code: string; state: string; forecastDate: string | null; lastChange: string | null; usePercent: number | null };
type Data = {
  total: number; predictable: number; urgent: number; preventive: number; operational: number;
  insufficientData: number; changeEvents: number; validCycles: number;
  stateCounts: StateCount[]; upcomingChanges: ForecastSummary[]; projectionIssues: ProjectionIssue[]; priorityExamples: PriorityExample[];
  page: number; pageSize: number; items: Forecast[];
};
type DialogKind = 'next' | 'now' | 'overdue' | 'missing' | null;

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const groupState = (state: string) => {
  const value = normalize(state);
  if (value.includes('URGENTE') || value.includes('VENCIDA')) return 'Vencida';
  if (value.includes('CAMBIO YA')) return 'Cambiar ahora';
  if (value.startsWith('PR')) return 'Proxima';
  if (value.includes('OPERATIV')) return 'Operativa';
  return 'Sin proyeccion';
};
const priorityState = (state: string) => state === 'overdue' ? 'Vencida' : state === 'now' ? 'Cambiar ahora' : state === 'next' ? 'Proxima' : groupState(state);
const labelState = (state: string) => {
  const group = groupState(state);
  return group === 'Proxima' ? 'Próxima' : group === 'Sin proyeccion' ? 'Sin proyección' : group;
};
const date = (value: string | null) => {
  if (!value) return 'Sin fecha';
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
};
const count = (value: number) => value.toLocaleString('es-PE');
const counter = (value: number | null) => value == null ? '—' : value.toLocaleString('es-PE');

function ProjectionTable({ loading, data }: { loading: boolean; data: Data | null }) {
  const [page, setPage] = useState(1);
  const [historyTarget, setHistoryTarget] = useState<{ machine: string; code: string } | null>(null);
  const [history, setHistory] = useState<ChangeHistory[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const pageSize = 5;
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const first = total ? (page - 1) * pageSize + 1 : 0;
  const last = Math.min(page * pageSize, total);
  const pageItems = (data?.items ?? []).slice((page - 1) * pageSize, page * pageSize);

  useEffect(() => {
    if (!historyTarget) return;
    const abort = new AbortController();
    setHistory([]);
    setHistoryError('');
    setHistoryLoading(true);
    const query = new URLSearchParams({ machine: historyTarget.machine, code: historyTarget.code });
    fetch(`/api/analitica/okr-vida-repuestos/historial?${query}`, { signal: abort.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('No se pudo consultar el historial de este repuesto.');
        setHistory(await response.json() as ChangeHistory[]);
      })
      .catch(cause => { if (!abort.signal.aborted) setHistoryError(cause instanceof Error ? cause.message : 'Error de conexión.'); })
      .finally(() => { if (!abort.signal.aborted) setHistoryLoading(false); });
    return () => abort.abort();
  }, [historyTarget]);

  return <><section className="panel okr-machine-panel"><div className="panel-heading"><div><h2>Proyección por repuesto</h2><p className="muted">Proyección basada solo en cambios facturables vinculados por máquina, reporte y código; 5 filas por página.</p></div><CalendarClock size={18} className="okr-quality-icon"/></div><div className="table-scroll"><table className="data-table okr-machine-table okr-spare-projection-table"><thead><tr><th>MÁQUINA</th><th>REPUESTO</th><th>ÚLTIMO CAMBIO</th><th>FECHA ESPERADA</th><th>CONTADOR AL CAMBIO<br/>(INICIAL → FINAL)</th><th>USO ENTRE CAMBIOS</th><th>ESTADO</th><th>HISTORIAL</th></tr></thead><tbody>{loading ? <tr><td colSpan={8}><div className="skeleton"/></td></tr> : pageItems.length ? pageItems.map((item, index) => <tr key={index}><td><strong className="table-primary">{item.machine}</strong></td><td>{item.code}</td><td><strong>{date(item.lastChange)}</strong><small className="muted">{item.lastChangeReport ? `Reporte ${item.lastChangeReport}` : "Sin reporte asociado"}</small></td><td><strong>{date(item.expectedChangeDate)}</strong></td><td><span>{counter(item.counterStartAtLastChange)} → {counter(item.counterAtLastChange)}</span></td><td>{item.counterUsedBetweenChanges == null ? 'Sin diferencia válida' : `${counter(item.counterUsedBetweenChanges)} unidades`}</td><td><span className={'okr-spare-state ' + groupState(item.state).toLowerCase().replaceAll(' ', '-')}>{labelState(item.state)}</span></td><td><button type="button" className="okr-spare-history-button" aria-label={`Ver historial de ${item.code} en ${item.machine}`} title="Ver historial" onClick={() => setHistoryTarget({ machine: item.machine, code: item.code })}><Eye size={16}/></button></td></tr>) : <tr><td colSpan={8}><div className="empty-table"><Wrench size={19}/><strong>No hay repuestos registrados para analizar</strong></div></td></tr>}</tbody></table></div><div className="table-footer"><span>Mostrando {first}–{last} de {count(total)} repuestos</span><div className="pagination"><button type="button" aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={16}/></button><span className="page-indicator"><span className="page-current">{page}</span><span className="page-count">de {pages}</span></span><button type="button" aria-label="Página siguiente" disabled={page >= pages} onClick={() => setPage(value => Math.min(pages, value + 1))}><ChevronRight size={16}/></button></div></div></section>
    {historyTarget && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setHistoryTarget(null); }}><section className="form-modal okr-issue-dialog okr-spare-history-dialog" role="dialog" aria-modal="true" aria-labelledby="spare-history-title"><div className="modal-heading"><div><p className="eyebrow">HISTORIAL DE CAMBIOS</p><h2 id="spare-history-title">{historyTarget.machine} · {historyTarget.code}</h2><p className="muted">Cada fila corresponde al mismo código facturable, máquina y reporte registrado.</p></div><button type="button" className="modal-close" aria-label="Cerrar historial" onClick={() => setHistoryTarget(null)}><X size={18}/></button></div>{historyLoading ? <div className="okr-spare-history-message">Cargando historial…</div> : historyError ? <div className="table-message" role="alert"><strong>No se pudo cargar el historial</strong><p>{historyError}</p></div> : history.length ? <><div className="table-scroll"><table className="data-table okr-machine-table"><thead><tr><th>REPORTE</th><th>FECHA DE CAMBIO DEL REPUESTO</th><th>CONTADOR INICIAL</th><th>CONTADOR FINAL</th><th>USO ENTRE CAMBIOS (UNIDADES)</th><th>DÍAS DESDE EL CAMBIO ANTERIOR</th></tr></thead><tbody>{history.map(item => <tr key={item.changeId}><td>{item.report || 'Sin reporte'}</td><td>{date(item.changeDate)}</td><td>{counter(item.counterStart)}</td><td>{counter(item.counterEnd)}</td><td>{item.counterUsedSincePreviousChange == null ? 'Sin diferencia válida' : `${counter(item.counterUsedSincePreviousChange)} unidades`}</td><td>{item.daysSincePreviousChange == null ? 'Primer cambio registrado' : `${item.daysSincePreviousChange} ${item.daysSincePreviousChange === 1 ? 'día' : 'días'}`}</td></tr>)}</tbody></table></div></> : <div className="okr-spare-history-message">No hay cambios registrados para este repuesto en esta máquina.</div>}<div className="modal-actions"><button type="button" className="button button-primary" onClick={() => setHistoryTarget(null)}>Cerrar</button></div></section></div>}</>;
}

export default function SparePartLifeKpi() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<DialogKind>(null);

  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/analitica/okr-vida-repuestos?pageSize=5000', { signal: abort.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('No se pudo cargar el análisis de vida útil.');
        const payload = await response.json() as Data;
        const sample = payload.items?.[0] as (Forecast & Record<string, unknown>) | undefined;
        if (sample && (!Object.prototype.hasOwnProperty.call(sample, 'lastChangeReport') || !Object.prototype.hasOwnProperty.call(sample, 'expectedChangeDate') || !Object.prototype.hasOwnProperty.call(sample, 'averageCycleDays') || !Object.prototype.hasOwnProperty.call(sample, 'confidence') || !Object.prototype.hasOwnProperty.call(sample, 'counterUsedBetweenChanges'))) {
          throw new Error('El API está desactualizada. Detén el API con Ctrl+C y vuelve a iniciarlo para ver las fechas y métricas de proyección.');
        }
        setData(payload);
      })
      .catch(cause => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error de conexión.'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, []);

  const groups = useMemo(() => {
    const result: Record<string, number> = { Operativa: 0, Proxima: 0, 'Cambiar ahora': 0, Vencida: 0, 'Sin proyeccion': 0 };
    for (const item of data?.stateCounts ?? []) result[groupState(item.state)] += item.count;
    return result;
  }, [data]);
  const totalPieces = Math.max(0, Number(data?.total) || 0);
  const predictablePieces = Math.max(0, Number(data?.predictable) || 0);
  const missing = Math.max(0, totalPieces - predictablePieces);
  const coverage = totalPieces > 0
    ? Math.min(100, (predictablePieces / totalPieces) * 100)
    : 0;

  const dialogExamples = dialog === 'missing' ? [] : (data?.priorityExamples ?? []).filter(item => {
    const state = priorityState(item.state);
    return dialog === 'overdue' ? state === 'Vencida' : dialog === 'now' ? state === 'Cambiar ahora' : state === 'Proxima';
  });
  const dialogTitle = dialog === 'overdue' ? 'Piezas vencidas' : dialog === 'now' ? 'Piezas para cambiar ahora' : 'Piezas próximas al cambio';
  const dialogReason = dialog === 'overdue'
    ? 'La estimación indica que se superó la vida de referencia completa o la duración mediana del ciclo de cambio.'
    : dialog === 'now'
      ? 'El uso estimado alcanzó el umbral preventivo o el ciclo de cambio llegó al límite preventivo definido.'
      : 'La pieza se está acercando al umbral preventivo según el uso estimado o la duración histórica de sus ciclos.';

  const chart = useMemo<EChartsOption>(() => {
    const labels = ['Operativa', 'Próxima', 'Cambiar ahora', 'Vencida', 'Sin proyección'];
    const keys = ['Operativa', 'Proxima', 'Cambiar ahora', 'Vencida', 'Sin proyeccion'];
    const colors = ['#218a70', '#d99b2b', '#df704d', '#bf4352', '#91a0af'];
    return {
      color: colors,
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (params: unknown) => {
        const item = Array.isArray(params) ? params[0] as { name: string; value: number } : null;
        return item ? `${item.name}: <strong>${count(item.value)} piezas</strong>` : '';
      } },
      grid: { left: 104, right: 38, top: 10, bottom: 12 },
      xAxis: { type: 'value', min: 0, minInterval: 1, axisLabel: { color: '#8291a0', fontSize: 11 }, splitLine: { lineStyle: { color: '#edf1f4' } } },
      yAxis: { type: 'category', data: labels, inverse: true, axisLabel: { color: '#65798c', fontSize: 11 }, axisLine: { show: false }, axisTick: { show: false } },
      series: [{ type: 'bar', data: keys.map((key, index) => ({ value: key === 'Sin proyeccion' ? missing : groups[key], itemStyle: { color: colors[index], borderRadius: [0, 5, 5, 0] } })), barMaxWidth: 22, showBackground: true, backgroundStyle: { color: '#f1f4f6', borderRadius: [0, 5, 5, 0] }, label: { show: true, position: 'right', color: '#51677b', fontSize: 10, formatter: (params: unknown) => count(Number((params as { value?: unknown }).value ?? 0)) } }],
    };
  }, [groups, missing]);

  return <>
    <div className="welcome-row okr-welcome"><div><p className="eyebrow">KPI-IV · MANTENIMIENTO PREDICTIVO</p><h1>Vida útil de repuestos</h1><p className="muted">Identifica qué piezas se acercan al cambio y planifica antes de que superen su umbral.</p></div></div>
    <section className="panel okr-definition"><span className="okr-definition-icon"><Target size={19}/></span><div><strong>Cómo se estima la vida útil</strong><p>Solo se muestran los repuestos activos en el catálogo de facturación. La fecha de cambio esperado usa la mediana de todos los ciclos válidos de esa máquina y repuesto; la revisión preventiva se sugiere al 80% de esa vida. También se calcula promedio y variabilidad: 5 ciclos válidos (normalmente 6 cambios registrados) permiten confianza media si la variación es menor a 30%; 8 o más ciclos y variación menor a 15% permiten confianza alta. Los repuestos sin contadores válidos permanecen visibles, pero pueden quedar sin proyección.</p></div></section>
    {error && <div className="table-message" role="alert"><strong>No se pudo cargar KPI-IV</strong><p>{error}</p></div>}

    <div className="metric-grid okr-metrics okr-spare-metrics">
      <article className="metric-card okr-spare-warning"><div className="metric-top"><span className="metric-icon"><Activity size={18}/></span><span className="metric-value">{loading ? '…' : `${coverage.toLocaleString('es-PE', { maximumFractionDigits: 1 })}%`}</span></div><p className="metric-label">Cobertura con proyección</p><p className="metric-note">{count(predictablePieces)} de {count(totalPieces)} máquina-pieza con estimación válida</p></article>
      <article className="metric-card okr-spare-success"><div className="metric-top"><span className="metric-icon"><Clock3 size={18}/></span><span className="metric-value">{loading ? '…' : count(groups.Proxima)}</span></div><p className="metric-label">Próximas</p><p className="metric-note">Se acercan al umbral preventivo</p><button type="button" className="okr-spare-open" onClick={() => setDialog('next')} disabled={loading || groups.Proxima === 0}>Ver motivo y ejemplos</button></article>
      <article className="metric-card okr-spare-info"><div className="metric-top"><span className="metric-icon"><AlertTriangle size={18}/></span><span className="metric-value">{loading ? '…' : count(groups['Cambiar ahora'])}</span></div><p className="metric-label">Cambiar ahora</p><p className="metric-note">Alcanzaron el umbral preventivo</p><button type="button" className="okr-spare-open" onClick={() => setDialog('now')} disabled={loading || groups['Cambiar ahora'] === 0}>Ver motivo y ejemplos</button></article>
      <article className="metric-card okr-spare-overdue"><div className="metric-top"><span className="metric-icon"><AlertTriangle size={18}/></span><span className="metric-value">{loading ? '…' : count(groups.Vencida)}</span></div><p className="metric-label">Vencidas</p><p className="metric-note">Superaron la vida de referencia estimada</p><button type="button" className="okr-spare-open" onClick={() => setDialog('overdue')} disabled={loading || groups.Vencida === 0}>Ver motivo y ejemplos</button></article>
      <article className="metric-card"><div className="metric-top"><span className="metric-icon"><CircleHelp size={18}/></span><span className="metric-value">{loading ? '…' : count(missing)}</span></div><p className="metric-label">Sin proyección confiable</p><p className="metric-note">No significa que la pieza esté fallando.</p><button type="button" className="okr-spare-open" onClick={() => setDialog('missing')} disabled={loading || missing === 0}>Ver motivos y ejemplos</button></article>
    </div>

    <div className="okr-grid"><section className="panel analytics-chart-panel okr-chart-panel"><div className="panel-heading"><div><h2>Estado predictivo de las piezas</h2><p className="muted">Distribución de todas las combinaciones máquina-pieza registradas.</p></div></div>{loading ? <div className="analytics-no-data">Calculando proyecciones…</div> : data?.total ? <EChart option={chart} height={270} label="Piezas por estado de vida útil predictiva"/> : <div className="analytics-no-data">No hay cambios de repuestos registrados para analizar.</div>}</section>
      <section className="panel okr-quality-panel"><div className="panel-heading"><div><h2>Calidad del análisis</h2><p className="muted">La proyección depende de ciclos y contadores consistentes.</p></div><CheckCircle2 size={18} className="okr-quality-icon"/></div><div className="okr-quality-row"><strong>{count(data?.changeEvents ?? 0)}</strong><span>Cambios de repuestos registrados y analizados</span></div><div className="okr-quality-row"><strong>{count(data?.validCycles ?? 0)}</strong><span>Ciclos históricos válidos usados en las proyecciones</span></div><div className="okr-target-note"><strong>Cómo leerlo</strong><span>Una cobertura alta significa que más piezas tienen datos suficientes para anticipar su cambio. “Sin proyección” indica que hace falta mejorar el dato de vida útil, el contador o el historial. Las piezas facturables se evalúan con la misma regla.</span></div></section></div>

    <ProjectionTable loading={loading} data={data} />

    {dialog && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setDialog(null); }}><section className="form-modal okr-issue-dialog" role="dialog" aria-modal="true" aria-labelledby="okr-issue-title"><div className="modal-heading"><div><p className="eyebrow">DETALLE DE PROYECCIÓN</p><h2 id="okr-issue-title">{dialog === 'missing' ? '¿Por qué algunas piezas no tienen proyección?' : dialogTitle}</h2></div><button type="button" className="modal-close" aria-label="Cerrar" onClick={() => setDialog(null)}><X size={18}/></button></div>
      {dialog === 'missing' ? <><p className="okr-issue-intro">“Sin proyección” no significa que la pieza esté fallando ni que deba cambiarse ahora. Estos son los motivos principales, con hasta 10 ejemplos por motivo para facilitar la revisión.</p><div className="okr-issue-list">{data?.projectionIssues.map(issue => <article className="okr-issue-item" key={issue.code}><div className="okr-issue-title"><strong>{issue.title}</strong><span>{count(issue.count)} piezas</span></div><p>{issue.explanation}</p>{issue.examples.length > 0 && <div className="okr-issue-examples"><small>Ejemplos para revisar</small>{issue.examples.map(item => <div key={`${issue.code}-${item.machine}-${item.code}`}><strong>{item.machine}</strong><span>{item.code}</span><small>{item.validCycleCount} ciclos válidos · {item.changeCount} cambios registrados</small></div>)}</div>}</article>)}</div>{!data?.projectionIssues.length && <div className="empty-table"><strong>No hay piezas pendientes de diagnóstico.</strong></div>}</>
        : <><p className="okr-issue-intro">{dialogReason} Se muestran hasta 8 ejemplos ordenados por fecha estimada.</p><div className="table-scroll"><table className="data-table okr-machine-table okr-priority-examples"><thead><tr><th>MÁQUINA</th><th>REPUESTO</th><th>ÚLTIMO CAMBIO</th><th>USO DEL UMBRAL</th><th>ESTIMACIÓN</th></tr></thead><tbody>{dialogExamples.length ? dialogExamples.map((item, index) => <tr key={`${item.machine}-${item.code}-${index}`}><td><strong className="table-primary">{item.machine}</strong></td><td>{item.code}</td><td>{date(item.lastChange)}</td><td>{item.usePercent === null ? 'Sin dato' : `${item.usePercent.toLocaleString('es-PE', { maximumFractionDigits: 1 })}%`}</td><td>{date(item.forecastDate)}</td></tr>) : <tr><td colSpan={5}><div className="empty-table"><strong>No hay ejemplos para este estado.</strong></div></td></tr>}</tbody></table></div></>}
      <div className="modal-actions"><button type="button" className="button button-primary" onClick={() => setDialog(null)}>Cerrar</button></div></section></div>}
  </>;
}
