import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowDown, ArrowUp, CalendarDays, Check, CheckCheck, CheckCircle2, Circle, Pencil, Plus, Power, X } from 'lucide-react';
import './ProviderPlanPage.css';

type Machine = { id: number; name: string };
type Plan = { id: number; machineId: number; machine: string; provider: string; scheduledDate: string; scheduledTime: string; note: string | null; state: string };
type PlanForm = { machineId: string; provider: string; date: string; time: string; note: string };

const emptyForm: PlanForm = { machineId: '', provider: '', date: '', time: '09:00', note: '' };
const labelDate = (value: string) => new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value.slice(0, 10)}T12:00:00Z`));

async function csrf() {
  const response = await fetch('/api/auth/csrf');
  if (!response.ok) throw new Error('Tu sesión venció. Inicia sesión nuevamente.');
  return (await response.json() as { token: string }).token;
}

export default function ProviderPlanPage() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Plan | null>(null);
  const [form, setForm] = useState<PlanForm>(emptyForm);
  const [page, setPage] = useState(1);
  const [dateSort, setDateSort] = useState<'asc' | 'desc'>('desc');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const pageSize = 5;

  async function load() {
    setLoading(true); setError('');
    try {
      const response = await fetch(`/api/proveedor/planes?year=${year}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('No se pudo cargar el plan del proveedor. Verifica el permiso de administración y que estén instaladas las actualizaciones 024–026.');
      const result = await response.json() as { machines: Machine[]; plans: Plan[] };
      setMachines(result.machines); setPlans(result.plans);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo cargar el plan.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [year]);

  async function send(url: string, method: string, body: unknown) {
    setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrf();
      const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: JSON.stringify(body) });
      if (!response.ok) { const result = await response.json().catch(() => ({})) as { message?: string; title?: string }; throw new Error(result.message ?? result.title ?? 'No se pudo guardar el cambio.'); }
      await load(); return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar el cambio.'); return false; }
    finally { setBusy(false); }
  }

  function openNew() { setEditing(null); setForm({ ...emptyForm, machineId: machines[0] ? String(machines[0].id) : '' }); setFormOpen(true); setError(''); }
  function openEdit(plan: Plan) { setEditing(plan); setForm({ machineId: String(plan.machineId), provider: plan.provider, date: plan.scheduledDate, time: plan.scheduledTime, note: plan.note ?? '' }); setFormOpen(true); setError(''); }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const saved = await send(editing ? `/api/proveedor/planes/${editing.id}` : '/api/proveedor/planes', editing ? 'PUT' : 'POST', { machineId: Number(form.machineId), provider: form.provider, date: form.date, time: form.time, note: form.note || null });
    if (saved) { setFormOpen(false); setNotice(editing ? 'Fecha del proveedor actualizada.' : 'Fecha preventiva del proveedor registrada.'); }
  }
  async function toggleAttendance(plan: Plan) {
    const nextState = plan.state === 'Atendido' ? 'Programado' : 'Atendido';
    if (await send(`/api/proveedor/planes/${plan.id}/estado`, 'PUT', { state: nextState })) {
      setSelectedIds(current => { const next = new Set(current); next.delete(plan.id); return next; });
      setNotice(nextState === 'Atendido' ? 'Mantenimiento marcado como atendido.' : 'Mantenimiento marcado como pendiente.');
    }
  }
  async function markSelectedAttended() {
    const ids = [...selectedIds];
    if (!ids.length || !window.confirm(`¿Marcar ${ids.length} ${ids.length === 1 ? 'fecha como atendida' : 'fechas como atendidas'}?`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrf();
      const response = await fetch('/api/proveedor/planes/atendidos', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: JSON.stringify({ ids }) });
      const result = await response.json().catch(() => ({})) as { updatedCount?: number; message?: string; title?: string };
      if (!response.ok) throw new Error(result.message ?? result.title ?? 'No se pudieron actualizar las fechas seleccionadas.');
      setSelectedIds(new Set());
      await load();
      const count = result.updatedCount ?? 0;
      setNotice(count ? `${count} ${count === 1 ? 'fecha marcada' : 'fechas marcadas'} como atendida${count === 1 ? '' : 's'}.` : result.message ?? 'Las fechas seleccionadas ya estaban atendidas.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudieron actualizar las fechas seleccionadas.'); }
    finally { setBusy(false); }
  }
  async function toggleCancel(plan: Plan) {
    const nextState = plan.state === 'Cancelado' ? 'Programado' : 'Cancelado';
    if (!window.confirm(nextState === 'Cancelado' ? `¿Cancelar el plan preventivo de ${plan.machine} del ${labelDate(plan.scheduledDate)}?` : `¿Reactivar el plan preventivo de ${plan.machine}?`)) return;
    if (await send(`/api/proveedor/planes/${plan.id}/estado`, 'PUT', { state: nextState }))
      setNotice(nextState === 'Cancelado' ? 'Fecha del plan cancelada; su registro se conserva.' : 'Fecha del plan reactivada.');
  }

  const pageCount = Math.max(1, Math.ceil(plans.length / pageSize));
  const sortedPlans = useMemo(() => [...plans].sort((a, b) => {
    const order = a.scheduledDate.localeCompare(b.scheduledDate) || a.scheduledTime.localeCompare(b.scheduledTime) || a.id - b.id;
    return dateSort === 'asc' ? order : -order;
  }), [plans, dateSort]);
  const visible = useMemo(() => sortedPlans.slice((page - 1) * pageSize, page * pageSize), [sortedPlans, page]);
  const selectableVisible = visible.filter(plan => plan.state === 'Programado');
  const allVisibleSelected = selectableVisible.length > 0 && selectableVisible.every(plan => selectedIds.has(plan.id));
  useEffect(() => { setPage(1); }, [year, plans.length]);
  useEffect(() => { setSelectedIds(new Set()); }, [year]);

  return <section className="provider-page">
    <div className="welcome-row provider-heading"><div><p className="eyebrow">PLANIFICACIÓN PREVENTIVA</p><h1>Calendario del proveedor</h1><p className="muted">Registra las fechas por máquina y marca cada preventivo como atendido o pendiente.</p></div><button className="button button-primary" onClick={openNew} disabled={!machines.length}><Plus size={15}/> Agregar fecha</button></div>
    <section className="panel provider-info"><span className="provider-info-icon"><CalendarDays size={18}/></span><div><strong>El cumplimiento se verifica con el historial real</strong><p>El KPI reconoce un mantenimiento PREVENTIVO completado de la misma máquina y fecha. El estado manual sirve para el control del plan y no reemplaza ese registro.</p></div><label>Año<select value={year} onChange={event => setYear(Number(event.target.value))}>{Array.from({ length: 8 }, (_, index) => thisYear - 3 + index).map(value => <option key={value}>{value}</option>)}</select></label></section>
    {error && <div className="provider-message error" role="alert">{error}</div>}{notice && <div className="provider-message success" role="status"><Check size={15}/>{notice}</div>}
    <section className="panel provider-table-panel"><div className="panel-heading"><div><h2>Fechas programadas</h2><p className="muted">Plan preventivo informado por el proveedor · {year}</p></div><span className="provider-count">{plans.length} fechas</span></div>
      {selectedIds.size > 0 && <div className="provider-bulkbar"><span>{selectedIds.size} {selectedIds.size === 1 ? 'fecha seleccionada' : 'fechas seleccionadas'}</span><button className="button button-primary" type="button" onClick={() => void markSelectedAttended()} disabled={busy}><CheckCheck size={14}/> Marcar atendidas</button></div>}
      <div className="table-scroll"><table className="data-table provider-table"><thead><tr><th className="provider-select-cell"><input type="checkbox" aria-label="Seleccionar todas las fechas pendientes de esta página" title="Seleccionar fechas pendientes de esta página" checked={allVisibleSelected} disabled={!selectableVisible.length || loading} onChange={event => setSelectedIds(current => { const next = new Set(current); selectableVisible.forEach(plan => event.target.checked ? next.add(plan.id) : next.delete(plan.id)); return next; })}/></th><th><button className="provider-sort" type="button" onClick={() => { setDateSort(value => value === 'asc' ? 'desc' : 'asc'); setPage(1); }} aria-label={`Ordenar fecha ${dateSort === 'asc' ? 'descendente' : 'ascendente'}`} title="Ordenar por fecha">FECHA PROGRAMADA{dateSort === 'asc' ? <ArrowUp size={12}/> : <ArrowDown size={12}/>}</button></th><th>HORA</th><th>MÁQUINA</th><th>PROVEEDOR</th><th>ESTADO</th><th>ACCIONES</th></tr></thead><tbody>
        {loading ? <tr><td colSpan={7} className="provider-empty">Cargando fechas…</td></tr> : visible.length ? visible.map(plan => <tr key={plan.id}>
          <td className="provider-select-cell">{plan.state === 'Programado' && <input type="checkbox" aria-label={`Seleccionar fecha pendiente de ${plan.machine} del ${labelDate(plan.scheduledDate)}`} checked={selectedIds.has(plan.id)} onChange={event => setSelectedIds(current => { const next = new Set(current); event.target.checked ? next.add(plan.id) : next.delete(plan.id); return next; })}/>}</td>
          <td>{labelDate(plan.scheduledDate)}</td><td>{plan.scheduledTime}</td><td><strong className="table-primary">{plan.machine}</strong>{plan.note && <small className="provider-note">{plan.note}</small>}</td><td>{plan.provider}</td>
          <td><span className={`provider-status ${plan.state.toLowerCase()}`}><i/>{plan.state === 'Programado' ? 'Pendiente' : plan.state}</span></td>
          <td className="provider-actions"><button className="catalog-icon" title="Editar fecha" aria-label={`Editar fecha para ${plan.machine}`} onClick={() => openEdit(plan)}><Pencil size={14}/></button>{plan.state !== 'Cancelado' && <button className={`catalog-icon ${plan.state === 'Atendido' ? '' : 'provider-complete'}`} title={plan.state === 'Atendido' ? 'Marcar como pendiente' : 'Marcar como atendido'} aria-label={`${plan.state === 'Atendido' ? 'Marcar pendiente' : 'Marcar atendido'} ${plan.machine}`} onClick={() => void toggleAttendance(plan)} disabled={busy}>{plan.state === 'Atendido' ? <Circle size={14}/> : <CheckCircle2 size={14}/>}</button>}{plan.state !== 'Atendido' && <button className="catalog-icon" title={plan.state === 'Cancelado' ? 'Reactivar plan' : 'Cancelar plan'} aria-label={`${plan.state === 'Cancelado' ? 'Reactivar' : 'Cancelar'} plan ${plan.machine}`} onClick={() => void toggleCancel(plan)} disabled={busy}><Power size={14}/></button>}</td>
        </tr>) : <tr><td colSpan={7} className="provider-empty">No hay fechas preventivas programadas para {year}.</td></tr>}
      </tbody></table></div>
      <div className="provider-pager"><span>Mostrando {plans.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, plans.length)} de {plans.length} fechas</span><div><button disabled={page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))} aria-label="Página anterior">‹</button><strong>{page}</strong><span>de {pageCount}</span><button disabled={page >= pageCount} onClick={() => setPage(value => Math.min(pageCount, value + 1))} aria-label="Página siguiente">›</button></div></div>
    </section>

    {formOpen && <div className="provider-overlay" onMouseDown={event => { if (event.target === event.currentTarget) setFormOpen(false); }}><section className="provider-dialog" role="dialog" aria-modal="true" aria-labelledby="provider-dialog-title">
      <div className="provider-dialog-head"><div><p className="eyebrow">PROVEEDOR · MANTENIMIENTO PREVENTIVO</p><h2 id="provider-dialog-title">{editing ? 'Editar fecha programada' : 'Nueva fecha programada'}</h2></div><button className="catalog-icon" onClick={() => setFormOpen(false)} aria-label="Cerrar"><X size={17}/></button></div>
      <form className="provider-dialog-body" onSubmit={event => void submit(event)}><label className="provider-field">Máquina<select required value={form.machineId} onChange={event => setForm(value => ({ ...value, machineId: event.target.value }))}><option value="">Selecciona máquina</option>{machines.map(machine => <option key={machine.id} value={machine.id}>{machine.name}</option>)}</select></label><label className="provider-field">Proveedor<input required maxLength={120} value={form.provider} onChange={event => setForm(value => ({ ...value, provider: event.target.value }))} placeholder="Nombre del proveedor"/></label><label className="provider-field">Fecha preventiva<input type="date" required value={form.date} onChange={event => setForm(value => ({ ...value, date: event.target.value }))}/></label><label className="provider-field">Hora<input type="time" required value={form.time} onChange={event => setForm(value => ({ ...value, time: event.target.value }))}/></label><label className="provider-field">Nota (opcional)<input maxLength={500} value={form.note} onChange={event => setForm(value => ({ ...value, note: event.target.value }))} placeholder="Detalle o referencia"/></label><div className="provider-dialog-actions"><button type="button" className="button button-secondary" onClick={() => setFormOpen(false)}>Cancelar</button><button className="button button-primary" disabled={busy}><Check size={14}/>{editing ? 'Guardar cambios' : 'Registrar fecha'}</button></div></form>
    </section></div>}
  </section>;
}
