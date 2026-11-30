import { useEffect, useState, type FormEvent } from 'react';
import { ClipboardList, CheckCircle2, ChevronLeft, ChevronRight, Search, SlidersHorizontal, Wrench, Pencil, Trash2, X } from 'lucide-react';

type Maintenance = { id: number; code: string; machineId: number; typeId: number | null; severityId: number | null; machine: string; type: string; severity: string; state: string; requestedAt: string | null; startedAt: string | null; restartTime: string | null; finishedAt: string | null; failure: string | null; report: string | null; serial: string | null; model: string | null };
type Page = { items: Maintenance[]; page: number; pageSize: number; total: number };
type Options = { machines: { id: number; name: string }[]; types: { id: number; name: string }[]; severities: { id: number; name: string }[] };

function dateTime(value: string | null) {
  if (!value) return 'Fecha no registrada';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Fecha no registrada' : parsed.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
}

function toDisplayDate(value: string | null) {
  if (!value) return '';
  const [year, month, day] = value.slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : '';
}

function toIsoDate(value: string) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return null;
  const [, day, month, year] = match;
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (parsed.getUTCFullYear() !== Number(year) || parsed.getUTCMonth() !== Number(month) - 1 || parsed.getUTCDate() !== Number(day)) return null;
  return `${year}-${month}-${day}`;
}
const timeValue = (value: string | null) => value ? value.slice(11, 16) : '';
const clockValue = (value: string | null) => value ? (value.includes('T') ? value.slice(11, 16) : value.slice(0, 5)) : '';

function maintenanceTypeTone(value: string) {
  const type = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  if (type.includes('CORRECTIVO')) return 'maintenance-type-corrective';
  if (type.includes('PREVENTIVO')) return 'maintenance-type-preventive';
  return 'maintenance-type-other';
}

function maintenanceStateLabel(value: string) {
  return value === 'Registrado' ? 'Pendiente de cierre' : value;
}

