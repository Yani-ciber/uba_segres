import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Activity, BarChart3, CalendarDays, ChartNoAxesCombined, Clock3, TrendingUp, Wrench } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChart from '../components/EChart';
import './AnalyticsPage.css';

type Analytics = {
  year: number; years: number[];
  kpis: { maintenances: number; corrective: number; preventive: number; other: number; invoiceSubtotal: number; complianceOk: number; complianceFailed: number };
  monthly: { month: number; corrective: number; preventive: number; other: number; invoiceTotal: number; rate75: number; rate100: number; hours75: number; hours100: number }[];
  machines: { machine: string; maintenances: number; invoiceTotal: number; rate75: number; rate100: number; partCost: number }[];
  byHour: { hour: number; count: number }[];
  compliance: { machine: string; ok: number; failed: number }[];
  byShift: { machine: string; shift: string; count: number }[];
  modules: { machine: string; module: string; count: number }[];
  solutionTimes: { machine: string; averageMinutes: number; serviceCount: number }[];
};
const monthLabels = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
const chartColors = ['#238b80','#e39b54','#7289a7','#ba7690','#7c9b72','#9b8ac0'];
const number = (value: number) => value.toLocaleString('es-PE');
const usd = (value: number) => `USD ${value.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

function ChartPanel({ title, subtitle, icon: Icon, children, className = '' }: { title: string; subtitle: string; icon: typeof Activity; children: ReactNode; className?: string }) {
  return <section className={`panel analytics-chart-panel ${className}`}><div className="panel-heading"><div className="analytics-chart-heading"><span className="analytics-chart-icon"><Icon size={16}/></span><div><h2>{title}</h2><p className="muted">{subtitle}</p></div></div></div>{children}</section>;
}

export default function AnalyticsPage() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [moduleTopLimit, setModuleTopLimit] = useState(5);
  const [moduleMachine, setModuleMachine] = useState('');
  const [data, setData] = useState<Analytics | null>(null); const [error, setError] = useState(''); const [loading, setLoading] = useState(true);
  useEffect(() => {
    const abort = new AbortController(); setLoading(true); setError('');
    fetch(`/api/analitica/mantenimiento?year=${year}`, { signal: abort.signal }).then(async response => {
      if (!response.ok) throw new Error('No se pudieron cargar las gráficas de mantenimiento.');
      const result = await response.json() as Analytics;
      setData(result);
      if (result.year !== year) setYear(result.year);
    }).catch(cause => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error de conexión.'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [year]);
  useEffect(() => setModuleMachine(''), [year]);

  const maintenanceTrend = useMemo<EChartsOption>(() => ({
    color: chartColors, tooltip: { trigger: 'axis' }, legend: { bottom: 0, textStyle: { color: '#738497', fontSize: 10 } },
    grid: { left: 34, right: 16, top: 18, bottom: 54 }, xAxis: { type: 'category', data: monthLabels, axisLine: { lineStyle: { color: '#e5ebef' } }, axisLabel: { color: '#7c8c9b', fontSize: 10 } },
    yAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: '#edf1f4' } }, axisLabel: { color: '#8a98a5', fontSize: 9 } },
    series: [
      { name: 'Correctivo', type: 'bar', stack: 'total', data: data?.monthly.map(x => x.corrective) ?? [], itemStyle: { borderRadius: [3,3,0,0] } },
      { name: 'Preventivo', type: 'bar', stack: 'total', data: data?.monthly.map(x => x.preventive) ?? [] },
      { name: 'Otros', type: 'bar', stack: 'total', data: data?.monthly.map(x => x.other) ?? [] },
    ],
  }), [data]);
  const machineChart = useMemo<EChartsOption>(() => ({
    color: [chartColors[0]], tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } }, grid: { left: 70, right: 20, top: 10, bottom: 24 },
    xAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: '#edf1f4' } }, axisLabel: { color: '#8a98a5', fontSize: 9 } },
    yAxis: { type: 'category', data: [...(data?.machines ?? [])].reverse().map(x => x.machine), axisLabel: { color: '#63778b', fontSize: 10 } },
    series: [{ name: 'Intervenciones', type: 'bar', data: [...(data?.machines ?? [])].reverse().map(x => x.maintenances), barMaxWidth: 18, itemStyle: { borderRadius: [0,5,5,0] } }],
  }), [data]);
  const machineCostChart = useMemo<EChartsOption>(() => {
    const machines = [...(data?.machines ?? [])].filter(x => x.machine.trim().toUpperCase() !== 'STAND BY').sort((a,b) => a.machine.localeCompare(b.machine));
    return { color: [chartColors[0], chartColors[1]], tooltip: { trigger: 'axis', valueFormatter: value => usd(Number(value)) },
      legend: { bottom: 0, textStyle: { color: '#738497', fontSize: 10 } }, grid: { left: 58, right: 14, top: 12, bottom: 44 },
      xAxis: { type: 'category', data: machines.map(x => x.machine), axisLabel: { color: '#63778b', fontSize: 9 } },
      yAxis: { type: 'value', axisLabel: { color: '#8a98a5', fontSize: 9 }, splitLine: { lineStyle: { color: '#edf1f4' } } },
      series: [{ name: 'Tramo 75', type: 'bar', data: machines.map(x => x.rate75), barMaxWidth: 18 }, { name: 'Tramo 100', type: 'bar', data: machines.map(x => x.rate100), barMaxWidth: 18 }] };
  }, [data]);
  const solutionTimeChart = useMemo<EChartsOption>(() => {
    const machines = data?.solutionTimes ?? [];
    const formatDuration = (minutes: number) => {
      const hours = Math.floor(minutes / 60);
      const remainingMinutes = Math.round(minutes % 60);
      return hours ? `${hours} h ${remainingMinutes} min` : `${remainingMinutes} min`;
    };
    return {
      color: [chartColors[0]],
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (params: unknown) => {
        const point = Array.isArray(params) ? params[0] as { dataIndex?: number } : {};
        const item = machines[point.dataIndex ?? -1];
        return item ? `${item.machine}<br/>Promedio: ${formatDuration(item.averageMinutes)}<br/>Atenciones: ${item.serviceCount}` : '';
      } },
      grid: { left: 52, right: 24, top: 10, bottom: 22, containLabel: true },
      xAxis: { type: 'value', name: 'Minutos', min: 0, axisLabel: { color: '#8a98a5', fontSize: 9, formatter: (value: number) => `${Number(value).toLocaleString('es-PE', { maximumFractionDigits: 1 })} min` }, splitLine: { lineStyle: { color: '#edf1f4' } } },
      yAxis: { type: 'category', data: machines.map(x => x.machine), axisLabel: { color: '#63778b', fontSize: 9 }, axisLine: { show: false }, axisTick: { show: false } },
      series: [{ name: 'Tiempo promedio', type: 'bar', data: machines.map(x => Number(x.averageMinutes.toFixed(1))), barMaxWidth: 16, showBackground: true, backgroundStyle: { color: '#f1f4f6', borderRadius: 7 }, itemStyle: { borderRadius: [0, 5, 5, 0] }, label: { show: true, position: 'right', color: '#63778b', fontSize: 9, formatter: '{c} min' } }]
    };
  }, [data?.solutionTimes]);  const typeMixChart = useMemo<EChartsOption>(() => ({ color: chartColors.slice(0,3), tooltip: { trigger: 'item' }, legend: { bottom: 0, textStyle: { color: '#738497', fontSize: 10 } },
    series: [{ name: 'Intervenciones', type: 'pie', radius: ['48%','76%'], center: ['50%','45%'], itemStyle: { borderColor: '#fff', borderWidth: 3 }, label: { formatter: '{b}: {d}%' },
      data: [{ name: 'Correctivo', value: data?.kpis.corrective ?? 0 }, { name: 'Preventivo', value: data?.kpis.preventive ?? 0 }, { name: 'Otros', value: data?.kpis.other ?? 0 }] }] }), [data]);
  const moduleMachines = [...new Set(data?.modules.map(item => item.machine) ?? [])].sort((a, b) => a.localeCompare(b, 'es'));
  const filteredModules = (data?.modules ?? [])
    .filter(item => !moduleMachine || item.machine === moduleMachine)
    .sort((a, b) => b.count - a.count || a.machine.localeCompare(b.machine, 'es') || a.module.localeCompare(b.module, 'es'))
    .slice(0, moduleTopLimit);
  const mostReportedModule = filteredModules[0] ?? null;
  const moduleChart = useMemo<EChartsOption>(() => { const modules = [...filteredModules].reverse(); return {
    color: [chartColors[4]], tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (params: unknown) => {
      const point = Array.isArray(params) ? params[0] as { dataIndex?: number; value?: number } : {};
      const item = modules[point.dataIndex ?? -1];
      return item ? `${item.machine} · ${item.module}<br/>Registros: ${number(item.count)}` : '';
    } }, grid: { left: 245, right: 24, top: 12, bottom: 28 },
    xAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: '#edf1f4' } }, axisLabel: { color: '#8a98a5', fontSize: 10 } },
    yAxis: { type: 'category', data: modules.map(x => `${x.machine} · ${x.module}`), axisLabel: { color: '#63778b', fontSize: 10, width: 225, overflow: 'break', lineHeight: 14 } },
    series: [{ name: 'Registros de módulo', type: 'bar', data: modules.map(item => ({ value: item.count, itemStyle: { color: item === mostReportedModule ? '#d94b55' : chartColors[4], borderRadius: [0,5,5,0] } })), barMaxWidth: 20 }] };
  }, [filteredModules, mostReportedModule]);
  const tierHoursChart = useMemo<EChartsOption>(() => ({ color: [chartColors[0], chartColors[1]], tooltip: { trigger: 'axis', valueFormatter: value => Number(value).toLocaleString('es-PE', { maximumFractionDigits: 2 }) }, legend: { bottom: 0, textStyle: { color: '#738497', fontSize: 10 } },
    grid: { left: 38, right: 14, top: 14, bottom: 48 }, xAxis: { type: 'category', data: monthLabels, axisLabel: { color: '#7c8c9b', fontSize: 9 } },
    yAxis: { type: 'value', name: 'Horas', axisLabel: { color: '#8a98a5', fontSize: 9 }, splitLine: { lineStyle: { color: '#edf1f4' } } },
    series: [{ name: 'Horas tramo 75', type: 'bar', data: data?.monthly.map(x => x.hours75) ?? [], barMaxWidth: 14 }, { name: 'Horas tramo 100', type: 'bar', data: data?.monthly.map(x => x.hours100) ?? [], barMaxWidth: 14 }] }), [data]);
  const arrivalChart = useMemo<EChartsOption>(() => ({
    color: [chartColors[1]], tooltip: { trigger: 'axis' }, grid: { left: 42, right: 16, top: 16, bottom: 28 },
    xAxis: { type: 'category', data: data?.byHour.map(x => `${String(x.hour).padStart(2, '0')}:00`) ?? [], axisLabel: { color: '#8a98a5', fontSize: 8, interval: 2 }, axisLine: { lineStyle: { color: '#e5ebef' } } },
    yAxis: { type: 'value', name: 'Llegadas', minInterval: 1, splitLine: { lineStyle: { color: '#edf1f4' } }, axisLabel: { color: '#8a98a5', fontSize: 9 } },
    series: [{ name: 'Llegadas', type: 'line', smooth: true, symbolSize: 5, areaStyle: { opacity: .09 }, data: data?.byHour.map(x => x.count) ?? [] }],
  }), [data]);
  const billingChart = useMemo<EChartsOption>(() => ({
    color: [chartColors[0], chartColors[1], chartColors[2]], tooltip: { trigger: 'axis', valueFormatter: value => usd(Number(value)) },
    legend: { bottom: 0, textStyle: { color: '#738497', fontSize: 10 } }, grid: { left: 56, right: 16, top: 18, bottom: 48 },
    xAxis: { type: 'category', data: monthLabels, axisLabel: { color: '#7c8c9b', fontSize: 10 }, axisLine: { lineStyle: { color: '#e5ebef' } } },
    yAxis: { type: 'value', axisLabel: { color: '#8a98a5', fontSize: 9, formatter: value => `$${Number(value).toLocaleString('en-US')}` }, splitLine: { lineStyle: { color: '#edf1f4' } } },
    series: [
      { name: 'Total a pagar (IGV incluido)', type: 'line', smooth: true, symbolSize: 5, data: data?.monthly.map(x => x.invoiceTotal * 1.18) ?? [] },
      { name: 'Tramo 75', type: 'bar', data: data?.monthly.map(x => x.rate75) ?? [], barMaxWidth: 13 },
      { name: 'Tramo 100', type: 'bar', data: data?.monthly.map(x => x.rate100) ?? [], barMaxWidth: 13 },
    ],
  }), [data]);
  const kpis = data?.kpis;
  return <>
    <div className="welcome-row"><div><p className="eyebrow">ANÁLISIS OPERATIVO Y FINANCIERO</p><h1>Gráficas e indicadores</h1><p className="muted">Tendencias del historial y facturación histórica.</p></div><label className="analytics-year"><CalendarDays size={15}/><span>Año</span><select aria-label="Año de análisis" value={year} onChange={event => setYear(Number(event.target.value))}>{(data?.years.length ? data.years : [year]).map(item => <option key={item} value={item}>{item}</option>)}</select></label></div>
    {error && <div className="table-message"><strong>No se pudieron cargar los indicadores</strong><p>{error}</p></div>}
    <div className="metric-grid analytics-kpis">{[
      ['Intervenciones', kpis ? number(kpis.maintenances) : '—', 'Historial del año', Activity],
      ['Correctivos', kpis ? number(kpis.corrective) : '—', 'Correctivos y otros tipos', Wrench],
      ['Preventivos', kpis ? number(kpis.preventive) : '—', 'Mantenimiento preventivo', TrendingUp],
      ['Facturación', kpis ? usd(kpis.invoiceSubtotal) : '—', 'Subtotal histórico · USD', ChartNoAxesCombined],
    ].map(([label, value, note, Icon]) => { const MetricIcon = Icon as typeof Activity; return <article className="metric-card" key={label as string}><div className="metric-top"><span className="metric-icon"><MetricIcon size={17}/></span><span className="metric-value">{loading ? '…' : value as string}</span></div><p className="metric-label">{label as string}</p><p className="metric-note">{note as string}</p></article>; })}</div>
    <div className="analytics-chart-grid">
      <ChartPanel title="Preventivos y correctivos" subtitle={`Volumen mensual · ${year}`} icon={BarChart3}><EChart option={maintenanceTrend} label="Intervenciones mensuales por tipo"/></ChartPanel>
      <ChartPanel title="Distribución por tipo" subtitle="Participación de correctivos, preventivos y otros" icon={Activity}><EChart option={typeMixChart} label="Distribución porcentual de mantenimientos por tipo"/></ChartPanel>
      <ChartPanel title="Intervenciones por máquina" subtitle="Equipos con más atenciones del año" icon={Activity}><EChart option={machineChart} label="Atenciones agrupadas por máquina"/></ChartPanel>
      <ChartPanel title="Costos por máquina" subtitle="Importes por tramo sin IGV · USD" icon={ChartNoAxesCombined}><EChart option={machineCostChart} label="Costos por máquina en tramos 75 y 100, sin IGV"/></ChartPanel>

      <ChartPanel title="Llegadas por hora" subtitle="Hora de llegada registrada en facturación" icon={Clock3}><EChart option={arrivalChart} label="Llegadas de técnicos por hora según facturación"/></ChartPanel>
      <ChartPanel title="Tiempo promedio de solución" subtitle={`Promedio de correctivos y otros · ${year} · min por atención · STAND BY excluido`} icon={Clock3}>{data?.solutionTimes?.length ? <EChart option={solutionTimeChart} label={`Tiempo promedio de solución por máquina en ${year}, en minutos`}/> : <div className="analytics-no-data">No hay horas de solución registradas para este año.</div>}</ChartPanel>
      <ChartPanel title="Horas por tipo de tarifa" subtitle="Tiempo mensual facturado en cada tramo" icon={Clock3}><EChart option={tierHoursChart} label="Horas mensuales facturadas en tramos 75 y 100"/></ChartPanel>
      <ChartPanel title="Facturación por mes" subtitle="Total a pagar con IGV y desglose por tramos · USD" icon={ChartNoAxesCombined}><EChart option={billingChart} label="Facturación mensual total con IGV y desglose por tramo"/></ChartPanel>
      <ChartPanel title="Módulos con más registros por máquina" subtitle={`Correctivos y Otros · enero–diciembre de ${year} · STAND BY excluido`} icon={Wrench} className="analytics-module-chart">
        {!loading && mostReportedModule && <div className="analytics-module-alert"><span className="analytics-module-pulse" aria-hidden="true"/><span><strong>Mayor incidencia registrada</strong><small>{mostReportedModule.machine} · {mostReportedModule.module} · {number(mostReportedModule.count)} registros</small></span></div>}
        <div className="analytics-module-filters"><label><span>Mostrar</span><select value={moduleTopLimit} onChange={event => setModuleTopLimit(Number(event.target.value))}><option value={5}>Top 5</option><option value={7}>Top 7</option><option value={10}>Top 10</option><option value={15}>Top 15</option></select></label><label><span>Máquina</span><select value={moduleMachine} onChange={event => setModuleMachine(event.target.value)}><option value="">Todas las máquinas</option>{moduleMachines.map(item => <option key={item} value={item}>{item}</option>)}</select></label></div>
        {loading ? <div className="analytics-no-data">Cargando módulos…</div> : filteredModules.length ? <EChart option={moduleChart} height={Math.max(270, filteredModules.length * 36 + 65)} label={`Hasta top ${moduleTopLimit} módulos por máquina en ${year}, ${moduleMachine || 'todas las máquinas'}`}/> : <div className="analytics-no-data">No hay módulos vinculados a esta máquina en Correctivos u Otros.</div>}
      </ChartPanel>
    </div>
  </>;
}
