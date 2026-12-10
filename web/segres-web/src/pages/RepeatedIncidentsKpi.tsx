import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CalendarDays, ChevronLeft, ChevronRight, Target, TrendingDown, TrendingUp } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChart from '../components/EChart';

type Month = { month: number; incidentCount: number; repeatedCount: number; repeatRate: number | null };
type Period = { year: number; incidentCount: number; repeatedCount: number; repeatRate: number | null; monthly: Month[] };
type Machine = { machineId: number; machine: string; baselineIncidentCount: number; baselineRepeatedCount: number; baselineRate: number | null; comparisonIncidentCount: number; comparisonRepeatedCount: number; comparisonRate: number | null; reductionPoints: number | null };
type RepeatedFailure = { machineId: number; machine: string; failure: string; baselineOccurrences: number; baselineRepeatedCount: number; comparisonOccurrences: number; comparisonRepeatedCount: number; change: number };
type Data = { baselineYear: number; comparisonYear: number; throughMonth: number; years: number[]; baseline: Period; comparison: Period; reductionPoints: number | null; reductionPercent: number | null; machines: Machine[]; repeatedFailures: RepeatedFailure[] };
const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const shortMonths = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
const fmt = (value: number | null) => value === null ? 'Sin datos' : `${value.toLocaleString('es-PE', { maximumFractionDigits: 2 })}%`;
const number = (value: number) => value.toLocaleString('es-PE');
const points = (value: number | null) => value === null ? 'Sin comparación' : `${Math.abs(value).toLocaleString('es-PE', { maximumFractionDigits: 2 })} puntos porcentuales`;

