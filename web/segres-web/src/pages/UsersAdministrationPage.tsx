import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, Pencil, Plus, Power, RefreshCw, Shield, Trash2, Users, X } from 'lucide-react';
import './UsersAdministrationPage.css';

type User = { id: number; username: string; firstName: string; lastName: string; email: string; active: boolean; mustChangePassword: boolean; roleId: number; roleName: string };
type Role = { id: number; code: string; name: string; permissions: string[] };
type Permission = { code: string; name: string };
type UserResponse = { users: User[]; roles: { id: number; name: string }[] };
type RoleResponse = { roles: Role[]; permissions: Permission[] };
type ConfirmDialog = { title: string; message: string; confirmLabel: string; danger?: boolean; onConfirm: () => void };

const groups: { title: string; codes: string[] }[] = [
  { title: 'Resumen', codes: ['dashboard.view'] },
  { title: 'Mantenimientos', codes: ['mantenimientos.view', 'mantenimientos.create', 'mantenimientos.edit', 'mantenimientos.delete', 'mantenimientos.import'] },
  { title: 'Máquinas', codes: ['maquinas.view', 'maquinas.create', 'maquinas.edit'] },
  { title: 'Operaciones y gráficas', codes: ['operaciones.view', 'graficas.view'] },
  { title: 'Facturación y calendario', codes: ['facturacion.view', 'calendario.view'] },
  { title: 'Inventario y costos', codes: ['inventario.view', 'costos.view'] },
  { title: 'Turnos y cobertura', codes: ['turnos.manage'] },
  { title: 'Catálogos', codes: ['catalogos.manage'] },
];

// Keep permission labels in the UI so they remain readable even if older
// database rows were stored with a legacy text encoding.
const permissionLabels: Record<string, string> = {
  'dashboard.view': 'Consultar resumen',
  'mantenimientos.view': 'Consultar mantenimientos',
  'mantenimientos.create': 'Registrar mantenimientos',
  'mantenimientos.edit': 'Editar mantenimientos',
  'mantenimientos.delete': 'Eliminar mantenimientos',
  'mantenimientos.import': 'Cargar mantenimientos desde Excel',
  'maquinas.view': 'Consultar máquinas',
  'maquinas.create': 'Registrar máquinas',
  'maquinas.edit': 'Editar y activar máquinas',
  'operaciones.view': 'Consultar operaciones y proyecciones',
  'graficas.view': 'Consultar gráficas',
  'facturacion.view': 'Consultar facturación',
  'calendario.view': 'Consultar calendario',
  'inventario.view': 'Consultar inventario',
  'costos.view': 'Consultar costos',
  'catalogos.manage': 'Administrar feriados, sedes y módulos',
  'turnos.manage': 'Administrar horarios y cobertura de operadores',
};

