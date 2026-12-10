import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import './OkrPage.css';

type MachineModule = {
  machineId: number;
  machine: string;
  module: string;
  ordersWithFailure: number;
  repetitions: number;
  firstDate: string;
  lastDate: string;
};
type Data = { year: number; eligibleOrders: number; recognizedOrders: number; machineModules: MachineModule[] };

const number = (value: number) => value.toLocaleString('es-PE');
const date = (value: string) => value ? new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(value)) : '—';

export default function RepeatedModulesKpi() {
  const [data, setData] = useState<Data | null>(null);
  const [search, setSearch] = useState('');
  const [machine, setMachine] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const pageSize = 10;

  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError('');
    fetch('/api/analitica/okr-modulos-repetidos', { signal: abort.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('No se pudo cargar el conteo de módulos.');
        const payload = await response.json() as Data;
        if (!Array.isArray(payload.machineModules)) throw new Error('El API todavía no devuelve el resultado del KPI-5. Reinicia Segres.Api.');
        setData(payload);
      })
      .catch(cause => { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error de conexión.'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, []);

  const machines = useMemo(() => [...new Map((data?.machineModules ?? []).map(row => [row.machineId, row.machine])).entries()]
    .map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'es')), [data]);
  const rows = useMemo(() => (data?.machineModules ?? []).filter(row =>
    (!machine || String(row.machineId) === machine) &&
    `${row.machine} ${row.module}`.toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es'))
  ), [data, machine, search]);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const visibleRows = rows.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => setPage(1), [machine, search]);

  return <>
    <div className="welcome-row okr-welcome">
      <div><p className="eyebrow">KPI-V · ANÁLISIS DE MÓDULOS</p><h1>Fallos por máquina y módulo</h1><p className="muted">Conteo de reportes Correctivos y Otros del año 2026.</p></div>
      <span className="okr-period-tag">2026</span>
    </div>

    {error && <div className="table-message" role="alert"><strong>No se pudo cargar el análisis de módulos</strong><p>{error}</p></div>}

    <section className="panel okr-machine-panel okr-module-results">
      <div className="panel-heading">
        <div><h2>Reportes por máquina y módulo · {data?.year ?? 2026}</h2></div>
        <div className="okr-filters okr-module-filters">
          <label><span>Buscar máquina o módulo</span><div className="input-with-icon"><Search size={14}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Escribe para filtrar"/></div></label>
          <label><span>Máquina</span><select value={machine} onChange={event => setMachine(event.target.value)}><option value="">Todas las máquinas</option>{machines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        </div>
      </div>
      <div className="table-scroll"><table className="data-table okr-machine-table okr-module-results-table"><thead><tr><th>MÁQUINA</th><th>MÓDULO</th><th>REPORTES CON FALLA</th><th>REPETICIONES</th><th>PRIMERA FECHA</th><th>ÚLTIMA FECHA</th></tr></thead><tbody>
        {loading ? <tr><td colSpan={6}><div className="skeleton"/></td></tr> : visibleRows.length ? visibleRows.map(row => <tr key={`${row.machineId}-${row.module}`}><td><strong className="table-primary">{row.machine}</strong></td><td>{row.module}</td><td>{number(row.ordersWithFailure)}</td><td>{number(row.repetitions)}</td><td>{date(row.firstDate)}</td><td>{date(row.lastDate)}</td></tr>) : <tr><td colSpan={6}><div className="empty-table"><strong>{rows.length === 0 && (data?.machineModules.length ?? 0) > 0 ? 'No hay coincidencias para estos filtros' : 'No se reconocieron módulos en las fallas'}</strong><p>Verifica que “Falla encontrada” tenga encabezados MX y que los módulos estén registrados para cada máquina.</p></div></td></tr>}
      </tbody></table></div>
      <div className="table-footer"><span>Mostrando {rows.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, rows.length)} de {rows.length} combinaciones</span><div className="pagination"><button aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={16}/></button><span className="page-indicator"><span className="page-current">{page}</span><span className="page-count">de {pageCount}</span></span><button aria-label="Página siguiente" disabled={page >= pageCount} onClick={() => setPage(value => Math.min(pageCount, value + 1))}><ChevronRight size={16}/></button></div></div>
    </section>
  </>;
}
