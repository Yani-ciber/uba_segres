import { useEffect, useState } from 'react';
import { Search, SlidersHorizontal, Boxes, ChevronLeft, ChevronRight, Plus, X, Pencil, Power, PowerOff } from 'lucide-react';
import './MachinesPage.css';

type Machine = { id: number; code: string; name: string; serial: string | null; model: string | null; site: string | null; siteId: number | null; manufacturer: string | null; counter: number | null; productionPerHour: number | null; counterUnit: string | null; critical: boolean; active: boolean; productionStartDate: string | null };
type Page = { items: Machine[]; page: number; pageSize: number; total: number };
type MachineSite = { id: number; code: string; name: string };

export default function MachinesPage({ canCreate, canEdit }: { canCreate: boolean; canEdit: boolean }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [editing, setEditing] = useState<Machine | null>(null);
  const [pendingStatus, setPendingStatus] = useState<Machine | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [sites, setSites] = useState<MachineSite[]>([]);
  const [sitesLoading, setSitesLoading] = useState(false);
  const [sitesError, setSitesError] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true); setError('');
      try {
        const response = await fetch(`/api/maquinas?q=${encodeURIComponent(search)}&page=${page}&pageSize=5`, { signal: abort.signal });
        if (!response.ok) throw new Error(response.status === 500 ? 'No se pudo consultar la base de datos. Verifica la configuración del entorno.' : 'No se pudo cargar el padrón de máquinas.');
        setData(await response.json() as Page);
      } catch (cause) {
        if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error de conexión.');
      } finally { if (!abort.signal.aborted) setLoading(false); }
    }, 220);
    return () => { window.clearTimeout(timer); abort.abort(); };
  }, [search, page, refreshKey]);

  useEffect(() => {
    if (!formOpen) return;
    const abort = new AbortController();
    setSitesLoading(true); setSitesError('');
    fetch('/api/maquinas/sedes', { signal: abort.signal }).then(async response => {
      if (!response.ok) {
        if (response.status === 401) throw new Error('Tu sesión venció. Vuelve a iniciar sesión para cargar las sedes.');
        if (response.status === 403) throw new Error('Tu usuario no tiene permiso para consultar las máquinas.');
        if (response.status === 404) throw new Error('El API que está ejecutándose no incluye la consulta de sedes. Detén el API y vuelve a iniciarlo desde Modern.');
        if (response.status >= 500) throw new Error('El API no pudo consultar las sedes en SQL Server. Revisa la conexión y el registro del API.');
        throw new Error(`No se pudieron cargar las sedes activas (HTTP ${response.status}).`);
      }
      setSites(await response.json() as MachineSite[]);
    }).catch(cause => { if (!abort.signal.aborted) setSitesError(cause instanceof Error ? cause.message : 'No se pudieron cargar las sedes.'); })
      .finally(() => { if (!abort.signal.aborted) setSitesLoading(false); });
    return () => abort.abort();
  }, [formOpen]);

  async function createMachine(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setFormError('');
    const form = new FormData(event.currentTarget);
    try {
      const csrfResponse = await fetch('/api/auth/csrf');
      if (!csrfResponse.ok) throw new Error('No se pudo validar la sesión.');
      const { token } = await csrfResponse.json() as { token: string };
      const response = await fetch(editing ? `/api/maquinas/${editing.id}` : '/api/maquinas', {
        method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ code: form.get('code'), name: form.get('name'), siteId: Number(form.get('siteId')), model: form.get('model'), serial: form.get('serial'), manufacturer: form.get('manufacturer'), counter: form.get('counter') ? Number(form.get('counter')) : null, productionPerHour: form.get('productionPerHour') ? Number(form.get('productionPerHour')) : null, counterUnit: form.get('counterUnit'), critical: form.get('critical') === 'on', productionStartDate: form.get('productionStartDate') || null }),
      });
      if (response.status === 409) throw new Error('Ya existe una máquina con ese código.');
      if (!response.ok) { const body = await response.json().catch(() => ({})) as { message?: string; title?: string }; throw new Error(body.message ?? body.title ?? (editing ? 'No se pudo actualizar la máquina.' : 'No se pudo guardar la máquina. Revisa los datos ingresados.')); }
      setFormOpen(false); setEditing(null); setPage(1); setSearch(''); setRefreshKey(value => value + 1);
    } catch (cause) { setFormError(cause instanceof Error ? cause.message : 'Error de conexión.'); }
    finally { setSaving(false); }
  }

  async function setMachineActive(machine: Machine) {
    setStatusBusy(true); setActionError('');
    try {
      const csrfResponse = await fetch('/api/auth/csrf');
      if (!csrfResponse.ok) throw new Error('No se pudo validar la sesión.');
      const { token } = await csrfResponse.json() as { token: string };
      const response = await fetch(`/api/maquinas/${machine.id}/estado`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ active: !machine.active }),
      });
      if (!response.ok) throw new Error(`No se pudo ${machine.active ? 'desactivar' : 'activar'} la máquina.`);
      setPendingStatus(null); setRefreshKey(value => value + 1);
    } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'No se pudo cambiar el estado.'); }
    finally { setStatusBusy(false); }
  }

  function openEdit(machine: Machine) {
    setEditing(machine); setFormError(''); setFormOpen(true);
  }

  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const start = data && data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const end = data ? Math.min(data.page * data.pageSize, data.total) : 0;
  return <>
    <div className="welcome-row"><div><p className="eyebrow">GESTIÓN DE ACTIVOS</p><h1>Máquinas</h1><p className="muted">Padrón de equipos físicos registrados en la empresa.</p></div>{canCreate && <button className="button button-primary" onClick={() => { setEditing(null); setFormError(''); setFormOpen(true); }}><Plus size={16}/> Nueva máquina</button>}</div>
    <section className="panel machine-panel"><div className="panel-heading machine-toolbar"><div><h2>Padrón de máquinas</h2><p className="muted">Consulta, estado y datos técnicos de los activos.</p></div><div className="table-actions"><label className="table-search"><Search size={16}/><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Buscar por nombre, código o serie"/></label><button className="filter-button" disabled><SlidersHorizontal size={16}/><span>Filtros</span></button></div></div>
      {actionError && <div className="form-error machine-action-error" role="alert">{actionError}</div>}
      {error ? <div className="table-message"><strong>No se pudo conectar</strong><p>{error}</p></div> : <div className="table-scroll"><table className="data-table machine-table"><thead><tr><th>Máquina</th><th>Serie</th><th>Modelo</th><th>Inicio producción</th><th>Sede</th><th>Contador</th><th>Producción por hora</th>{canEdit && <th>Acciones</th>}<th>Estado</th></tr></thead><tbody>{loading ? Array.from({ length: 5 }, (_, i) => <tr key={i}><td colSpan={canEdit ? 9 : 8}><div className="skeleton"/></td></tr>) : data?.items.length ? data.items.map(machine => <tr key={machine.id}><td><span className="machine-name"><span className="table-machine-icon"><Boxes size={16}/></span><span><strong>{machine.name}</strong><small>{machine.critical ? 'Activo crítico' : 'Activo de producción'}</small></span></span></td><td><strong className="code-text">{machine.serial || '—'}</strong></td><td>{machine.model || '—'}</td><td>{machine.productionStartDate ? new Date(`${machine.productionStartDate.slice(0, 10)}T12:00:00`).toLocaleDateString('es-PE') : '—'}</td><td>{machine.site || '—'}</td><td>{machine.counter?.toLocaleString('es-PE') ?? '—'}{machine.counterUnit ? <small className="machine-counter-unit"> {machine.counterUnit}</small> : null}</td><td>{machine.productionPerHour?.toLocaleString('es-PE', { maximumFractionDigits: 2 }) ?? '—'}{machine.productionPerHour != null && <> <small className="machine-counter-unit">unidades/h</small></>}</td>{canEdit && <td><div className="machine-row-actions"><button type="button" className="machine-icon-action" title="Editar máquina" aria-label={`Editar máquina ${machine.name}`} onClick={() => openEdit(machine)}><Pencil size={15}/></button><button type="button" className={`machine-icon-action ${machine.active ? 'machine-deactivate-action' : 'machine-activate-action'}`} title={machine.active ? 'Desactivar máquina' : 'Activar máquina'} aria-label={`${machine.active ? 'Desactivar' : 'Activar'} máquina ${machine.name}`} onClick={() => { setActionError(''); setPendingStatus(machine); }}>{machine.active ? <Power size={16}/> : <PowerOff size={16}/>}</button></div></td>}<td><span className={`status-pill ${machine.active ? 'status-active' : 'status-inactive'}`}><i/>{machine.active ? 'Operativa' : 'Inactiva'}</span></td></tr>) : <tr><td colSpan={canEdit ? 9 : 8}><div className="empty-table"><span><Boxes size={19}/></span><strong>{search ? 'No hay coincidencias' : 'Aún no hay máquinas cargadas'}</strong><p>{search ? 'Prueba con otro nombre, código o número de serie.' : 'El padrón se mostrará después de integrar los datos existentes.'}</p></div></td></tr>}</tbody></table></div>}
      <div className="table-footer"><span>{data ? `Mostrando ${start}–${end} de ${data.total} máquinas` : 'Conectando con el padrón…'}</span><div className="pagination"><button aria-label="Página anterior" disabled={!data || data.page <= 1 || loading} onClick={() => setPage(current => Math.max(1, current - 1))}><ChevronLeft size={16}/></button><span className="page-indicator" aria-live="polite"><span className="page-current" aria-current="page">{data?.page ?? page}</span><span className="page-count">de {pageCount}</span></span><button aria-label="Página siguiente" disabled={!data || end >= data.total || loading} onClick={() => setPage(current => current + 1)}><ChevronRight size={16}/></button></div></div>
    </section>
    {formOpen && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) { setFormOpen(false); setEditing(null); } }}><form key={editing?.id ?? 'new'} className="form-modal" onSubmit={event => void createMachine(event)} role="dialog" aria-modal="true" aria-labelledby="machine-form-title"><div className="modal-heading"><div><p className="eyebrow">{editing ? 'ACTUALIZACIÓN DE ACTIVO' : 'REGISTRO DE ACTIVO'}</p><h2 id="machine-form-title">{editing ? 'Editar máquina' : 'Nueva máquina'}</h2></div><button type="button" className="modal-close" aria-label="Cerrar" onClick={() => { setFormOpen(false); setEditing(null); }}><X size={16}/></button></div>{formError && <div role="alert" className="form-error">{formError}</div>}{sitesError && <div role="alert" className="form-error">{sitesError}</div>}{!sitesLoading && !sitesError && !sites.length && <div role="alert" className="form-error">No hay sedes activas. Registra o activa una sede desde Catálogos antes de crear una máquina.</div>}<div className="form-grid"><label className="form-field">Código interno (opcional)<input name="code" maxLength={40} autoFocus defaultValue={editing?.code ?? ''} placeholder="Se genera automáticamente si lo dejas vacío"/></label><label className="form-field">Nombre<input name="name" required minLength={2} maxLength={120} defaultValue={editing?.name ?? ''} placeholder="Nombre del equipo"/></label><label className="form-field">Sede<select name="siteId" required defaultValue={editing?.siteId ?? ''} disabled={sitesLoading || !sites.length}><option value="">{sitesLoading ? 'Cargando sedes…' : 'Selecciona una sede'}</option>{sites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}</select></label><label className="form-field">Modelo<input name="model" maxLength={100} defaultValue={editing?.model ?? ''} placeholder="Modelo"/></label><label className="form-field">Número de serie<input name="serial" maxLength={100} defaultValue={editing?.serial ?? ''} placeholder="Serie"/></label><label className="form-field">Fabricante<input name="manufacturer" maxLength={100} defaultValue={editing?.manufacturer ?? ''} placeholder="Fabricante"/></label><label className="form-field">Contador actual<input name="counter" type="number" min="0" step="1" defaultValue={editing?.counter ?? ''} placeholder="Opcional"/></label><label className="form-field">Producción por hora (unidades)<input name="productionPerHour" type="number" min="0" step="0.01" defaultValue={editing?.productionPerHour ?? ""} placeholder="Opcional"/></label><label className="form-field">Inicio de producción<input name="productionStartDate" type="date" defaultValue={editing?.productionStartDate?.slice(0, 10) ?? ''}/></label><label className="form-field">Unidad del contador<input name="counterUnit" maxLength={30} defaultValue={editing?.counterUnit ?? ''} placeholder="Horas, ciclos…"/></label><label className="form-checkbox"><input name="critical" type="checkbox" defaultChecked={editing?.critical ?? false}/> <span>Equipo crítico</span></label></div><div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => { setFormOpen(false); setEditing(null); }}>Cancelar</button><button className="button button-primary" disabled={saving || sitesLoading || !sites.length}>{saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Registrar máquina'}</button></div></form></div>}
    {pendingStatus && <div className="modal-backdrop" role="presentation"><section className="machine-status-dialog" role="alertdialog" aria-modal="true" aria-labelledby="machine-status-title"><span className={`machine-status-dialog-icon ${pendingStatus.active ? 'machine-status-dialog-off' : 'machine-status-dialog-on'}`}>{pendingStatus.active ? <Power size={20}/> : <PowerOff size={20}/>}</span><h2 id="machine-status-title">{pendingStatus.active ? 'Desactivar máquina' : 'Activar máquina'}</h2><p>{pendingStatus.active ? `La máquina ${pendingStatus.name} dejará de aparecer como disponible para nuevos mantenimientos. Su historial se conservará.` : `La máquina ${pendingStatus.name} volverá a estar disponible para nuevos mantenimientos.`}</p>{actionError && <div className="form-error" role="alert">{actionError}</div>}<div className="modal-actions"><button type="button" className="button button-quiet" disabled={statusBusy} onClick={() => setPendingStatus(null)}>Cancelar</button><button type="button" className="button button-primary" disabled={statusBusy} onClick={() => void setMachineActive(pendingStatus)}>{statusBusy ? 'Guardando…' : pendingStatus.active ? 'Sí, desactivar' : 'Sí, activar'}</button></div></section></div>}
  </>;
}
