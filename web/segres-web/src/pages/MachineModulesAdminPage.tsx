import { useEffect, useMemo, useState } from 'react';
import { Boxes, Check, ChevronLeft, ChevronRight, CircleHelp, MapPin, Pencil, Plus, Power, PowerOff, Search, X } from 'lucide-react';
import './MachineModulesAdminPage.css';

type ModuleItem = { id: number; name: string; code: string | null; active: boolean };
type Machine = { id: number; code: string; name: string; serial: string | null; model: string | null; active: boolean; site: string; modules: ModuleItem[] };
type Draft = { id: number | null; name: string; code: string };
type Confirmation = { kind: 'save'; draft: Draft } | { kind: 'status'; module: ModuleItem; active: boolean };
const isStandby = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f\s_-]/g, '').toLocaleUpperCase('es') === 'STANDBY';

async function csrf() {
  const response = await fetch('/api/auth/csrf');
  if (!response.ok) throw new Error('La sesión venció. Inicia sesión nuevamente.');
  return (await response.json() as { token: string }).token;
}

export default function MachineModulesAdminPage() {
  const [machines, setMachines] = useState<Machine[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [modulePage, setModulePage] = useState(1);
  const [siteFilter, setSiteFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  async function load(keepSelection = true) {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/maquinas/modulos', { cache: 'no-store' });
      if (!response.ok) throw new Error('No se pudo cargar el catálogo de máquinas y módulos.');
      const data = (await response.json() as Machine[]).filter(machine => !isStandby(machine.name));
      setMachines(data);
      if (!keepSelection || selectedId === null || !data.some(machine => machine.id === selectedId)) setSelectedId(data[0]?.id ?? null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Error al cargar el catálogo.'); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(false); }, []);
  const sites = useMemo(() => [...new Set(machines.map(machine => machine.site))].sort((a, b) => a.localeCompare(b, 'es')), [machines]);
  const filteredMachines = useMemo(() => machines.filter(machine =>
    (!siteFilter || machine.site === siteFilter) &&
    (!search || `${machine.name} ${machine.code} ${machine.serial ?? ''} ${machine.model ?? ''}`.toLocaleLowerCase('es').includes(search.toLocaleLowerCase('es')))
  ), [machines, siteFilter, search]);
  const selected = filteredMachines.find(machine => machine.id === selectedId) ?? filteredMachines[0] ?? null;
  const pageSize = 5;
  const moduleTotalPages = Math.max(1, Math.ceil((selected?.modules.length ?? 0) / pageSize));
  const visibleModules = selected?.modules.slice((modulePage - 1) * pageSize, modulePage * pageSize) ?? [];

  function openNew() { setDraft({ id: null, name: '', code: '' }); setError(''); }
  function openEdit(module: ModuleItem) { setDraft({ id: module.id, name: module.name, code: module.code ?? '' }); setError(''); }

  async function performConfirmation() {
    if (!confirmation || !selected) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrf();
      let url: string; let method: string; let body: object;
      if (confirmation.kind === 'save') {
        const item = confirmation.draft;
        url = item.id === null ? `/api/maquinas/${selected.id}/modulos` : `/api/maquinas/modulos/${item.id}`;
        method = item.id === null ? 'POST' : 'PUT'; body = { name: item.name.trim(), code: item.code.trim() || null };
      } else {
        url = `/api/maquinas/modulos/${confirmation.module.id}/estado`; method = 'PUT'; body = { active: confirmation.active };
      }
      const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: JSON.stringify(body) });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { message?: string; title?: string };
        throw new Error(result.message ?? result.title ?? 'No se pudo guardar el módulo.');
      }
      if (confirmation.kind === 'save' && confirmation.draft.id === null)
        setModulePage(Math.floor((selected.modules.length) / pageSize) + 1);
      setDraft(null); setConfirmation(null); setNotice(confirmation.kind === 'save' ? confirmation.draft.id === null ? 'Módulo agregado correctamente.' : 'Módulo actualizado correctamente.' : confirmation.active ? 'Módulo activado correctamente.' : 'Módulo desactivado. Su historial se conserva.');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar el cambio.'); }
    finally { setBusy(false); }
  }

  return <>
    <div className="welcome-row"><div><p className="eyebrow">ADMINISTRACIÓN DE ACTIVOS</p><h1>Módulos por máquina</h1><p className="muted">Agrega, edita o desactiva módulos sin borrar su historial.</p></div><button type="button" className="button button-primary" disabled={!selected?.active} onClick={openNew}><Plus size={15}/> Agregar módulo</button></div>
    {notice && <div className="module-admin-notice" role="status"><Check size={16}/>{notice}<button type="button" aria-label="Cerrar aviso" onClick={() => setNotice('')}><X size={15}/></button></div>}
    {error && <div className="inline-error module-admin-error" role="alert">{error}</div>}
    <section className="panel module-admin-filter"><label className="table-search"><Search size={15}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar máquina, serie o modelo" aria-label="Buscar máquina, serie o modelo"/></label><label className="machine-site-filter"><MapPin size={15}/><select value={siteFilter} onChange={event => { setSiteFilter(event.target.value); setSelectedId(null); }} aria-label="Filtrar por sede"><option value="">Todas las sedes</option>{sites.map(site => <option key={site} value={site}>{site}</option>)}</select></label></section>
    {loading ? <section className="panel machine-modules-loading">Cargando catálogo…</section> : !filteredMachines.length ? <section className="panel machine-modules-empty"><Boxes size={22}/><strong>No hay máquinas para mostrar</strong><p>Revisa el filtro o el registro de máquinas.</p></section> : <div className="machine-modules-layout">
      <aside className="panel machine-picker"><div className="machine-picker-heading"><strong>Máquinas</strong><span>{filteredMachines.length}</span></div><div className="machine-picker-list">{filteredMachines.map(machine => <button type="button" key={machine.id} className={`machine-picker-item ${selected?.id === machine.id ? 'selected' : ''}`} onClick={() => { setSelectedId(machine.id); setModulePage(1); }}><span className="machine-picker-icon"><Boxes size={17}/></span><span className="machine-picker-copy"><strong>{machine.name}</strong><small>{machine.model || 'Modelo no registrado'} · {machine.site}</small></span><span className="machine-picker-count">{machine.modules.filter(module => module.active).length}</span></button>)}</div></aside>
      {selected && <section className="panel module-admin-list"><div className="module-admin-machine"><div className="machine-identity-icon"><Boxes size={21}/></div><div><p className="eyebrow">{selected.site}</p><h2>{selected.name}</h2><small>{selected.model || 'Modelo no registrado'} · Serie {selected.serial || '—'} · Código {selected.code}</small></div><span className={`status-pill ${selected.active ? 'status-active' : 'status-inactive'}`}><i/>{selected.active ? 'Activa' : 'Inactiva'}</span></div>
        {!selected.active && <div className="module-admin-hint"><CircleHelp size={15}/> Esta máquina está inactiva. Actívala desde Máquinas para agregar módulos.</div>}
        <div className="module-admin-table-wrap"><table className="data-table module-admin-table"><thead><tr><th>MÓDULO</th><th>CÓDIGO</th><th>ESTADO</th><th>ACCIONES</th></tr></thead><tbody>{visibleModules.map(module => <tr key={module.id}><td><strong>{module.name}</strong></td><td>{module.code || '—'}</td><td><span className={`status-pill ${module.active ? 'status-active' : 'status-inactive'}`}><i/>{module.active ? 'Activo' : 'Inactivo'}</span></td><td><div className="module-admin-actions"><button type="button" className="users-access-button user-edit-button" title="Editar módulo" aria-label={`Editar ${module.name}`} onClick={() => openEdit(module)}><Pencil size={14}/></button><button type="button" className={`users-access-button ${module.active ? 'user-delete-button' : 'user-edit-button'}`} title={module.active ? 'Desactivar módulo' : 'Activar módulo'} aria-label={`${module.active ? 'Desactivar' : 'Activar'} ${module.name}`} onClick={() => setConfirmation({ kind: 'status', module, active: !module.active })}>{module.active ? <Power size={14}/> : <PowerOff size={14}/>}</button></div></td></tr>)}{!selected.modules.length && <tr><td colSpan={4} className="users-admin-empty">Esta máquina aún no tiene módulos registrados.</td></tr>}</tbody></table></div>
        <div className="module-admin-pagination"><span>Mostrando {selected.modules.length ? (modulePage - 1) * pageSize + 1 : 0}–{Math.min(modulePage * pageSize, selected.modules.length)} de {selected.modules.length} módulos</span><div className="pagination"><button type="button" aria-label="Página anterior" disabled={modulePage <= 1} onClick={() => setModulePage(page => Math.max(1, page - 1))}><ChevronLeft size={15}/></button><span className="module-admin-page-number">{modulePage} de {moduleTotalPages}</span><button type="button" aria-label="Página siguiente" disabled={modulePage >= moduleTotalPages} onClick={() => setModulePage(page => Math.min(moduleTotalPages, page + 1))}><ChevronRight size={15}/></button></div></div>
      </section>}
    </div>}
    {draft && <div className="user-edit-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setDraft(null); }}><form className="user-edit-dialog" onSubmit={event => { event.preventDefault(); if (!draft.name.trim() || !selected) return; setConfirmation({ kind: 'save', draft }); }}><div className="user-edit-heading"><div><p className="eyebrow">{selected?.name} · {selected?.site}</p><h2>{draft.id === null ? 'Agregar módulo' : 'Editar módulo'}</h2><p className="muted">El módulo quedará vinculado exclusivamente a esta máquina.</p></div><button type="button" className="users-access-button" aria-label="Cerrar" disabled={busy} onClick={() => setDraft(null)}><X size={17}/></button></div><div className="user-edit-fields module-edit-fields"><label className="module-edit-name">Nombre del módulo<input required minLength={2} maxLength={120} autoFocus value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} placeholder="Ej. MX – Cleaning"/></label><label>Código (opcional)<input maxLength={50} value={draft.code} onChange={event => setDraft({ ...draft, code: event.target.value })} placeholder="Código del módulo"/></label></div><div className="user-edit-actions"><button type="button" className="button button-quiet" disabled={busy} onClick={() => setDraft(null)}>Cancelar</button><button className="button button-primary" disabled={busy || !draft.name.trim()}><Check size={15}/>Continuar</button></div></form></div>}
    {confirmation && <div className="user-edit-backdrop" role="presentation"><section className="user-edit-dialog module-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="module-confirm-title"><div className="user-edit-heading"><div><p className="eyebrow">CONFIRMAR CAMBIO</p><h2 id="module-confirm-title">{confirmation.kind === 'save' ? confirmation.draft.id === null ? 'Agregar módulo' : 'Guardar edición' : confirmation.active ? 'Activar módulo' : 'Desactivar módulo'}</h2></div><button type="button" className="users-access-button" aria-label="Cerrar" disabled={busy} onClick={() => setConfirmation(null)}><X size={17}/></button></div><p className="module-confirm-message">{confirmation.kind === 'save' ? <>¿Confirmas {confirmation.draft.id === null ? 'agregar' : 'actualizar'} el módulo <strong>{confirmation.draft.name}</strong> para <strong>{selected?.name}</strong>?</> : confirmation.active ? <>¿Confirmas activar <strong>{confirmation.module.name}</strong> para que esté disponible en esta máquina?</> : <>¿Confirmas desactivar <strong>{confirmation.module.name}</strong>? El módulo dejará de estar disponible para nuevos registros; su historial se conservará.</>}</p><div className="user-edit-actions"><button type="button" className="button button-quiet" disabled={busy} onClick={() => setConfirmation(null)}>Volver</button><button type="button" className="button button-primary" disabled={busy} onClick={() => void performConfirmation()}>{busy ? 'Guardando…' : 'Sí, confirmar'}</button></div></section></div>}
  </>;
}
