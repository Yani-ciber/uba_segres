import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import {
  Activity, ArrowDownToLine, ArrowUpRight, Bell, Boxes, CalendarDays, ChartNoAxesCombined,
  ChevronDown, CircleHelp, ClipboardCheck, ClipboardList, Clock3, Command, FileSpreadsheet, FileText, Gauge, LogOut, Menu, Puzzle, Search, Settings2, Target, UserCog, Wrench, X,
} from 'lucide-react';
import MachinesPage from './pages/MachinesPage';
import LoginPage from './pages/LoginPage';
import AccountDialog from './components/AccountDialog';
import UsersAdministrationPage from './pages/UsersAdministrationPage';
import CatalogsPage from './pages/CatalogsPage';
import MaintenancesPage from './pages/MaintenancesPage';
import MaintenanceImportPage from './pages/MaintenanceImportPage';
import CostsPage from './pages/CostsPage';
import CalendarPage from './pages/CalendarPage';
import InventoryPage from './pages/InventoryPage';
import InvoicesPage from './pages/InvoicesPage';
import OperationsPage from './pages/OperationsPage';
import ProviderPlanPage from './pages/ProviderPlanPage';
import ShiftCoveragePage from './pages/ShiftCoveragePage';
import MachineModulesPage from './pages/MachineModulesPage';
import MachineModulesAdminPage from './pages/MachineModulesAdminPage';
import './Overview.css';
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const OkrPage = lazy(() => import('./pages/OkrPage'));
const ProductionPage = lazy(() => import('./pages/ProductionPage'));

type AuthUser = { id: string; username: string; displayName: string; role: string; mustChangePassword: boolean; canReviewRegistrations: boolean; permissions: string[] };

const navigationPermissions: Record<string, string> = { '/': 'dashboard.view', '/mantenimientos': 'mantenimientos.view', '/mantenimientos/importar': 'mantenimientos.import', '/operaciones': 'operaciones.view', '/produccion': 'graficas.view', '/maquinas': 'maquinas.view', '/modulos': 'maquinas.view', '/analitica': 'graficas.view', '/okr': 'graficas.view', '/facturas': 'facturacion.view', '/calendario': 'calendario.view', '/proveedor': 'catalogos.manage', '/turnos': 'turnos.manage', '/administracion/usuarios': 'users.manage', '/administracion/catalogos': 'catalogos.manage', '/administracion/modulos-maquina': 'maquinas.edit' };

const navigation = [
  { label: 'Resumen', to: '/', icon: Gauge },
  { label: 'Mantenimientos', to: '/mantenimientos', icon: Wrench },
  { label: 'Carga masiva', to: '/mantenimientos/importar', icon: FileSpreadsheet },
  { label: 'Operaciones', to: '/operaciones', icon: Activity },
  { label: 'Producción', to: '/produccion', icon: ChartNoAxesCombined },
  { label: 'OKR', to: '/okr', icon: Target },
  { label: 'Módulos', to: '/modulos', icon: Puzzle },
  { label: 'Máquinas', to: '/maquinas', icon: Boxes },
  { label: 'Gráficas', to: '/analitica', icon: Activity },
  { label: 'Facturación', to: '/facturas', icon: FileText },
  { label: 'Calendario', to: '/calendario', icon: CalendarDays },
  { label: 'Plan proveedor', to: '/proveedor', icon: ClipboardCheck },
  { label: 'Turnos y cobertura', to: '/turnos', icon: Clock3 },
  { label: 'Usuarios y permisos', to: '/administracion/usuarios', icon: UserCog },
  { label: 'Catálogos', to: '/administracion/catalogos', icon: Settings2 },
];

const navigationGroups = [
  { key: 'operacion', label: 'Operaci\u00f3n', icon: Wrench, paths: ['/mantenimientos', '/mantenimientos/importar', '/operaciones', '/produccion', '/maquinas', '/modulos'] },
  { key: 'seguimiento', label: 'Seguimiento', icon: ChartNoAxesCombined, paths: ['/okr', '/analitica', '/facturas', '/calendario'] },
  { key: 'planificacion', label: 'Planificaci\u00f3n', icon: ClipboardCheck, paths: ['/proveedor', '/turnos'] },
];

