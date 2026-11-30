import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, CalendarDays, ChevronLeft, ChevronRight, Clock3, Search, Wrench } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import './CalendarPage.css';
const EChart = lazy(() => import('../components/EChart'));

type CalendarEvent = { id: number; date: string; machine: string; type: string; severity: string; state: string; failure: string | null; report: string | null };
type MachinePage = { items: { id: number; name: string }[] };
type CalendarAnalytics = { year: number; years: number[]; monthly: { month: number; corrective: number; preventive: number; other: number }[] };
const monthNames = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const weekdays = ['L','M','X','J','V','S','D'];
const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
const monthTitle = (year: number, month: number) => `${monthNames[month][0].toUpperCase()}${monthNames[month].slice(1)} ${year}`;
const eventTone = (type: string) => /PREVENTIV|^P\b/i.test(type) ? 'preventive' : /CORRECTIV|^C\b/i.test(type) ? 'corrective' : 'other';

function monthCells(year: number, month: number) {
  const first = new Date(year, month, 1); const offset = (first.getDay() + 6) % 7;
  const length = new Date(year, month + 1, 0).getDate(); const total = Math.ceil((offset + length) / 7) * 7;
  return Array.from({ length: total }, (_, index) => index - offset + 1);
}

function MiniMonth({ year, month, eventsByDay, selectedDay, selectedMonth, today, onSelect, onMonthSelect }: {
  year: number; month: number; eventsByDay: Map<string, CalendarEvent[]>; selectedDay: Date | null; selectedMonth: number; today: Date;
  onSelect: (date: Date) => void;
  onMonthSelect: (month: number) => void;
}) {
  const cells = monthCells(year, month);
  const total = cells.reduce((sum, day) => day > 0 && day <= new Date(year, month + 1, 0).getDate() ? sum + (eventsByDay.get(dayKey(new Date(year, month, day)))?.length ?? 0) : sum, 0);
  return <section className={`mini-month ${selectedMonth === month ? 'active-mini-month' : ''}`} aria-label={`Calendario de ${monthTitle(year, month)}`}>
    <header className="mini-month-heading"><h2><button type="button" aria-pressed={selectedMonth === month} onClick={() => onMonthSelect(month)}>{monthTitle(year, month)}</button></h2><span>{total} {total === 1 ? 'intervención' : 'intervenciones'}</span></header>
    <div className="mini-weekdays">{weekdays.map((day, index) => <span key={`${day}-${index}`}>{day}</span>)}</div>
    <div className="mini-month-days">{cells.map((day, index) => {
      if (day < 1 || day > new Date(year, month + 1, 0).getDate()) return <span className="mini-day empty" key={`blank-${index}`}/>;
      const date = new Date(year, month, day); const items = eventsByDay.get(dayKey(date)) ?? [];
      const selected = selectedDay != null && dayKey(selectedDay) === dayKey(date); const isToday = dayKey(today) === dayKey(date);
      const types = [...new Set(items.map(item => eventTone(item.type)))];
      const tone = types.length > 1 ? 'mixed' : types[0] ?? '';
      const label = `${day} de ${monthNames[month]} de ${year}${items.length ? `, ${items.length} ${items.length === 1 ? 'intervención' : 'intervenciones'}` : ''}`;
      return <button type="button" className={`mini-day ${items.length ? `has-events day-tone-${tone}` : ''} ${isToday ? 'mini-today' : ''} ${selected ? 'mini-selected' : ''}`}
        key={day} aria-label={label} title={label} onClick={() => onSelect(date)}>
        <span>{day}</span>{items.length > 0 && <i className="mini-event-markers">{types.slice(0,3).map(tone => <b className={`marker-${tone}`} key={tone}/>)}</i>}
      </button>;
    })}</div>
  </section>;
}