export default function UsersAdministrationPage({ canManageRoles, currentUserId }: { canManageRoles: boolean; currentUserId: string }) {
  const [users, setUsers] = useState<User[]>([]);
  const [roleOptions, setRoleOptions] = useState<{ id: number; name: string }[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [tab, setTab] = useState<'users' | 'roles'>('users');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editForm, setEditForm] = useState({ firstName: '', lastName: '', username: '', email: '' });
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialog | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState<{ username: string; value: string } | null>(null);
  const [copiedTemporaryPassword, setCopiedTemporaryPassword] = useState(false);
  const [createRoleOpen, setCreateRoleOpen] = useState(false);
  const [newRole, setNewRole] = useState({ code: '', name: '' });

  async function loadUsers() {
    const response = await fetch('/api/admin/users', { cache: 'no-store' });
    if (!response.ok) throw new Error('No se pudo cargar la lista de usuarios.');
    const data = await response.json() as UserResponse;
    setUsers(data.users);
    setRoleOptions(data.roles);
  }
  async function loadRoles() {
    const response = await fetch('/api/admin/roles', { cache: 'no-store' });
    if (!response.ok) throw new Error('No se pudo cargar la matriz de permisos.');
    const data = await response.json() as RoleResponse;
    setRoles(data.roles);
    setPermissions(data.permissions);
    const currentId = selectedRoleId && data.roles.some(role => role.id === selectedRoleId) ? selectedRoleId : data.roles.find(role => role.name.toLocaleLowerCase('es-PE') === 'usuario')?.id ?? data.roles[0]?.id ?? null;
    setSelectedRoleId(currentId);
    setSelectedPermissions(data.roles.find(role => role.id === currentId)?.permissions ?? []);
  }

  async function refresh() {
    setLoading(true); setError('');
    try {
      await loadUsers();
      if (canManageRoles) await loadRoles();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los datos administrativos.'); }
    finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, [canManageRoles]);
  useEffect(() => {
    if (!selectedRoleId) return;
    setSelectedPermissions(roles.find(role => role.id === selectedRoleId)?.permissions ?? []);
  }, [roles, selectedRoleId]);

  async function csrfToken() {
    const response = await fetch('/api/auth/csrf');
    if (!response.ok) throw new Error('No se pudo validar la sesión.');
    return (await response.json() as { token: string }).token;
  }

  async function persistUserRole(user: User, roleId: number) {
    setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrfToken();
      const response = await fetch(`/api/admin/users/${user.id}/role`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: JSON.stringify({ roleId }) });
      if (!response.ok) { const body = await response.json().catch(() => ({})) as { message?: string }; throw new Error(body.message ?? 'No se pudo actualizar el rol.'); }
      await loadUsers(); setNotice('Rol actualizado. Los permisos nuevos se aplicarán en el próximo inicio de sesión.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo actualizar el rol.'); }
    finally { setBusy(false); }
  }

  function changeUserRole(user: User, roleId: number) {
    if (user.roleId === roleId) return;
    setConfirmDialog({ title: 'Confirmar cambio de rol', message: `¿Cambiar el rol de ${user.firstName} ${user.lastName}? El nuevo acceso se aplicará al volver a iniciar sesión.`, confirmLabel: 'Sí, cambiar rol', onConfirm: () => void persistUserRole(user, roleId) });
  }

  async function persistUserActive(user: User) {
    const action = user.active ? 'desactivar' : 'activar';
    setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrfToken();
      const response = await fetch(`/api/admin/users/${user.id}/active`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: JSON.stringify({ active: !user.active }) });
      if (!response.ok) { const body = await response.json().catch(() => ({})) as { message?: string }; throw new Error(body.message ?? `No se pudo ${action} la cuenta.`); }
      await loadUsers(); setNotice(`Cuenta ${user.active ? 'desactivada' : 'activada'} correctamente.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo actualizar la cuenta.'); }
    finally { setBusy(false); }
  }

  function toggleUser(user: User) {
    const action = user.active ? 'desactivar' : 'activar';
    setConfirmDialog({ title: `Confirmar ${action}`, message: `¿Deseas ${action} la cuenta ${user.username}?`, confirmLabel: `Sí, ${action}`, danger: user.active, onConfirm: () => void persistUserActive(user) });
  }

  function beginEdit(user: User) {
    setError(''); setNotice('');
    setEditForm({ firstName: user.firstName, lastName: user.lastName, username: user.username, email: user.email });
    setEditingUser(user);
  }

  async function persistUserEdit() {
    if (!editingUser) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrfToken();
      const response = await fetch(`/api/admin/users/${editingUser.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: JSON.stringify(editForm) });
      if (!response.ok) { const body = await response.json().catch(() => ({})) as { message?: string }; throw new Error(body.message ?? 'No se pudo actualizar la cuenta.'); }
      await loadUsers(); setEditingUser(null); setNotice('Datos de la cuenta actualizados.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo actualizar la cuenta.'); }
    finally { setBusy(false); }
  }

  function saveUserEdit() {
    if (!editingUser) return;
    setConfirmDialog({ title: 'Confirmar edición', message: `¿Guardar los cambios de la cuenta ${editingUser.username}?`, confirmLabel: 'Sí, guardar cambios', onConfirm: () => void persistUserEdit() });
  }

  async function persistDeleteUser(user: User) {
    setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrfToken();
      const response = await fetch(`/api/admin/users/${user.id}`, { method: 'DELETE', headers: { 'X-CSRF-TOKEN': token } });
      if (!response.ok) { const body = await response.json().catch(() => ({})) as { message?: string }; throw new Error(body.message ?? 'No se pudo eliminar la cuenta.'); }
      await loadUsers(); setNotice(`La cuenta ${user.username} fue eliminada y su historial se conservó.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo eliminar la cuenta.'); }
    finally { setBusy(false); }
  }

  function deleteUser(user: User) {
    setConfirmDialog({ title: 'Eliminar cuenta', message: `La cuenta ${user.username} perderá el acceso y dejará de aparecer en esta lista. Sus registros y auditoría se conservarán. ¿Deseas continuar?`, confirmLabel: 'Sí, eliminar cuenta', danger: true, onConfirm: () => void persistDeleteUser(user) });
  }

  async function persistPasswordReset(user: User) {
    setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrfToken();
      const response = await fetch(`/api/admin/users/${user.id}/reset-password`, { method: 'POST', headers: { 'X-CSRF-TOKEN': token } });
      if (!response.ok) { const body = await response.json().catch(() => ({})) as { message?: string }; throw new Error(body.message ?? 'No se pudo restablecer la contraseña.'); }
      const body = await response.json() as { temporaryPassword: string };
      setTemporaryPassword({ username: user.username, value: body.temporaryPassword });
      setCopiedTemporaryPassword(false);
      await loadUsers();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo restablecer la contraseña.'); }
    finally { setBusy(false); }
  }

  function resetPassword(user: User) {
    if (!user.active) { setError('Activa la cuenta antes de restablecer su contraseña.'); return; }
    setError(''); setNotice('');
    setConfirmDialog({ title: 'Restablecer contraseña', message: `Se reemplazará la contraseña de ${user.username}. Se generará una clave temporal que deberás entregarle por un medio privado; tendrá que cambiarla al ingresar.`, confirmLabel: 'Generar clave temporal', onConfirm: () => void persistPasswordReset(user) });
  }

  async function copyTemporaryPassword() {
    if (!temporaryPassword) return;
    try { await navigator.clipboard.writeText(temporaryPassword.value); setCopiedTemporaryPassword(true); }
    catch { setError('No se pudo copiar. Selecciona y copia la clave temporal manualmente.'); }
  }

  function togglePermission(code: string, checked: boolean) {
    setSelectedPermissions(current => {
      const next = new Set(current);
      if (checked) next.add(code); else next.delete(code);
      if (code === 'mantenimientos.view' && !checked) {
        for (const item of [...next]) if (item.startsWith('mantenimientos.')) next.delete(item);
      } else if (code.startsWith('mantenimientos.') && code !== 'mantenimientos.view' && checked) {
        next.add('mantenimientos.view');
      }
      if (code === 'maquinas.view' && !checked) {
        next.delete('maquinas.create'); next.delete('maquinas.edit');
      } else if ((code === 'maquinas.create' || code === 'maquinas.edit') && checked) {
        next.add('maquinas.view');
      }
      return [...next];
    });
  }

  async function savePermissions() {
    const role = roles.find(item => item.id === selectedRoleId);
    if (!role || role.name.toLocaleLowerCase('es-PE') === 'administrador') return;
    setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrfToken();
      const response = await fetch(`/api/admin/roles/${role.id}/permissions`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: JSON.stringify({ permissionCodes: selectedPermissions }) });
      if (!response.ok) { const body = await response.json().catch(() => ({})) as { message?: string }; throw new Error(body.message ?? 'No se pudieron guardar los permisos.'); }
      await loadRoles(); setNotice(`Permisos del rol ${role.name} actualizados.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudieron guardar los permisos.'); }
    finally { setBusy(false); }
  }

  async function createRole(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const token = await csrfToken();
      const response = await fetch('/api/admin/roles', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: JSON.stringify(newRole) });
      if (!response.ok) { const body = await response.json().catch(() => ({})) as { message?: string }; throw new Error(body.message ?? 'No se pudo crear el rol.'); }
      const created = await response.json() as Role;
      await loadRoles(); setSelectedRoleId(created.id); setSelectedPermissions([]); setNewRole({ code: '', name: '' }); setCreateRoleOpen(false); setNotice(`Rol ${created.name} creado. Ahora elige sus permisos y guárdalos.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo crear el rol.'); }
    finally { setBusy(false); }
  }

  const filteredUsers = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('es-PE');
    return users.filter(user => !term || `${user.firstName} ${user.lastName} ${user.username} ${user.email} ${user.roleName}`.toLocaleLowerCase('es-PE').includes(term));
  }, [users, query]);
  const selectedRole = roles.find(role => role.id === selectedRoleId);
  const isProtectedRole = selectedRole?.name.toLocaleLowerCase('es-PE') === 'administrador';
  const permissionName = (code: string) => permissionLabels[code] ?? permissions.find(permission => permission.code === code)?.name ?? code;

  return <>
    <div className="welcome-row"><div><p className="eyebrow">ADMINISTRACIÓN Y SEGURIDAD</p><h1>Usuarios y permisos</h1><p className="muted">Controla las cuentas y las acciones habilitadas por rol.</p></div><button className="button button-quiet" onClick={() => void refresh()} disabled={loading || busy}><RefreshCw size={15}/> Actualizar</button></div>
    <section className="notice users-admin-notice"><span className="notice-icon"><Shield size={18}/></span><div><strong>Acceso protegido por roles</strong><p>Los permisos se validan en el servidor. Los cambios de rol se reflejan cuando el usuario vuelve a iniciar sesión.</p></div><span className="notice-state"><i className="state-good"/> Administración</span></section>
    <div className="users-admin-tabs" role="tablist" aria-label="Administración"><button role="tab" aria-selected={tab === 'users'} className={tab === 'users' ? 'selected' : ''} onClick={() => setTab('users')}><Users size={15}/> Usuarios <span>{users.length}</span></button>{canManageRoles && <button role="tab" aria-selected={tab === 'roles'} className={tab === 'roles' ? 'selected' : ''} onClick={() => setTab('roles')}><KeyRound size={15}/> Roles y permisos</button>}</div>
    {error && <div className="form-error users-admin-message" role="alert">{error}</div>}{notice && <div className="auth-notice users-admin-message" role="status">{notice}</div>}
    {tab === 'users' ? <section className="panel users-admin-panel"><div className="panel-heading users-admin-heading"><div><h2>Usuarios del sistema</h2><p className="muted">Asigna un rol o desactiva una cuenta sin borrar su historial.</p></div><label className="users-search"><span>Buscar usuario</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Nombre, usuario o correo"/></label></div>
      {loading ? <p className="users-admin-empty">Cargando usuarios…</p> : <div className="table-scroll"><table className="data-table users-admin-table"><thead><tr><th>USUARIO</th><th>CORREO</th><th>ROL</th><th>ESTADO</th><th>ACCESO</th></tr></thead><tbody>{filteredUsers.map(user => { const isSelf = String(user.id) === currentUserId; return <tr key={user.id}><td><strong>{user.firstName} {user.lastName}</strong><small className="table-subtext">{user.username}{user.mustChangePassword ? ' · debe cambiar contraseña' : ''}</small></td><td>{user.email}</td><td><select aria-label={`Rol de ${user.username}`} value={user.roleId} disabled={busy || isSelf} onChange={event => void changeUserRole(user, Number(event.target.value))}>{roleOptions.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}</select></td><td><span className={`status-pill ${user.active ? 'status-active' : 'status-inactive'}`}><i/>{user.active ? 'Activo' : 'Inactivo'}</span></td><td><div className="user-row-actions"><button className="users-access-button user-reset-button" title="Restablecer contraseña" aria-label={`Restablecer contraseña de ${user.username}`} disabled={busy || isSelf || !user.active} onClick={() => resetPassword(user)}><KeyRound size={15}/></button><button className="users-access-button user-edit-button" title="Editar cuenta" aria-label={`Editar cuenta ${user.username}`} disabled={busy} onClick={() => beginEdit(user)}><Pencil size={15}/></button><button className={`users-access-button ${user.active ? 'is-active' : ''}`} title={user.active ? 'Desactivar cuenta' : 'Activar cuenta'} aria-label={`${user.active ? 'Desactivar' : 'Activar'} cuenta ${user.username}`} disabled={busy || isSelf} onClick={() => void toggleUser(user)}><Power size={16}/></button><button className="users-access-button user-delete-button" title="Eliminar cuenta" aria-label={`Eliminar cuenta ${user.username}`} disabled={busy || isSelf} onClick={() => void deleteUser(user)}><Trash2 size={15}/></button></div></td></tr>; })}{!filteredUsers.length && <tr><td colSpan={5} className="users-admin-empty">No hay usuarios que coincidan con la búsqueda.</td></tr>}</tbody></table></div>}
      <div className="users-admin-footer">{filteredUsers.length} cuentas{busy && <span>Guardando cambios…</span>}</div>
    </section> : <section className="panel roles-admin-panel"><div className="panel-heading"><div><h2>Matriz de permisos</h2><p className="muted">Elige un rol para definir las vistas y acciones disponibles.</p></div><div className="role-heading-actions"><label className="role-picker">Rol<select value={selectedRoleId ?? ''} onChange={event => setSelectedRoleId(Number(event.target.value))}>{roles.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label><button className="button button-primary" disabled={busy || !canManageRoles} onClick={() => setCreateRoleOpen(true)}><Plus size={14}/>Crear rol</button></div></div>
      {!canManageRoles ? <p className="users-admin-empty">No tienes permiso para administrar roles.</p> : loading ? <p className="users-admin-empty">Cargando permisos…</p> : <><div className="role-protected-note"><Shield size={15}/>{isProtectedRole ? 'El rol Administrador mantiene todos los permisos para evitar perder el acceso de gestión.' : 'Puedes habilitar o quitar cada permiso de este rol.'}</div><div className="permission-groups">{groups.map(group => <section className="permission-group" key={group.title}><h3>{group.title}</h3>{group.codes.map(code => <label className="permission-row" key={code}><span><strong>{permissionName(code)}</strong><small>{code}</small></span><input type="checkbox" checked={isProtectedRole || selectedPermissions.includes(code)} disabled={busy || isProtectedRole} onChange={event => togglePermission(code, event.target.checked)}/></label>)}</section>)}</div><div className="modal-actions"><button className="button button-primary" disabled={busy || isProtectedRole || !selectedRole} onClick={() => void savePermissions()}><Check size={15}/> Guardar permisos</button></div></>}
    </section>}
    {createRoleOpen && <div className="user-edit-backdrop" role="presentation"><form className="user-edit-dialog" onSubmit={createRole}><div className="user-edit-heading"><div><p className="eyebrow">SEGURIDAD</p><h2>Crear rol</h2><p className="muted">El nuevo rol iniciará sin permisos. Asígnalos en la matriz antes de usarlo.</p></div><button type="button" className="users-access-button" aria-label="Cerrar" onClick={() => setCreateRoleOpen(false)}><X size={17}/></button></div><div className="user-edit-fields"><label>Código<input required pattern="[A-Za-z0-9_-]{2,50}" maxLength={50} placeholder="Ej. SUPERVISOR" value={newRole.code} onChange={event => setNewRole({ ...newRole, code: event.target.value })}/></label><label>Nombre visible<input required minLength={2} maxLength={100} placeholder="Ej. Supervisor" value={newRole.name} onChange={event => setNewRole({ ...newRole, name: event.target.value })}/></label></div><div className="user-edit-actions"><button type="button" className="button button-quiet" disabled={busy} onClick={() => setCreateRoleOpen(false)}>Cancelar</button><button className="button button-primary" disabled={busy || !newRole.code.trim() || !newRole.name.trim()}><Check size={15}/>Crear rol</button></div></form></div>}
    {editingUser && <div className="user-edit-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setEditingUser(null); }}><section className="user-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="user-edit-title"><div className="user-edit-heading"><div><p className="eyebrow">CUENTA DEL SISTEMA</p><h2 id="user-edit-title">Editar usuario</h2><p className="muted">Confirma los datos antes de guardar los cambios.</p></div><button className="users-access-button" aria-label="Cerrar" disabled={busy} onClick={() => setEditingUser(null)}><X size={17}/></button></div><div className="user-edit-fields"><label>Nombre<input value={editForm.firstName} maxLength={100} onChange={event => setEditForm({ ...editForm, firstName: event.target.value })}/></label><label>Apellido<input value={editForm.lastName} maxLength={100} onChange={event => setEditForm({ ...editForm, lastName: event.target.value })}/></label><label>Usuario<input value={editForm.username} maxLength={100} onChange={event => setEditForm({ ...editForm, username: event.target.value })}/></label><label>Correo<input type="email" value={editForm.email} maxLength={254} onChange={event => setEditForm({ ...editForm, email: event.target.value })}/></label></div><div className="user-edit-actions"><button className="button button-quiet" disabled={busy} onClick={() => setEditingUser(null)}>Cancelar</button><button className="button button-primary" disabled={busy || !editForm.firstName.trim() || !editForm.lastName.trim() || !editForm.username.trim() || !editForm.email.trim()} onClick={saveUserEdit}><Check size={15}/>Guardar cambios</button></div></section></div>}
    {confirmDialog && <div className="user-edit-backdrop user-confirm-backdrop" role="presentation"><section className="user-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="user-confirm-title" aria-describedby="user-confirm-message"><span className={`user-confirm-icon ${confirmDialog.danger ? 'danger' : ''}`}>{confirmDialog.danger ? <Trash2 size={18}/> : <Shield size={18}/>}</span><div className="user-confirm-copy"><h2 id="user-confirm-title">{confirmDialog.title}</h2><p id="user-confirm-message">{confirmDialog.message}</p></div><div className="user-edit-actions"><button className="button button-quiet" disabled={busy} onClick={() => setConfirmDialog(null)}>Cancelar</button><button className={`button ${confirmDialog.danger ? 'button-danger' : 'button-primary'}`} disabled={busy} onClick={() => { const action = confirmDialog.onConfirm; setConfirmDialog(null); action(); }}>{confirmDialog.confirmLabel}</button></div></section></div>}
    {temporaryPassword && <div className="user-edit-backdrop user-temp-backdrop" role="presentation"><section className="user-confirm-dialog user-temp-dialog" role="dialog" aria-modal="true" aria-labelledby="temp-password-title"><span className="user-confirm-icon"><KeyRound size={18}/></span><div className="user-confirm-copy"><h2 id="temp-password-title">Clave temporal generada</h2><p>Entrégasela directamente a <strong>{temporaryPassword.username}</strong>. Al ingresar, tendrá que crear una contraseña nueva. Esta clave no volverá a mostrarse.</p></div><code className="temporary-password-value">{temporaryPassword.value}</code><div className="user-edit-actions"><button className="button button-quiet" onClick={() => { setTemporaryPassword(null); setCopiedTemporaryPassword(false); }}>Cerrar</button><button className="button button-primary" onClick={() => void copyTemporaryPassword()}><Copy size={15}/>{copiedTemporaryPassword ? 'Copiada' : 'Copiar clave'}</button></div></section></div>}
  </>;
}
