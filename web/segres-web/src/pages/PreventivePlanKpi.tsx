import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, ClipboardCheck, Eye, Target, X } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChart from '../components/EChart';

type Month = { month: number; plannedCount: number; attendedCount: number; pendingCount: number; compliancePercent: number | null };
type Machine = { machine: string; plannedCount: number; attendedCount: number; pendingCount: number; pendingDates: string[]; compliancePercent: number | null };
type Data = { year: number; throughMonth: number; targetPercent: number; plannedCount: number; attendedCount: number; pendingCount: number; compliancePercent: number | null; years: number[]; monthly: Month[]; machines: Machine[] };
const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const monthShort = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
const percent = (value: number | null) => value === null ? 'Sin datos' : `${value.toLocaleString('es-PE', { maximumFractionDigits: 2 })}%`;
const count = (value: number) => value.toLocaleString('es-PE');
const complianceTone = (value: number | null, target: number) => value === null ? 'neutral' : value >= target ? 'good' : target - value > 10 ? 'low' : 'near';

export default function PreventivePlanKpi() {
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [throughMonth, setThroughMonth] = useState(12);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pendingMachine, setPendingMachine] = useState<Machine | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    setLoading(true); setError('');
    const query = new URLSearchParams({ year: String(year), throughMonth: String(throughMonth) });
    fetch(`/api/analitica/okr-plan-preventivo?${query}`, { signal: abort.signal }).then(async response => {
      if (!response.ok) throw new Error('No se pudo cargar el cumplimiento del plan preventivo.');
      setData(await response.json() as Data);
    }).catch(cause => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'No se pudo cargar el KPI-II.'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [year, throughMonth]);

  const years = data?.years ?? [currentYear];
  const target = data?.targetPercent ?? 95;
  const compliance = data?.compliancePercent ?? null;
  const achieved = compliance !== null && compliance >= target;
  const gap = compliance === null ? null : Math.max(0, target - compliance);
  const resultClass = achieved ? 'okr-result-positive' : compliance === null ? '' : 'okr-result-negative';
  const machineTotals = useMemo(() => (data?.machines ?? []).reduce((total, machine) => ({
    attended: total.attended + machine.attendedCount,
    pending: total.pending + machine.pendingCount,
    planned: total.planned + machine.plannedCount,
  }), { attended: 0, pending: 0, planned: 0 }), [data?.machines]);
  const option = useMemo<EChartsOption>(() => ({
    color: ['#18877e', '#d49a32'],
    tooltip: { trigger: 'axis', formatter: (params: unknown) => {
      const points = Array.isArray(params) ? params as { dataIndex: number; seriesName: string; value: number | null }[] : [];
      const row = data?.monthly[points[0]?.dataIndex ?? -1];
      if (!row) return '';
      return [`<strong>${months[row.month - 1]}</strong>`, `Atendidas: ${row.attendedCount} de ${row.plannedCount}`, `Cumplimiento: ${percent(row.compliancePercent)}`, `Meta: ${target}%`].join('<br/>');
    } },
    legend: { bottom: 0, textStyle: { color: '#738497', fontSize: 10 } },
    grid: { left: 54, right: 22, top: 22, bottom: 42 },
    xAxis: { type: 'category', data: data?.monthly.map(row => monthShort[row.month - 1]) ?? [], axisLabel: { color: '#718296', fontSize: 9 }, axisLine: { lineStyle: { color: '#e5ebef' } } },
    yAxis: { type: 'value', min: 0, max: 100, name: 'Cumplimiento', axisLabel: { color: '#8291a0', fontSize: 9, formatter: (value: number) => `${value}%` }, splitLine: { lineStyle: { color: '#edf1f4' } } },
    series: [
      { name: 'Cumplimiento mensual', type: 'line', smooth: false, connectNulls: false, symbolSize: 7, lineStyle: { width: 2 }, data: data?.monthly.map(row => row.compliancePercent) ?? [] },
      { name: `Meta ${target}%`, type: 'line', symbol: 'none', lineStyle: { width: 1, type: 'dashed', color: '#d49a32' }, data: data?.monthly.map(() => target) ?? [] },
    ],
  }), [data, target]);

  return <>
    <div className="welcome-row okr-welcome"><div><p className="eyebrow">KPI-II · CUMPLIMIENTO PREVENTIVO</p><h1>Cumplimiento del plan preventivo</h1><p className="muted">Compara el calendario del proveedor con los mantenimientos preventivos completados en el historial.</p></div><div className="okr-filters">
      <label><span>Año</span><select value={year} onChange={event => setYear(Number(event.target.value))} aria-label="Año del KPI">{years.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      <label><span>Hasta</span><select value={throughMonth} onChange={event => setThroughMonth(Number(event.target.value))} aria-label="Mes de corte">{months.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label>
    </div></div>

    <section className="panel okr-definition"><span className="okr-definition-icon"><Target size={18}/></span><div><strong>Cómo se calcula</strong><p>Contamos todas las fechas programadas del {year} desde enero hasta el cierre de {months[throughMonth - 1].toLowerCase()}. Una fecha se considera atendida cuando el plan proveedor está marcado como Atendido o existe un mantenimiento PREVENTIVO completado para la misma máquina y fecha. No se necesita vincular el reporte manualmente. Los planes cancelados se excluyen; las fechas futuras permanecen pendientes hasta su atención. Dividimos las fechas atendidas entre todas las programadas y multiplicamos por 100; la meta es al menos el {target}%.</p></div><span className="okr-period-tag"><CalendarDays size={14}/>{year} · corte a {months[throughMonth - 1]}</span></section>
    {error && <div className="table-message" role="alert"><strong>No se pudo cargar el KPI-II</strong><p>{error}</p></div>}

    <div className="metric-grid okr-metrics okr-preventive-metrics">
      <article className="metric-card"><div className="metric-top"><span className="metric-icon"><CalendarDays size={17}/></span><span className="metric-value">{loading ? '…' : count(data?.plannedCount ?? 0)}</span></div><p className="metric-label">Fechas programadas</p><p className="metric-note">No incluye planes cancelados</p></article>
      <article className="metric-card"><div className="metric-top"><span className="metric-icon"><ClipboardCheck size={17}/></span><span className="metric-value">{loading ? '…' : count(data?.attendedCount ?? 0)}</span></div><p className="metric-label">Atendidas</p><p className="metric-note">Detectadas en el historial por máquina y fecha</p></article>
      <article className={`metric-card okr-result-card ${resultClass}`}><div className="metric-top"><span className="metric-icon">{achieved ? <CheckCircle2 size={17}/> : <Target size={17}/>}</span><span className="metric-value">{loading ? '…' : percent(compliance)}</span></div><p className="metric-label">{loading || compliance === null ? `Meta · ${target}%` : achieved ? 'Meta alcanzada' : 'Meta no alcanzada'}</p><p className="metric-note">{loading ? 'Calculando resultado' : achieved ? `Objetivo de ${target}% cumplido para el período seleccionado.` : compliance === null ? 'No hay fechas programadas en este período.' : `Faltan ${gap?.toLocaleString('es-PE', { maximumFractionDigits: 2 })} puntos porcentuales para llegar a la meta de ${target}%.`}</p></article>
    </div>

    <div className="okr-grid"><section className="panel analytics-chart-panel okr-chart-panel"><div className="panel-heading"><div><h2>Cumplimiento mes a mes</h2><p className="muted">Porcentaje atendido frente a la meta del {target}%.</p></div></div>{loading ? <div className="analytics-no-data">Cargando KPI-II…</div> : data?.monthly.some(row => row.plannedCount > 0) ? <EChart option={option} height={290} label={`Cumplimiento preventivo de ${year}, meta ${target}%`}/> : <div className="analytics-no-data">No hay fechas preventivas programadas hasta {months[throughMonth - 1].toLowerCase()} de {year}.</div>}</section>
      <section className="panel okr-quality-panel"><div className="panel-heading"><div><h2>Resultado al corte</h2><p className="muted">Enero a {months[throughMonth - 1].toLowerCase()} de {year}.</p></div></div><div className="okr-quality-row"><strong>Atendidas</strong><span>{count(data?.attendedCount ?? 0)} de {count(data?.plannedCount ?? 0)}</span></div><div className="okr-quality-row"><strong>Pendientes</strong><span>{count(data?.pendingCount ?? 0)} fechas</span></div><div className="okr-target-note"><strong>Meta del KPI-II: {target}%</strong><span>Una fecha queda atendida al marcarla así en el plan proveedor o al encontrar un mantenimiento PREVENTIVO completado para esa máquina y fecha. No requiere vincular reportes.</span></div></section></div>

    <section className="panel okr-machine-panel"><div className="panel-heading"><div><h2>Detalle por máquina</h2><p className="muted">Cumplimiento preventivo acumulado hasta el mes de corte. Usa el ojo para consultar las fechas pendientes.</p></div></div><div className="table-scroll"><table className="data-table okr-machine-table okr-preventive-table"><thead><tr><th>MÁQUINA</th><th>ATENDIDAS</th><th>PENDIENTES</th><th>PROGRAMADAS</th><th>CUMPLIMIENTO</th><th>FECHAS PENDIENTES</th></tr></thead><tbody>{loading ? <tr><td colSpan={6}><div className="skeleton"/></td></tr> : data?.machines.length ? data.machines.map(machine => <tr key={machine.machine}><td><strong className="table-primary">{machine.machine}</strong></td><td>{count(machine.attendedCount)}</td><td>{count(machine.pendingCount)}</td><td>{count(machine.plannedCount)}</td><td><span className={`okr-compliance-badge ${complianceTone(machine.compliancePercent, target)}`}>{percent(machine.compliancePercent)}</span></td><td><button type="button" className="icon-button okr-pending-eye" aria-label={`Ver fechas pendientes de ${machine.machine}`} title={machine.pendingCount ? 'Ver fechas pendientes' : 'No hay fechas pendientes'} disabled={!machine.pendingCount} onClick={() => setPendingMachine(machine)}><Eye size={16}/></button></td></tr>) : <tr><td colSpan={6}><div className="empty-table"><strong>No hay fechas preventivas registradas para este período</strong></div></td></tr>}</tbody>{!loading && data?.machines.length ? <tfoot><tr><th>Total</th><td>{count(machineTotals.attended)}</td><td>{count(machineTotals.pending)}</td><td>{count(machineTotals.planned)}</td><td><span className={`okr-compliance-badge ${complianceTone(data.compliancePercent, target)}`}>{percent(data.compliancePercent)}</span></td><td>—</td></tr></tfoot> : null}</table></div></section>

    {pendingMachine && <div className="okr-pending-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setPendingMachine(null); }}><section className="okr-pending-dialog" role="dialog" aria-modal="true" aria-labelledby="okr-pending-title"><header><div><p className="eyebrow">KPI-II · PLAN PREVENTIVO</p><h2 id="okr-pending-title">Fechas pendientes · {pendingMachine.machine}</h2></div><button type="button" className="icon-button" aria-label="Cerrar" onClick={() => setPendingMachine(null)}><X size={17}/></button></header><p className="muted">Fechas programadas sin un mantenimiento preventivo completado hasta el {months[throughMonth - 1].toLowerCase()} de {year}.</p><ul className="okr-pending-date-list">{pendingMachine.pendingDates.map(date => <li key={date}>{new Date(`${date}T12:00:00`).toLocaleDateString('es-PE', { day: '2-digit', month: 'long', year: 'numeric' })}</li>)}</ul></section></div>}
  </>;
}
