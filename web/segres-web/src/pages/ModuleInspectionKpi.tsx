import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, Ban, CalendarClock, CalendarDays, CalendarPlus, Check, ChevronDown, ChevronUp, Clock3, Download, Eye, Pencil, Search, Wrench, X } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChart from '../components/EChart';
import './OkrPage.css';

type ModuleProjection = {
  machineId: number; machine: string; site: string; moduleId: number; module: string;
  reportCount: number; incidentDayCount: number; lastIncidentDate: string | null;
  medianIntervalDays: number | null; reviewDate: string | null; nextIncidentDate: string | null;
  validIntervals: number; variabilityPercent: number | null;
  confidence: 'high' | 'medium' | 'low' | 'insufficient'; state: 'review' | 'soon' | 'planned' | 'insufficient';
};
type Data = { asOf: string; historyStart: string; safetyFactor: number; modules: ModuleProjection[] };
type StateFilter = 'all' | Exclude<ModuleProjection['state'], 'insufficient'>;
type ReviewPlan = { id: number; moduleId: number; machine: string; site: string; module: string; recommendedDate: string; scheduledDate: string; reviewedDate: string | null; state: 'Programada' | 'Revisada'; note: string | null };
type ModuleHistory = {
  interventions: { date: string; report: string; maintenanceType: string; description: string }[];
  inspections: { recommendedDate: string; scheduledDate: string; reviewedDate: string | null; state: string; note: string | null }[];
};

