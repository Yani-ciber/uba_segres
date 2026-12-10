import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { CalendarDays, Check, Clock3, Pencil, Power, UserRoundX } from 'lucide-react';
import './ShiftCoveragePage.css';

type Shift = { id: number; dayOfWeek: number; code: string; name: string; start: string; end: string; endNextDay: boolean; active: boolean };
type Machine = { id: number; name: string; site: string };
type Absence = { id: number; machineId: number; machine: string; site: string; date: string; shiftCode: string; hours: number; reason: string; note: string | null; cancelled: boolean };
type Payload = { shifts: Shift[]; machines: Machine[]; absences: Absence[]; reasons: string[]; configured: boolean };
type AbsenceForm = { machineId: string; date: string; shiftCode: string; hours: string; reason: string; note: string };
const days = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const pageSize = 6;
const initialForm: AbsenceForm = { machineId: '', date: '', shiftCode: '', hours: '', reason: '', note: '' };
const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const shiftDuration = (shift: Shift) => {
  const [sh, sm] = shift.start.slice(0, 5).split(':').map(Number);
  const [eh, em] = shift.end.slice(0, 5).split(':').map(Number);
  return (eh * 60 + em - sh * 60 - sm + (shift.endNextDay ? 1440 : 0)) / 60;
};
async function csrf() {
  const response = await fetch('/api/auth/csrf');
  if (!response.ok) throw new Error('Tu sesión venció. Inicia sesión nuevamente.');
  return (await response.json() as { token: string }).token;
}
const dateLabel = (value: string) => new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
const datesForWeekday = (year: number, month: number, weekday: number) => Array.from({ length: new Date(year, month, 0).getDate() }, (_, index) => index + 1)
  .filter(day => ((new Date(year, month - 1, day).getDay() + 6) % 7) + 1 === weekday)
  .map(day => `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`);

async function responseError(response: Response, fallback: string) {
  if (response.status === 401) return 'Tu sesión venció. Inicia sesión nuevamente.';
  if (response.status === 403) return 'Tu usuario no tiene permiso para esta acción.';
  const body = await response.json().catch(() => ({})) as { message?: string; title?: string; detail?: string };
  return body.message ?? body.detail ?? body.title ?? `${fallback} (HTTP ${response.status}).`;
}