export default function CalendarPage() {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(today.getMonth());
  const [machineId, setMachineId] = useState(''); const [type, setType] = useState('');
  const [machines, setMachines] = useState<{ id: number; name: string }[]>([]);
  const [yearSummary, setYearSummary] = useState<CalendarAnalytics | null>(null);
  const [events, setEvents] = useState<CalendarEvent[]>([]); const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [error, setError] = useState(''); const [loading, setLoading] = useState(true);

  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/maquinas?page=1&pageSize=100', { signal: abort.signal }).then(async response => {
      if (response.ok) setMachines((await response.json() as MachinePage).items);
    }).catch(() => undefined);
    return () => abort.abort();
  }, []);

  useEffect(() => {
    const abort = new AbortController(); setLoading(true); setError(''); setSelectedDay(null);
    const query = new URLSearchParams({ year: String(year) });
    if (machineId) query.set('machineId', machineId); if (type) query.set('type', type);
    fetch(`/api/calendario?${query}`, { signal: abort.signal }).then(async response => {
      if (!response.ok) throw new Error('No se pudieron cargar los eventos del calendario.');
      setEvents(await response.json() as CalendarEvent[]);
    }).catch(cause => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error de conexión.'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [year, machineId, type]);

  useEffect(() => {
    const abort = new AbortController();
    fetch(`/api/analitica/mantenimiento?year=${year}`, { signal: abort.signal }).then(async response => {
      if (!response.ok) throw new Error('No se pudo cargar el resumen anual.');
      setYearSummary(await response.json() as CalendarAnalytics);
    }).catch(() => { if (!abort.signal.aborted) setYearSummary(null); });
    return () => abort.abort();
  }, [year]);

  const grouped = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    events.forEach(event => { const key = dayKey(new Date(event.date)); map.set(key, [...(map.get(key) ?? []), event]); });
    return map;
  }, [events]);
  const monthlyCounts = useMemo(() => {
    const counts = monthNames.map((_, month) => ({ month, corrective: 0, preventive: 0, other: 0 }));
    events.forEach(event => {
      const date = new Date(event.date); if (date.getFullYear() !== year) return;
      const row = counts[date.getMonth()]; const tone = eventTone(event.type);
      if (tone === 'corrective') row.corrective++; else if (tone === 'preventive') row.preventive++; else row.other++;
    });
    return counts;
  }, [events, year]);
  const machineCounts = useMemo(() => {
    const knownMachines = machines.length ? machines.map(machine => machine.name) : [...new Set(events.map(event => event.machine))];
    return knownMachines.filter(name => !machineId || machines.find(machine => machine.name === name)?.id === Number(machineId))
      .map(machine => {
        const counts = { machine, corrective: 0, preventive: 0, other: 0 };
        events.forEach(event => {
          const date = new Date(event.date);
          if (date.getFullYear() !== year || date.getMonth() !== selectedMonth || event.machine !== machine) return;
          const tone = eventTone(event.type);
          if (tone === 'corrective') counts.corrective++; else if (tone === 'preventive') counts.preventive++; else counts.other++;
        });
        return counts;
      }).sort((a,b) => (b.corrective+b.preventive+b.other)-(a.corrective+a.preventive+a.other) || a.machine.localeCompare(b.machine));
  }, [events, machines, machineId, year, selectedMonth]);
  const machineMonthlyTotal = machineCounts.reduce((sum, item) => ({ corrective: sum.corrective + item.corrective, preventive: sum.preventive + item.preventive, other: sum.other + item.other }), { corrective: 0, preventive: 0, other: 0 });
  const selectedEvents = selectedDay ? grouped.get(dayKey(selectedDay)) ?? [] : [];
  const annualOption = useMemo<EChartsOption>(() => ({
    color: ['#cf8175','#398f7d','#d6ac5a'], tooltip: { trigger: 'axis' },
    legend: { bottom: 0, textStyle: { color: '#738497', fontSize: 10 } }, grid: { left: 36, right: 14, top: 14, bottom: 48 },
    xAxis: { type: 'category', data: monthlyCounts.map(item => monthNames[item.month].slice(0,3)), axisLabel: { color: '#7c8c9b', fontSize: 10 }, axisLine: { lineStyle: { color: '#e5ebef' } } },
    yAxis: { type: 'value', minInterval: 1, axisLabel: { color: '#8a98a5', fontSize: 9 }, splitLine: { lineStyle: { color: '#edf1f4' } } },
    series: [
      { name: 'Correctivo', type: 'bar', stack: 'total', data: monthlyCounts.map(x => x.corrective), itemStyle: { borderRadius: [3,3,0,0] } },
      { name: 'Preventivo', type: 'bar', stack: 'total', data: monthlyCounts.map(x => x.preventive) },
      { name: 'Otros', type: 'bar', stack: 'total', data: monthlyCounts.map(x => x.other) },
    ],
  }), [monthlyCounts]);

  return <>
    <div className="welcome-row"><div><p className="eyebrow">PLANIFICACIÓN DE MANTENIMIENTO</p><h1>Calendario anual</h1><p className="muted">Los 12 meses en una sola vista. Selecciona un día para consultar sus intervenciones.</p></div><Link className="button button-primary" to="/mantenimientos"><Wrench size={16}/> Ver mantenimientos</Link></div>
    <section className="panel calendar-panel annual-calendar-panel">
      <div className="annual-calendar-toolbar">
        <div className="annual-calendar-title"><span className="calendar-icon"><CalendarDays size={18}/></span><div><h2>Año {year}</h2><p className="muted">{loading ? 'Actualizando eventos…' : `${events.length.toLocaleString('es-PE')} intervenciones registradas`}</p></div></div>
        <div className="calendar-controls">
          <div className="month-navigation"><button aria-label="Año anterior" onClick={() => setYear(value => value - 1)}><ChevronLeft size={17}/></button><button className="today-button" onClick={() => setYear(today.getFullYear())}>Año actual</button><button aria-label="Año siguiente" onClick={() => setYear(value => value + 1)}><ChevronRight size={17}/></button></div>

          <label className="calendar-machine-filter"><Search size={15}/><select aria-label="Filtrar por máquina" value={machineId} onChange={event => setMachineId(event.target.value)}><option value="">Todas las máquinas</option>{machines.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          <label className="calendar-filter"><span>Tipo</span><select aria-label="Filtrar por tipo" value={type} onChange={event => setType(event.target.value)}><option value="">Todos</option><option value="CORRECTIVO">Correctivo</option><option value="PREVENTIVO">Preventivo</option><option value="OTROS">Otros</option></select></label>
        </div>
      </div>
      <div className="calendar-legend"><span><i className="legend-corrective"/> Correctivo</span><span><i className="legend-preventive"/> Preventivo</span><span><i className="legend-other"/> Otros</span><span><i className="legend-mixed"/> Varios tipos</span><span className="calendar-legend-hint">Los puntos indican días con intervenciones</span></div>
      {error ? <div className="table-message"><strong>No se pudo cargar el calendario</strong><p>{error}</p></div> : <div className={`mini-month-grid ${loading ? 'calendar-loading-year' : ''}`}>
        {monthNames.map((_, month) => <MiniMonth key={`${year}-${month}`} year={year} month={month} eventsByDay={grouped} selectedDay={selectedDay} selectedMonth={selectedMonth} today={today} onSelect={date => { setSelectedMonth(date.getMonth()); setSelectedDay(date); }} onMonthSelect={month => { setSelectedMonth(month); setSelectedDay(null); }}/>) }
        {loading && <div className="calendar-year-loading">Cargando intervenciones del año…</div>}
      </div>}
    </section>
    <section className="panel calendar-monthly-panel"><div className="panel-heading"><div><h2>Intervenciones por máquina · {monthTitle(year, selectedMonth)}</h2><p className="muted">Correctivos, preventivos y otros del mes seleccionado.</p></div><div className="summary-date-picker"><label><span>Año</span><select aria-label="Año del calendario" value={year} onChange={event => setYear(Number(event.target.value))}>{(yearSummary?.years.length ? [...new Set([...yearSummary.years, year])].sort((a,b) => b-a) : [year]).map(item => <option value={item} key={item}>{item}</option>)}</select></label><label><span>Mes</span><select aria-label="Mes del resumen por máquina" value={selectedMonth} onChange={event => { setSelectedMonth(Number(event.target.value)); setSelectedDay(null); }}>{monthNames.map((month, index) => <option key={month} value={index}>{monthTitle(year, index)}</option>)}</select></label><span className="calendar-summary-icon"><BarChart3 size={16}/></span></div></div>
      {machineMonthlyTotal.corrective + machineMonthlyTotal.preventive + machineMonthlyTotal.other === 0 && <p className="calendar-month-empty">No hay intervenciones registradas en {monthNames[selectedMonth]} de {year} con los filtros actuales. Puedes elegir otro mes en el selector.</p>}
      <div className="table-scroll"><table className="data-table calendar-machine-summary-table"><thead><tr><th>MÁQUINA</th><th className="numeric-cell"><span className="summary-long">CORRECTIVOS</span><span className="summary-short">CORR.</span></th><th className="numeric-cell"><span className="summary-long">PREVENTIVOS</span><span className="summary-short">PREV.</span></th><th className="numeric-cell">OTROS</th><th className="numeric-cell">TOTAL</th></tr></thead><tbody>{machineCounts.map(item => <tr key={item.machine}><td><strong className="table-primary">{item.machine}</strong></td><td className="numeric-cell"><span className="monthly-count count-corrective">{item.corrective}</span></td><td className="numeric-cell"><span className="monthly-count count-preventive">{item.preventive}</span></td><td className="numeric-cell"><span className="monthly-count count-other">{item.other}</span></td><td className="numeric-cell"><strong>{item.corrective + item.preventive + item.other}</strong></td></tr>)}</tbody><tfoot><tr><th>Total de {monthNames[selectedMonth]}</th><th className="numeric-cell">{machineMonthlyTotal.corrective}</th><th className="numeric-cell">{machineMonthlyTotal.preventive}</th><th className="numeric-cell">{machineMonthlyTotal.other}</th><th className="numeric-cell">{machineMonthlyTotal.corrective + machineMonthlyTotal.preventive + machineMonthlyTotal.other}</th></tr></tfoot></table></div>
    </section>
    <section className="panel calendar-summary-panel"><div className="panel-heading"><div><h2>Intervenciones por mes</h2><p className="muted">Distribución de correctivos, preventivos y otros según los filtros seleccionados.</p></div><span className="calendar-summary-icon"><BarChart3 size={16}/></span></div>{yearSummary ? <Suspense fallback={<div className="analytics-no-data">Preparando gráfica…</div>}><EChart option={annualOption} height={250} label={`Resumen mensual de mantenimiento para ${year}`}/></Suspense> : <div className="analytics-no-data">Cargando resumen anual…</div>}</section>
    {selectedDay && <section className="panel selected-day-panel"><div className="panel-heading"><div><h2>{selectedDay.toLocaleDateString('es-PE',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</h2><p className="muted">Detalle de las intervenciones registradas</p></div><button className="icon-button" aria-label="Cerrar fecha seleccionada" onClick={() => setSelectedDay(null)}>×</button></div>{selectedEvents.length ? <div className="day-event-list">{selectedEvents.map(item => <article key={item.id} className="day-event-card"><span className="day-event-icon"><Clock3 size={16}/></span><div><strong>{item.machine} · {item.type}</strong><p>{item.failure || 'Sin descripción de falla'}</p><small>{new Date(item.date).toLocaleTimeString('es-PE',{hour:'2-digit',minute:'2-digit'})} · {item.severity} · {item.state} · Reporte {item.report || item.id}</small></div></article>)}</div> : <div className="empty-day">No hay intervenciones registradas para este día.</div>}</section>}
  </>;
}
