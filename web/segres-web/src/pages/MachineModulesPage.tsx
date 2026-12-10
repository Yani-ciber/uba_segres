import { useEffect, useMemo, useState } from 'react';
import { Boxes, CheckCircle2, MapPin, Puzzle, Search, Wrench } from 'lucide-react';
import './MachineModulesPage.css';

type MachineModule = { id: number; name: string; code: string | null; active: boolean; incidentCount: number };
type Machine = { id: number; code: string; name: string; serial: string | null; model: string | null; manufacturer: string | null; active: boolean; siteId: number | null; site: string; modules: MachineModule[] };
const isStandby = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f\s_-]/g, '').toLocaleUpperCase('es') === 'STANDBY';

export default function MachineModulesPage() {
  const [machines, setMachines] = useState<Machine[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [siteFilter, setSiteFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    fetch('/api/maquinas/modulos', { cache: 'no-store' }).then(async response => {
      if (!response.ok) throw new Error('No se pudo cargar el catálogo de módulos por máquina.');
      return await response.json() as Machine[];
    }).then(data => {
      if (!current) return;
      const physicalMachines = data.filter(machine => !isStandby(machine.name));
      setMachines(physicalMachines);
      setSelectedId(physicalMachines[0]?.id ?? null);
    }).catch(cause => { if (current) setError(cause instanceof Error ? cause.message : 'Error al cargar las máquinas.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, []);

  const sites = useMemo(() => [...new Set(machines.map(machine => machine.site).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [machines]);
  const filteredMachines = useMemo(() => machines.filter(machine =>
    (!siteFilter || machine.site === siteFilter) &&
    (!search || `${machine.name} ${machine.code} ${machine.serial ?? ''} ${machine.model ?? ''}`.toLocaleLowerCase('es').includes(search.toLocaleLowerCase('es')))
  ), [machines, siteFilter, search]);
  const selected = filteredMachines.find(machine => machine.id === selectedId) ?? filteredMachines[0] ?? null;
  const activeModules = [...(selected?.modules.filter(module => module.active) ?? [])].sort((a, b) => {
    const priority = (count: number) => count > 10 ? 0 : count >= 5 ? 1 : 2;
    return priority(a.incidentCount) - priority(b.incidentCount) || b.incidentCount - a.incidentCount || a.name.localeCompare(b.name, 'es');
  });
  const machineKind = selected?.name.toLocaleUpperCase('es').startsWith('MC') ? 'mailer' : 'embosser';

  return <>
    <div className="welcome-row machine-modules-title"><div><p className="eyebrow">ACTIVOS Y COMPONENTES</p><h1>Módulos por máquina</h1><p className="muted">Consulta los módulos registrados según máquina y sede.</p></div><div className="machine-modules-total"><span className="metric-icon"><Puzzle size={17}/></span><strong>{machines.length}</strong><small>máquinas</small></div></div>
    <section className="machine-modules-filters panel"><label className="table-search"><Search size={15}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar máquina, serie o modelo" aria-label="Buscar máquina, serie o modelo"/></label><label className="machine-site-filter"><MapPin size={15}/><select value={siteFilter} onChange={event => { setSiteFilter(event.target.value); setSelectedId(null); }} aria-label="Filtrar por sede"><option value="">Todas las sedes</option>{sites.map(site => <option key={site} value={site}>{site}</option>)}</select></label></section>
    {error && <div className="inline-error machine-modules-error" role="alert">{error}</div>}
    {loading ? <section className="panel machine-modules-loading">Cargando máquinas y módulos…</section> : !filteredMachines.length ? <section className="panel machine-modules-empty"><Boxes size={22}/><strong>No hay máquinas para mostrar</strong><p>Revisa el filtro o registra máquinas y sus módulos en Administración.</p></section> : <div className="machine-modules-layout">
      <aside className="panel machine-picker"><div className="machine-picker-heading"><strong>Máquinas</strong><span>{filteredMachines.length}</span></div><div className="machine-picker-list">{filteredMachines.map(machine => <button type="button" key={machine.id} className={`machine-picker-item ${selected?.id === machine.id ? 'selected' : ''}`} onClick={() => setSelectedId(machine.id)}><span className="machine-picker-icon"><Boxes size={17}/></span><span className="machine-picker-copy"><strong>{machine.name}</strong><small>{machine.model || 'Modelo no registrado'} · {machine.site}</small></span><span className={`machine-picker-count ${machine.active ? '' : 'inactive'}`}>{machine.modules.filter(module => module.active).length}</span></button>)}</div></aside>
      {selected && <main className="machine-module-detail">
        <section className="panel machine-identity"><div className="machine-identity-icon"><Boxes size={21}/></div><div className="machine-identity-copy"><p className="eyebrow">{selected.site}</p><h2>{selected.name}</h2><div className="machine-identity-meta"><span>Modelo <strong>{selected.model || '—'}</strong></span><span>Serie <strong>{selected.serial || '—'}</strong></span></div></div><span className={`status-pill ${selected.active ? 'status-active' : 'status-inactive'}`}><i/>{selected.active ? 'Activa' : 'Inactiva'}</span></section>
        <section className="panel machine-schematic-panel"><div className="panel-heading"><div><h2>Vista referencial del equipo</h2><p className="muted">Esquema visual ilustrativo; no representa la ubicación física exacta de cada módulo.</p></div><span className="machine-type-badge">{machineKind === 'mailer' ? 'MAILER' : 'EMBOSADORA'}</span></div><div className={`machine-schematic ${machineKind}`} aria-label={`Esquema referencial de ${selected.name}`}><div className="schematic-conveyor"><span className="conveyor-line"/><span className="conveyor-wheel wheel-left"/><span className="conveyor-wheel wheel-right"/></div><div className="schematic-units">{(machineKind === 'mailer' ? ['Entrada', 'Alimentación', 'Procesamiento', 'Salida'] : ['Entrada', 'Estaciones', 'Grabado', 'Salida']).map((unit, index) => <div key={unit} className={`schematic-unit schematic-unit-${index + 1}`}><span className="schematic-window"/><span className="schematic-unit-label">{unit}</span></div>)}</div><div className="schematic-console"><span/><i/><i/><i/></div></div></section>
        <section className="panel machine-module-catalog"><div className="panel-heading"><div><h2>Módulos registrados</h2><p className="muted">Incidencias correctivas y otros · 2025–2026, ordenadas por prioridad.</p></div><span className="module-count"><Puzzle size={15}/>{activeModules.length} activos</span></div>{activeModules.length ? <div className="machine-module-grid" style={{ gridTemplateRows: `repeat(${Math.ceil(activeModules.length / 2)}, minmax(55px, auto))` }}>{activeModules.map(module => {
          const severity = module.incidentCount > 10 ? 'high' : module.incidentCount >= 5 ? 'medium' : 'normal';
          return <article key={module.id} className={`machine-module-card module-incidence-${severity}`}><span className="module-card-icon"><Wrench size={16}/></span><span className="module-card-copy"><strong>{module.name}</strong><small>{module.incidentCount} {module.incidentCount === 1 ? 'incidencia' : 'incidencias'}</small></span>{severity !== 'normal' && <span className={`module-incidence-indicator ${severity}`} aria-label={`${module.incidentCount} incidencias; prioridad ${severity === 'high' ? 'alta' : 'media'}`} title={`${module.incidentCount} incidencias · Correctivos y Otros, 2025–2026`}><i aria-hidden="true"/>{severity === 'high' ? 'Alta' : 'Media'}</span>}<span className="module-state active"><CheckCircle2 size={14}/>Activo</span></article>;
        })}</div> : <div className="machine-no-modules"><Puzzle size={19}/><strong>Sin módulos activos</strong><p>Esta máquina no tiene módulos activos registrados.</p></div>}</section>
      </main>}
    </div>}
  </>;
}