export default function ShiftCoveragePage() {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [shiftPage, setShiftPage] = useState(1);
  const [absencePage, setAbsencePage] = useState(1);
  const [editing, setEditing] = useState<Absence | null>(null);
  const [form, setForm] = useState<AbsenceForm>(initialForm);

  async function load() {
    setLoading(true); setError('');
    try {
      const response = await fetch(`/api/turnos?year=${year}&month=${month}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(await responseError(response, 'No se pudo consultar Turnos y cobertura'));
      setData(await response.json() as Payload);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo cargar el horario.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [year, month]);
  useEffect(() => { setShiftPage(1); setAbsencePage(1); setEditing(null); setForm(initialForm); }, [year, month]);

  const orderedShifts = useMemo(() => [...(data?.shifts ?? [])].sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.start.localeCompare(b.start)), [data]);
  const shiftPages = Math.max(1, Math.ceil(orderedShifts.length / pageSize));
  const visibleShifts = orderedShifts.slice((shiftPage - 1) * pageSize, shiftPage * pageSize);
  const absences = data?.absences ?? [];
  const absencePages = Math.max(1, Math.ceil(absences.length / pageSize));
  const visibleAbsences = absences.slice((absencePage - 1) * pageSize, absencePage * pageSize);
  const activeHoursPerWeek = orderedShifts.filter(row => row.active).reduce((total, row) => total + shiftDuration(row), 0);
  const activeAbsenceHours = absences.filter(row => !row.cancelled).reduce((total, row) => total + row.hours, 0);
  const isoWeekDay = form.date ? ((new Date(`${form.date}T12:00:00`).getDay() + 6) % 7) + 1 : 0;
  const availableShifts = orderedShifts.filter(row => row.dayOfWeek === isoWeekDay && row.active);
  const chosenShift = availableShifts.find(row => row.code === form.shiftCode);

  function startAbsence(absence?: Absence) {
    setEditing(absence ?? null);
    setForm(absence ? {
      machineId: String(absence.machineId), date: absence.date, shiftCode: absence.shiftCode,
      hours: String(absence.hours), reason: absence.reason, note: absence.note ?? ''
    } : {
      ...initialForm,
      machineId: String(data?.machines[0]?.id ?? ''),
      date: localDate().slice(0, 7) === `${year}-${String(month).padStart(2, '0')}` ? localDate() : `${year}-${String(month).padStart(2, '0')}-01`,
      reason: data?.reasons[0] ?? 'Ausencia'
    });
    setError(''); setNotice('');
  }
  function changeDate(date: string) {
    const weekday = ((new Date(`${date}T12:00:00`).getDay() + 6) % 7) + 1;
    const shift = orderedShifts.find(row => row.dayOfWeek === weekday && row.active);
    setForm(current => ({ ...current, date, shiftCode: shift?.code ?? '', hours: shift ? String(shiftDuration(shift)) : '' }));
  }
  async function saveSchedule() {
    if (orderedShifts.some(row => !row.start || !row.end || (row.start === row.end && !row.endNextDay))) {
      setError('Completa las horas de inicio y fin de todos los turnos.'); return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrf();
      const response = await fetch('/api/turnos/horario', {
        method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ year, month, shifts: orderedShifts.map(row => ({ dayOfWeek: row.dayOfWeek, code: row.code, start: row.start.slice(0, 5), end: row.end.slice(0, 5), endNextDay: row.endNextDay, active: row.active })) })
      });
      if (!response.ok) throw new Error(await responseError(response, 'No se pudo guardar el horario'))
      setData(current => current ? { ...current, year, month, configured: true, shifts: orderedShifts } : current);
      setNotice('Horario del mes guardado correctamente.'); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar el horario.'); }
    finally { setBusy(false); }
  }
  async function submitAbsence(event: FormEvent) {
    event.preventDefault();
    if (editing && !window.confirm(`¿Confirmas la actualización del registro sin operador de ${editing.machine} del ${dateLabel(editing.date)}?`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrf();
      const response = await fetch(editing ? `/api/turnos/sin-operador/${editing.id}` : '/api/turnos/sin-operador', {
        method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ machineId: Number(form.machineId), date: form.date, shiftCode: form.shiftCode, hours: Number(form.hours), reason: form.reason, note: form.note || null })
      });
      const result = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(result.message ?? 'No se pudo guardar el registro.');
      setForm(initialForm); setEditing(null); setNotice(editing ? 'Registro sin operador actualizado.' : 'Registro sin operador guardado.'); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar el registro.'); }
    finally { setBusy(false); }
  }
  async function cancelAbsence(absence: Absence) {
    if (!window.confirm(`¿Anular el registro de ${absence.machine} del ${dateLabel(absence.date)}? El registro se conservará en auditoría.`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrf();
      const response = await fetch(`/api/turnos/sin-operador/${absence.id}/anular`, { method: 'PUT', headers: { 'X-CSRF-TOKEN': token } });
      if (!response.ok) throw new Error('No se pudo anular el registro.');
      setNotice('Registro anulado; se conservó su historial.'); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo anular el registro.'); }
    finally { setBusy(false); }
  }

  return <section className="shift-page">
    <div className="welcome-row shift-heading"><div><p className="eyebrow">OPERACIÓN · HORARIOS Y COBERTURA</p><h1>Turnos y cobertura</h1><p className="muted">Administra el horario mensual y documenta cuándo una máquina no tuvo operador.</p></div><label className="shift-period"><span>Mes</span><select value={month} onChange={event => setMonth(Number(event.target.value))}>{['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Setiembre','Octubre','Noviembre','Diciembre'].map((name, index) => <option key={name} value={index + 1}>{name}</option>)}</select><span>Año</span><select value={year} onChange={event => setYear(Number(event.target.value))}>{Array.from({ length: 9 }, (_, index) => new Date().getFullYear() - 3 + index).map(value => <option key={value}>{value}</option>)}</select></label></div>

    <section className="panel shift-summary"><span className="shift-summary-icon"><Clock3 size={19}/></span><div><strong>El horario de referencia suma {activeHoursPerWeek.toLocaleString('es-PE', { maximumFractionDigits: 2 })} h por semana</strong><p>Mañana y tarde de lunes a sábado; noche con sus tramos de madrugada y cruces al día siguiente. Los horarios se pueden ajustar para cada mes.</p></div><span className="shift-count"><CalendarDays size={14}/>{activeAbsenceHours.toLocaleString('es-PE', { maximumFractionDigits: 2 })} h sin operador</span></section>

    {error && <div className="shift-message error" role="alert">{error}</div>}{notice && <div className="shift-message success" role="status"><Check size={15}/>{notice}</div>}

    <section className="panel shift-schedule-panel"><div className="panel-heading"><div><h2>Horario de {['','enero','febrero','marzo','abril','mayo','junio','julio','agosto','setiembre','octubre','noviembre','diciembre'][month]} {year}</h2><p className="muted">Plantilla editable de mañana, tarde y noche; los turnos nocturnos pueden terminar al día siguiente.</p></div><button className="button button-primary" type="button" disabled={busy || loading} onClick={() => void saveSchedule()}><Check size={15}/>Guardar horario</button></div>
      {!data?.configured && !loading && <div className="shift-inline-note">Se muestra el horario de referencia. Al guardarlo, quedará configurado para este mes.</div>}
      <div className="table-scroll"><table className="data-table shift-schedule-table"><thead><tr><th>DÍA</th><th>FECHAS DEL MES</th><th>TURNO</th><th>INICIO</th><th>FIN</th><th>TERMINA AL DÍA SIGUIENTE</th><th>ACTIVO</th></tr></thead><tbody>
        {loading ? <tr><td colSpan={7}><div className="skeleton"/></td></tr> : visibleShifts.map(row => <tr key={`${row.dayOfWeek}-${row.code}`}><td>{days[row.dayOfWeek]}</td><td className="shift-date-list">{datesForWeekday(year, month, row.dayOfWeek).join(' · ')}</td><td><span className={`shift-tag ${row.code.startsWith('NOCHE') ? 'night' : ''}`}>{row.name}</span></td><td><input aria-label={`${days[row.dayOfWeek]} ${row.name}: inicio`} type="time" step="60" value={row.start.slice(0, 5)} onChange={event => setData(current => current ? { ...current, shifts: current.shifts.map(item => item.dayOfWeek === row.dayOfWeek && item.code === row.code ? { ...item, start: event.target.value } : item) } : current)}/></td><td><input aria-label={`${days[row.dayOfWeek]} ${row.name}: fin`} type="time" step="60" value={row.end.slice(0, 5)} onChange={event => setData(current => current ? { ...current, shifts: current.shifts.map(item => item.dayOfWeek === row.dayOfWeek && item.code === row.code ? { ...item, end: event.target.value } : item) } : current)}/></td><td><label className="shift-check"><input type="checkbox" checked={row.endNextDay} onChange={event => setData(current => current ? { ...current, shifts: current.shifts.map(item => item.dayOfWeek === row.dayOfWeek && item.code === row.code ? { ...item, endNextDay: event.target.checked } : item) } : current)}/><span>Sí</span></label></td><td><label className="shift-check"><input type="checkbox" checked={row.active} onChange={event => setData(current => current ? { ...current, shifts: current.shifts.map(item => item.dayOfWeek === row.dayOfWeek && item.code === row.code ? { ...item, active: event.target.checked } : item) } : current)}/><span>{row.active ? 'Activo' : 'Inactivo'}</span></label></td></tr>)}
      </tbody></table></div>
      <div className="table-footer"><span>Mostrando {orderedShifts.length ? (shiftPage - 1) * pageSize + 1 : 0}–{Math.min(shiftPage * pageSize, orderedShifts.length)} de {orderedShifts.length} tramos del horario</span><div className="pagination"><button aria-label="Página anterior" disabled={shiftPage <= 1} onClick={() => setShiftPage(value => Math.max(1, value - 1))}>‹</button><span className="page-indicator"><span className="page-current">{shiftPage}</span><span className="page-count">de {shiftPages}</span></span><button aria-label="Página siguiente" disabled={shiftPage >= shiftPages} onClick={() => setShiftPage(value => Math.min(shiftPages, value + 1))}>›</button></div></div>
    </section>

    <section className="panel shift-absence-panel"><div className="panel-heading"><div><h2>Ausencias de operador</h2><p className="muted">Registra las horas de un turno en que una máquina no pudo operar por falta de operador.</p></div><span className="shift-count"><UserRoundX size={14}/>{absences.length} registros</span></div>
      <form className="shift-absence-form" onSubmit={event => void submitAbsence(event)}><label>Fecha<input required type="date" value={form.date} min={`${year}-${String(month).padStart(2, '0')}-01`} max={`${year}-${String(month).padStart(2, '0')}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`} onChange={event => changeDate(event.target.value)}/></label><label>Máquina<select required value={form.machineId} onChange={event => setForm(current => ({ ...current, machineId: event.target.value }))}><option value="">Selecciona máquina</option>{data?.machines.map(machine => <option key={machine.id} value={machine.id}>{machine.name} · {machine.site}</option>)}</select></label><label>Turno<select required value={form.shiftCode} onChange={event => { const shift = availableShifts.find(item => item.code === event.target.value); setForm(current => ({ ...current, shiftCode: event.target.value, hours: shift ? String(shiftDuration(shift)) : '' })); }}><option value="">Selecciona turno</option>{availableShifts.map(shift => <option key={shift.code} value={shift.code}>{shift.name} · {shift.start.slice(0,5)}–{shift.end.slice(0,5)}{shift.endNextDay ? ' (+1 día)' : ''}</option>)}</select></label><label>Horas afectadas<input required type="number" min="0.01" max={chosenShift ? shiftDuration(chosenShift) : 24} step="0.01" value={form.hours} onChange={event => setForm(current => ({ ...current, hours: event.target.value }))}/></label><label>Motivo<select required value={form.reason} onChange={event => setForm(current => ({ ...current, reason: event.target.value }))}><option value="">Selecciona motivo</option>{data?.reasons.map(reason => <option key={reason}>{reason}</option>)}</select></label><label className="shift-note-field">Observación (opcional)<input maxLength={500} value={form.note} onChange={event => setForm(current => ({ ...current, note: event.target.value }))} placeholder="Referencia breve, sin datos médicos personales"/></label><div className="shift-form-actions">{editing && <button type="button" className="button button-secondary" onClick={() => startAbsence()}>Cancelar edición</button>}<button className="button button-primary" disabled={busy || loading || !form.date || !availableShifts.length}><Check size={15}/>{editing ? 'Guardar cambios' : 'Registrar ausencia'}</button></div></form>
      <div className="table-scroll"><table className="data-table shift-absence-table"><thead><tr><th>FECHA</th><th>MÁQUINA / SEDE</th><th>TURNO</th><th>HORAS</th><th>MOTIVO</th><th>OBSERVACIÓN</th><th>ESTADO</th><th>ACCIONES</th></tr></thead><tbody>
        {loading ? <tr><td colSpan={8}><div className="skeleton"/></td></tr> : visibleAbsences.length ? visibleAbsences.map(absence => <tr key={absence.id} className={absence.cancelled ? 'is-cancelled' : ''}><td>{dateLabel(absence.date)}</td><td><strong className="table-primary">{absence.machine}</strong><small className="shift-subtext">{absence.site}</small></td><td>{orderedShifts.find(shift => shift.code === absence.shiftCode)?.name ?? absence.shiftCode}</td><td>{absence.hours.toLocaleString('es-PE', { maximumFractionDigits: 2 })} h</td><td>{absence.reason}</td><td className="shift-note-cell" title={absence.note ?? ''}>{absence.note || '—'}</td><td><span className={`shift-status ${absence.cancelled ? 'cancelled' : 'registered'}`}>{absence.cancelled ? 'Anulado' : 'Registrado'}</span></td><td className="shift-actions">{!absence.cancelled && <><button type="button" className="catalog-icon" title="Editar registro" aria-label={`Editar registro de ${absence.machine}`} onClick={() => startAbsence(absence)}><Pencil size={14}/></button><button type="button" className="catalog-icon shift-cancel-icon" title="Anular registro" aria-label={`Anular registro de ${absence.machine}`} disabled={busy} onClick={() => void cancelAbsence(absence)}><Power size={14}/></button></>}</td></tr>) : <tr><td colSpan={8} className="shift-empty">No hay ausencias registradas para este mes.</td></tr>}
      </tbody></table></div>
      <div className="table-footer"><span>Mostrando {absences.length ? (absencePage - 1) * pageSize + 1 : 0}–{Math.min(absencePage * pageSize, absences.length)} de {absences.length} registros</span><div className="pagination"><button aria-label="Página anterior" disabled={absencePage <= 1} onClick={() => setAbsencePage(value => Math.max(1, value - 1))}>‹</button><span className="page-indicator"><span className="page-current">{absencePage}</span><span className="page-count">de {absencePages}</span></span><button aria-label="Página siguiente" disabled={absencePage >= absencePages} onClick={() => setAbsencePage(value => Math.min(absencePages, value + 1))}>›</button></div></div>
      <p className="shift-privacy-note">Registra únicamente la categoría del motivo. No ingreses diagnósticos ni otra información médica personal.</p>
    </section>
  </section>;
}
