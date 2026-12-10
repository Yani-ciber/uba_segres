import { Fragment, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CalendarDays, ChevronLeft, ChevronRight, Download, Minus, Plus, Clock3, Target, TrendingDown, TrendingUp, Wrench } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChart from '../components/EChart';
import PreventivePlanKpi from './PreventivePlanKpi';
import SparePartLifeKpi from './SparePartLifeKpi';
import ModuleRecurrenceKpi from './ModuleRecurrenceKpi';
import ModuleInspectionKpi from './ModuleInspectionKpi';
import './OkrPage.css';

type Period = { year: number; averageMinutes: number | null; validCount: number; missingTimeCount: number };
type OkrData = {
  baselineYear: number; comparisonYear: number; throughMonth: number; maintenanceType: string; years: number[];
  baseline: Period; comparison: Period; reductionMinutes: number | null; reductionPercent: number | null;
  monthly: { month: number; baselineAverageMinutes: number | null; baselineCount: number; comparisonAverageMinutes: number | null; comparisonCount: number; baselineTotalMinutes: number; comparisonTotalMinutes: number }[];
  machineMonthly: { machineId: number; machine: string; site: string; month: number; baselineWorkingDays: number; baselineScheduledHours: number; baselineDowntimeHours: number; baselineAvailableHours: number; baselineCleaningHours: number; productionPerHour: number | null; baselineEstimatedUnits: number | null; baselineLostUnits: number | null; comparisonWorkingDays: number; comparisonScheduledHours: number; comparisonDowntimeHours: number; comparisonAvailableHours: number; comparisonCleaningHours: number; comparisonEstimatedUnits: number | null; comparisonLostUnits: number | null }[];
  siteMonthly: { site: string; month: number; baselineWorkingDays: number; comparisonWorkingDays: number; baselineScheduledHours: number; baselineDowntimeHours: number; baselineAvailableHours: number; baselineCleaningHours: number; comparisonScheduledHours: number; comparisonDowntimeHours: number; comparisonAvailableHours: number; comparisonCleaningHours: number }[];
};

const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const monthShort = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
const number = (value: number) => value.toLocaleString('es-PE', { maximumFractionDigits: 2 });
const hours = (value: number) => `${value.toLocaleString('es-PE', { maximumFractionDigits: 1 })} h`;
const duration = (value: number | null) => {
  if (value === null) return 'Sin datos';
  const rounded = Math.round(value);
  const hours = Math.floor(rounded / 60);
  const minutes = rounded % 60;
  return hours ? `${hours} h ${String(minutes).padStart(2, '0')} min` : `${minutes} min`;
};

