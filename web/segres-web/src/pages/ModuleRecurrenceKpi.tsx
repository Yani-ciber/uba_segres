import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Download, Search, Target } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChart from '../components/EChart';
import './OkrPage.css';

type ModuleRow = {
  machineId: number; machine: string; moduleId: number; module: string;
  baselineCount: number; comparisonCount: number; change: number;
};
type Data = {
  baselineYear: number; comparisonYear: number; throughMonth: number; maintenanceType: string;
  baseline: { moduleOccurrences: number };
  comparison: { moduleOccurrences: number };
  changeCount: number;
  topModule: ModuleRow | null;
  machineModules: ModuleRow[];
};

const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const number = (value: number) => value.toLocaleString('es-PE');

export default function ModuleRecurrenceKpi() {
  const [baselineYear] = useState(2025);
  const [comparisonYear] = useState(2026);
  const [throughMonth, setThroughMonth] = useState(11);
  const [maintenanceType, setMaintenanceType] = useState('both');
  const [machine, setMachine] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const pageSize = 5;

  useEffect(() => {
    const abort = new AbortController();
    setLoading(true); setError('');
    const query = new URLSearchParams({ baselineYear: String(baselineYear), comparisonYear: String(comparisonYear), throughMonth: String(throughMonth), maintenanceType });
    fetch(`/api/analitica/okr-modulos-comparacion?${query}`, { signal: abort.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) {
          const problem = await response.json().catch(() => null) as { title?: string; detail?: string } | null;
          throw new Error(problem?.detail || problem?.title || 'No se pudo consultar el análisis de módulos.');
        }
        setData(await response.json() as Data);
      })
      .catch(cause => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error de conexión.'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [baselineYear, comparisonYear, throughMonth, maintenanceType]);

  const machines = useMemo(() => [...new Map((data?.machineModules ?? []).map(row => [row.machineId, row.machine])).entries()]
    .map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'es')), [data]);
  const filtered = useMemo(() => (data?.machineModules ?? []).filter(row =>
    (!machine || String(row.machineId) === machine) &&
    `${row.machine} ${row.module}`.toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es'))
  ), [data, machine, search]);
  const filteredTotals = useMemo(() => filtered.reduce((total, row) => ({
    baseline: total.baseline + row.baselineCount,
    comparison: total.comparison + row.comparisonCount,
    change: total.change + row.change,
  }), { baseline: 0, comparison: 0, change: 0 }), [filtered]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => setPage(1), [throughMonth, maintenanceType, machine, search]);

  const exportCsv = () => {
    const quote = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const csvRows: (string | number)[][] = [
      ['MAQUINA', 'MODULO', `VECES REGISTRADO ${baselineYear}`, `VECES REGISTRADO ${comparisonYear}`, 'VARIACION'],
      ...filtered.map(row => [row.machine, row.module, row.baselineCount, row.comparisonCount, row.change]),
      ['TOTAL', `${filtered.length} combinaciones`, filteredTotals.baseline, filteredTotals.comparison, filteredTotals.change],
    ];
    const content = '\uFEFF' + csvRows.map(row => row.map(quote).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `detalle-modulos-${baselineYear}-${comparisonYear}-hasta-${months[throughMonth - 1].toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const chartRows = filtered.slice(0, 8);
  const chart = useMemo<EChartsOption>(() => ({
    color: ['#8095ad', '#18877e'],
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (params: unknown) => {
      const rows = Array.isArray(params) ? params as { dataIndex: number; seriesName: string; value: number }[] : [];
      const item = chartRows[rows[0]?.dataIndex ?? -1];
      return item ? [`<strong>${item.machine} · ${item.module}</strong>`, ...rows.map(row => `${row.seriesName}: ${row.value} registros`)].join('<br/>') : '';
    } },
    legend: { bottom: 2, textStyle: { color: '#738497', fontSize: 11 } },
    grid: { left: 205, right: 32, top: 10, bottom: 58 },
    xAxis: { type: 'value', min: 0, minInterval: 1, axisLabel: { color: '#8291a0', fontSize: 10 }, splitLine: { lineStyle: { color: '#edf1f4' } } },
    yAxis: { type: 'category', inverse: true, data: chartRows.map(row => `${row.machine} · ${row.module}`), axisLabel: { color: '#61768a', fontSize: 10, width: 210, overflow: 'break', lineHeight: 14 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [
      { name: String(baselineYear), type: 'bar', barMaxWidth: 13, data: chartRows.map(row => row.baselineCount) },
      { name: String(comparisonYear), type: 'bar', barMaxWidth: 13, data: chartRows.map(row => row.comparisonCount) },
    ],
  }), [chartRows, baselineYear, comparisonYear]);

  const changeCount = data?.changeCount ?? 0;
  const reductionAchieved = data !== null && data.comparison.moduleOccurrences < data.baseline.moduleOccurrences;
  const goalStatusClass = loading || !data ? '' : reductionAchieved ? 'okr-result-positive' : 'okr-result-negative';
  const selectedType = maintenanceType === 'both' ? 'Correctivos y Otros' : maintenanceType === 'corrective' ? 'Correctivos' : 'Otros';

  return <>
    <div className="welcome-row okr-welcome">
      <div><p className="eyebrow">KPI-III · REGISTROS DE MÓDULOS</p><h1>Módulos registrados por máquina</h1><p className="muted">Cuántas veces se registró cada módulo en mantenimientos del período.</p></div>
      <div className="okr-filters">
        <span className="okr-period-tag"><CalendarDays size={14}/>{baselineYear} vs. {comparisonYear}</span>
        <label><span>Hasta</span><select value={throughMonth} onChange={event => setThroughMonth(Number(event.target.value))} aria-label="Mes de corte">{months.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label>
        <label><span>Tipo</span><select value={maintenanceType} onChange={event => setMaintenanceType(event.target.value)} aria-label="Tipo de mantenimiento"><option value="both">Correctivos y Otros</option><option value="corrective">Correctivos</option><option value="other">Otros</option></select></label>
      </div>
    </div>

    <section className="panel okr-definition"><span className="okr-definition-icon"><Target size={18}/></span><div><strong>Qué se cuenta y cómo se evalúa la meta</strong><p>Se cuenta cada registro de módulo vinculado a su máquina. Si un mantenimiento incluye varios módulos, cada módulo suma una vez. Se incluyen {selectedType}, se excluyen Preventivos y STAND BY. La meta se alcanza si hay menos registros que en el mismo período de {baselineYear}; se compara enero–{months[throughMonth - 1].toLowerCase()}.</p></div><span className="okr-period-tag"><CalendarDays size={14}/>{baselineYear} vs. {comparisonYear}</span></section>
    {error && <div className="table-message" role="alert"><strong>No se pudo cargar el KPI-III</strong><p>{error}</p></div>}

    <div className="metric-grid okr-metrics">
      <article className="metric-card"><div className="metric-top"><span className="metric-icon"><AlertCircle size={17}/></span><span className="metric-value">{loading ? '…' : number(data?.baseline.moduleOccurrences ?? 0)}</span></div><p className="metric-label">Registros de módulos · {baselineYear}</p><p className="metric-note">Enero–{months[throughMonth - 1].toLowerCase()}</p></article>
      <article className="metric-card"><div className="metric-top"><span className="metric-icon"><AlertCircle size={17}/></span><span className="metric-value">{loading ? '…' : number(data?.comparison.moduleOccurrences ?? 0)}</span></div><p className="metric-label">Registros de módulos · {comparisonYear}</p><p className="metric-note">Enero–{months[throughMonth - 1].toLowerCase()}</p></article>
      <article className={`metric-card okr-result-card ${goalStatusClass}`}><div className="metric-top"><span className="metric-icon">{reductionAchieved ? <CheckCircle2 size={17}/> : <Target size={17}/>}</span><span className="metric-value">{loading ? '…' : changeCount > 0 ? `+${number(changeCount)}` : number(changeCount)}</span></div><p className="metric-label">{loading || !data ? 'Estado de la meta' : reductionAchieved ? 'Meta alcanzada' : 'Meta no alcanzada'}</p><p className="metric-note">{loading ? 'Calculando comparación' : !data ? 'Sin datos para evaluar la meta.' : reductionAchieved ? `${number(Math.abs(changeCount))} registros menos que en ${baselineYear}.` : `${changeCount > 0 ? `${number(changeCount)} registros más` : 'No hubo reducción'} frente a ${baselineYear}; la meta es reducirlos.`}</p></article>
    </div>

    <div className="okr-grid okr-module-analysis-grid">
      <section className="panel analytics-chart-panel okr-chart-panel"><div className="panel-heading"><div><h2>Máquinas y módulos con más registros</h2><p className="muted">La etiqueta muestra el módulo completo y la máquina a la que pertenece.</p></div></div>{loading ? <div className="analytics-no-data">Cargando comparación…</div> : chartRows.length ? <EChart option={chart} height={320} label={`Registros por módulo y máquina, años ${baselineYear} y ${comparisonYear}`}/> : <div className="analytics-no-data">No hay módulos vinculados en el período seleccionado.</div>}</section>
      <section className="panel okr-quality-panel"><div className="panel-heading"><div><h2>Resumen</h2><p className="muted">Conteo del período seleccionado.</p></div><AlertCircle size={17} className="okr-quality-icon"/></div>
        <div className="okr-quality-row"><strong>{baselineYear}</strong><span>{number(data?.baseline.moduleOccurrences ?? 0)} registros</span></div>
        <div className="okr-quality-row"><strong>{comparisonYear}</strong><span>{number(data?.comparison.moduleOccurrences ?? 0)} registros</span></div>
        <div className="okr-target-note"><strong>Módulo más registrado en {comparisonYear}</strong><span>{data?.topModule ? `${data.topModule.machine} · ${data.topModule.module}: ${number(data.topModule.comparisonCount)} registros hasta ${months[throughMonth - 1].toLowerCase()}.` : 'Aún no hay registros de módulos en el período.'}</span><span>Cada registro suma para el módulo correspondiente, aunque el mantenimiento incluya otros módulos.</span></div>
      </section>
    </div>

    <section className="panel okr-machine-panel okr-module-results">
      <div className="panel-heading"><div><h2>Detalle por máquina y módulo</h2><p className="muted">Cantidad de veces que se registró cada módulo; ordenado por los registros de {comparisonYear}.</p></div>
        <div className="okr-filters okr-module-filters"><label><span>Buscar máquina o módulo</span><div className="input-with-icon"><Search size={14}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Escribe para filtrar"/></div></label><label><span>Máquina</span><select value={machine} onChange={event => setMachine(event.target.value)}><option value="">Todas las máquinas</option>{machines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><button type="button" className="button button-quiet okr-module-export" onClick={exportCsv} disabled={loading || filtered.length === 0}><Download size={15}/>Descargar CSV</button></div>
      </div>
      <div className="table-scroll"><table className="data-table okr-machine-table okr-module-results-table"><thead><tr><th>MÁQUINA</th><th>MÓDULO</th><th>VECES REGISTRADO · {baselineYear}</th><th>VECES REGISTRADO · {comparisonYear}</th><th>VARIACIÓN</th></tr></thead><tbody>
        {loading ? <tr><td colSpan={5}><div className="skeleton"/></td></tr> : visible.length ? visible.map(row => <tr key={`${row.machineId}-${row.moduleId}`}><td><strong className="table-primary">{row.machine}</strong></td><td>{row.module}</td><td>{number(row.baselineCount)}</td><td>{number(row.comparisonCount)}</td><td><span className={`okr-delta ${row.change < 0 ? 'okr-delta-good' : row.change > 0 ? 'okr-delta-bad' : ''}`}>{row.change > 0 ? `+${number(row.change)}` : number(row.change)}</span></td></tr>) : <tr><td colSpan={5}><div className="empty-table"><strong>{filtered.length === 0 && (data?.machineModules.length ?? 0) > 0 ? 'No hay coincidencias para estos filtros' : 'No se encontraron módulos registrados'}</strong><p>Se cuentan los módulos vinculados a su máquina.</p></div></td></tr>}
      </tbody>{!loading && filtered.length > 0 && <tfoot><tr><th colSpan={2}>Total de combinaciones filtradas ({filtered.length})</th><td>{number(filteredTotals.baseline)}</td><td>{number(filteredTotals.comparison)}</td><td><span className={`okr-delta ${filteredTotals.change < 0 ? 'okr-delta-good' : filteredTotals.change > 0 ? 'okr-delta-bad' : ''}`}>{filteredTotals.change > 0 ? `+${number(filteredTotals.change)}` : number(filteredTotals.change)}</span></td></tr></tfoot>}</table></div>
      <div className="table-footer"><span>Mostrando {filtered.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filtered.length)} de {filtered.length} combinaciones</span><div className="pagination"><button aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={16}/></button><span className="page-indicator"><span className="page-current">{page}</span><span className="page-count">de {pageCount}</span></span><button aria-label="Página siguiente" disabled={page >= pageCount} onClick={() => setPage(value => Math.min(pageCount, value + 1))}><ChevronRight size={16}/></button></div></div>
      <div className="okr-table-footnote"><span>Un mantenimiento puede sumar registros en varios módulos distintos.</span><span>Solo Correctivos y Otros · STAND BY excluido</span></div>
    </section>
  </>;
}