export default function RepeatedIncidentsKpi() {
  const [baselineYear, setBaselineYear] = useState(2025);
  const [comparisonYear, setComparisonYear] = useState(2026);
  const [throughMonth, setThroughMonth] = useState(10);
  const [failurePage, setFailurePage] = useState(1);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const abort = new AbortController(); setLoading(true); setError('');
    const query = new URLSearchParams({ baselineYear: String(baselineYear), comparisonYear: String(comparisonYear), throughMonth: String(throughMonth) });
    fetch(`/api/analitica/okr-incidencias-repetidas?${query}`, { signal: abort.signal }).then(async response => {
      if (!response.ok) throw new Error('No se pudo cargar el análisis de fallas repetidas.');
      setData(await response.json() as Data);
    }).catch(cause => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'No se pudo cargar el KPI-III.'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [baselineYear, comparisonYear, throughMonth]);
  useEffect(() => { setFailurePage(1); }, [baselineYear, comparisonYear, throughMonth]);

  const years = data?.years ?? [2026, 2025];
  const baseRate = data?.baseline.repeatRate ?? null;
  const currentRate = data?.comparison.repeatRate ?? null;
  const direction = data?.reductionPoints == null ? 'neutral' : data.reductionPoints > 0 ? 'positive' : data.reductionPoints < 0 ? 'negative' : 'neutral';
  const changeMagnitude = data?.reductionPercent == null ? null : Math.abs(data.reductionPercent);
  const repeatedFailures = data?.repeatedFailures ?? [];
  const failurePageSize = 5;
  const failurePageCount = Math.max(1, Math.ceil(repeatedFailures.length / failurePageSize));
  const visibleRepeatedFailures = repeatedFailures.slice((failurePage - 1) * failurePageSize, failurePage * failurePageSize);
  const chartMax = Math.max(10, Math.ceil(Math.max(...[...(data?.baseline.monthly.map(x => x.repeatRate ?? 0) ?? []), ...(data?.comparison.monthly.map(x => x.repeatRate ?? 0) ?? [])]) / 5) * 5 + 5);
  const chart = useMemo<EChartsOption>(() => ({
    color: ['#8095ad', '#18877e'],
    tooltip: { trigger: 'axis', formatter: (params: unknown) => {
      const entries = Array.isArray(params) ? params as { dataIndex: number; seriesName: string; value: number | null }[] : [];
      const index = entries[0]?.dataIndex ?? -1;
      const base = data?.baseline.monthly[index]; const current = data?.comparison.monthly[index];
      if (!base || !current) return '';
      const month = months[base.month - 1];
      return [`<strong>${month}</strong>`, `${baselineYear}: ${fmt(base.repeatRate)} · ${base.repeatedCount} repetidas de ${base.incidentCount}`, `${comparisonYear}: ${fmt(current.repeatRate)} · ${current.repeatedCount} repetidas de ${current.incidentCount}`].join('<br/>');
    } },
    legend: { bottom: 0, textStyle: { color: '#738497', fontSize: 10 } },
    grid: { left: 60, right: 22, top: 22, bottom: 42 },
    xAxis: { type: 'category', data: data?.baseline.monthly.map(row => shortMonths[row.month - 1]) ?? [], axisLabel: { color: '#718296', fontSize: 9 }, axisLine: { lineStyle: { color: '#e5ebef' } } },
    yAxis: { type: 'value', min: 0, max: chartMax, name: 'Incidencias repetidas (%)', axisLabel: { color: '#8291a0', fontSize: 9, formatter: (value: number) => `${value}%` }, splitLine: { lineStyle: { color: '#edf1f4' } } },
    series: [
      { name: String(baselineYear), type: 'line', smooth: false, connectNulls: false, symbolSize: 6, lineStyle: { width: 2 }, data: data?.baseline.monthly.map(row => row.repeatRate) ?? [] },
      { name: String(comparisonYear), type: 'line', smooth: false, connectNulls: false, symbolSize: 6, lineStyle: { width: 2 }, data: data?.comparison.monthly.map(row => row.repeatRate) ?? [] },
    ],
  }), [data, baselineYear, comparisonYear, chartMax]);

  return <>
    <div className="welcome-row okr-welcome"><div><p className="eyebrow">KPI-III · FALLAS REPETIDAS</p><h1>Disminución de incidencias repetidas</h1><p className="muted">Compara la recurrencia de fallas reportadas por máquina en períodos equivalentes.</p></div><div className="okr-filters">
      <label><span>Año base</span><select value={baselineYear} onChange={event => setBaselineYear(Number(event.target.value))} aria-label="Año base">{years.filter(value => value < comparisonYear).map(value => <option key={value}>{value}</option>)}</select></label>
      <label><span>Año comparado</span><select value={comparisonYear} onChange={event => setComparisonYear(Number(event.target.value))} aria-label="Año comparado">{years.filter(value => value > baselineYear).map(value => <option key={value}>{value}</option>)}</select></label>
      <label><span>Hasta</span><select value={throughMonth} onChange={event => setThroughMonth(Number(event.target.value))} aria-label="Mes de corte">{months.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label>
    </div></div>

    <section className="panel okr-definition"><span className="okr-definition-icon"><Target size={18}/></span><div><strong>Cómo se calcula</strong><p>Usamos únicamente la Falla reportada en mantenimientos Correctivos y Otros. Una repetición es la misma falla escrita en la misma máquina; se normalizan mayúsculas y espacios. Cada evento posterior al primero cuenta como repetido. Se excluyen Preventivos, STAND BY y fallas vacías. Comparamos enero–{months[throughMonth - 1].toLowerCase()} en ambos años.</p></div><span className="okr-period-tag"><CalendarDays size={14}/>{baselineYear} vs. {comparisonYear}</span></section>
    {error && <div className="table-message" role="alert"><strong>No se pudo cargar el KPI-III</strong><p>{error}</p></div>}

    <div className="metric-grid okr-metrics">
      <article className="metric-card"><div className="metric-top"><span className="metric-icon"><AlertCircle size={17}/></span><span className="metric-value">{loading ? '…' : fmt(baseRate)}</span></div><p className="metric-label">Tasa base · {baselineYear}</p><p className="metric-note">{number(data?.baseline.repeatedCount ?? 0)} eventos repetidos de {number(data?.baseline.incidentCount ?? 0)} fallas registradas</p></article>
      <article className="metric-card"><div className="metric-top"><span className="metric-icon"><AlertCircle size={17}/></span><span className="metric-value">{loading ? '…' : fmt(currentRate)}</span></div><p className="metric-label">Tasa comparada · {comparisonYear}</p><p className="metric-note">{number(data?.comparison.repeatedCount ?? 0)} eventos repetidos de {number(data?.comparison.incidentCount ?? 0)} fallas registradas</p></article>
      <article className={`metric-card okr-result-card ${direction === 'positive' ? 'okr-result-positive' : direction === 'negative' ? 'okr-result-negative' : ''}`}><div className="metric-top"><span className="metric-icon">{direction === 'positive' ? <TrendingDown size={17}/> : <TrendingUp size={17}/>}</span><span className="metric-value">{loading ? '…' : changeMagnitude === null ? 'Sin base' : `${changeMagnitude.toLocaleString('es-PE', { maximumFractionDigits: 2 })}%`}</span></div><p className="metric-label">{direction === 'positive' ? 'Redujo la recurrencia' : direction === 'negative' ? 'Aumentó la recurrencia' : 'Sin variación comparable'}</p><p className="metric-note">{loading ? 'Calculando variación' : direction === 'neutral' ? 'Se necesitan fallas reportadas en ambos períodos.' : `La tasa ${direction === 'positive' ? 'bajó' : 'subió'} ${points(data?.reductionPoints ?? null)}: ${fmt(baseRate)} → ${fmt(currentRate)}.`}</p></article>
    </div>

    <div className="okr-grid"><section className="panel analytics-chart-panel okr-chart-panel"><div className="panel-heading"><div><h2>Tasa mensual de fallas repetidas</h2><p className="muted">Eventos posteriores al primero · mismos meses de ambos años.</p></div></div>{loading ? <div className="analytics-no-data">Cargando comparación…</div> : data && (data.baseline.incidentCount + data.comparison.incidentCount) > 0 ? <EChart option={chart} height={290} label={`Tasa de fallas repetidas por mes: ${baselineYear} frente a ${comparisonYear}`}/> : <div className="analytics-no-data">No hay fallas reportadas para comparar en estos períodos.</div>}</section>
      <section className="panel okr-quality-panel"><div className="panel-heading"><div><h2>Calidad y criterio</h2><p className="muted">La repetición se determina por máquina y texto de falla.</p></div><AlertCircle size={17} className="okr-quality-icon"/></div><div className="okr-quality-row"><strong>{baselineYear}</strong><span>{number(data?.baseline.incidentCount ?? 0)} fallas analizadas</span></div><div className="okr-quality-row"><strong>{comparisonYear}</strong><span>{number(data?.comparison.incidentCount ?? 0)} fallas analizadas</span></div><div className="okr-target-note"><strong>Lectura del resultado</strong><span>La tasa se calcula como eventos repetidos ÷ fallas reportadas con descripción × 100. El porcentaje de variación compara las tasas, no solo el volumen de reportes.</span></div></section></div>

    <section className="panel okr-machine-panel"><div className="panel-heading"><div><h2>Reincidencias por máquina</h2><p className="muted">Conteo de eventos repetidos y tasa sobre las fallas reportadas.</p></div></div><div className="table-scroll"><table className="data-table okr-machine-table"><thead><tr><th>MÁQUINA</th><th>{baselineYear} · REPETIDAS / FALLAS</th><th>{baselineYear} · TASA</th><th>{comparisonYear} · REPETIDAS / FALLAS</th><th>{comparisonYear} · TASA</th><th>CAMBIO DE TASA</th></tr></thead><tbody>{loading ? <tr><td colSpan={6}><div className="skeleton"/></td></tr> : data?.machines.length ? data.machines.map(machine => <tr key={machine.machineId}><td><strong className="table-primary">{machine.machine}</strong></td><td>{machine.baselineRepeatedCount} / {machine.baselineIncidentCount}</td><td>{fmt(machine.baselineRate)}</td><td>{machine.comparisonRepeatedCount} / {machine.comparisonIncidentCount}</td><td>{fmt(machine.comparisonRate)}</td><td><span className={`okr-delta ${machine.reductionPoints === null ? '' : machine.reductionPoints > 0 ? 'okr-delta-good' : machine.reductionPoints < 0 ? 'okr-delta-bad' : ''}`}>{machine.reductionPoints === null ? 'Sin comparación' : machine.reductionPoints > 0 ? `Redujo ${points(machine.reductionPoints)}` : machine.reductionPoints < 0 ? `Subió ${points(machine.reductionPoints)}` : 'Sin cambio'}</span></td></tr>) : <tr><td colSpan={6}><div className="empty-table"><strong>No hay equipos con fallas reportadas en estos períodos</strong></div></td></tr>}</tbody></table></div><div className="okr-table-footnote"><span>Una misma falla repetida varias veces cuenta como eventos posteriores al primero.</span><span>Solo Correctivos y Otros · sin STAND BY</span></div></section>
    <section className="panel okr-machine-panel okr-repeated-failures-panel"><div className="panel-heading"><div><h2>¿Qué fallas se repiten?</h2><p className="muted">Descripción de la falla reportada y ocurrencias por máquina en cada período.</p></div><span className="okr-failure-count">{repeatedFailures.length} fallas reincidentes</span></div><div className="table-scroll"><table className="data-table okr-machine-table"><thead><tr><th>MÁQUINA</th><th>FALLA REPORTADA</th><th>{baselineYear} · OCURRENCIAS / REPETICIONES</th><th>{comparisonYear} · OCURRENCIAS / REPETICIONES</th><th>CAMBIO</th></tr></thead><tbody>{loading ? <tr><td colSpan={5}><div className="skeleton"/></td></tr> : visibleRepeatedFailures.length ? visibleRepeatedFailures.map(failure => <tr key={`${failure.machineId}-${failure.failure}`}><td><strong className="table-primary">{failure.machine}</strong></td><td className="okr-failure-description" title={failure.failure}>{failure.failure}</td><td>{failure.baselineOccurrences} ocurrencias · {failure.baselineRepeatedCount} repetidas</td><td>{failure.comparisonOccurrences} ocurrencias · {failure.comparisonRepeatedCount} repetidas</td><td><span className={`okr-delta ${failure.change < 0 ? 'okr-delta-good' : failure.change > 0 ? 'okr-delta-bad' : ''}`}>{failure.change < 0 ? `Bajó ${Math.abs(failure.change)}` : failure.change > 0 ? `Subió ${failure.change}` : 'Sin cambio'}</span></td></tr>) : <tr><td colSpan={5}><div className="empty-table"><strong>No se detectaron fallas repetidas en estos períodos</strong></div></td></tr>}</tbody></table></div>{repeatedFailures.length > failurePageSize && <div className="okr-failure-pager"><span>Mostrando {(failurePage - 1) * failurePageSize + 1}–{Math.min(failurePage * failurePageSize, repeatedFailures.length)} de {repeatedFailures.length} fallas</span><div><button type="button" aria-label="Página anterior" disabled={failurePage <= 1} onClick={() => setFailurePage(value => Math.max(1, value - 1))}><ChevronLeft size={15}/></button><strong>{failurePage}</strong><span>de {failurePageCount}</span><button type="button" aria-label="Página siguiente" disabled={failurePage >= failurePageCount} onClick={() => setFailurePage(value => Math.min(failurePageCount, value + 1))}><ChevronRight size={15}/></button></div></div>}</section>
  </>;
}