export default function MaintenancesPage({ canCreate, canEdit, canDelete }: { canCreate: boolean; canEdit: boolean; canDelete: boolean }) {
  const [search, setSearch] = useState('');
  const [state, setState] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [options, setOptions] = useState<Options | null>(null);
  const [optionsError, setOptionsError] = useState('');
  const [createError, setCreateError] = useState('');
  const [createSuccess, setCreateSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [actionTarget, setActionTarget] = useState<Maintenance | null>(null);
  const [actionMode, setActionMode] = useState<'date' | 'delete' | null>(null);
  const [actionDate, setActionDate] = useState('');
  const [editMachineId, setEditMachineId] = useState('');
  const [editTypeId, setEditTypeId] = useState('');
  const [editSeverityId, setEditSeverityId] = useState('');
  const [editReport, setEditReport] = useState('');
  const [requestTime, setRequestTime] = useState('');
  const [arrivalTime, setArrivalTime] = useState('');
  const [restartTime, setRestartTime] = useState('');
  const [exitTime, setExitTime] = useState('');
  const [actionError, setActionError] = useState('');
  const [confirmAction, setConfirmAction] = useState(false);
  const [form, setForm] = useState({ machineId: '', typeId: '',  report: '', date: '', requestTime: '', arrivalTime: '', restartTime: '', exitTime: '' });

  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true); setError('');
      try {
        const query = new URLSearchParams({ q: search, state, page: String(page), pageSize: '5' });
        const response = await fetch(`/api/mantenimientos?${query}`, { signal: abort.signal });
        if (!response.ok) throw new Error('No se pudo consultar el historial de mantenimiento.');
        setData(await response.json() as Page);
      } catch (cause) {
        if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error de conexión.');
      } finally { if (!abort.signal.aborted) setLoading(false); }
    }, 180);
    return () => { window.clearTimeout(timer); abort.abort(); };
  }, [search, state, page, refreshKey]);

  useEffect(() => {
    const editing = actionMode === 'date' && actionTarget !== null;
    if (!createOpen && !editing) return;
    const abort = new AbortController();
    setOptions(null); setOptionsError('');
    fetch('/api/mantenimientos/opciones', { signal: abort.signal }).then(async response => {
      if (!response.ok) throw new Error('No se pudieron cargar las opciones del formulario.');
      setOptions(await response.json() as Options);
    }).catch(cause => { if (!abort.signal.aborted) setOptionsError(cause instanceof Error ? cause.message : 'Error de conexión.'); });
    return () => abort.abort();
  }, [createOpen, actionMode, actionTarget]);

  async function createMaintenance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setCreateError('');
    try {
      if (!form.machineId) throw new Error('Selecciona una máquina.');
      const isoDate = toIsoDate(form.date);
      if (!isoDate) throw new Error('Ingresa una fecha válida con formato dd/mm/aaaa.');
      const tokenResponse = await fetch('/api/auth/csrf');
      if (!tokenResponse.ok) throw new Error('No se pudo validar la solicitud segura.');
      const { token } = await tokenResponse.json() as { token: string };
      const response = await fetch('/api/mantenimientos', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ machineId: Number(form.machineId), typeId: Number(form.typeId), report: form.report || null, date: isoDate, requestTime: form.requestTime || null, arrivalTime: form.arrivalTime || null, restartTime: form.restartTime || null, exitTime: form.exitTime || null }),
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => null) as { title?: string; detail?: string; errors?: Record<string, string[]> } | null;
        const validationMessage = problem?.errors ? Object.values(problem.errors).flat()[0] : null;
        throw new Error(validationMessage || problem?.detail || problem?.title || 'No se pudo registrar el mantenimiento. Revisa los datos y vuelve a intentar.');
      }
      setCreateSuccess('El mantenimiento se registró correctamente.');
      setCreateOpen(false); setForm({ machineId: '', typeId: '',  report: '', date: '', requestTime: '', arrivalTime: '', restartTime: '', exitTime: '' });
      setRefreshKey(value => value + 1);
    } catch (cause) { setCreateError(cause instanceof Error ? cause.message : 'Error de conexión.'); }
    finally { setSaving(false); }
  }

  function submitRowAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!actionTarget || !actionMode) return;
    if (actionMode === 'date' && actionDate && !toIsoDate(actionDate)) {
      setActionError('Escribe una fecha válida con el formato dd/mm/aaaa.');
      return;
    }
    if (actionMode === 'date' && !actionDate && (requestTime || arrivalTime || restartTime || exitTime)) {
      setActionError('Registra la fecha para poder guardar las horas.');
      return;
    }
    setActionError(''); setConfirmAction(true);
  }

  async function persistRowAction() {
    if (!actionTarget || !actionMode) return;
    setSaving(true); setActionError('');
    try {
      const tokenResponse = await fetch('/api/auth/csrf');
      if (!tokenResponse.ok) throw new Error('No se pudo validar la solicitud segura.');
      const { token } = await tokenResponse.json() as { token: string };
      const response = await fetch(`/api/mantenimientos/${actionTarget.id}`, {
        method: actionMode === 'date' ? 'PUT' : 'DELETE',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        ...(actionMode === 'date' ? { body: JSON.stringify({ machineId: Number(editMachineId), typeId: editTypeId ? Number(editTypeId) : null, severityId: editSeverityId ? Number(editSeverityId) : null, date: actionDate ? toIsoDate(actionDate) : null, requestTime: requestTime || null, arrivalTime: arrivalTime || null, restartTime: restartTime || null, exitTime: exitTime || null, report: editReport || null }) } : {}),
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => null) as { title?: string } | null;
        throw new Error(problem?.title || (actionMode === 'date' ? 'No se pudieron guardar los cambios.' : 'No se pudo eliminar la orden.'));
      }
      setActionTarget(null); setActionMode(null); setConfirmAction(false); setRefreshKey(value => value + 1);
    } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Error de conexión.'); }
    finally { setSaving(false); }
  }

  const start = data && data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const end = data ? Math.min(data.page * data.pageSize, data.total) : 0;
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return <>
    {createSuccess && <div className="modal-backdrop maintenance-success-backdrop" role="presentation"><section className="maintenance-success-dialog" role="alertdialog" aria-modal="true" aria-labelledby="maintenance-success-title" aria-describedby="maintenance-success-message"><span className="maintenance-success-icon"><CheckCircle2 size={27}/></span><h2 id="maintenance-success-title">¡Registro exitoso!</h2><p id="maintenance-success-message">{createSuccess}</p><button type="button" className="button button-primary" autoFocus onClick={() => setCreateSuccess('')}>Aceptar</button></section></div>}
    <div className="welcome-row"><div><p className="eyebrow">OPERACIÓN Y CONFIABILIDAD</p><h1>Mantenimientos</h1><p className="muted">Historial verificado de intervenciones en las máquinas de la empresa.</p></div>{canCreate && <button className="button button-primary" onClick={() => { setCreateError(''); setCreateSuccess(''); setForm({ machineId: '', typeId: '',  report: '', date: '', requestTime: '', arrivalTime: '', restartTime: '', exitTime: '' }); setOptionsError(''); setOptions(null); setCreateOpen(true); }}><Wrench size={16}/> Nuevo mantenimiento</button>}</div>
    <div className="notice"><span className="notice-icon"><ClipboardList size={18}/></span><div><strong>Historial completo</strong><p>Los registros originales se conservan con sus reportes, fechas, contadores y detalles de intervención.</p></div><span className="notice-state"><i className="state-good"/> 1,388 registros migrados</span></div>
    <section className="panel machine-panel"><div className="panel-heading machine-toolbar"><div><h2>Registro de intervenciones</h2><p className="muted">Busca por reporte, máquina o descripción de falla.</p></div><div className="table-actions"><label className="table-search"><Search size={16}/><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Buscar en el historial"/></label><label className="filter-select"><SlidersHorizontal size={15}/><select aria-label="Filtrar por estado" value={state} onChange={event => { setState(event.target.value); setPage(1); }}><option value="">Todos los estados</option><option value="Completado">Completados</option><option value="Registrado">Pendientes de cierre</option></select></label></div></div>
      {error ? <div className="table-message"><strong>No se pudo cargar el historial</strong><p>{error}</p></div> : <div className="table-scroll"><table className="data-table maintenance-table"><thead><tr><th>REPORTE</th><th>MÁQUINA</th><th>TIPO</th><th>SEVERIDAD</th><th>FECHA</th><th>ESTADO</th>{(canEdit || canDelete) && <th>ACCIONES</th>}</tr></thead><tbody>{loading ? Array.from({ length: 6 }, (_, i) => <tr key={i}><td colSpan={canEdit || canDelete ? 7 : 6}><div className="skeleton"/></td></tr>) : data?.items.length ? data.items.map(item => <tr key={item.id}><td><span className="report-code">{item.report || (item.code.startsWith('LEGACY-') ? 'Sin reporte' : item.code)}</span></td><td><strong className="table-primary">{item.machine}</strong><small className="table-subtext">Serie: {item.serial || 'Sin registrar'} · Modelo: {item.model || 'Sin registrar'}</small></td><td><span className={`maintenance-type-pill ${maintenanceTypeTone(item.type)}`}>{item.type.toLocaleUpperCase('es-PE')}</span></td><td><span className="severity-text">{item.severity}</span></td><td>{dateTime(item.requestedAt)}</td><td><span className={`status-pill ${item.state === 'Completado' ? 'status-active' : 'status-pending'}`} title={item.state === 'Registrado' ? 'Orden ingresada; falta registrar su cierre de mantenimiento.' : undefined}><i/>{maintenanceStateLabel(item.state)}</span></td>{(canEdit || canDelete) && <td className="maintenance-row-actions">{canEdit && <button type="button" className="maintenance-icon-action" title="Editar mantenimiento" aria-label={`Editar mantenimiento ${item.machine} ${item.code}`} onClick={() => { setActionTarget(item); setActionMode('date'); setConfirmAction(false); setActionDate(toDisplayDate(item.requestedAt)); setEditMachineId(String(item.machineId)); setEditTypeId(item.typeId == null ? '' : String(item.typeId)); setEditSeverityId(item.severityId == null ? '' : String(item.severityId)); setEditReport(item.report || ''); setRequestTime(timeValue(item.requestedAt)); setArrivalTime(timeValue(item.startedAt)); setRestartTime(clockValue(item.restartTime)); setExitTime(timeValue(item.finishedAt)); setActionError(''); }}><Pencil size={15}/></button>}{canDelete && <button type="button" className="maintenance-icon-action maintenance-delete-action" title="Eliminar mantenimiento" aria-label={`Eliminar orden ${item.code}`} onClick={() => { setActionTarget(item); setActionMode('delete'); setConfirmAction(false); setActionError(''); }}><Trash2 size={15}/></button>}</td>}</tr>) : <tr><td colSpan={canEdit || canDelete ? 7 : 6}><div className="empty-table"><span><Wrench size={19}/></span><strong>{search ? 'No hay coincidencias' : 'No hay registros para este filtro'}</strong><p>Prueba con otro término o cambia el estado seleccionado.</p></div></td></tr>}</tbody></table></div>}
      <div className="table-footer"><span>{data ? `Mostrando ${start}–${end} de ${data.total} registros` : 'Conectando con el historial…'}</span><div className="pagination"><button aria-label="Página anterior" disabled={!data || data.page <= 1 || loading} onClick={() => setPage(current => Math.max(1, current - 1))}><ChevronLeft size={16}/></button><span className="page-indicator" aria-live="polite"><span className="page-current" aria-current="page">{data?.page ?? page}</span><span className="page-count">de {pageCount}</span></span><button aria-label="Página siguiente" disabled={!data || data.page >= pageCount || loading} onClick={() => setPage(current => current + 1)}><ChevronRight size={16}/></button></div></div>
    </section>
    {createOpen && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setCreateOpen(false); }}>
      <section className="form-modal create-maintenance-modal" role="dialog" aria-modal="true" aria-labelledby="new-maintenance-title">
        <div className="modal-heading"><div><p className="eyebrow">NUEVA INTERVENCIÓN</p><h2 id="new-maintenance-title">Registro de Mantenimiento</h2></div><button type="button" className="modal-close" aria-label="Cerrar" disabled={saving} onClick={() => setCreateOpen(false)}><X size={18}/></button></div>
        {optionsError ? <div className="form-error" role="alert">{optionsError}</div> : !options ? <p className="muted">Cargando máquinas y catálogos…</p> : <form onSubmit={createMaintenance}><div className="form-grid maintenance-create-grid">
          <label>Tipo mantenimiento<select required value={form.typeId} onChange={event => setForm({ ...form, typeId: event.target.value })}><option value="">-- Seleccione --</option>{options.types.map(item => <option key={item.id} value={item.id}>{item.name.toLocaleUpperCase('es-PE')}</option>)}</select></label>
          <label>Fecha<input type="text" inputMode="numeric" autoComplete="off" required maxLength={10} pattern="\d{2}/\d{2}/\d{4}" placeholder="dd/mm/aaaa" value={form.date} onChange={event => { const digits = event.target.value.replace(/\D/g, '').slice(0, 8); const formatted = digits.length > 4 ? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}` : digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits; setForm({ ...form, date: formatted }); }}/></label>
          <label>Reporte<input maxLength={60} value={form.report} onChange={event => setForm({ ...form, report: event.target.value })} placeholder="Ingrese número de reporte"/></label>
          <label>Máquina<select required value={form.machineId} onChange={event => setForm({ ...form, machineId: event.target.value })}><option value="">-- Seleccione --</option>{options.machines.map(machine => <option key={machine.id} value={machine.id}>{machine.name.toLocaleUpperCase('es-PE')}</option>)}</select></label>
          <label>Hora solicitud<input type="time" value={form.requestTime} onChange={event => setForm({ ...form, requestTime: event.target.value })}/></label>
          <label>Hora llegada<input type="time" value={form.arrivalTime} onChange={event => setForm({ ...form, arrivalTime: event.target.value })}/></label>
          <label>Hora reinicio<input type="time" value={form.restartTime} onChange={event => setForm({ ...form, restartTime: event.target.value })}/></label>
          <label>Hora salida<input type="time" value={form.exitTime} onChange={event => setForm({ ...form, exitTime: event.target.value })}/></label>
        </div>{createError && <div className="form-error" role="alert">{createError}</div>}<div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => setCreateOpen(false)}>Cancelar</button><button type="button" className="button button-quiet" disabled={saving} onClick={() => { setCreateError(''); setCreateSuccess(''); setForm({ machineId: '', typeId: '',  report: '', date: '', requestTime: '', arrivalTime: '', restartTime: '', exitTime: '' }); }}>Limpiar</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar registro'}</button></div></form>}
      </section>
    </div>}
    {actionTarget && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) { setActionTarget(null); setActionMode(null); setConfirmAction(false); } }}>
      <section className="form-modal maintenance-action-modal" role="dialog" aria-modal="true" aria-labelledby="maintenance-action-title">
        <div className="modal-heading"><div><p className="eyebrow">MANTENIMIENTO · {actionMode === 'date' ? 'EDITAR REGISTRO' : 'ELIMINAR REGISTRO'}</p><h2 id="maintenance-action-title">{confirmAction ? (actionMode === 'date' ? 'Confirmar edición' : 'Confirmar eliminación') : actionMode === 'date' ? (actionTarget.requestedAt ? 'Editar mantenimiento' : 'Completar datos del mantenimiento') : 'Eliminar mantenimiento'}</h2></div><button type="button" className="modal-close" aria-label="Cerrar" disabled={saving} onClick={() => { setActionTarget(null); setActionMode(null); setConfirmAction(false); }}><X size={18}/></button></div>
        {confirmAction ? <><div className="maintenance-confirmation"><strong>{actionMode === 'date' ? '¿Confirmas que deseas guardar estos datos?' : '¿Estás segura de que deseas eliminar este mantenimiento?'}</strong><p>{actionMode === 'date' ? `${actionTarget.machine} · ${actionDate || 'sin fecha'} · ${editReport || 'sin reporte'}` : `${actionTarget.code} · ${actionTarget.machine}. La eliminación solo procede si no hay información relacionada.`}</p></div>{actionError && <div className="form-error" role="alert">{actionError}</div>}<div className="modal-actions"><button type="button" className="button button-quiet" disabled={saving} onClick={() => { setConfirmAction(false); setActionError(''); }}>Volver</button><button type="button" className={`button ${actionMode === 'delete' ? 'button-danger' : 'button-primary'}`} disabled={saving} onClick={() => void persistRowAction()}>{saving ? 'Procesando…' : actionMode === 'date' ? 'Sí, guardar cambios' : 'Sí, eliminar'}</button></div></> : actionMode === 'date' ? <><p className="muted maintenance-action-description">Edita la información de la intervención. Las horas se conservan al cambiar la fecha.</p>{optionsError ? <div className="form-error" role="alert">{optionsError}</div> : !options ? <div className="piece-history-message">Cargando datos para editar…</div> : <form onSubmit={submitRowAction}><div className="form-grid maintenance-edit-grid"><label>Tipo de mantenimiento<select value={editTypeId} onChange={event => setEditTypeId(event.target.value)}><option value="">Sin tipo</option>{editTypeId && !options.types.some(item => String(item.id) === editTypeId) && <option value={editTypeId}>{actionTarget.type.toLocaleUpperCase('es-PE')} (actual)</option>}{options.types.map(item => <option key={item.id} value={item.id}>{item.name.toLocaleUpperCase('es-PE')}</option>)}</select></label><label>Fecha<input type="text" inputMode="numeric" autoComplete="off" maxLength={10} pattern="\d{2}/\d{2}/\d{4}" placeholder="dd/mm/aaaa" value={actionDate} onChange={event => { const digits = event.target.value.replace(/\D/g, '').slice(0, 8); const formatted = digits.length > 4 ? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}` : digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits; setActionDate(formatted); }}/></label><label>Reporte<input maxLength={60} value={editReport} onChange={event => setEditReport(event.target.value)} placeholder="Número de reporte"/></label><label>Máquina<select value={editMachineId} onChange={event => setEditMachineId(event.target.value)}>{!options.machines.some(item => String(item.id) === editMachineId) && <option value={editMachineId}>{actionTarget.machine} (actual)</option>}{options.machines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Hora solicitud<input type="time" value={requestTime} onChange={event => setRequestTime(event.target.value)}/></label><label>Hora llegada<input type="time" value={arrivalTime} onChange={event => setArrivalTime(event.target.value)}/></label><label>Hora reinicio<input type="time" value={restartTime} onChange={event => setRestartTime(event.target.value)}/></label><label>Hora salida<input type="time" value={exitTime} onChange={event => setExitTime(event.target.value)}/></label><label>Severidad<select value={editSeverityId} onChange={event => setEditSeverityId(event.target.value)}><option value="">Sin especificar</option>{options.severities.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>{actionError && <div className="form-error" role="alert">{actionError}</div>}<div className="modal-actions"><button type="button" className="button button-quiet" disabled={saving} onClick={() => { setActionTarget(null); setActionMode(null); setConfirmAction(false); }}>Cancelar</button><button type="submit" className="button button-primary" disabled={saving}>Continuar</button></div></form>}</> : <><p className="muted maintenance-action-description">Se eliminará {actionTarget.code}. Si tiene piezas, costos u otros detalles asociados, el sistema conservará la orden y te avisará.</p><form onSubmit={submitRowAction}><div className="modal-actions"><button type="button" className="button button-quiet" disabled={saving} onClick={() => { setActionTarget(null); setActionMode(null); setConfirmAction(false); }}>Cancelar</button><button type="submit" className="button button-danger" disabled={saving}>Continuar</button></div></form></>}
      </section>
    </div>}
  </>;
}