function Overview({ canImport }: { canImport: boolean }) {
  const [summary, setSummary] = useState<{ machines: number; maintenances: number; spareParts: number; maintenanceCost: number; inventoryBalancesLoaded: boolean; recentActivity: { machine: string; type: string; state: string; report: string | null; date: string | null }[] } | null>(null);
  const [summaryError, setSummaryError] = useState(false);
  useEffect(() => {
    fetch('/api/dashboard/summary').then(async response => {
      if (!response.ok) throw new Error('summary');
      setSummary(await response.json());
    }).catch(() => setSummaryError(true));
  }, []);
  const number = (value: number) => value.toLocaleString('es-PE');
  const activityDate = (value: string | null) => value ? new Date(value).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Fecha no registrada';
  const metrics = [
    { label: 'Mantenimientos registrados', value: summary ? number(summary.maintenances) : '—', note: 'Historial migrado y validado', icon: Wrench },
    { label: 'Máquinas registradas', value: summary ? number(summary.machines) : '—', note: 'Activos físicos de la empresa', icon: Boxes },
    { label: 'Repuestos en catálogo', value: summary ? number(summary.spareParts) : '—', note: summary?.inventoryBalancesLoaded ? 'Con saldos de inventario' : 'Saldos iniciales pendientes', icon: ClipboardList },
    { label: 'Facturación histórica', value: summary ? `USD ${summary.maintenanceCost.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : '—', note: 'Subtotal de servicios · sin IGV', icon: ChartNoAxesCombined },
  ];
  return <>
    <div className="welcome-row"><div><p className="eyebrow">CENTRO DE OPERACIONES</p><h1>Resumen operativo</h1><p className="muted">Un vistazo claro al estado del mantenimiento y los activos.</p></div><button className="button button-primary" disabled><ArrowDownToLine size={16}/> Exportar reporte</button></div>
    <div className="notice"><span className="notice-icon"><Activity size={18}/></span><div><strong>Datos migrados y verificados</strong><p>Máquinas, mantenimientos, piezas y costos ya están disponibles en la nueva base.</p>{summaryError && <p className="inline-error" role="alert">No se pudo cargar el resumen. Comprueba la conexión de SQL Server.</p>}</div><span className="notice-state"><i className="state-good"/> Base V2</span></div>
    <div className="section-heading"><div><h2>Vista general</h2><p className="muted">Indicadores del sistema</p></div><button className="select-button" disabled>Últimos 30 días <ChevronDown size={15}/></button></div>
    <div className="metric-grid">
      {metrics.map(({ label, icon: Icon, note, value }) => <article className="metric-card" key={label}><div className="metric-top"><span className="metric-icon"><Icon size={17}/></span><span className="metric-value">{summary ? value : <span className="metric-dash">—</span>}</span></div><p className="metric-label">{label}</p><p className="metric-note">{note}</p></article>)}
    </div>
    <div className="overview-bottom"><section className="panel activity-panel"><div className="panel-heading"><div><h2>Actividad reciente</h2><p className="muted">Últimos mantenimientos registrados</p></div><NavLink className="text-button" to="/mantenimientos">Ver mantenimientos <ArrowUpRight size={15}/></NavLink></div>{summary?.recentActivity.length ? <div className="activity-list">{summary.recentActivity.map((item, index) => <article className="activity-item" key={`${item.report ?? 'orden'}-${item.date ?? index}-${index}`}><span className="activity-marker"><Wrench size={15}/></span><div className="activity-detail"><strong>{item.machine} <span>· {item.type}</span></strong><small>{item.report ? `Reporte ${item.report}` : 'Sin número de reporte'}</small></div><span className={`activity-state activity-state-${item.state.toLowerCase().replaceAll(' ', '-')}`}>{item.state}</span><time>{activityDate(item.date)}</time></article>)}</div> : <div className="empty-state"><span><Activity size={20}/></span><strong>No hay mantenimientos recientes</strong><p>Los nuevos registros aparecerán aquí.</p></div>}</section><section className="panel quick-panel"><div className="panel-heading"><div><h2>Accesos rápidos</h2><p className="muted">Tareas frecuentes</p></div><Command size={17} className="subtle-icon"/></div>{canImport && <NavLink to="/mantenimientos/importar" className="quick-link"><span className="quick-icon"><FileSpreadsheet size={17}/></span><span><strong>Carga masiva de mantenimientos</strong><small>Importar registros desde Excel</small></span><ArrowUpRight size={15}/></NavLink>}<NavLink to="/calendario" className="quick-link"><span className="quick-icon"><CalendarDays size={17}/></span><span><strong>Calendario</strong><small>Ver mantenimientos por fecha</small></span><ArrowUpRight size={15}/></NavLink><NavLink to="/operaciones" className="quick-link"><span className="quick-icon"><Activity size={17}/></span><span><strong>Operaciones</strong><small>Revisar proyección de piezas</small></span><ArrowUpRight size={15}/></NavLink><NavLink to="/facturas" className="quick-link"><span className="quick-icon"><FileText size={17}/></span><span><strong>Facturación</strong><small>Consultar servicios e importes</small></span><ArrowUpRight size={15}/></NavLink></section></div>
  </>;
}

export default function App() {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [administrationOpen, setAdministrationOpen] = useState(location.pathname.startsWith('/administracion/'));
  const [openNavigationGroups, setOpenNavigationGroups] = useState<Record<string, boolean>>(() => Object.fromEntries(
    navigationGroups.map(group => [group.key, group.paths.some(path => location.pathname === path || location.pathname.startsWith(`${path}/`))])
  ));
  const [user, setUser] = useState<AuthUser | null>(null);
  const [pendingRegistrations, setPendingRegistrations] = useState(0);
  const [authReady, setAuthReady] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [photoRevision, setPhotoRevision] = useState(0);
  const [photoFailed, setPhotoFailed] = useState(false);
  const hasPermission = (permission: string) => user?.permissions.includes(permission) ?? false;
  const canManage = hasPermission('users.manage');
  const canManageRoles = hasPermission('roles.manage');
  const canEditMachines = hasPermission('maquinas.edit');
  const canImport = hasPermission('mantenimientos.import');
  const canCreateMaintenance = hasPermission('mantenimientos.create');
  const canEditMaintenance = hasPermission('mantenimientos.edit');
  const canDeleteMaintenance = hasPermission('mantenimientos.delete');
  useEffect(() => {
    const activeGroup = navigationGroups.find(group => group.paths.some(path => location.pathname === path || location.pathname.startsWith(`${path}/`)));
    if (activeGroup) setOpenNavigationGroups(current => ({ ...current, [activeGroup.key]: true }));
    if (location.pathname.startsWith('/administracion/')) setAdministrationOpen(true);
  }, [location.pathname]);
  const refreshPendingRegistrations = useCallback(async () => {
    if (!user?.canReviewRegistrations) { setPendingRegistrations(0); return; }
    try {
      const response = await fetch('/api/auth/registration-requests', { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json() as { requests?: unknown[] };
      setPendingRegistrations(data.requests?.length ?? 0);
    } catch { /* Keep the last known badge count during temporary network outages. */ }
  }, [user?.canReviewRegistrations]);
  useEffect(() => {
    let active = true;
    fetch('/api/auth/me').then(async response => {
      if (response.ok) return await response.json() as AuthUser;
      return null;
    }).catch(() => null).then(value => {
      if (active) { setUser(value); setAccountOpen(value?.mustChangePassword ?? false); setAuthReady(true); }
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    void refreshPendingRegistrations();
    const timer = window.setInterval(() => void refreshPendingRegistrations(), 10_000);
    window.addEventListener('focus', refreshPendingRegistrations);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refreshPendingRegistrations); };
  }, [refreshPendingRegistrations]);
  const close = () => setMobileOpen(false);
  async function logout() {
    try {
      const csrfResponse = await fetch('/api/auth/csrf');
      if (!csrfResponse.ok) throw new Error();
      const { token } = await csrfResponse.json() as { token: string };
      const response = await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-CSRF-TOKEN': token } });
      if (!response.ok) throw new Error();
      setAccountOpen(false); setUser(null); setPhotoFailed(false); setPhotoRevision(value => value + 1);
    } catch { window.alert('No se pudo cerrar la sesión. Inténtalo nuevamente.'); }
  }
  if (!authReady) return <div className="auth-loading"><span className="brand-mark"><Activity size={21}/></span><strong>SEGRES</strong></div>;
  if (!user) return <LoginPage onLogin={value => { setUser(value); setPhotoFailed(false); setPhotoRevision(revision => revision + 1); setAccountOpen(value.mustChangePassword); }}/>;
  return <div className="app-shell">
    {mobileOpen && <button aria-label="Cerrar menú" className="scrim" onClick={close}><X/></button>}
    <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
      <div className="brand"><span className="brand-mark"><Activity size={21}/></span><span><strong>SEGRES</strong><small>GESTIÓN DE MANTENIMIENTO</small></span><button className="close-menu" onClick={close} aria-label="Cerrar menú"><X size={19}/></button></div>
      <div className="workspace-label">PLANTA PRINCIPAL <ChevronDown size={14}/></div>
      <p className="nav-label">MENÚ PRINCIPAL</p>
      <nav className="main-nav">
        {navigation.filter(item => item.to === '/' && hasPermission(navigationPermissions[item.to] ?? '')).map(({ label, to, icon: Icon }) => <NavLink key={to} to={to} onClick={close} className={({ isActive }) => `nav-link ${isActive ? 'nav-active' : ''}`} end><Icon size={18}/><span>{label}</span></NavLink>)}
        {navigationGroups.map(group => {
          const items = navigation.filter(item => group.paths.includes(item.to) && hasPermission(navigationPermissions[item.to] ?? ''));
          if (!items.length) return null;
          const open = openNavigationGroups[group.key] ?? false;
          const active = group.paths.some(path => location.pathname === path || location.pathname.startsWith(`${path}/`));
          const GroupIcon = group.icon;
          return <div className={`nav-group ${active ? 'nav-group-active' : ''}`} key={group.key}>
            <button type="button" className={`nav-link nav-group-toggle ${active ? 'nav-active' : ''}`} aria-expanded={open} onClick={() => setOpenNavigationGroups(current => ({ ...current, [group.key]: !open }))}>
              <GroupIcon size={18}/><span>{group.label}</span><ChevronDown size={15} className={`nav-group-chevron ${open ? 'is-open' : ''}`}/>
            </button>
            {open && <div className="nav-submenu">{items.map(({ label, to, icon: Icon }) => <NavLink key={to} to={to} onClick={close} className={({ isActive }) => `nav-link nav-sub-link ${isActive ? 'nav-active' : ''}`}><Icon size={16}/><span>{label}</span></NavLink>)}</div>}
          </div>;
        })}
        {(canManage || hasPermission('catalogos.manage') || canEditMachines) && <div className={`nav-group ${location.pathname.startsWith('/administracion/') ? 'nav-group-active' : ''}`}>
          <button type="button" className={`nav-link nav-group-toggle ${location.pathname.startsWith('/administracion/') ? 'nav-active' : ''}`} aria-expanded={administrationOpen} onClick={() => setAdministrationOpen(open => !open)}><Settings2 size={18}/><span>Administración</span><ChevronDown size={15} className={`nav-group-chevron ${administrationOpen ? 'is-open' : ''}`}/></button>
          {administrationOpen && <div className="nav-submenu">{canManage && <NavLink to="/administracion/usuarios" onClick={close} className={({ isActive }) => `nav-link nav-sub-link ${isActive ? 'nav-active' : ''}`}><UserCog size={16}/><span>Usuarios y permisos</span></NavLink>}{hasPermission('catalogos.manage') && <NavLink to="/administracion/catalogos" onClick={close} className={({ isActive }) => `nav-link nav-sub-link ${isActive ? 'nav-active' : ''}`}><ClipboardList size={16}/><span>Catálogos</span></NavLink>}{canEditMachines && <NavLink to="/administracion/modulos-maquina" onClick={close} className={({ isActive }) => `nav-link nav-sub-link ${isActive ? 'nav-active' : ''}`}><Puzzle size={16}/><span>Administrar módulos</span></NavLink>}</div>}
        </div>}
      </nav>
      <div className="sidebar-footer"><button className="help-link"><CircleHelp size={17}/> Centro de ayuda <ArrowUpRight size={14}/></button><div className="user-card"><button className="avatar profile-avatar" aria-label="Cambiar foto de perfil" onClick={() => setAccountOpen(true)}><span>{user.displayName.slice(0, 1).toUpperCase()}</span>{!photoFailed && <img key={`sidebar-${user.id}-${photoRevision}`} src={`/api/auth/profile-photo?v=${photoRevision}`} alt="" onError={() => setPhotoFailed(true)}/>}</button><button className="user-details-button" onClick={() => setAccountOpen(true)}><strong>{user.displayName}</strong><small>{user.role}</small></button><button aria-label="Cerrar sesión" title="Cerrar sesión" onClick={logout}><LogOut size={16}/></button></div></div>
    </aside>
    <main className="main-area"><header className="topbar"><button className="mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Abrir menú"><Menu/></button><div className="breadcrumbs"><span>SEGRES</span><span className="crumb-sep">/</span><strong>Gestión de mantenimiento</strong></div><div className="top-actions"><label className="global-search"><Search size={16}/><input placeholder="Buscar en el sistema" aria-label="Buscar en el sistema"/><kbd>⌘ K</kbd></label><button className="icon-button notification-button" aria-label={pendingRegistrations ? `Notificaciones: ${pendingRegistrations} solicitudes de registro pendientes` : 'Notificaciones'} title={pendingRegistrations ? `${pendingRegistrations} solicitudes de registro pendientes` : 'Sin notificaciones pendientes'} onClick={() => { void refreshPendingRegistrations(); setAccountOpen(true); }}><Bell size={18}/>{pendingRegistrations > 0 && <span className="notification-count">{pendingRegistrations > 9 ? '9+' : pendingRegistrations}</span>}</button><div className="profile-divider"/><button className="profile profile-button" onClick={() => setAccountOpen(true)}><span className="avatar avatar-light profile-avatar"><span>{user.displayName.slice(0, 1).toUpperCase()}</span>{!photoFailed && <img key={`header-${user.id}-${photoRevision}`} src={`/api/auth/profile-photo?v=${photoRevision}`} alt="" onError={() => setPhotoFailed(true)}/>}</span><span><strong>{user.displayName}</strong><small>{user.role}</small></span></button></div></header>
      <div className="page-content"><Routes>
        <Route path="/" element={<Overview canImport={canImport}/>}/>
        <Route path="/maquinas" element={hasPermission('maquinas.view') ? <MachinesPage canCreate={hasPermission('maquinas.create')} canEdit={hasPermission('maquinas.edit')}/> : <Navigate to="/" replace/>}/>
        <Route path="/modulos" element={hasPermission('maquinas.view') ? <MachineModulesPage/> : <Navigate to="/" replace/>}/>
        <Route path="/mantenimientos" element={hasPermission('mantenimientos.view') ? <MaintenancesPage canCreate={canCreateMaintenance} canEdit={canEditMaintenance} canDelete={canDeleteMaintenance}/> : <Navigate to="/" replace/>}/>
        <Route path="/mantenimientos/importar" element={canImport ? <MaintenanceImportPage/> : <Navigate to="/" replace/>}/>
        <Route path="/operaciones" element={hasPermission('operaciones.view') ? <OperationsPage/> : <Navigate to="/" replace/>}/>
        <Route path="/produccion" element={hasPermission('graficas.view') ? <Suspense fallback={<div className="panel">Cargando producción…</div>}><ProductionPage/></Suspense> : <Navigate to="/" replace/>}/>
        <Route path="/inventario" element={hasPermission('inventario.view') ? <InventoryPage/> : <Navigate to="/" replace/>}/>
        <Route path="/costos" element={hasPermission('costos.view') ? <CostsPage/> : <Navigate to="/" replace/>}/>
        <Route path="/facturas" element={hasPermission('facturacion.view') ? <InvoicesPage/> : <Navigate to="/" replace/>}/>
        <Route path="/analitica" element={hasPermission('graficas.view') ? <Suspense fallback={<div className="panel">Cargando gráficas…</div>}><AnalyticsPage/></Suspense> : <Navigate to="/" replace/>}/>
        <Route path="/okr" element={hasPermission('graficas.view') ? <Suspense fallback={<div className="panel">Cargando OKR…</div>}><OkrPage canEditModuleReviews={canEditMaintenance}/></Suspense> : <Navigate to="/" replace/>}/>
        <Route path="/calendario" element={hasPermission('calendario.view') ? <CalendarPage/> : <Navigate to="/" replace/>}/>
        <Route path="/proveedor" element={hasPermission('catalogos.manage') ? <ProviderPlanPage/> : <Navigate to="/" replace/>}/>
        <Route path="/turnos" element={hasPermission('turnos.manage') ? <ShiftCoveragePage/> : <Navigate to="/" replace/>}/>
        <Route path="/administracion/usuarios" element={canManage ? <UsersAdministrationPage canManageRoles={canManageRoles} currentUserId={user.id}/> : <Navigate to="/" replace/>}/>
        <Route path="/administracion/catalogos" element={hasPermission('catalogos.manage') ? <CatalogsPage/> : <Navigate to="/" replace/>}/>
        <Route path="/administracion/modulos-maquina" element={canEditMachines ? <MachineModulesAdminPage/> : <Navigate to="/" replace/>}/>
      </Routes><footer className="page-footer"><span>SEGRES · Sistema integral de gestión</span><span>Entorno de modernización · v2.0</span></footer></div>
    </main>
    {accountOpen && <AccountDialog onClose={() => setAccountOpen(false)} onPhotoUpdated={() => { setPhotoFailed(false); setPhotoRevision(value => value + 1); }} onPasswordChanged={() => { setUser(current => current ? { ...current, mustChangePassword: false } : current); setAccountOpen(false); }} canReviewRegistrations={user.canReviewRegistrations} mustChangePassword={user.mustChangePassword}/>}
  </div>;
}
