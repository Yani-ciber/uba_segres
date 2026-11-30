import { useEffect, useState, type FormEvent } from 'react';
import { Camera, KeyRound, X } from 'lucide-react';

type Registration = { id: number; firstName: string; lastName: string; email: string; username: string; createdUtc: string };
type RegistrationData = { requests: Registration[]; roles: { id: number; name: string }[] };

export default function AccountDialog({ onClose, onPhotoUpdated, onPasswordChanged, canReviewRegistrations, mustChangePassword }: { onClose: () => void; onPhotoUpdated: () => void; onPasswordChanged: () => void; canReviewRegistrations: boolean; mustChangePassword: boolean }) {
  const [csrf, setCsrf] = useState(''); const [photo, setPhoto] = useState<File | null>(null);
  const [currentPassword, setCurrentPassword] = useState(''); const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);
  const [registrationData, setRegistrationData] = useState<RegistrationData>({ requests: [], roles: [] });
  const [selectedRoles, setSelectedRoles] = useState<Record<number, number>>({});
  const [registrationError, setRegistrationError] = useState('');
  async function loadRegistrationRequests() {
    const response = await fetch('/api/auth/registration-requests');
    if (!response.ok) throw new Error(response.status === 403 ? 'No tienes permiso para revisar solicitudes.' : 'No se pudieron cargar las solicitudes.');
    setRegistrationData(await response.json() as RegistrationData);
  }
  useEffect(() => {
    fetch('/api/auth/csrf').then(response => response.json()).then(body => setCsrf(body.token)).catch(() => setError('No se pudo iniciar la sesión segura.'));
    if (canReviewRegistrations) loadRegistrationRequests().catch(cause => setRegistrationError(cause instanceof Error ? cause.message : 'No se pudieron cargar las solicitudes.'));
  }, [canReviewRegistrations]);

  async function savePhoto(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!photo) return; setBusy(true); setError(''); setNotice('');
    try {
      const data = new FormData(); data.append('photo', photo);
      const response = await fetch('/api/auth/profile-photo', { method: 'POST', headers: { 'X-CSRF-TOKEN': csrf }, body: data });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { message?: string; detail?: string; title?: string };
        const message = body.message ?? body.detail ?? body.title ?? (response.status === 401 ? 'Tu sesión terminó. Vuelve a ingresar e inténtalo otra vez.' : response.status === 403 ? 'La solicitud segura expiró. Cierra y vuelve a abrir tu perfil.' : response.status === 413 ? 'La foto supera el límite permitido de 2 MB.' : `No se pudo guardar la foto (error ${response.status}).`);
        throw new Error(message);
      }
      onPhotoUpdated(); setNotice('Foto de perfil actualizada.'); setPhoto(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar la foto.'); }
    finally { setBusy(false); }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/auth/change-password', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf }, body: JSON.stringify({ currentPassword, newPassword }) });
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.message ?? 'No se pudo cambiar la contraseña.'); }
      setCurrentPassword(''); setNewPassword('');
      if (mustChangePassword) onPasswordChanged();
      else setNotice('Contraseña actualizada correctamente.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo cambiar la contraseña.'); }
    finally { setBusy(false); }
  }

  async function approveRegistration(requestId: number) {
    const roleId = selectedRoles[requestId];
    if (!roleId) { setRegistrationError('Selecciona explícitamente el rol que tendrá la cuenta.'); return; }
    setBusy(true); setRegistrationError('');
    try {
      const response = await fetch(`/api/auth/registration-requests/${requestId}/approve`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf }, body: JSON.stringify({ roleId }) });
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.message ?? 'No se pudo aprobar la solicitud.'); }
      await loadRegistrationRequests(); setNotice('Cuenta aprobada y activada.');
    } catch (cause) { setRegistrationError(cause instanceof Error ? cause.message : 'No se pudo aprobar la solicitud.'); }
    finally { setBusy(false); }
  }

  return <div className="dialog-backdrop" role="presentation" onMouseDown={event => { if (!mustChangePassword && event.target === event.currentTarget) onClose(); }}><section className="account-dialog" role="dialog" aria-modal="true" aria-labelledby="account-title"><header><div><p className="eyebrow">SEGURIDAD DE LA CUENTA</p><h2 id="account-title">{mustChangePassword ? 'Cambia tu contraseña temporal' : 'Mi perfil'}</h2></div>{!mustChangePassword && <button className="icon-button" aria-label="Cerrar" onClick={onClose}><X size={18}/></button>}</header>
    {!mustChangePassword && <form className="account-photo-form" onSubmit={savePhoto}><label className="account-photo-upload"><span className="account-photo-icon"><Camera size={18}/></span><span><strong>Foto de perfil</strong><small>{photo ? `${photo.name} · ${(photo.size / 1024 / 1024).toFixed(2)} MB` : 'JPG, PNG o WebP · máximo 2 MB'}</small></span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => { const selected = event.target.files?.[0] ?? null; if (selected && !['image/jpeg', 'image/png', 'image/webp'].includes(selected.type)) { setPhoto(null); setError('Elige una imagen JPG, PNG o WebP.'); return; } if (selected && selected.size > 2_000_000) { setPhoto(null); setError('La foto debe pesar menos de 2 MB.'); return; } setError(''); setPhoto(selected); }}/></label><button className="button button-primary" disabled={busy || !csrf || !photo}>Guardar foto</button></form>}
    {mustChangePassword && <p className="muted forced-password-note">Por seguridad, debes reemplazar la clave temporal antes de continuar.</p>}
    <form className="account-password-form" onSubmit={changePassword}><div className="account-section-title"><KeyRound size={17}/><strong>{mustChangePassword ? 'Establecer nueva contraseña' : 'Cambiar contraseña'}</strong></div><label className="login-label">Contraseña actual<div className="login-input"><input type="password" autoComplete="current-password" required value={currentPassword} onChange={event => setCurrentPassword(event.target.value)}/></div></label><label className="login-label">Nueva contraseña<div className="login-input"><input type="password" autoComplete="new-password" minLength={10} maxLength={128} required value={newPassword} onChange={event => setNewPassword(event.target.value)}/></div><small className="password-hint">Al menos 10 caracteres, con mayúscula, minúscula y número.</small></label><button className="button button-primary" disabled={busy || !csrf}>{mustChangePassword ? 'Guardar nueva contraseña' : 'Actualizar contraseña'}</button></form>
    {!mustChangePassword && canReviewRegistrations && <section className="account-registration-section"><div className="account-section-title"><KeyRound size={17}/><strong>Solicitudes de registro</strong><button className="text-button" type="button" onClick={() => loadRegistrationRequests().catch(cause => setRegistrationError(cause.message))}>Actualizar</button></div>{registrationError && <p className="login-error" role="alert">{registrationError}</p>}{registrationData.requests.length ? registrationData.requests.map(request => <article className="registration-request" key={request.id}><div><strong>{request.firstName} {request.lastName}</strong><small>{request.username} · {request.email}</small></div><select aria-label={`Rol para ${request.username}`} value={selectedRoles[request.id] ?? ''} onChange={event => setSelectedRoles(value => ({ ...value, [request.id]: Number(event.target.value) }))}><option value="">Elegir rol…</option>{registrationData.roles.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}</select><button className="button button-primary" type="button" disabled={busy || !csrf || !selectedRoles[request.id]} onClick={() => approveRegistration(request.id)}>Aprobar</button></article>) : <p className="muted">No hay solicitudes pendientes.</p>}</section>}
    {error && <p className="login-error" role="alert">{error}</p>}{notice && <p className="auth-notice" role="status">{notice}</p>}</section></div>;
}