function KpiOnePage() {
  const [baselineYear, setBaselineYear] = useState(2025);
  const [comparisonYear, setComparisonYear] = useState(2026);
  const [throughMonth, setThroughMonth] = useState(11);
  const [maintenanceType, setMaintenanceType] = useState('both');
  const [selectedSite, setSelectedSite] = useState('');
  const [siteTablePage, setSiteTablePage] = useState(1);
  const [machineDetailMonth, setMachineDetailMonth] = useState(1);
  const [machineDetailMachine, setMachineDetailMachine] = useState('');
  const [machineDetailPage, setMachineDetailPage] = useState(1);
  const [expandedSiteMonth, setExpandedSiteMonth] = useState<number | null>(null);
  const [data, setData] = useState<OkrData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError('');
    const query = new URLSearchParams({ baselineYear: String(baselineYear), comparisonYear: String(comparisonYear), throughMonth: String(throughMonth), maintenanceType });
    fetch(`/api/analitica/okr-tiempo-correctivo?${query}`, { signal: abort.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) {
          const problem = await response.json().catch(() => null) as { detail?: string; title?: string } | null;
          throw new Error(problem?.detail || problem?.title || `No se pudo cargar el indicador OKR (HTTP ${response.status}).`);
        }
        setData(await response.json() as OkrData);
      })
      .catch(cause => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error de conexión.'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [baselineYear, comparisonYear, throughMonth, maintenanceType]);

  const chart = useMemo<EChartsOption>(() => ({
    color: ['#8095ad', '#18877e'],
    tooltip: { trigger: 'axis', formatter: (params: unknown) => {
      const rows = Array.isArray(params) ? params as { dataIndex: number; seriesName: string; value: number | null }[] : [];
      const point = data?.monthly[rows[0]?.dataIndex ?? -1];
      if (!point) return '';
      return [`<strong>${months[point.month - 1]}</strong>`, ...rows.map(row => {
        const count = row.seriesName === String(baselineYear) ? point.baselineCount : point.comparisonCount;
        return `${row.seriesName}: ${duration(row.value)} · ${count} atenciones`;
      })].join('<br/>');
    } },
    legend: { bottom: 0, textStyle: { color: '#738497', fontSize: 10 } },
    grid: { left: 72, right: 22, top: 20, bottom: 42 },
    xAxis: { type: 'category', data: data?.monthly.map(row => monthShort[row.month - 1]) ?? [], axisLabel: { color: '#718296', fontSize: 9 }, axisLine: { lineStyle: { color: '#e5ebef' } } },
    yAxis: { type: 'value', min: 0, name: 'Minutos por atención', nameTextStyle: { color: '#8291a0', fontSize: 9 }, axisLabel: { color: '#8291a0', fontSize: 9, formatter: (value: number) => duration(value) }, splitLine: { lineStyle: { color: '#edf1f4' } } },
    series: [
      { name: String(baselineYear), type: 'line', smooth: false, connectNulls: false, symbolSize: 6, lineStyle: { width: 2 }, data: data?.monthly.map(row => row.baselineAverageMinutes) ?? [] },
      { name: String(comparisonYear), type: 'line', smooth: false, connectNulls: false, symbolSize: 6, lineStyle: { width: 2 }, data: data?.monthly.map(row => row.comparisonAverageMinutes) ?? [] },
    ],
  }), [data, baselineYear, comparisonYear]);

  const downtimeChart = useMemo<EChartsOption>(() => {
    const stoppages = (data?.monthly ?? []).map(monthRow => {
      const rows = (data?.siteMonthly ?? []).filter(item => item.month === monthRow.month && (!selectedSite || item.site === selectedSite));
      return {
        baseline: rows.reduce((sum, item) => sum + item.baselineDowntimeHours, 0),
        comparison: rows.reduce((sum, item) => sum + item.comparisonDowntimeHours, 0),
      };
    });
    return {
      color: ['#8095ad', '#18877e'],
      tooltip: { trigger: 'axis', formatter: (params: unknown) => {
        const rows = Array.isArray(params) ? params as { dataIndex: number; seriesName: string; value: number }[] : [];
        const point = data?.monthly[rows[0]?.dataIndex ?? -1];
        if (!point) return '';
        return [`<strong>${months[point.month - 1]} · ${selectedSite || 'Todas las sedes'}</strong>`, ...rows.map(row => `${row.seriesName}: <b>${hours(row.value)}</b> de parada`)].join('<br/>');
      } },
      legend: { bottom: 0, textStyle: { color: '#738497', fontSize: 11 } },
      grid: { left: 68, right: 22, top: 24, bottom: 48 },
      xAxis: { type: 'category', data: data?.monthly.map(row => monthShort[row.month - 1]) ?? [], axisLabel: { color: '#718296', fontSize: 10 }, axisLine: { lineStyle: { color: '#e5ebef' } } },
      yAxis: { type: 'value', min: 0, name: 'Horas de parada', nameLocation: 'end', nameTextStyle: { color: '#8291a0', fontSize: 10 }, axisLabel: { color: '#8291a0', fontSize: 10, formatter: (value: number) => `${Number(value).toLocaleString('es-PE', { maximumFractionDigits: 0 })} h` }, splitLine: { lineStyle: { color: '#edf1f4' } } },
      series: [
        { name: String(baselineYear), type: 'bar', barMaxWidth: 26, data: stoppages.map(row => row.baseline) },
        { name: String(comparisonYear), type: 'bar', barMaxWidth: 26, data: stoppages.map(row => row.comparison) },
      ],
    };
  }, [data, baselineYear, comparisonYear, selectedSite]);

  const machineDetailRows = (data?.machineMonthly ?? []).filter(row => row.month === machineDetailMonth && (!selectedSite || row.site === selectedSite) && (!machineDetailMachine || String(row.machineId) === machineDetailMachine));
  const machineRowsForExport = (data?.machineMonthly ?? []).filter(row => row.month === machineDetailMonth && (!selectedSite || row.site === selectedSite));
  const machineStoppageChart = useMemo<EChartsOption>(() => {
    const rows = [...machineDetailRows].sort((a, b) => Math.max(b.baselineDowntimeHours, b.comparisonDowntimeHours) - Math.max(a.baselineDowntimeHours, a.comparisonDowntimeHours));
    return {
      color: ['#8095ad', '#18877e'],
      tooltip: { trigger: 'axis', formatter: (params: unknown) => {
        const values = Array.isArray(params) ? params as { dataIndex: number; seriesName: string; value: number }[] : [];
        const machine = rows[values[0]?.dataIndex ?? -1];
        if (!machine) return '';
        return [`<strong>${machine.machine} · ${machine.site} · ${months[machineDetailMonth - 1]}</strong>`, ...values.map(value => `${value.seriesName}: <b>${hours(value.value)}</b> de parada`)].join('<br/>');
      } },
      legend: { bottom: 0, textStyle: { color: '#738497', fontSize: 11 } },
      grid: { left: 92, right: 24, top: 16, bottom: 42 },
      xAxis: { type: 'value', min: 0, name: 'Horas de parada', nameTextStyle: { color: '#8291a0', fontSize: 10 }, axisLabel: { color: '#8291a0', fontSize: 10, formatter: (value: number) => `${Number(value).toLocaleString('es-PE', { maximumFractionDigits: 0 })} h` }, splitLine: { lineStyle: { color: '#edf1f4' } } },
      yAxis: { type: 'category', inverse: true, data: rows.map(row => row.machine), axisLabel: { color: '#718296', fontSize: 11 }, axisLine: { show: false }, axisTick: { show: false } },
      series: [
        { name: String(baselineYear), type: 'bar', barMaxWidth: 18, data: rows.map(row => row.baselineDowntimeHours) },
        { name: String(comparisonYear), type: 'bar', barMaxWidth: 18, data: rows.map(row => row.comparisonDowntimeHours) },
      ],
    };
  }, [machineDetailRows, machineDetailMonth, baselineYear, comparisonYear]);
  const years = data?.years ?? [2026, 2025];
  const typeLabel = maintenanceType === 'corrective' ? 'correctivos' : maintenanceType === 'other' ? 'otros' : 'correctivos y otros';
  const reductionMinutes = data?.reductionMinutes ?? null;
  const reductionPercent = data?.reductionPercent ?? null;
  const changeText = reductionMinutes === null ? 'Sin datos comparables' : reductionMinutes > 0 ? `${duration(reductionMinutes)} menos que en ${baselineYear}` : reductionMinutes < 0 ? `${duration(Math.abs(reductionMinutes))} más que en ${baselineYear}` : 'Sin variación frente al año base';
  const percentText = reductionPercent === null ? '-' : `${reductionPercent < 0 ? '+' : ''}${number(Math.abs(reductionPercent))}%`;
  const targetReductionPercent = 10;
  const targetAverageMinutes = data?.baseline.averageMinutes === null || data?.baseline.averageMinutes === undefined ? null : data.baseline.averageMinutes * (1 - targetReductionPercent / 100);
  const targetReached = targetAverageMinutes !== null && data?.comparison.averageMinutes !== null && data?.comparison.averageMinutes !== undefined && data.comparison.averageMinutes <= targetAverageMinutes;
  const hasGoalData = targetAverageMinutes !== null && data?.comparison.averageMinutes !== null && data?.comparison.averageMinutes !== undefined;
  const resultClass = targetReached ? 'okr-result-positive' : hasGoalData ? 'okr-result-negative' : '';
  const siteOptions = [...new Set(data?.siteMonthly.map(row => row.site) ?? [])].sort((a, b) => a.localeCompare(b, 'es'));
  const siteMonthlyRows = (data?.monthly ?? []).map(monthRow => {
    const rows = (data?.siteMonthly ?? []).filter(row => row.month === monthRow.month && (!selectedSite || row.site === selectedSite));
    const sum = (pick: (row: OkrData['siteMonthly'][number]) => number) => rows.reduce((total, row) => total + pick(row), 0);
    return { month: monthRow.month, baselineWorkingDays: rows[0]?.baselineWorkingDays ?? 0, comparisonWorkingDays: rows[0]?.comparisonWorkingDays ?? 0, baselineScheduled: sum(row => row.baselineScheduledHours), baselineCleaning: sum(row => row.baselineCleaningHours), baselineDowntime: sum(row => row.baselineDowntimeHours), baselineAvailable: sum(row => row.baselineAvailableHours), comparisonScheduled: sum(row => row.comparisonScheduledHours), comparisonCleaning: sum(row => row.comparisonCleaningHours), comparisonDowntime: sum(row => row.comparisonDowntimeHours), comparisonAvailable: sum(row => row.comparisonAvailableHours) };
  });
  const siteMonthlyTotals = siteMonthlyRows.reduce((total, row) => ({
    baselineScheduled: total.baselineScheduled + row.baselineScheduled,
    baselineCleaning: total.baselineCleaning + row.baselineCleaning,
    baselineDowntime: total.baselineDowntime + row.baselineDowntime,
    baselineAvailable: total.baselineAvailable + row.baselineAvailable,
    comparisonScheduled: total.comparisonScheduled + row.comparisonScheduled,
    comparisonCleaning: total.comparisonCleaning + row.comparisonCleaning,
    comparisonDowntime: total.comparisonDowntime + row.comparisonDowntime,
    comparisonAvailable: total.comparisonAvailable + row.comparisonAvailable,
  }), { baselineScheduled: 0, baselineCleaning: 0, baselineDowntime: 0, baselineAvailable: 0, comparisonScheduled: 0, comparisonCleaning: 0, comparisonDowntime: 0, comparisonAvailable: 0 });
  const siteTablePageSize = 6;
  const siteTablePageCount = Math.max(1, Math.ceil(siteMonthlyRows.length / siteTablePageSize));
  const visibleSiteMonthlyRows = siteMonthlyRows.slice((siteTablePage - 1) * siteTablePageSize, siteTablePage * siteTablePageSize);
  useEffect(() => setSiteTablePage(1), [selectedSite, throughMonth]);
  const machineFilterOptions = [...new Map((data?.machineMonthly ?? []).filter(row => !selectedSite || row.site === selectedSite).map(row => [row.machineId, { machineId: row.machineId, machine: row.machine }])).values()].sort((a, b) => a.machine.localeCompare(b.machine, 'es'));
  const machineDetailPageSize = 7;
  const machineDetailPageCount = Math.max(1, Math.ceil(machineDetailRows.length / machineDetailPageSize));
  const visibleMachineDetailRows = machineDetailRows.slice((machineDetailPage - 1) * machineDetailPageSize, machineDetailPage * machineDetailPageSize);
  const machineDetailTotals = machineDetailRows.reduce((total, row) => ({
    baselineScheduled: total.baselineScheduled + row.baselineScheduledHours,
    baselineDowntime: total.baselineDowntime + row.baselineDowntimeHours,
    baselineAvailable: total.baselineAvailable + row.baselineAvailableHours,
    comparisonScheduled: total.comparisonScheduled + row.comparisonScheduledHours,
    comparisonDowntime: total.comparisonDowntime + row.comparisonDowntimeHours,
    comparisonAvailable: total.comparisonAvailable + row.comparisonAvailableHours,
  }), { baselineScheduled: 0, baselineDowntime: 0, baselineAvailable: 0, comparisonScheduled: 0, comparisonDowntime: 0, comparisonAvailable: 0 });
  useEffect(() => setMachineDetailPage(1), [selectedSite, machineDetailMachine, machineDetailMonth, baselineYear, comparisonYear]);

  const exportMachineDetail = () => {
    const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const decimal = (value: number) => value.toFixed(2).replace('.', ',');
    const headers = ['MES', 'SEDE', 'MAQUINA', `PROGRAMADAS ${baselineYear} (h)`, `LIMPIEZA ${baselineYear} (h)`, `PARADAS ${baselineYear} (h)`, `NETAS ${baselineYear} (h)`, `PROGRAMADAS ${comparisonYear} (h)`, `LIMPIEZA ${comparisonYear} (h)`, `PARADAS ${comparisonYear} (h)`, `NETAS ${comparisonYear} (h)`];
    const rows = machineRowsForExport.map(row => [
      months[row.month - 1], row.site, row.machine,
      decimal(row.baselineScheduledHours), decimal(row.baselineCleaningHours), decimal(row.baselineDowntimeHours), decimal(row.baselineAvailableHours),
      decimal(row.comparisonScheduledHours), decimal(row.comparisonCleaningHours), decimal(row.comparisonDowntimeHours), decimal(row.comparisonAvailableHours),
    ]);
    const csv = '\uFEFF' + [headers, ...rows].map(row => row.map(value => quote(String(value))).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `horas-maquina-${months[machineDetailMonth - 1].toLowerCase()}-${selectedSite || 'todas-las-sedes'}-${baselineYear}-${comparisonYear}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return <>
    <div className="welcome-row okr-welcome">
      <div><p className="eyebrow">OBJETIVOS Y RESULTADOS CLAVE · OKR</p><h1>Duración promedio por atención</h1><p className="muted">Cada valor indica cuánto dura, en promedio, una intervención de mantenimiento.</p></div>
      <div className="okr-filters">
        <label><span>Año base</span><select value={baselineYear} onChange={event => setBaselineYear(Number(event.target.value))} aria-label="Año base">{years.filter(year => year < comparisonYear).map(year => <option key={year} value={year}>{year}</option>)}</select></label>
        <label><span>Año comparado</span><select value={comparisonYear} onChange={event => setComparisonYear(Number(event.target.value))} aria-label="Año comparado">{years.filter(year => year > baselineYear).map(year => <option key={year} value={year}>{year}</option>)}</select></label>
        <label><span>Hasta</span><select value={throughMonth} onChange={event => setThroughMonth(Number(event.target.value))} aria-label="Mes de corte">{months.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label>
        <label><span>Tipo</span><select value={maintenanceType} onChange={event => setMaintenanceType(event.target.value)} aria-label="Tipo de mantenimiento"><option value="corrective">Correctivos</option><option value="other">Otros</option><option value="both">Correctivos y otros</option></select></label>
      </div>
    </div>

    <section className="panel okr-definition">
      <span className="okr-definition-icon"><Target size={18}/></span>
      <div><strong>¿Qué significa el promedio?</strong><p>Es la duración media de una intervención individual: sumamos la duración de cada atención válida y la dividimos entre la cantidad de atenciones con inicio y fin registrados. No es el total de horas ni el promedio de un mes. Se compara de enero a {months[throughMonth - 1].toLowerCase()} en ambos años, con el filtro {typeLabel}; Stand By queda excluido.</p></div>
      <span className="okr-period-tag"><CalendarDays size={14}/>{baselineYear} vs. {comparisonYear}</span>
    </section>

    {error && <div className="table-message" role="alert"><strong>No se pudo cargar el OKR</strong><p>{error}</p></div>}

    <div className="metric-grid okr-metrics">
      <article className="metric-card"><div className="metric-top"><span className="metric-icon"><Clock3 size={17}/></span><span className="metric-value">{loading ? '…' : duration(data?.baseline.averageMinutes ?? null)}</span></div><p className="metric-label">Promedio por atención · {baselineYear}</p><p className="metric-note">Enero–{months[throughMonth - 1].toLowerCase()} · {number(data?.baseline.validCount ?? 0)} atenciones válidas</p></article>
      <article className="metric-card"><div className="metric-top"><span className="metric-icon"><Wrench size={17}/></span><span className="metric-value">{loading ? '…' : duration(data?.comparison.averageMinutes ?? null)}</span></div><p className="metric-label">Promedio por atención · {comparisonYear}</p><p className="metric-note">Enero–{months[throughMonth - 1].toLowerCase()} · {number(data?.comparison.validCount ?? 0)} atenciones válidas</p></article>
      <article className={`metric-card okr-result-card ${resultClass}`}><div className="metric-top"><span className="metric-icon">{targetReached ? <TrendingDown size={17}/> : <TrendingUp size={17}/>}</span><span className="metric-value">{loading ? '…' : percentText}</span></div><p className="metric-label">{loading || !hasGoalData ? 'Estado de la meta' : targetReached ? 'Meta alcanzada' : 'Meta no alcanzada'}</p><p className="metric-note">{loading ? 'Calculando resultado' : !hasGoalData ? 'No hay datos suficientes para evaluar la meta.' : targetReached ? `Objetivo de reducción del ${targetReductionPercent}% cumplido · ${changeText}` : `Objetivo: reducir ${targetReductionPercent}% · ${changeText}`}</p></article>
    </div>

    <div className="okr-grid">
      <section className="panel analytics-chart-panel okr-chart-panel">
        <div className="panel-heading"><div><h2>Promedio por atención en cada mes</h2><p className="muted">Cada punto/barra es la duración media de las atenciones de ese mes · {typeLabel} · enero–{months[throughMonth - 1]}</p></div></div>
        {loading ? <div className="analytics-no-data">Cargando comparación…</div> : data?.monthly.some(row => row.baselineCount + row.comparisonCount > 0) ? <EChart option={chart} height={290} label={`Promedio mensual de ${typeLabel}: ${baselineYear} frente a ${comparisonYear}`}/> : <div className="analytics-no-data">{((data?.baseline.validCount ?? 0) + (data?.comparison.validCount ?? 0)) === 0 && ((data?.baseline.missingTimeCount ?? 0) + (data?.comparison.missingTimeCount ?? 0)) > 0 ? `Se encontraron atenciones de ${typeLabel}, pero no tienen inicio y fin válidos para calcular la duración.` : `No se encontraron atenciones de ${typeLabel} en estos períodos.`}</div>}
      </section>

      <section className="panel okr-quality-panel">
        <div className="panel-heading"><div><h2>Atenciones consideradas</h2><p className="muted">Registros completos que sí entran al promedio.</p></div><AlertCircle size={17} className="okr-quality-icon"/></div>
        {[data?.baseline, data?.comparison].map((period, index) => <div className="okr-quality-row" key={index}><strong>{index === 0 ? baselineYear : comparisonYear}</strong><span>{number(period?.validCount ?? 0)} atenciones consideradas</span></div>)}
        <div className="okr-target-note"><strong>Meta recomendada: reducir {targetReductionPercent}%</strong><span>{targetAverageMinutes === null ? `Se calcula cuando haya un promedio válido para ${baselineYear}.` : `El promedio de ${baselineYear} es ${duration(data?.baseline.averageMinutes ?? null)}. La meta para ${comparisonYear} es ${duration(targetAverageMinutes)} o menos.`}</span><span>{data?.comparison.averageMinutes == null ? `Aún no hay datos válidos de ${comparisonYear} para evaluar la meta.` : targetReached ? `Meta alcanzada: el promedio actual es ${duration(data.comparison.averageMinutes)}.` : `Meta pendiente: el promedio actual es ${duration(data.comparison.averageMinutes)}; debe bajar ${duration(data.comparison.averageMinutes - (targetAverageMinutes ?? data.comparison.averageMinutes))} para alcanzarla.`}</span></div>
      </section>
    </div>

    <section className="panel analytics-chart-panel okr-chart-panel okr-downtime-panel">
      <div className="panel-heading"><div><h2>Horas de parada por máquina</h2><p className="muted">{months[machineDetailMonth - 1]} · {typeLabel} · {selectedSite || 'todas las sedes'}.</p></div></div>
      {loading ? <div className="analytics-no-data">Cargando comparación…</div> : data?.siteMonthly.length ? <EChart option={downtimeChart} height={330} label={`Horas de parada por mes, ${baselineYear} frente a ${comparisonYear}, ${selectedSite || 'todas las sedes'}`}/> : <div className="analytics-no-data">No hay máquinas de producción asignadas a una sede.</div>}
      <div className="okr-table-footnote"><span>Se muestran solo las horas acumuladas de parada por mes.</span><span>Intervenciones con inicio y fin validos - {typeLabel}</span></div>
    </section>

    <section className="panel okr-machine-panel okr-site-month-panel">
      <div className="panel-heading"><div><h2>Detalle mensual de horas programadas y paradas</h2><p className="muted">Totales de horas programadas, paradas y netas estimadas.</p></div></div>
      <div className="table-scroll"><table className="data-table okr-machine-table okr-site-month-table"><thead><tr><th rowSpan={2}>MES</th><th rowSpan={2} className="okr-expand-heading" title="Ver dias laborables"></th><th colSpan={3}>{baselineYear}</th><th colSpan={3}>{comparisonYear}</th></tr><tr><th>PROGRAMADAS</th><th>PARADAS</th><th>NETAS</th><th>PROGRAMADAS</th><th>PARADAS</th><th>NETAS</th></tr></thead><tbody>
          {loading && <tr><td colSpan={8}><div className="skeleton"/></td></tr>}
          {!loading && visibleSiteMonthlyRows.length === 0 && <tr><td colSpan={8}><div className="empty-table"><strong>No hay horas para mostrar</strong></div></td></tr>}
          {!loading && visibleSiteMonthlyRows.map(row => (
            <Fragment key={row.month}>
              <tr>
                <td><strong className="table-primary">{months[row.month - 1]}</strong></td>
                <td className="okr-expand-cell"><button type="button" className="okr-expand-button" aria-label={`${expandedSiteMonth === row.month ? 'Ocultar' : 'Mostrar'} días laborables de ${months[row.month - 1]}`} aria-expanded={expandedSiteMonth === row.month} onClick={() => setExpandedSiteMonth(current => current === row.month ? null : row.month)}>{expandedSiteMonth === row.month ? <Minus size={15}/> : <Plus size={15}/>}</button></td>
                <td>{hours(row.baselineScheduled)}</td><td className="okr-site-stoppage">{hours(row.baselineDowntime)}</td><td className="okr-site-net-hours">{hours(row.baselineAvailable)}</td>
                <td>{hours(row.comparisonScheduled)}</td><td className="okr-site-stoppage">{hours(row.comparisonDowntime)}</td><td className="okr-site-net-hours">{hours(row.comparisonAvailable)}</td>
              </tr>
              {expandedSiteMonth === row.month && <tr className="okr-site-expanded-row"><td colSpan={8}><span><strong>{baselineYear}:</strong> {number(row.baselineWorkingDays)} días laborables · {hours(row.baselineCleaning)} de limpieza y cierre</span><span><strong>{comparisonYear}:</strong> {number(row.comparisonWorkingDays)} días laborables · {hours(row.comparisonCleaning)} de limpieza y cierre</span></td></tr>}
            </Fragment>
          ))}
      </tbody>{!loading && siteMonthlyRows.length > 0 && <tfoot><tr><th>TOTAL</th><td></td><td>{hours(siteMonthlyTotals.baselineScheduled)}</td><td className="okr-site-stoppage">{hours(siteMonthlyTotals.baselineDowntime)}</td><td className="okr-site-net-hours">{hours(siteMonthlyTotals.baselineAvailable)}</td><td>{hours(siteMonthlyTotals.comparisonScheduled)}</td><td className="okr-site-stoppage">{hours(siteMonthlyTotals.comparisonDowntime)}</td><td className="okr-site-net-hours">{hours(siteMonthlyTotals.comparisonAvailable)}</td></tr></tfoot>}</table></div>
      <div className="table-footer"><span>Mostrando {siteMonthlyRows.length ? (siteTablePage - 1) * siteTablePageSize + 1 : 0}–{Math.min(siteTablePage * siteTablePageSize, siteMonthlyRows.length)} de {siteMonthlyRows.length} meses</span><div className="pagination"><button aria-label="Pagina anterior" disabled={siteTablePage <= 1} onClick={() => setSiteTablePage(page => Math.max(1, page - 1))}><ChevronLeft size={16}/></button><span className="page-indicator"><span className="page-current">{siteTablePage}</span><span className="page-count">de {siteTablePageCount}</span></span><button aria-label="Pagina siguiente" disabled={siteTablePage >= siteTablePageCount} onClick={() => setSiteTablePage(page => Math.min(siteTablePageCount, page + 1))}><ChevronRight size={16}/></button></div></div>
      <div className="okr-table-footnote"><span>NETAS = PROGRAMADAS - 70 min por turno (incluye limpieza y cierre) - PARADAS.</span><span>Las fechas feriadas y los domingos no cuentan como horas programadas.</span></div>
    </section>
    <section className="panel analytics-chart-panel okr-chart-panel okr-machine-stoppage-panel">
      <div className="panel-heading"><div><h2>Horas de parada por máquina</h2><p className="muted">{months[machineDetailMonth - 1]} · {typeLabel} · {selectedSite || 'todas las sedes'}.</p></div></div>
      {loading ? <div className="analytics-no-data">Cargando comparación...</div> : machineDetailRows.length ? <EChart option={machineStoppageChart} height={Math.min(440, Math.max(270, machineDetailRows.length * 34 + 70))} label={`Horas de parada por máquina, ${months[machineDetailMonth - 1]}, ${baselineYear} frente a ${comparisonYear}`}/> : <div className="analytics-no-data">No hay máquinas para los filtros seleccionados.</div>}
      <div className="okr-table-footnote"><span>La gráfica usa los filtros de mes, sede y máquina de la tabla siguiente.</span><span>Se muestran intervenciones con duración válida.</span></div>
    </section>

    <section className="panel okr-machine-panel okr-machine-hours-panel">
      <div className="panel-heading"><div><h2>Detalle mensual por máquina y sede</h2><p className="muted">Horas programadas, paradas y netas para cada máquina.</p></div><div className="okr-machine-detail-filters"><label className="okr-site-filter"><span>Mes</span><select value={machineDetailMonth} onChange={event => setMachineDetailMonth(Number(event.target.value))}>{months.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label><label className="okr-site-filter"><span>Sede</span><select value={selectedSite} onChange={event => { setSelectedSite(event.target.value); setMachineDetailMachine(''); }}><option value="">Todas las sedes</option>{siteOptions.map(site => <option key={site} value={site}>{site}</option>)}</select></label><label className="okr-site-filter"><span>Máquina</span><select value={machineDetailMachine} onChange={event => setMachineDetailMachine(event.target.value)}><option value="">Todas las máquinas</option>{machineFilterOptions.map(machine => <option key={machine.machineId} value={machine.machineId}>{machine.machine}</option>)}</select></label><button type="button" className="button button-quiet" onClick={exportMachineDetail} disabled={loading || machineRowsForExport.length === 0}><Download size={15}/> Descargar mes</button></div></div>
      <div className="table-scroll"><table className="data-table okr-machine-table okr-machine-hours-table"><thead><tr><th rowSpan={2}>MÁQUINA / SEDE</th><th colSpan={3}>{baselineYear}</th><th colSpan={3}>{comparisonYear}</th></tr><tr><th>PROGRAMADAS</th><th>PARADAS</th><th>NETAS</th><th>PROGRAMADAS</th><th>PARADAS</th><th>NETAS</th></tr></thead><tbody>
        {loading ? <tr><td colSpan={7}><div className="skeleton"/></td></tr> : visibleMachineDetailRows.length ? visibleMachineDetailRows.map(row => <tr key={row.machineId}><td><strong className="table-primary">{row.machine}</strong></td><td>{hours(row.baselineScheduledHours)}</td><td className="okr-site-stoppage">{hours(row.baselineDowntimeHours)}</td><td className="okr-site-net-hours">{hours(row.baselineAvailableHours)}</td><td>{hours(row.comparisonScheduledHours)}</td><td className="okr-site-stoppage">{hours(row.comparisonDowntimeHours)}</td><td className="okr-site-net-hours">{hours(row.comparisonAvailableHours)}</td></tr>) : <tr><td colSpan={7}><div className="empty-table"><strong>No hay máquinas para este mes y sede</strong></div></td></tr>}
      </tbody>{!loading && machineDetailRows.length > 0 && <tfoot><tr><th>Total {months[machineDetailMonth - 1].toLowerCase()}</th><td>{hours(machineDetailTotals.baselineScheduled)}</td><td className="okr-site-stoppage">{hours(machineDetailTotals.baselineDowntime)}</td><td className="okr-site-net-hours">{hours(machineDetailTotals.baselineAvailable)}</td><td>{hours(machineDetailTotals.comparisonScheduled)}</td><td className="okr-site-stoppage">{hours(machineDetailTotals.comparisonDowntime)}</td><td className="okr-site-net-hours">{hours(machineDetailTotals.comparisonAvailable)}</td></tr></tfoot>}</table></div>
      <div className="table-footer"><span>Mostrando {machineDetailRows.length ? (machineDetailPage - 1) * machineDetailPageSize + 1 : 0}–{Math.min(machineDetailPage * machineDetailPageSize, machineDetailRows.length)} de {machineDetailRows.length} máquinas</span><div className="pagination"><button aria-label="Página anterior" disabled={machineDetailPage <= 1} onClick={() => setMachineDetailPage(page => Math.max(1, page - 1))}><ChevronLeft size={16}/></button><span className="page-indicator"><span className="page-current">{machineDetailPage}</span><span className="page-count">de {machineDetailPageCount}</span></span><button aria-label="Página siguiente" disabled={machineDetailPage >= machineDetailPageCount} onClick={() => setMachineDetailPage(page => Math.min(machineDetailPageCount, page + 1))}><ChevronRight size={16}/></button></div></div>
      <div className="okr-table-footnote"><span>NETAS = programadas − 70 min por turno (incluye limpieza) − paradas válidas.</span><span>Producción estimada = horas netas × unidades por hora.</span></div>
    </section>

  </>;
}

export default function OkrPage({ canEditModuleReviews = false }: { canEditModuleReviews?: boolean }) {
  const [selectedKpi, setSelectedKpi] = useState('kpi-1');
  return <>
    <section className="panel okr-kpi-switcher"><div><p className="eyebrow">TABLERO DE OBJETIVOS Y RESULTADOS CLAVE</p><strong>Indicador</strong></div><select value={selectedKpi} onChange={event => setSelectedKpi(event.target.value)} aria-label="Selecciona el KPI"><option value="kpi-1">KPI-I · Tiempo promedio de mantenimiento</option><option value="kpi-2">KPI-II · Cumplimiento del plan preventivo</option><option value="kpi-3">KPI-III · Registros de módulos por máquina</option><option value="kpi-4">KPI-IV · Vida útil predictiva de repuestos</option><option value="kpi-6">KPI-VI · Predicción de revisión de módulos</option></select></section>
    {selectedKpi === 'kpi-2' ? <PreventivePlanKpi/> : selectedKpi === 'kpi-3' ? <ModuleRecurrenceKpi/> : selectedKpi === 'kpi-4' ? <SparePartLifeKpi/> : selectedKpi === 'kpi-6' ? <ModuleInspectionKpi canEdit={canEditModuleReviews}/> : <KpiOnePage/>}
  </>;
}
