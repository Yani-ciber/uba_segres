import { useEffect, useState } from 'react';
import { Boxes, ChevronLeft, ChevronRight, Search, PackageSearch, CircleDollarSign, Info } from 'lucide-react';
import './InventoryPage.css';

type Part = { id: number; code: string; name: string; unit: string; unitCost: number | null; currency: string; active: boolean; sourceDescription: string | null };
type Page = { items: Part[]; page: number; pageSize: number; total: number; balancesAvailable: boolean };
const money = (amount: number, currency: string) => `${currency} ${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

export default function InventoryPage() {
  const [query, setQuery] = useState(''); const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | null>(null); const [error, setError] = useState(''); const [loading, setLoading] = useState(true);
  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true); setError('');
      try {
        const params = new URLSearchParams({ q: query, page: String(page), pageSize: '5' });
        const response = await fetch(`/api/inventario?${params}`, { signal: abort.signal });
        if (!response.ok) throw new Error('No se pudo consultar el catálogo de repuestos.');
        setData(await response.json() as Page);
      } catch (cause) { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error de conexión.'); }
      finally { if (!abort.signal.aborted) setLoading(false); }
    }, 180);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [query, page]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const first = data?.total ? (data.page - 1) * data.pageSize + 1 : 0; const last = data ? Math.min(data.page * data.pageSize, data.total) : 0;
  return <>
    <div className="welcome-row"><div><p className="eyebrow">ALMACÉN Y REPUESTOS</p><h1>Catálogo de repuestos</h1><p className="muted">Piezas registradas y su costo unitario de referencia.</p></div><span className="cost-total-chip"><Boxes size={16}/>{data ? `${data.total} referencias` : 'Catálogo'}</span></div>
    <div className="notice"><span className="notice-icon"><Info size={18}/></span><div><strong>{data?.balancesAvailable ? 'Saldos disponibles' : 'Consulta de catálogo'}</strong><p>{data?.balancesAvailable ? 'Se encontraron saldos de inventario registrados.' : 'La base histórica no contiene saldos ni movimientos de stock; por eso se muestran solo datos confirmados del catálogo.'}</p></div><span className="notice-state"><i className={data?.balancesAvailable ? 'state-good' : ''}/>{data?.balancesAvailable ? 'Stock' : 'Solo catálogo'}</span></div>
    <section className="panel machine-panel"><div className="panel-heading machine-toolbar"><div><h2>Repuestos registrados</h2><p className="muted">Búsqueda por código, nombre o descripción.</p></div><label className="table-search"><Search size={16}/><input value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} placeholder="Buscar repuesto" aria-label="Buscar repuesto"/></label></div>
      {error ? <div className="table-message"><strong>No se pudo cargar el catálogo</strong><p>{error}</p></div> : <div className="table-scroll"><table className="data-table inventory-table"><thead><tr><th>CÓDIGO</th><th>REPUESTO</th><th>UNIDAD</th><th>COSTO UNITARIO</th><th>ESTADO</th></tr></thead><tbody>{loading ? Array.from({ length: 6 }, (_, index) => <tr key={index}><td colSpan={5}><div className="skeleton"/></td></tr>) : data?.items.length ? data.items.map(part => <tr key={part.id}><td><strong className="report-code">{part.code}</strong></td><td><span className="inventory-name"><span className="inventory-icon"><PackageSearch size={16}/></span><span><strong className="table-primary">{part.name}</strong>{part.sourceDescription && <small title={part.sourceDescription}>{part.sourceDescription}</small>}</span></span></td><td>{part.unit}</td><td>{part.unitCost == null ? <span className="muted">Sin costo</span> : <span className="inventory-price"><CircleDollarSign size={14}/>{money(part.unitCost, part.currency)}</span>}</td><td><span className={`status-pill ${part.active ? 'status-operational' : 'status-urgent'}`}>{part.active ? 'Activo' : 'Inactivo'}</span></td></tr>) : <tr><td colSpan={5}><div className="empty-table"><span><PackageSearch size={19}/></span><strong>No se encontraron repuestos</strong><p>Prueba con otro código o nombre.</p></div></td></tr>}</tbody></table></div>}
      <div className="table-footer"><span>{data ? `Mostrando ${first}–${last} de ${data.total} repuestos` : 'Conectando con el catálogo…'}</span><div className="pagination"><button aria-label="Página anterior" disabled={!data || page <= 1 || loading} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={16}/></button><span className="page-indicator" aria-live="polite"><span className="page-current" aria-current="page">{data?.page ?? page}</span><span className="page-count">de {pages}</span></span><button aria-label="Página siguiente" disabled={!data || page >= pages || loading} onClick={() => setPage(value => value + 1)}><ChevronRight size={16}/></button></div></div>
    </section>
  </>;
}
