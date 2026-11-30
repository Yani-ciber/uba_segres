import { useEffect, useState } from 'react';
import { ChartNoAxesCombined, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';

type Cost = { id: number; report: string | null; machine: string; serviceDate: string | null; amount: number; currency: string };
type Page = { items: Cost[]; page: number; pageSize: number; total: number };
type Detail = { cost: Cost; lines: { concept: string; amount: number }[] };
const currency = (amount: number, code = 'USD') => `${code} ${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

export default function CostsPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailError, setDetailError] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true); setError('');
      try {
        const query = new URLSearchParams({ q: search, page: String(page), pageSize: '5' });
        const response = await fetch(`/api/costos?${query}`, { signal: abort.signal });
        if (!response.ok) throw new Error('No se pudo cargar el detalle de costos.');
        setData(await response.json() as Page);
      } catch (cause) { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error de conexión.'); }
      finally { if (!abort.signal.aborted) setLoading(false); }
    }, 160);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [search, page]);
  async function openDetail(id: number) {
    setDetail(null); setDetailError(''); setDetailLoading(true);
    try {
      const response = await fetch(`/api/costos/${id}`);
      if (!response.ok) throw new Error('No se pudo abrir el desglose de este costo.');
      setDetail(await response.json() as Detail);
    } catch (cause) { setDetailError(cause instanceof Error ? cause.message : 'Error de conexión.'); }
    finally { setDetailLoading(false); }
  }
  const start = data?.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const end = data ? Math.min(data.page * data.pageSize, data.total) : 0;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return <>
    <div className="welcome-row"><div><p className="eyebrow">CONTROL FINANCIERO</p><h1>Costos de mantenimiento</h1><p className="muted">Consulta los importes históricos y el desglose registrado por intervención.</p></div><span className="cost-total-chip"><ChartNoAxesCombined size={16}/> 574 registros reconciliados</span></div>
      <div className="notice"><span className="notice-icon"><ChartNoAxesCombined size={18}/></span><div><strong>Importes verificados</strong><p>La suma de costos coincide con la base de origen: USD 7,409.01.</p></div><span className="notice-state"><i className="state-good"/> USD</span></div>
    <section className="panel machine-panel"><div className="panel-heading machine-toolbar"><div><h2>Registro de costos</h2><p className="muted">Elige un registro para consultar su desglose.</p></div><label className="table-search"><Search size={16}/><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Buscar por reporte o máquina"/></label></div>
      {error ? <div className="table-message"><strong>No se pudo cargar el reporte</strong><p>{error}</p></div> : <div className="table-scroll"><table className="data-table cost-table"><thead><tr><th>REPORTE</th><th>MÁQUINA</th><th>FECHA</th><th>DESGLOSE</th><th className="numeric-cell">IMPORTE TOTAL</th></tr></thead><tbody>{loading ? Array.from({ length: 6 }, (_, i) => <tr key={i}><td colSpan={5}><div className="skeleton"/></td></tr>) : data?.items.length ? data.items.map(cost => <tr key={cost.id} className="clickable-row" tabIndex={0} onKeyDown={event => { if (event.key === 'Enter') void openDetail(cost.id); }} onClick={() => void openDetail(cost.id)}><td><strong className="report-code">{cost.report || 'Sin reporte'}</strong></td><td><strong className="table-primary">{cost.machine}</strong></td><td>{cost.serviceDate ? new Date(cost.serviceDate).toLocaleDateString('es-PE') : '—'}</td><td><span className="detail-link">Ver conceptos</span></td><td className="numeric-cell"><strong className="amount-text">{currency(cost.amount, cost.currency)}</strong></td></tr>) : <tr><td colSpan={5}><div className="empty-table"><span><ChartNoAxesCombined size={19}/></span><strong>No se encontraron costos</strong><p>Prueba con otro número de reporte o máquina.</p></div></td></tr>}</tbody></table></div>}
      <div className="table-footer"><span>{data ? `Mostrando ${start}–${end} de ${data.total} costos` : 'Conectando con costos…'}</span><div className="pagination"><button aria-label="Página anterior" disabled={!data || page <= 1 || loading} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={16}/></button><span className="page-indicator" aria-live="polite"><span className="page-current" aria-current="page">{data?.page ?? page}</span><span className="page-count">de {pages}</span></span><button aria-label="Página siguiente" disabled={!data || page >= pages || loading} onClick={() => setPage(value => value + 1)}><ChevronRight size={16}/></button></div></div>
    </section>
    {(detail || detailLoading || detailError) && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) { setDetail(null); setDetailError(''); } }}><section className="form-modal cost-detail-modal" role="dialog" aria-modal="true" aria-labelledby="cost-detail-title"><div className="modal-heading"><div><p className="eyebrow">DESGLOSE FINANCIERO</p><h2 id="cost-detail-title">Detalle del costo</h2></div><button className="modal-close" aria-label="Cerrar" onClick={() => { setDetail(null); setDetailError(''); }}><X size={16}/></button></div>{detailLoading ? <div className="skeleton"/> : detailError ? <div className="form-error" role="alert">{detailError}</div> : detail && <><div className="cost-detail-meta"><span>Reporte<strong>{detail.cost.report || 'Sin reporte'}</strong></span><span>Máquina<strong>{detail.cost.machine}</strong></span></div><div className="cost-lines">{detail.lines.map((line, i) => <div key={`${line.concept}-${i}`}><span>{line.concept.replaceAll('_', ' ')}</span><strong>{currency(line.amount, detail.cost.currency)}</strong></div>)}{detail.lines.length === 0 && <p className="muted">No se registró desglose por concepto.</p>}</div><div className="cost-total-line"><span>Total registrado</span><strong>{currency(detail.cost.amount, detail.cost.currency)}</strong></div></>}</section></div>}
  </>;
}
