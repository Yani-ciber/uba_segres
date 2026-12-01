import { useEffect, useState } from 'react';
import { CalendarDays, Check, CheckCircle2, FileSpreadsheet, MapPin, Pencil, Plus, Power, PowerOff, Puzzle, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import './CatalogsPage.css';

type Holiday = { date: string; name: string };
type Site = { id: number; code: string; name: string; active: boolean; machineCount: number };
type Module = { id: number; code: string | null; name: string; active: boolean };
type ImportRow = { rowNumber: number; key: string; name: string; code: string | null; status: string; message: string; date: string | null };
type ImportPreview = { rows: ImportRow[]; totalRows: number; newRows: number; updatedRows: number; duplicateRows: number; invalidRows: number };
type ImportResult = { insertedRows: number; updatedRows: number; duplicateRows: number; invalidRows: number; preview: ImportPreview };
type Tab = 'feriados' | 'sedes' | 'modulos';
type EditItem = { kind: 'holiday'; item: Holiday } | { kind: 'site'; item: Site } | { kind: 'module'; item: Module };

async function csrfToken() {
  const response = await fetch('/api/auth/csrf');
  if (!response.ok) throw new Error('La sesión venció. Vuelve a iniciar sesión.');
  return (await response.json() as { token: string }).token;
}

export default function CatalogsPage() {
  const [tab, setTab] = useState<Tab>('feriados');
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [modules, setModules] = useState<Module[]>([]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [holidayForm, setHolidayForm] = useState({ date: '', name: '' });
  const [siteForm, setSiteForm] = useState({ code: '', name: '' });
  const [moduleForm, setModuleForm] = useState({ code: '', name: '' });
  const [editing, setEditing] = useState<EditItem | null>(null);
  const [editFields, setEditFields] = useState({ date: '', code: '', name: '', active: true });
  const [confirmAction, setConfirmAction] = useState<{ title: string; message: string; run: () => void } | null>(null);
  const [importKind, setImportKind] = useState<'feriados' | 'modulos' | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importPage, setImportPage] = useState(1);

  async function load() {
    setLoading(true); setError('');
    try {
      const [holidayResponse, siteResponse, moduleResponse] = await Promise.all([
        fetch(`/api/catalogos/feriados?year=${year}`, { cache: 'no-store' }),
        fetch('/api/catalogos/sedes', { cache: 'no-store' }),
        fetch('/api/catalogos/modulos', { cache: 'no-store' }),
      ]);
      if ([holidayResponse, siteResponse, moduleResponse].some(response => !response.ok)) throw new Error('No se pudieron cargar los catálogos. Revisa que el permiso esté habilitado y que el API esté actualizado.');
      setHolidays(await holidayResponse.json() as Holiday[]);
      setSites(await siteResponse.json() as Site[]);
      setModules(await moduleResponse.json() as Module[]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los catálogos.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [year]);
  useEffect(() => { setPage(1); }, [tab, year]);

  async function send(url: string, method: string, body?: unknown) {
    setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrfToken();
      const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: body === undefined ? undefined : JSON.stringify(body) });
      if (!response.ok) { const result = await response.json().catch(() => ({})) as { message?: string }; throw new Error(result.message ?? 'No se pudo guardar el cambio.'); }
      await load(); setNotice('Cambios guardados correctamente.'); return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar el cambio.'); return false; }
    finally { setBusy(false); }
  }
  async function submitCatalogImport(action: 'previsualizar' | 'confirmar') {
    if (!importKind || !importFile) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrfToken();
      const formData = new FormData(); formData.append('archivo', importFile);
      const response = await fetch(`/api/catalogos/importar/${importKind}/${action}`, { method: 'POST', headers: { 'X-CSRF-TOKEN': token }, body: formData });
      if (!response.ok) { const body = await response.json().catch(() => ({})) as { message?: string; title?: string; detail?: string }; throw new Error(body.message ?? body.detail ?? body.title ?? 'No se pudo procesar el Excel.'); }
      const data = await response.json() as ImportPreview | ImportResult;
      if (action === 'previsualizar') { setImportPreview(data as ImportPreview); setImportResult(null); setImportPage(1); }
      else {
        const result = data as ImportResult;
        setImportPreview(result.preview); setImportResult(result);
        await load();
        setNotice(`Importación terminada: ${result.insertedRows} nuevos, ${result.updatedRows} actualizados, ${result.duplicateRows} duplicados y ${result.invalidRows} con error.`);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo procesar el Excel.'); }
    finally { setBusy(false); }
  }
  const dateLabel = (date: string) => new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
  const activeRows = tab === 'feriados' ? holidays : tab === 'sedes' ? sites : modules;
  const pageCount = Math.max(1, Math.ceil(activeRows.length / 5));
  const visibleRows = activeRows.slice((page - 1) * 5, page * 5);
  const importPageCount = Math.max(1, Math.ceil((importPreview?.rows.length ?? 0) / 5));
  const visibleImportRows = importPreview?.rows.slice((importPage - 1) * 5, importPage * 5) ?? [];
  useEffect(() => { if (page > pageCount) setPage(pageCount); }, [page, pageCount]);
  function pager(noun: string) {
    return <div className="catalog-pager"><span>Mostrando {activeRows.length ? (page - 1) * 5 + 1 : 0}–{Math.min(page * 5, activeRows.length)} de {activeRows.length} {noun}</span><div><button aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}>‹</button><strong>{page}</strong><span>de {pageCount}</span><button aria-label="Página siguiente" disabled={page >= pageCount} onClick={() => setPage(value => Math.min(pageCount, value + 1))}>›</button></div></div>;
  }
  function beginEdit(value: EditItem) {
    setEditing(value);
    setEditFields({ date: value.kind === 'holiday' ? value.item.date : '', code: value.kind === 'site' ? value.item.code : value.kind === 'module' ? value.item.code ?? '' : '', name: value.kind === 'holiday' ? value.item.name : value.kind === 'site' ? value.item.name : value.item.name, active: value.kind === 'site' || value.kind === 'module' ? value.item.active : true });
  }
  function ask(title: string, message: string, run: () => void) { setConfirmAction({ title, message, run }); }
  async function saveEdit() {
    if (!editing) return;
    const url = editing.kind === 'holiday' ? `/api/catalogos/feriados/${editing.item.date}` : editing.kind === 'site' ? `/api/catalogos/sedes/${editing.item.id}` : `/api/catalogos/modulos/${editing.item.id}`;
    const body = editing.kind === 'holiday' ? { date: editFields.date, name: editFields.name } : editing.kind === 'site' ? { name: editFields.name, active: editFields.active } : { code: editFields.code || null, name: editFields.name, active: editFields.active };
    if (await send(url, 'PUT', body)) setEditing(null);
  }

  return <div className="page-shell catalog-page">
    <header className="page-header"><div><p className="eyebrow">ADMINISTRACIÓN</p><h1>Catálogos del sistema</h1><p className="muted">Mantén feriados, sedes y módulos usados por la operación y facturación.</p></div><button className="button button-quiet" onClick={() => void load()} disabled={loading}><RefreshCw size={15}/>Actualizar</button></header>
    <div className="catalog-tabs" role="tablist">
      <button className={tab === 'feriados' ? 'selected' : ''} onClick={() => setTab('feriados')}><CalendarDays size={15}/>Feriados</button>
      <button className={tab === 'sedes' ? 'selected' : ''} onClick={() => setTab('sedes')}><MapPin size={15}/>Sedes</button>
      <button className={tab === 'modulos' ? 'selected' : ''} onClick={() => setTab('modulos')}><Puzzle size={15}/>Módulos</button>
    </div>
    {error && <div className="catalog-message error" role="alert">{error}</div>}{notice && <div className="catalog-message success" role="status">{notice}</div>}
    {tab === 'feriados' && <section className="panel catalog-panel"><div className="catalog-heading"><div><h2>Feriados</h2><p>Se usan para calcular la tarifa diaria aplicada a Stand By.</p></div><div className="catalog-heading-tools"><label>Año<select value={year} onChange={event => setYear(Number(event.target.value))}>{Array.from({ length: 9 }, (_, index) => new Date().getFullYear() - 3 + index).map(value => <option key={value}>{value}</option>)}</select></label><button type="button" className="button button-quiet" onClick={() => { setImportKind('feriados'); setImportFile(null); setImportPreview(null); setImportResult(null); setError(''); setNotice(''); }}><Upload size={14}/>Importar Excel</button></div></div>
      <form className="catalog-form holiday-form" onSubmit={event => { event.preventDefault(); void send('/api/catalogos/feriados', 'POST', { date: holidayForm.date, name: holidayForm.name }).then(ok => { if (ok) setHolidayForm({ date: '', name: '' }); }); }}><label>Fecha<input type="date" required value={holidayForm.date} onChange={event => setHolidayForm({ ...holidayForm, date: event.target.value })}/></label><label>Nombre del feriado<input required minLength={2} maxLength={150} placeholder="Ej. Combate de Angamos" value={holidayForm.name} onChange={event => setHolidayForm({ ...holidayForm, name: event.target.value })}/></label><button className="button button-primary" disabled={busy || !holidayForm.date || !holidayForm.name.trim()}><Plus size={15}/>Agregar</button></form>
      {loading ? <p className="catalog-empty">Cargando feriados…</p> : <><div className="table-scroll"><table className="data-table"><thead><tr><th>FECHA</th><th>FERIADO</th><th>ACCIONES</th></tr></thead><tbody>{visibleRows.map(value => { const item = value as Holiday; return <tr key={item.date}><td>{dateLabel(item.date)}</td><td>{item.name}</td><td className="catalog-actions"><button className="catalog-icon" title="Editar feriado" onClick={() => beginEdit({ kind: 'holiday', item })}><Pencil size={14}/></button><button className="catalog-icon danger" title="Eliminar feriado" aria-label={`Eliminar feriado ${item.name}`} disabled={busy} onClick={() => ask('Eliminar feriado', `¿Eliminar ${item.name} del ${dateLabel(item.date)}? Si existen mantenimientos asociados, el sistema protegerá su facturación.`, () => void send(`/api/catalogos/feriados/${item.date}`, 'DELETE'))}><Trash2 size={14}/></button></td></tr>; })}{!holidays.length && <tr><td colSpan={3} className="catalog-empty">No hay feriados registrados para {year}.</td></tr>}</tbody></table></div>{pager('feriados')}</>}
    </section>}
    {tab === 'sedes' && <section className="panel catalog-panel"><div className="catalog-heading"><div><h2>Sedes</h2><p>Las sedes con máquinas activas no pueden desactivarse hasta reasignarlas.</p></div></div>
      <form className="catalog-form" onSubmit={event => { event.preventDefault(); void send('/api/catalogos/sedes', 'POST', siteForm).then(ok => { if (ok) setSiteForm({ code: '', name: '' }); }); }}><label>Código<input required minLength={2} maxLength={30} placeholder="Ej. MIRAFLORES" value={siteForm.code} onChange={event => setSiteForm({ ...siteForm, code: event.target.value })}/></label><label>Nombre visible<input required minLength={2} maxLength={120} placeholder="Nombre de la sede" value={siteForm.name} onChange={event => setSiteForm({ ...siteForm, name: event.target.value })}/></label><button className="button button-primary" disabled={busy}><Plus size={15}/>Agregar sede</button></form>
      {loading ? <p className="catalog-empty">Cargando sedes…</p> : <><div className="table-scroll"><table className="data-table"><thead><tr><th>CÓDIGO</th><th>SEDE</th><th>MÁQUINAS</th><th>ESTADO</th><th>ACCIONES</th></tr></thead><tbody>{visibleRows.map(value => { const site = value as Site; return <tr key={site.id}><td><strong>{site.code}</strong></td><td>{site.name}</td><td>{site.machineCount}</td><td><span className={`status-pill ${site.active ? 'status-active' : 'status-inactive'}`}><i/>{site.active ? 'Activa' : 'Inactiva'}</span></td><td className="catalog-actions"><button className="catalog-icon" title="Editar sede" aria-label={`Editar sede ${site.name}`} onClick={() => beginEdit({ kind: 'site', item: site })}><Pencil size={14}/></button><button className="catalog-icon" title={site.active ? 'Desactivar sede' : 'Activar sede'} aria-label={`${site.active ? 'Desactivar' : 'Activar'} sede ${site.name}`} onClick={() => ask(`${site.active ? 'Desactivar' : 'Activar'} sede`, `¿${site.active ? 'Desactivar' : 'activar'} ${site.name}?${site.active && site.machineCount ? ` Tiene ${site.machineCount} máquina(s) asignada(s); primero reasígnalas.` : ''}`, () => void send(`/api/catalogos/sedes/${site.id}`, 'PUT', { name: site.name, active: !site.active }))}>{site.active ? <Power size={14}/> : <PowerOff size={14}/>}</button><button className="catalog-icon danger" title="Eliminar sede" aria-label={`Eliminar sede ${site.name}`} onClick={() => ask('Eliminar sede', `¿Eliminar ${site.name}? Solo podrá borrarse si no tiene máquinas asignadas.`, () => void send(`/api/catalogos/sedes/${site.id}`, 'DELETE'))}><Trash2 size={14}/></button></td></tr>; })}{!sites.length && <tr><td colSpan={5} className="catalog-empty">No hay sedes registradas.</td></tr>}</tbody></table></div>{pager('sedes')}</>}
    </section>}
    {tab === 'modulos' && <section className="panel catalog-panel"><div className="catalog-heading"><div><h2>Catálogo de módulos</h2><p>Lista única de módulos; el sistema evita registrar nombres repetidos.</p></div><button type="button" className="button button-quiet" onClick={() => { setImportKind('modulos'); setImportFile(null); setImportPreview(null); setImportResult(null); setError(''); setNotice(''); }}><Upload size={14}/>Importar Excel</button></div>
      <form className="catalog-form module-form" onSubmit={event => { event.preventDefault(); void send('/api/catalogos/modulos', 'POST', { code: moduleForm.code || null, name: moduleForm.name }).then(ok => { if (ok) setModuleForm({ code: '', name: '' }); }); }}><label>Código (opcional)<input maxLength={50} placeholder="Código" value={moduleForm.code} onChange={event => setModuleForm({ ...moduleForm, code: event.target.value })}/></label><label>Nombre del módulo<input required minLength={2} maxLength={120} placeholder="Ej. MX - Laser" value={moduleForm.name} onChange={event => setModuleForm({ ...moduleForm, name: event.target.value })}/></label><button className="button button-primary" disabled={busy}><Plus size={15}/>Agregar módulo</button></form>
      {loading ? <p className="catalog-empty">Cargando módulos…</p> : <><div className="table-scroll"><table className="data-table"><thead><tr><th>CÓDIGO</th><th>MÓDULO</th><th>ESTADO</th><th>ACCIONES</th></tr></thead><tbody>{visibleRows.map(item => { const module = item as Module; return <tr key={module.id}><td>{module.code || '—'}</td><td><strong>{module.name}</strong></td><td><span className={`status-pill ${module.active ? 'status-active' : 'status-inactive'}`}><i/>{module.active ? 'Activo' : 'Inactivo'}</span></td><td className="catalog-actions"><button className="catalog-icon" title="Editar módulo" aria-label={`Editar módulo ${module.name}`} onClick={() => beginEdit({ kind: 'module', item: module })}><Pencil size={14}/></button><button className="catalog-icon" title={module.active ? 'Desactivar módulo' : 'Activar módulo'} aria-label={`${module.active ? 'Desactivar' : 'Activar'} módulo ${module.name}`} onClick={() => ask(`${module.active ? 'Desactivar' : 'Activar'} módulo`, `¿${module.active ? 'Desactivar' : 'activar'} ${module.name}?`, () => void send(`/api/catalogos/modulos/${module.id}`, 'PUT', { code: module.code, name: module.name, active: !module.active }))}>{module.active ? <Power size={14}/> : <PowerOff size={14}/>}</button><button className="catalog-icon danger" title="Eliminar módulo" aria-label={`Eliminar módulo ${module.name}`} onClick={() => ask('Eliminar módulo', `¿Eliminar ${module.name}? Solo podrá borrarse si no está asociado a máquinas o al historial.`, () => void send(`/api/catalogos/modulos/${module.id}`, 'DELETE'))}><Trash2 size={14}/></button></td></tr>; })}{!modules.length && <tr><td colSpan={4} className="catalog-empty">No hay módulos registrados.</td></tr>}</tbody></table></div>{pager('módulos')}</>}
    </section>}
    {importKind && <div className="catalog-backdrop" role="presentation"><section className="catalog-import-dialog" role="dialog" aria-modal="true" aria-labelledby="catalog-import-title"><div className="catalog-dialog-title"><div><p className="eyebrow">CARGA SEGURA</p><h2 id="catalog-import-title">Importar {importKind === 'feriados' ? 'feriados' : 'módulos'} desde Excel</h2></div><button className="catalog-icon" aria-label="Cerrar" disabled={busy} onClick={() => setImportKind(null)}><X size={16}/></button></div><p className="catalog-import-help">{importKind === 'feriados' ? 'La primera fila debe tener los encabezados Fecha y Descripción. Las fechas de texto deben usar dd/mm/aaaa.' : 'La primera fila debe incluir Nombre o Módulo. Código es opcional. Los nombres repetidos se omitirán.'} Solo se acepta .xlsx, hasta 10 MB y 5,000 filas.</p><label className="catalog-file-picker"><FileSpreadsheet size={18}/><span>{importFile?.name ?? 'Selecciona un archivo Excel (.xlsx)'}</span><input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={event => { setImportFile(event.target.files?.[0] ?? null); setImportPreview(null); setImportResult(null); setError(''); }}/></label><div className="catalog-import-actions"><button type="button" className="button button-primary" disabled={busy || !importFile} onClick={() => void submitCatalogImport('previsualizar')}>{busy ? 'Procesando…' : 'Generar vista previa'}</button></div>{error && <div className="catalog-message error" role="alert">{error}</div>}{importPreview && <><div className="catalog-import-summary"><div><small>Filas</small><strong>{importPreview.totalRows}</strong></div><div className="new"><small>Nuevas</small><strong>{importPreview.newRows}</strong></div>{importKind === 'feriados' && <div className="update"><small>Actualizarán</small><strong>{importPreview.updatedRows}</strong></div>}<div className="duplicate"><small>Duplicadas / sin cambios</small><strong>{importPreview.duplicateRows}</strong></div><div className="invalid"><small>Errores</small><strong>{importPreview.invalidRows}</strong></div></div><div className="catalog-import-table-wrap"><table className="data-table catalog-import-table"><thead><tr><th>FILA</th><th>{importKind === 'feriados' ? 'FECHA' : 'CÓDIGO'}</th><th>{importKind === 'feriados' ? 'DESCRIPCIÓN' : 'MÓDULO'}</th><th>RESULTADO</th></tr></thead><tbody>{visibleImportRows.map(row => <tr key={row.rowNumber}><td>{row.rowNumber}</td><td>{importKind === 'feriados' ? row.key : row.code || '—'}</td><td>{row.name || '—'}<small>{row.message}</small></td><td><span className={`catalog-import-status ${row.status.toLocaleLowerCase('es-PE').replaceAll(' ', '-')}`}>{row.status}</span></td></tr>)}</tbody></table></div><div className="catalog-import-pager"><span>Mostrando {Math.min((importPage - 1) * 5 + 1, importPreview.totalRows)}–{Math.min(importPage * 5, importPreview.totalRows)} de {importPreview.totalRows} filas</span><div><button disabled={importPage <= 1} onClick={() => setImportPage(value => Math.max(1, value - 1))}>‹</button><strong>{importPage}</strong><span>de {importPageCount}</span><button disabled={importPage >= importPageCount} onClick={() => setImportPage(value => Math.min(importPageCount, value + 1))}>›</button></div></div>{importResult && <div className="catalog-message success" role="status"><CheckCircle2 size={15}/>Importación aplicada: {importResult.insertedRows} nuevos, {importResult.updatedRows} actualizados, {importResult.duplicateRows} omitidos y {importResult.invalidRows} con error.</div>}</>}{!importResult && importPreview && <div className="catalog-dialog-actions"><button className="button button-quiet" disabled={busy} onClick={() => setImportKind(null)}>Cancelar</button><button className="button button-primary" disabled={busy || importPreview.newRows + importPreview.updatedRows === 0} onClick={() => ask('Confirmar importación', `Se agregarán ${importPreview.newRows} registros nuevos${importKind === 'feriados' ? ` y se actualizarán ${importPreview.updatedRows} descripciones` : ''}. Las filas duplicadas o con errores se omitirán. ¿Continuar?`, () => void submitCatalogImport('confirmar'))}><Check size={15}/>Importar {importPreview.newRows + importPreview.updatedRows} cambios</button></div>}</section></div>}
    {editing && <div className="catalog-backdrop" role="presentation"><section className="catalog-dialog" role="dialog" aria-modal="true"><div className="catalog-dialog-title"><div><p className="eyebrow">ACTUALIZAR CATÁLOGO</p><h2>{editing.kind === 'holiday' ? 'Editar feriado' : editing.kind === 'site' ? 'Editar sede' : 'Editar módulo'}</h2></div><button className="catalog-icon" aria-label="Cerrar" onClick={() => setEditing(null)}><X size={16}/></button></div>{editing.kind === 'holiday' && <label>Fecha<input type="date" value={editFields.date} onChange={event => setEditFields({ ...editFields, date: event.target.value })}/></label>}{editing.kind === 'site' && <label>Código<input value={editing.item.code} disabled/></label>}{editing.kind === 'module' && <label>Código<input maxLength={50} value={editFields.code} onChange={event => setEditFields({ ...editFields, code: event.target.value })}/></label>}<label>{editing.kind === 'holiday' ? 'Nombre del feriado' : editing.kind === 'site' ? 'Nombre de sede' : 'Nombre del módulo'}<input autoFocus maxLength={150} value={editFields.name} onChange={event => setEditFields({ ...editFields, name: event.target.value })}/></label>{editing.kind !== 'holiday' && <label className="catalog-check"><input type="checkbox" checked={editFields.active} onChange={event => setEditFields({ ...editFields, active: event.target.checked })}/>Activo</label>}<div className="catalog-dialog-actions"><button className="button button-quiet" onClick={() => setEditing(null)}>Cancelar</button><button className="button button-primary" disabled={busy || !editFields.name.trim()} onClick={() => ask('Confirmar edición', '¿Guardar los cambios realizados en este catálogo?', () => void saveEdit())}><Check size={15}/>Guardar cambios</button></div></section></div>}
    {confirmAction && <div className="catalog-backdrop" role="presentation"><section className="catalog-dialog catalog-confirm" role="alertdialog" aria-modal="true"><h2>{confirmAction.title}</h2><p>{confirmAction.message}</p><div className="catalog-dialog-actions"><button className="button button-quiet" onClick={() => setConfirmAction(null)}>Cancelar</button><button className="button button-danger" onClick={() => { const run = confirmAction.run; setConfirmAction(null); run(); }}>Confirmar</button></div></section></div>}
  </div>;
}
