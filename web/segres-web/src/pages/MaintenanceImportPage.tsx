import { Fragment, useMemo, useState, type ChangeEvent, type DragEvent } from 'react';
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, CloudUpload, Download, FileSpreadsheet, FileUp, Info, RefreshCw, ShieldCheck, X } from 'lucide-react';
import './MaintenanceImportPage.css';

type PreviewRow = {
  rowNumber: number;
  report: string | null;
  serial: string | null;
  machine: string | null;
  maintenanceType: string | null;
  date: string | null;
  operation: 'Nuevo' | 'Actualizar' | 'Reasignar';
  canImport: boolean;
  errors: string[];
  warnings: string[];
};
type Preview = { rows: PreviewRow[]; totalRows: number; readyRows: number; newRows: number; updateRows: number; invalidRows: number };
type ImportResult = { addedRows: number; updatedRows: number; preview: Preview };

const PAGE_SIZE = 15;
const dateLabel = (value: string | null) => {
  if (!value) return 'Sin fecha';
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('es-PE');
};

export default function MaintenanceImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [openNoteRow, setOpenNoteRow] = useState<number | null>(null);

  const rows = useMemo(() => {
    if (!preview) return [];
    const start = (page - 1) * PAGE_SIZE;
    return preview.rows.slice(start, start + PAGE_SIZE);
  }, [preview, page]);
  const pages = preview ? Math.max(1, Math.ceil(preview.totalRows / PAGE_SIZE)) : 1;
  const reassignedRows = preview?.rows.filter(row => row.canImport && row.operation === 'Reasignar').length ?? 0;

  function chooseFile(next: File | null) {
    setFile(next);
    setPreview(null);
    setResult(null);
    setError('');
    setPage(1);
    setOpenNoteRow(null);
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    chooseFile(event.target.files?.[0] ?? null);
    event.currentTarget.value = '';
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    chooseFile(event.dataTransfer.files?.[0] ?? null);
  }

  async function submit(action: 'previsualizar' | 'confirmar') {
    if (!file) { setError('Selecciona el archivo Excel que deseas cargar.'); return; }
    setBusy(true); setError('');
    try {
      const csrfResponse = await fetch('/api/auth/csrf');
      if (!csrfResponse.ok) throw new Error('No se pudo validar la sesión. Vuelve a iniciar sesión e inténtalo otra vez.');
      const { token } = await csrfResponse.json() as { token: string };
      const formData = new FormData();
      formData.append('archivo', file);
      const response = await fetch(`/api/mantenimientos/importar/${action}`, {
        method: 'POST', headers: { 'X-CSRF-TOKEN': token }, body: formData,
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => null) as { title?: string; detail?: string } | null;
        throw new Error(problem?.detail || problem?.title || 'No se pudo procesar el archivo Excel.');
      }
      if (action === 'previsualizar') {
        setPreview(await response.json() as Preview);
        setResult(null);
        setPage(1);
        setOpenNoteRow(null);
      } else {
        const imported = await response.json() as ImportResult;
        setResult(imported);
        setPreview(imported.preview);
        setConfirmOpen(false);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ocurrió un error al procesar el Excel.');
      setConfirmOpen(false);
    } finally { setBusy(false); }
  }

  return <>
    <div className="welcome-row"><div><p className="eyebrow">OPERACIÓN Y CONFIABILIDAD</p><h1>Carga masiva de mantenimientos</h1><p className="muted">Importa los registros del Excel anterior, revisa cada fila y confirma solo los datos válidos.</p></div><a className="button button-quiet maintenance-template-link" href="/api/mantenimientos/importar/plantilla"><Download size={15}/> Descargar plantilla</a></div>

    <section className="panel import-upload-panel">
      <div className="import-section-heading"><span className="import-step">01</span><div><h2>Selecciona tu archivo Excel</h2><p>Usa el formato anterior o descarga la plantilla actualizada.</p></div><span className="import-file-type">.XLSX · HASTA 10 MB</span></div>
      <label className={`import-dropzone ${dragging ? 'import-dropzone-active' : ''}`} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
        <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={onFileChange}/>
        <span className="import-drop-icon">{file ? <FileSpreadsheet size={23}/> : <CloudUpload size={24}/>}</span>
        {file ? <><strong>{file.name}</strong><small>{(file.size / 1024 / 1024).toFixed(2)} MB · listo para validar</small></> : <><strong>Arrastra aquí tu archivo .xlsx</strong><small>o <span>selecciona un archivo</span> desde tu equipo</small></>}
        {file && <button type="button" className="import-remove-file" aria-label="Quitar archivo" onClick={event => { event.preventDefault(); event.stopPropagation(); chooseFile(null); }}><X size={16}/></button>}
      </label>
      <div className="import-guidance"><ShieldCheck size={17}/><p>Primero se valida el contenido. Los reportes existentes de la misma máquina se actualizarán; los repetidos en el archivo o asociados a otra máquina se señalan.</p><button type="button" className="button button-primary" disabled={!file || busy} onClick={() => void submit('previsualizar')}>{busy ? <><RefreshCw size={15} className="import-spin"/> Revisando…</> : <><FileUp size={15}/> Validar archivo</>}</button></div>
      {error && <div className="import-error" role="alert"><AlertCircle size={17}/><span>{error}</span></div>}
    </section>

    <div className="import-notes"><span><CheckCircle2 size={16}/><strong>Serie</strong> enlaza con una máquina registrada.</span><span><CheckCircle2 size={16}/><strong>Reporte</strong> se actualiza si ya existe para esa máquina.</span><span><CheckCircle2 size={16}/><strong>Repuestos</strong> alimentan el historial; los códigos nuevos quedan inactivos y sin stock.</span></div>

    {preview && <section className="panel import-preview-panel">
      <div className="import-section-heading"><span className="import-step">02</span><div><h2>Revisión previa</h2><p>Confirma los registros listos; las filas con problemas quedan fuera de la importación.</p></div>{!result && <button type="button" className="button button-primary" disabled={busy || preview.readyRows === 0} onClick={() => setConfirmOpen(true)}><CheckCircle2 size={15}/> Importar {preview.readyRows} válidos</button>}</div>
      {result && <div className={`import-result-banner ${result.preview.invalidRows > 0 ? 'import-result-partial' : result.addedRows + result.updatedRows > 0 ? 'import-result-success' : 'import-result-empty'}`} role="status"><CheckCircle2 size={18}/><span><strong>{`Resultado: ${result.addedRows} registros nuevos, ${result.updatedRows} actualizados y ${result.preview.invalidRows} con error.`}</strong>{result.preview.invalidRows > 0 && ' Revisa el detalle de filas omitidas.'}</span></div>}
      <div className="import-summary-grid"><article><small>Filas leídas</small><strong>{preview.totalRows.toLocaleString('es-PE')}</strong></article><article className="import-summary-ready"><small>Nuevos</small><strong>{preview.newRows.toLocaleString('es-PE')}</strong></article><article className="import-summary-updates"><small>Se actualizarán</small><strong>{preview.updateRows.toLocaleString('es-PE')}</strong></article><article className={preview.invalidRows ? 'import-summary-invalid' : ''}><small>Con errores</small><strong>{preview.invalidRows.toLocaleString('es-PE')}</strong></article></div>
      {result && result.preview.invalidRows > 0 && <section className="import-error-details" role="alert"><strong>Filas omitidas y motivo</strong><ul>{result.preview.rows.filter(row => !row.canImport).map(row => <li key={row.rowNumber}><b>Fila {row.rowNumber}{row.report ? ` · Reporte ${row.report}` : ''}:</b> {row.errors.join(' ')}</li>)}</ul></section>}
      <div className="import-table-scroll"><table className="import-table"><thead><tr><th>FILA</th><th>REPORTE</th><th>SERIE / MÁQUINA</th><th>TIPO</th><th>FECHA</th><th>REVISIÓN</th></tr></thead><tbody>{rows.map(row => <Fragment key={row.rowNumber}><tr className={!row.canImport ? 'import-row-invalid' : ''}><td>{row.rowNumber}</td><td><strong>{row.report || 'Sin reporte'}</strong></td><td><strong>{row.machine || 'No reconocida'}</strong><small>{row.serial || 'Sin serie'}</small></td><td>{row.maintenanceType?.toLocaleUpperCase('es-PE') || 'Sin tipo'}</td><td>{dateLabel(row.date)}</td><td>{row.canImport ? <span className={`import-row-state ${row.operation === 'Nuevo' ? 'import-row-state-ready' : 'import-row-state-update'}`}><CheckCircle2 size={13}/>{row.operation}{row.warnings.length > 0 && <button type="button" className="import-note-trigger" aria-expanded={openNoteRow === row.rowNumber} aria-controls={`import-note-${row.rowNumber}`} onClick={() => setOpenNoteRow(current => current === row.rowNumber ? null : row.rowNumber)}><Info size={12}/> Ver nota</button>}</span> : <span className="import-row-state import-row-state-invalid"><AlertCircle size={13}/><span>{row.errors.join(' · ')}</span></span>}</td></tr>{openNoteRow === row.rowNumber && row.warnings.length > 0 && <tr className="import-note-row" id={`import-note-${row.rowNumber}`}><td colSpan={6}><div className="import-note-card"><span><Info size={16}/></span><div><strong>Observaciones · fila {row.rowNumber}{row.report ? ` · Reporte ${row.report}` : ''}</strong><ul>{row.warnings.map((warning, index) => <li key={`${row.rowNumber}-${index}`}>{warning}</li>)}</ul></div><button type="button" className="import-note-close" aria-label="Cerrar observaciones" onClick={() => setOpenNoteRow(null)}><X size={15}/></button></div></td></tr>}</Fragment>)}</tbody></table></div>
      <div className="import-preview-footer"><span>Mostrando {Math.min((page - 1) * PAGE_SIZE + 1, preview.totalRows)}–{Math.min(page * PAGE_SIZE, preview.totalRows)} de {preview.totalRows} filas</span><div className="pagination"><button aria-label="Página anterior" disabled={page <= 1} onClick={() => { setOpenNoteRow(null); setPage(value => Math.max(1, value - 1)); }}><ChevronLeft size={15}/></button><span className="page-indicator"><span className="page-current">{page}</span><span className="page-count">de {pages}</span></span><button aria-label="Página siguiente" disabled={page >= pages} onClick={() => { setOpenNoteRow(null); setPage(value => Math.min(pages, value + 1)); }}><ChevronRight size={15}/></button></div></div>
    </section>}

    {confirmOpen && preview && <div className="modal-backdrop" role="presentation"><section className="import-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="import-confirm-title"><span className="import-confirm-icon"><FileSpreadsheet size={22}/></span><h2 id="import-confirm-title">Confirmar carga</h2><p>Se agregarán <strong>{preview.newRows} nuevos</strong> y se actualizarán <strong>{preview.updateRows} mantenimientos existentes</strong>. Sus detalles importados se sincronizarán con el archivo; las existencias no cambiarán. Las filas con errores se omitirán.</p>{reassignedRows > 0 && <p className="import-reassign-notice"><strong>{reassignedRows} reportes cambiarán de máquina</strong> según la serie del Excel. Sus piezas también pasarán al historial de la nueva máquina.</p>}<div className="import-confirm-actions"><button type="button" className="button button-quiet" disabled={busy} onClick={() => setConfirmOpen(false)}>Volver</button><button type="button" className="button button-primary" disabled={busy} onClick={() => void submit('confirmar')}>{busy ? 'Procesando…' : 'Sí, continuar'}</button></div></section></div>}
  </>;
}