const number = (value: number) => value.toLocaleString('es-PE');
const localToday = () => { const today = new Date(); return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`; };
const formatDate = (value: string | null) => {
  if (!value) return '—';
  const [year, month, day] = value.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
};
const statusLabel: Record<ModuleProjection['state'], string> = {
  review: 'Revisar ahora', soon: 'Próxima revisión', planned: 'Planificada', insufficient: 'Sin historial suficiente',
};
const variationLevel = (value: number | null): 'variation-low' | 'variation-medium' | 'variation-high' | 'variation-unknown' =>
  value === null ? 'variation-unknown' : value <= 20 ? 'variation-low' : value <= 35 ? 'variation-medium' : 'variation-high';
const variationLabel = (value: number | null) =>
  value === null ? 'Sin dato' : value <= 20 ? 'Variación baja' : value <= 35 ? 'Variación media' : 'Variación alta';

function DateInput({ value, onChange, readOnly = false, required = false }: { value: string; onChange?: (value: string) => void; readOnly?: boolean; required?: boolean }) {
  const picker = useRef<HTMLInputElement>(null);
  const [display, setDisplay] = useState(value ? formatDate(value) : '');
  useEffect(() => setDisplay(value ? formatDate(value) : ''), [value]);
  const parse = (text: string) => {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
    if (!match) return null;
    const [, dayText, monthText, yearText] = match;
    const day = Number(dayText), month = Number(monthText), year = Number(yearText);
    const date = new Date(Date.UTC(year, month - 1, day));
    return year >= 2000 && year <= 2100 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
      ? `${yearText}-${monthText}-${dayText}` : null;
  };
  return <span className="module-review-date-control">
    <input type="text" value={display} readOnly={readOnly} required={required} inputMode="numeric" placeholder="dd/mm/aaaa" aria-label="Fecha en formato día, mes y año"
      onChange={event => { const text = event.target.value; setDisplay(text); const parsed = parse(text); event.target.setCustomValidity(text && !parsed ? 'Escribe una fecha válida como dd/mm/aaaa.' : ''); if (parsed) onChange?.(parsed); else if (!text) onChange?.(''); }}/>
    <button type="button" className="module-review-date-picker" aria-label="Abrir calendario" disabled={readOnly} onClick={() => { const input = picker.current; if (!input) return; if (typeof input.showPicker === 'function') input.showPicker(); else input.click(); }}><CalendarDays size={15}/></button>
    <input ref={picker} className="module-review-native-picker" type="date" value={value} tabIndex={-1} aria-hidden="true" onChange={event => { const next = event.target.value; onChange?.(next); setDisplay(next ? formatDate(next) : ''); }}/>
  </span>;
}

export default function ModuleInspectionKpi({ canEdit = false }: { canEdit?: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [site, setSite] = useState('');
  const [machine, setMachine] = useState('');
  const [state, setState] = useState<StateFilter>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [reviewPlans, setReviewPlans] = useState<ReviewPlan[]>([]);
  const [showReviewPlans, setShowReviewPlans] = useState(true);
  const [planError, setPlanError] = useState('');
  const [planBusy, setPlanBusy] = useState(false);
  const [target, setTarget] = useState<ModuleProjection | null>(null);
  const [planDate, setPlanDate] = useState('');
  const [planNote, setPlanNote] = useState('');
  const [completionTarget, setCompletionTarget] = useState<ReviewPlan | null>(null);
  const [reviewedDate, setReviewedDate] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [rescheduleTarget, setRescheduleTarget] = useState<ReviewPlan | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleNote, setRescheduleNote] = useState('');
  const [reviewPage, setReviewPage] = useState(1);
  const [historyModule, setHistoryModule] = useState<ModuleProjection | null>(null);
  const [moduleHistory, setModuleHistory] = useState<ModuleHistory | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const pageSize = 5;

  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/analitica/okr-revision-modulos', { signal: abort.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) {
          const problem = await response.json().catch(() => null) as { detail?: string; title?: string } | null;
          throw new Error(problem?.detail || problem?.title || `No se pudo cargar KPI-VI (HTTP ${response.status}).`);
        }
        setData(await response.json() as Data);
      })
      .catch(cause => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error de conexión.'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, []);

  const loadReviewPlans = async () => {
    const response = await fetch('/api/revisiones-modulos', { cache: 'no-store' });
    if (!response.ok) throw new Error('No se pudieron cargar las revisiones programadas. Verifica que ejecutaste el esquema 029 y reiniciaste el API.');
    setReviewPlans(await response.json() as ReviewPlan[]);
  };
  useEffect(() => { void loadReviewPlans().catch(cause => setPlanError(cause instanceof Error ? cause.message : 'Error al cargar revisiones.')); }, []);

  const sendPlanRequest = async (url: string, method: 'POST' | 'PUT', body?: unknown) => {
    const tokenResponse = await fetch('/api/auth/csrf');
    if (!tokenResponse.ok) throw new Error('No se pudo validar la sesión. Vuelve a iniciar sesión.');
    const { token } = await tokenResponse.json() as { token: string };
    const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!response.ok) {
      const problem = await response.json().catch(() => null) as { message?: string; detail?: string; title?: string } | null;
      const fallback = response.status === 404
        ? 'El API todavía no reconoce este registro. Detén y vuelve a iniciar Segres.Api.'
        : response.status === 403
          ? 'Tu usuario no tiene permiso para programar revisiones de módulos.'
          : response.status >= 500
            ? 'El API no pudo guardar. Verifica que ejecutaste el esquema 029 en UBA_SEGRES_V2 y revisa la consola del API.'
            : `No se pudo guardar el seguimiento (HTTP ${response.status}).`;
      throw new Error(problem?.message || problem?.detail || problem?.title || fallback);
    }
  };
  const savePlan = async (event: FormEvent) => {
    event.preventDefault();
    if (!target) return;
    setPlanBusy(true); setPlanError('');
    try {
      await sendPlanRequest('/api/revisiones-modulos', 'POST', { moduleId: target.moduleId, recommendedDate: target.reviewDate, scheduledDate: planDate, note: planNote });
      await loadReviewPlans(); setTarget(null); setPlanNote('');
    } catch (cause) { setPlanError(cause instanceof Error ? cause.message : 'No se pudo programar la revisión.'); }
    finally { setPlanBusy(false); }
  };
  const completePlan = async (event: FormEvent) => {
    event.preventDefault();
    if (!completionTarget) return;
    setPlanBusy(true); setPlanError('');
    try {
      await sendPlanRequest(`/api/revisiones-modulos/${completionTarget.id}/revisada`, 'PUT', { reviewedDate, note: reviewNote });
      setCompletionTarget(null); setReviewNote('');
      try {
        await loadReviewPlans();
        const response = await fetch('/api/analitica/okr-revision-modulos', { cache: 'no-store' });
        if (!response.ok) throw new Error();
        setData(await response.json() as Data);
      } catch {
        setPlanError('La revisión se guardó, pero no se pudo actualizar la proyección. Recarga KPI6 para ver la nueva fecha.');
      }
    } catch (cause) { setPlanError(cause instanceof Error ? cause.message : 'No se pudo registrar la revisión.'); }
    finally { setPlanBusy(false); }
  };
  const reschedulePlan = async (event: FormEvent) => {
    event.preventDefault();
    if (!rescheduleTarget) return;
    setPlanBusy(true); setPlanError('');
    try {
      await sendPlanRequest(`/api/revisiones-modulos/${rescheduleTarget.id}/reprogramada`, 'PUT', { scheduledDate: rescheduleDate, note: rescheduleNote });
      await loadReviewPlans(); setRescheduleTarget(null); setRescheduleNote('');
    } catch (cause) { setPlanError(cause instanceof Error ? cause.message : 'No se pudo reprogramar la revisión.'); }
    finally { setPlanBusy(false); }
  };
  const cancelPlan = async (plan: ReviewPlan) => {
    if (!window.confirm(`¿Cancelar la revisión programada de ${plan.machine} · ${plan.module}?`)) return;
    setPlanBusy(true); setPlanError('');
    try { await sendPlanRequest(`/api/revisiones-modulos/${plan.id}/cancelada`, 'PUT'); await loadReviewPlans(); }
    catch (cause) { setPlanError(cause instanceof Error ? cause.message : 'No se pudo cancelar la revisión.'); }
    finally { setPlanBusy(false); }
  };
  const openHistory = async (module: ModuleProjection) => {
    setHistoryModule(module); setModuleHistory(null); setHistoryError(''); setHistoryLoading(true); setHistoryPage(1);
    try {
      const response = await fetch(`/api/revisiones-modulos/${module.moduleId}/historial`, { cache: 'no-store' });
      if (!response.ok) {
        const problem = await response.json().catch(() => null) as { title?: string; detail?: string } | null;
        throw new Error(problem?.detail || problem?.title || `No se pudo cargar el historial (HTTP ${response.status}).`);
      }
      setModuleHistory(await response.json() as ModuleHistory);
    } catch (cause) { setHistoryError(cause instanceof Error ? cause.message : 'No se pudo cargar el historial del módulo.'); }
    finally { setHistoryLoading(false); }
  };

  const rows = useMemo(() => (data?.modules ?? []).filter(row => row.state !== 'insufficient'), [data]);
  const sites = useMemo(() => [...new Set(rows.map(row => row.site))].sort((a, b) => a.localeCompare(b, 'es')), [rows]);
  const machines = useMemo(() => [...new Set(rows.filter(row => !site || row.site === site).map(row => row.machine))].sort((a, b) => a.localeCompare(b, 'es')), [rows, site]);
  const filtered = useMemo(() => rows.filter(row =>
    (!site || row.site === site) && (!machine || row.machine === machine) && (state === 'all' || row.state === state) &&
    (!search || `${row.machine} ${row.site} ${row.module}`.toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es')))
  ), [rows, site, machine, state, search]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const filteredPlans = reviewPlans.filter(plan => (!site || plan.site === site) && (!machine || plan.machine === machine)
    && (!search || `${plan.machine} ${plan.site} ${plan.module}`.toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es'))));
  const reviewPageCount = Math.max(1, Math.ceil(filteredPlans.length / pageSize));
  const visiblePlans = filteredPlans.slice((reviewPage - 1) * pageSize, reviewPage * pageSize);
  const historyItems = useMemo(() => {
    if (!moduleHistory) return [];
    const interventions = moduleHistory.interventions.map(item => ({ date: item.date, kind: item.maintenanceType, report: item.report, detail: item.description, key: `i-${item.report}-${item.date}-${item.description}` }));
    const inspections = moduleHistory.inspections.map(item => ({ date: item.reviewedDate ?? item.scheduledDate, kind: `Revisión · ${item.state}`, report: '—', detail: `Recomendada ${formatDate(item.recommendedDate)} · programada ${formatDate(item.scheduledDate)}${item.note ? ` · ${item.note}` : ''}`, key: `r-${item.scheduledDate}-${item.state}` }));
    return [...interventions, ...inspections].sort((a, b) => b.date.localeCompare(a.date) || a.kind.localeCompare(b.kind, 'es'));
  }, [moduleHistory]);
  const historyPageCount = Math.max(1, Math.ceil(historyItems.length / pageSize));
  const visibleHistory = historyItems.slice((historyPage - 1) * pageSize, historyPage * pageSize);
  const dueNow = rows.filter(row => row.state === 'review').length;
  const dueSoon = rows.filter(row => row.state === 'soon').length;
  const projectable = rows.length;
  const chart = useMemo<EChartsOption>(() => {
    const asOf = data?.asOf ?? new Date().toISOString().slice(0, 10);
    const [year, month] = asOf.slice(0, 7).split('-').map(Number);
    const periods = Array.from({ length: 12 }, (_, index) => {
      const date = new Date(Date.UTC(year, month - 1 + index, 1));
      return { key: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`, label: date.toLocaleDateString('es-PE', { month: 'short', timeZone: 'UTC' }) };
    });
    const overdue = filtered.filter(row => row.state === 'review').length;
    const values = periods.map(period => filtered.filter(row => row.reviewDate?.slice(0, 7) === period.key).length);
    const labels = ['Vencidas', ...periods.map(period => period.label)];
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (params: unknown) => {
        const item = Array.isArray(params) ? params[0] as { dataIndex: number; name: string; value: number } : null;
        return item ? `${item.name}: <strong>${number(item.value)} módulos</strong>` : '';
      } },
      grid: { left: 48, right: 16, top: 12, bottom: 30 },
      xAxis: { type: 'category', data: labels, axisLabel: { color: '#718296', fontSize: 10, interval: 0 }, axisLine: { lineStyle: { color: '#e5ebef' } }, axisTick: { show: false } },
      yAxis: { type: 'value', min: 0, minInterval: 1, axisLabel: { color: '#8291a0', fontSize: 10 }, splitLine: { lineStyle: { color: '#edf1f4' } } },
      series: [{ name: 'Módulos por revisar', type: 'bar', data: [overdue, ...values].map((value, index) => ({ value, itemStyle: { color: index === 0 ? '#c74650' : '#238b80', borderRadius: [5, 5, 0, 0] } })), barMaxWidth: 26, showBackground: true, backgroundStyle: { color: '#f1f4f6', borderRadius: [5, 5, 0, 0] }, label: { show: true, position: 'top', color: '#65798c', fontSize: 10 } }],
    };
  }, [data, filtered]);

  const changeSite = (value: string) => { setSite(value); setMachine(''); setPage(1); };
  const exportCsv = () => {
    const quote = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const confidence = (row: ModuleProjection) => `${variationLabel(row.variabilityPercent)}${row.variabilityPercent === null ? '' : ` (${row.variabilityPercent}%)`}`;
    const csvRows: (string | number)[][] = [
      ['MAQUINA', 'SEDE', 'MODULO', 'INTERVALO MEDIANO (DIAS)', 'ULTIMA INCIDENCIA', 'FECHA RECOMENDADA DE REVISION', 'INTERVALOS VALIDOS', 'CONFIANZA', 'ESTADO'],
      ...filtered.map(row => [row.machine, row.site, row.module, row.medianIntervalDays ?? '', formatDate(row.lastIncidentDate), formatDate(row.reviewDate), row.validIntervals, confidence(row), statusLabel[row.state]]),
    ];
    const content = '\uFEFF' + csvRows.map(row => row.map(quote).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `kpi-6-prediccion-modulos${site ? `-${site.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}` : ''}${machine ? `-${machine.toLowerCase()}` : ''}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return <>
    <div className="welcome-row okr-welcome"><div><p className="eyebrow">KPI-VI · MANTENIMIENTO PREDICTIVO</p><h1>Predicción de revisión de módulos</h1><p className="muted">Prioriza qué módulo revisar por máquina antes de que se repita una incidencia.</p></div></div>
    <section className="panel okr-definition"><span className="okr-definition-icon"><CalendarClock size={19}/></span><div><strong>Cómo se estima la fecha de revisión</strong><p>Se usan incidencias Correctivas y Otros vinculadas al catálogo, desde 2025 y sin STAND BY. Se prioriza la fecha real de inicio; si falta, se usa la solicitud y luego el fin. Por máquina y módulo, calculamos la mediana de hasta los últimos 5 intervalos entre fechas distintas; la revisión se recomienda al 80% del intervalo y también se muestra la recurrencia estimada. Es una guía, no una garantía de falla.</p><p>Solo aparecen combinaciones con al menos 3 fechas distintas. Confiabilidad operativa: Alta = 5 o más intervalos y variación ≤20%; Media = 3 o más y ≤35%; Baja = demás historiales incluidos. La variación se calcula como desviación absoluta mediana sobre el intervalo mediano.</p></div><span className="okr-definition-period">Historial desde 2025</span></section>
    {error && <div className="table-message" role="alert"><strong>No se pudo cargar KPI-VI</strong><p>{error}</p></div>}
    <div className="metric-grid okr-metrics okr-spare-metrics okr-module-review-metrics">
      <article className="metric-card okr-spare-overdue"><div className="metric-top"><span className="metric-icon"><AlertTriangle size={18}/></span><span className="metric-value">{loading ? '…' : number(dueNow)}</span></div><p className="metric-label">Revisión recomendada</p><p className="metric-note">La fecha estimada ya llegó o pasó.</p></article>
      <article className="metric-card okr-spare-warning"><div className="metric-top"><span className="metric-icon"><Clock3 size={18}/></span><span className="metric-value">{loading ? '…' : number(dueSoon)}</span></div><p className="metric-label">Revisar en los próximos 30 días</p><p className="metric-note">Según la recurrencia histórica del módulo.</p></article>
      <article className="metric-card"><div className="metric-top"><span className="metric-icon"><Wrench size={18}/></span><span className="metric-value">{loading ? '…' : number(projectable)}</span></div><p className="metric-label">Módulos con proyección</p><p className="metric-note">Tienen al menos 3 fechas de incidencia.</p></article>
    </div>
    <section className="panel analytics-chart-panel okr-chart-panel"><div className="panel-heading"><div><h2>Revisiones recomendadas por mes</h2><p className="muted">La gráfica se actualiza con los filtros de la tabla.</p></div></div>{loading ? <div className="analytics-no-data">Calculando proyecciones…</div> : filtered.length ? <EChart option={chart} height={260} label="Cantidad de módulos por revisar: vencidas y próximos doce meses, según filtros"/> : <div className="analytics-no-data">No hay módulos con historial suficiente para estos filtros.</div>}</section>
    <section className="panel okr-machine-panel okr-module-review-panel"><div className="panel-heading"><div><h2>Detalle de revisión por máquina y módulo</h2><p className="muted">Consulta la última incidencia, el intervalo histórico y cuándo conviene revisar.</p></div></div>
      <div className="okr-module-review-filters"><label className="table-search"><Search size={15}/><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); setReviewPage(1); }} placeholder="Buscar máquina o módulo" aria-label="Buscar máquina o módulo"/></label><label><span>Sede</span><select value={site} onChange={event => { changeSite(event.target.value); setReviewPage(1); }}><option value="">Todas las sedes</option>{sites.map(item => <option key={item}>{item}</option>)}</select></label><label><span>Máquina</span><select value={machine} onChange={event => { setMachine(event.target.value); setPage(1); setReviewPage(1); }}><option value="">Todas las máquinas</option>{machines.map(item => <option key={item}>{item}</option>)}</select></label><label><span>Estado</span><select value={state} onChange={event => { setState(event.target.value as StateFilter); setPage(1); }}><option value="all">Todos los estados</option><option value="review">Revisar ahora</option><option value="soon">Próxima revisión</option><option value="planned">Planificada</option></select></label><button type="button" className="button button-primary" onClick={exportCsv} disabled={loading || filtered.length === 0}><Download size={15}/>Descargar CSV</button></div>
      <div className="table-scroll"><table className="data-table okr-machine-table okr-module-review-table"><thead><tr><th>MÁQUINA / SEDE</th><th>MÓDULO</th><th>INTERVALO MEDIANO</th><th>ÚLTIMA INCIDENCIA</th><th>REVISAR APROX.</th><th>CONFIANZA</th><th>ESTADO</th><th>PLAN</th></tr></thead><tbody>
        {loading ? <tr><td colSpan={8}><div className="skeleton"/></td></tr> : visible.length ? visible.map(row => <tr key={row.moduleId}><td><strong className="table-primary">{row.machine}</strong><small>{row.site}</small></td><td>{row.module}</td><td>{row.medianIntervalDays === null ? '—' : `${row.medianIntervalDays} días`}</td><td>{formatDate(row.lastIncidentDate)}</td><td>{formatDate(row.reviewDate)}</td><td><span className={`module-review-confidence ${variationLevel(row.variabilityPercent)}`} title={row.variabilityPercent === null ? `${row.validIntervals} intervalos disponibles` : `Variación entre intervalos: ${row.variabilityPercent}% · ${row.validIntervals} intervalos`}>{variationLabel(row.variabilityPercent)}{row.variabilityPercent !== null && <small>{row.variabilityPercent}%</small>}</span></td><td><span className={`okr-spare-state module-review-state ${row.state}`}>{statusLabel[row.state]}</span></td><td><div className="module-review-row-actions"><button type="button" className="module-review-action" title="Ver historial del módulo" aria-label={`Ver historial de ${row.machine}, ${row.module}`} onClick={() => void openHistory(row)}><Eye size={15}/></button>{canEdit && row.reviewDate && <button type="button" className="module-review-action" title="Programar revisión" aria-label={`Programar revisión de ${row.machine}, ${row.module}`} onClick={() => { setPlanError(''); setTarget(row); setPlanDate(row.reviewDate ?? ''); setPlanNote(''); }}><CalendarPlus size={15}/></button>}</div></td></tr>) : <tr><td colSpan={8}><div className="empty-table"><strong>No hay módulos con historial suficiente para estos filtros.</strong></div></td></tr>}
      </tbody></table></div>
      <div className="table-footer"><span>Mostrando {filtered.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filtered.length)} de {filtered.length} módulos</span><div className="pagination"><button type="button" aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}>‹</button><span className="page-indicator"><span className="page-current">{page}</span><span className="page-count">de {pageCount}</span></span><button type="button" aria-label="Página siguiente" disabled={page >= pageCount} onClick={() => setPage(value => Math.min(pageCount, value + 1))}>›</button></div></div>
    </section>
    <section className="panel okr-machine-panel okr-module-review-panel okr-review-followup-panel">
      <div className="panel-heading"><div><h2>Seguimiento de revisiones programadas</h2><p className="muted">Compara la fecha recomendada con la fecha en que realmente se inspeccionó el módulo.</p></div></div>
      <div className="module-review-toggle-row"><button type="button" className="button button-quiet module-review-toggle" aria-expanded={showReviewPlans} onClick={() => setShowReviewPlans(value => !value)}>{showReviewPlans ? 'Ocultar seguimiento' : 'Mostrar seguimiento'} {showReviewPlans ? <ChevronUp size={15}/> : <ChevronDown size={15}/>}</button></div>
      {showReviewPlans && <>
      {planError && <div className="table-message" role="alert"><strong>No se pudo actualizar el seguimiento</strong><p>{planError}</p></div>}
      <div className="table-scroll"><table className="data-table okr-machine-table okr-module-review-table"><thead><tr><th>MÁQUINA / SEDE</th><th>MÓDULO</th><th>FECHA RECOMENDADA</th><th>FECHA PROGRAMADA</th><th>FECHA REVISADA</th><th>ESTADO</th>{canEdit && <th>ACCIONES</th>}</tr></thead><tbody>
        {visiblePlans.length ? visiblePlans.map(plan => <tr key={plan.id}><td><strong className="table-primary">{plan.machine}</strong><small>{plan.site}</small></td><td>{plan.module}{plan.note && <small>{plan.note}</small>}</td><td>{formatDate(plan.recommendedDate)}</td><td>{formatDate(plan.scheduledDate)}</td><td>{formatDate(plan.reviewedDate)}</td><td><span className={`module-review-state ${plan.state === 'Revisada' ? 'planned' : 'soon'}`}>{plan.state}</span></td>{canEdit && <td><div className="module-review-row-actions">{plan.state === 'Programada' && <><button type="button" className="module-review-action complete" title="Registrar como revisada" aria-label={`Registrar revisión de ${plan.machine}, ${plan.module}`} onClick={() => { setPlanError(''); setCompletionTarget(plan); setReviewedDate(localToday()); setReviewNote(plan.note ?? ''); }}><Check size={15}/></button><button type="button" className="module-review-action" title="Reprogramar" aria-label={`Reprogramar revisión de ${plan.machine}, ${plan.module}`} onClick={() => { setPlanError(''); setRescheduleTarget(plan); setRescheduleDate(plan.scheduledDate); setRescheduleNote(plan.note ?? ''); }}><Pencil size={15}/></button><button type="button" className="module-review-action cancel" title="Cancelar" aria-label={`Cancelar revisión de ${plan.machine}, ${plan.module}`} disabled={planBusy} onClick={() => void cancelPlan(plan)}><Ban size={15}/></button></>}</div></td>}</tr>) : <tr><td colSpan={canEdit ? 7 : 6} className="empty-table"><strong>{planError ? 'No se pudo mostrar el seguimiento.' : 'Todavía no hay revisiones programadas.'}</strong></td></tr>}
      </tbody></table></div>
      <div className="table-footer"><span>Mostrando {filteredPlans.length ? (reviewPage - 1) * pageSize + 1 : 0}–{Math.min(reviewPage * pageSize, filteredPlans.length)} de {filteredPlans.length} revisiones</span><div className="pagination"><button type="button" aria-label="Página anterior" disabled={reviewPage <= 1} onClick={() => setReviewPage(value => Math.max(1, value - 1))}>‹</button><span className="page-indicator"><span className="page-current">{reviewPage}</span><span className="page-count">de {reviewPageCount}</span></span><button type="button" aria-label="Página siguiente" disabled={reviewPage >= reviewPageCount} onClick={() => setReviewPage(value => Math.min(reviewPageCount, value + 1))}>›</button></div></div>
      </>}
    </section>
    {target && <div className="module-review-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setTarget(null); }}><form className="module-review-modal" onSubmit={savePlan}><div className="module-review-modal-head"><div><span className="eyebrow">PLAN DE INSPECCIÓN</span><h2>{target.machine} · {target.module}</h2></div><button type="button" className="module-review-modal-close" aria-label="Cerrar" onClick={() => setTarget(null)}><X size={18}/></button></div><p>La fecha recomendada se guarda como referencia para comparar el plan con la revisión real.</p><label>Fecha recomendada<DateInput value={target.reviewDate ?? ''} readOnly/></label><label>Fecha programada<DateInput value={planDate} onChange={setPlanDate} required/></label><label>Nota (opcional)<textarea maxLength={500} value={planNote} onChange={event => setPlanNote(event.target.value)} placeholder="Ej. inspección visual, limpieza o ajuste"/></label>{planError && <div className="table-message" role="alert">{planError}</div>}<div className="module-review-modal-actions"><button type="button" className="button button-secondary" onClick={() => setTarget(null)}>Cancelar</button><button className="button button-primary" disabled={planBusy}>{planBusy ? 'Guardando…' : 'Guardar programación'}</button></div></form></div>}
    {completionTarget && <div className="module-review-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setCompletionTarget(null); }}><form className="module-review-modal" onSubmit={completePlan}><div className="module-review-modal-head"><div><span className="eyebrow">CIERRE DE REVISIÓN</span><h2>{completionTarget.machine} · {completionTarget.module}</h2></div><button type="button" className="module-review-modal-close" aria-label="Cerrar" onClick={() => setCompletionTarget(null)}><X size={18}/></button></div><p>Recomendada: <strong>{formatDate(completionTarget.recommendedDate)}</strong> · programada: <strong>{formatDate(completionTarget.scheduledDate)}</strong>.</p><label>Fecha real de revisión<DateInput value={reviewedDate} onChange={setReviewedDate} required/></label><label>Nota (opcional)<textarea maxLength={500} value={reviewNote} onChange={event => setReviewNote(event.target.value)} placeholder="Resultado breve de la inspección"/></label>{planError && <div className="table-message" role="alert">{planError}</div>}<div className="module-review-modal-actions"><button type="button" className="button button-secondary" onClick={() => setCompletionTarget(null)}>Cancelar</button><button className="button button-primary" disabled={planBusy}>{planBusy ? 'Guardando…' : 'Confirmar revisión'}</button></div></form></div>}
    {rescheduleTarget && <div className="module-review-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setRescheduleTarget(null); }}><form className="module-review-modal" onSubmit={reschedulePlan}><div className="module-review-modal-head"><div><span className="eyebrow">CAMBIAR FECHA</span><h2>{rescheduleTarget.machine} · {rescheduleTarget.module}</h2></div><button type="button" className="module-review-modal-close" aria-label="Cerrar" onClick={() => setRescheduleTarget(null)}><X size={18}/></button></div><p>La fecha recomendada original se conservará para medir el cumplimiento.</p><label>Nueva fecha programada<DateInput value={rescheduleDate} onChange={setRescheduleDate} required/></label><label>Nota (opcional)<textarea maxLength={500} value={rescheduleNote} onChange={event => setRescheduleNote(event.target.value)} placeholder="Motivo del cambio"/></label>{planError && <div className="table-message" role="alert">{planError}</div>}<div className="module-review-modal-actions"><button type="button" className="button button-secondary" onClick={() => setRescheduleTarget(null)}>Cancelar</button><button className="button button-primary" disabled={planBusy}>{planBusy ? 'Guardando…' : 'Guardar nueva fecha'}</button></div></form></div>}
    {historyModule && <div className="module-review-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setHistoryModule(null); }}><section className="module-review-modal module-review-history-modal" role="dialog" aria-modal="true" aria-labelledby="module-history-title"><div className="module-review-modal-head"><div><span className="eyebrow">HISTORIAL DEL MÓDULO</span><h2 id="module-history-title">{historyModule.machine} · {historyModule.module}</h2><p className="muted">{historyModule.site}</p></div><button type="button" className="module-review-modal-close" aria-label="Cerrar" onClick={() => setHistoryModule(null)}><X size={18}/></button></div>{historyError && <div className="table-message" role="alert">{historyError}</div>}{historyLoading ? <div className="analytics-no-data">Cargando historial…</div> : <><div className="table-scroll"><table className="data-table module-history-table"><thead><tr><th>FECHA</th><th>TIPO</th><th>REPORTE</th><th>DETALLE</th></tr></thead><tbody>{visibleHistory.length ? visibleHistory.map(item => <tr key={item.key}><td>{formatDate(item.date)}</td><td>{item.kind}</td><td>{item.report}</td><td className="module-history-description">{item.detail}</td></tr>) : <tr><td colSpan={4} className="empty-table">No hay intervenciones ni revisiones registradas para este módulo.</td></tr>}</tbody></table></div><div className="table-footer"><span>Mostrando {historyItems.length ? (historyPage - 1) * pageSize + 1 : 0}–{Math.min(historyPage * pageSize, historyItems.length)} de {historyItems.length} eventos</span><div className="pagination"><button type="button" aria-label="Página anterior" disabled={historyPage <= 1} onClick={() => setHistoryPage(value => Math.max(1, value - 1))}>‹</button><span className="page-indicator"><span className="page-current">{historyPage}</span><span className="page-count">de {historyPageCount}</span></span><button type="button" aria-label="Página siguiente" disabled={historyPage >= historyPageCount} onClick={() => setHistoryPage(value => Math.min(historyPageCount, value + 1))}>›</button></div></div></>}</section></div>}
  </>;
}
