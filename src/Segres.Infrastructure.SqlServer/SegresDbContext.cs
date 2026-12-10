using Microsoft.EntityFrameworkCore;
using Segres.Application.Machines;
using Segres.Application.Dashboard;
using Segres.Application.Billing;
using Segres.Application.Calendar;
using Segres.Application.Inventory;
using Segres.Domain.Entities;
using Segres.Application.Maintenance;
using Segres.Application.Security;
using Segres.Application.Operations;

namespace Segres.Infrastructure.SqlServer;

public sealed class SegresDbContext(DbContextOptions<SegresDbContext> options) : DbContext(options)
{
    public DbSet<Maquina> Maquinas => Set<Maquina>();
    public DbSet<Sede> Sedes => Set<Sede>();
    public DbSet<Modulo> Modulos => Set<Modulo>();
    public DbSet<ModuloAlias> ModuloAliases => Set<ModuloAlias>();
    public DbSet<CatalogoModulo> CatalogoModulos => Set<CatalogoModulo>();
    public DbSet<Feriado> Feriados => Set<Feriado>();
    public DbSet<PlanPreventivoProveedor> PlanesPreventivosProveedor => Set<PlanPreventivoProveedor>();
    public DbSet<RevisionModuloPlan> RevisionesModulosPlan => Set<RevisionModuloPlan>();
    public DbSet<HorarioTurnoMensual> HorariosTurnosMensuales => Set<HorarioTurnoMensual>();
    public DbSet<RegistroSinOperador> RegistrosSinOperador => Set<RegistroSinOperador>();
    public DbSet<OrdenMantenimiento> OrdenesMantenimiento => Set<OrdenMantenimiento>();
    public DbSet<TipoMantenimiento> TiposMantenimiento => Set<TipoMantenimiento>();
    public DbSet<Severidad> Severidades => Set<Severidad>();
    public DbSet<Usuario> Usuarios => Set<Usuario>();
    public DbSet<PerfilUsuario> PerfilesUsuario => Set<PerfilUsuario>();
    public DbSet<SolicitudRegistro> SolicitudesRegistro => Set<SolicitudRegistro>();
    public DbSet<TokenRecuperacionContrasena> TokensRecuperacionContrasena => Set<TokenRecuperacionContrasena>();
    public DbSet<Rol> Roles => Set<Rol>();
    public DbSet<Permiso> Permisos => Set<Permiso>();
    public DbSet<RolPermiso> RolesPermisos => Set<RolPermiso>();
    public DbSet<EventoAuditoria> EventosAuditoria => Set<EventoAuditoria>();
    public DbSet<Repuesto> Repuestos => Set<Repuesto>();
    public DbSet<Existencia> Existencias => Set<Existencia>();
    public DbSet<CostoMantenimiento> CostosMantenimiento => Set<CostoMantenimiento>();
    public DbSet<DetalleCosto> DetallesCosto => Set<DetalleCosto>();
    public DbSet<FacturaServicio> FacturasServicio => Set<FacturaServicio>();
    public DbSet<FacturaReglaCostoV2> FacturasReglaCosto => Set<FacturaReglaCostoV2>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Maquina>(b =>
        {
            b.ToTable("Maquina", "core");
            b.HasKey(x => x.MaquinaId);
            b.HasIndex(x => x.Codigo).IsUnique();
            b.Property(x => x.Codigo).HasMaxLength(40).IsRequired();
            b.Property(x => x.Nombre).HasMaxLength(120).IsRequired();
            b.Property(x => x.Serie).HasMaxLength(100);
            b.Property(x => x.Modelo).HasMaxLength(100);
            b.Property(x => x.Fabricante).HasMaxLength(100);
            b.Property(x => x.ProduccionPorHora).HasPrecision(12, 2);
            b.Property(x => x.UnidadContador).HasMaxLength(30);
            b.Property(x => x.RowVersion).IsRowVersion();
            b.HasOne(x => x.Sede).WithMany().HasForeignKey(x => x.SedeId);
        });
        modelBuilder.Entity<Sede>(b =>
        {
            b.ToTable("Sede", "core");
            b.HasKey(x => x.SedeId);
            b.HasIndex(x => x.Codigo).IsUnique();
            b.Property(x => x.Codigo).HasMaxLength(30).IsRequired();
            b.Property(x => x.Nombre).HasMaxLength(120).IsRequired();
        });
        modelBuilder.Entity<Modulo>(b =>
        {
            b.ToTable("Modulo", "maintenance");
            b.HasKey(x => x.ModuloId);
            b.Property(x => x.Codigo).HasMaxLength(50);
            b.Property(x => x.Nombre).HasMaxLength(120).IsRequired();
            b.HasOne(x => x.Maquina).WithMany().HasForeignKey(x => x.MaquinaId);
        });
        modelBuilder.Entity<ModuloAlias>(b =>
        {
            b.ToTable("ModuloAlias", "maintenance");
            b.HasKey(x => x.ModuloAliasId);
            b.HasIndex(x => new { x.MaquinaId, x.Alias }).IsUnique();
            b.Property(x => x.Alias).HasMaxLength(160).IsRequired();
            b.HasOne<Modulo>().WithMany().HasForeignKey(x => x.ModuloId);
        });
        modelBuilder.Entity<CatalogoModulo>(b =>
        {
            b.ToTable("CatalogoModulo", "maintenance");
            b.HasKey(x => x.CatalogoModuloId);
            b.HasIndex(x => x.Nombre).IsUnique();
            b.Property(x => x.Codigo).HasMaxLength(50);
            b.Property(x => x.Nombre).HasMaxLength(120).IsRequired();
            b.Property(x => x.CreadoUtc).HasDefaultValueSql("SYSUTCDATETIME()");
        });
        modelBuilder.Entity<Feriado>(b =>
        {
            b.ToTable("Feriado", "core");
            b.HasKey(x => x.Fecha);
            b.Property(x => x.Nombre).HasMaxLength(150);
        });
        modelBuilder.Entity<PlanPreventivoProveedor>(b =>
        {
            b.ToTable("PlanPreventivoProveedor", "maintenance");
            b.HasKey(x => x.PlanPreventivoProveedorId);
            b.HasIndex(x => new { x.MaquinaId, x.FechaProgramada });
            b.HasIndex(x => x.OrdenMantenimientoId).IsUnique().HasFilter("[OrdenMantenimientoId] IS NOT NULL");
            b.Property(x => x.Proveedor).HasMaxLength(120).IsRequired();
            b.Property(x => x.HoraProgramada).HasColumnType("time(0)").HasDefaultValueSql("'09:00:00'");
            b.Property(x => x.Observacion).HasMaxLength(500);
            b.Property(x => x.Estado).HasMaxLength(20).IsRequired();
            b.Property(x => x.CreadoUtc).HasDefaultValueSql("SYSUTCDATETIME()").ValueGeneratedOnAdd();
            b.Property(x => x.ActualizadoUtc).HasDefaultValueSql("SYSUTCDATETIME()");
            b.Property(x => x.RowVersion).IsRowVersion();
            b.HasOne(x => x.Maquina).WithMany().HasForeignKey(x => x.MaquinaId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.OrdenMantenimiento).WithMany().HasForeignKey(x => x.OrdenMantenimientoId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<RevisionModuloPlan>(b =>
        {
            b.ToTable("RevisionModuloPlan", "maintenance");
            b.HasKey(x => x.RevisionModuloPlanId);
            b.HasIndex(x => new { x.ModuloId, x.FechaProgramada }).IsUnique()
                .HasFilter("[Estado] <> N'Cancelada'");
            b.HasIndex(x => new { x.Estado, x.FechaProgramada });
            b.Property(x => x.Estado).HasMaxLength(20).IsRequired();
            b.Property(x => x.Observacion).HasMaxLength(500);
            b.Property(x => x.CreadoUtc).HasDefaultValueSql("SYSUTCDATETIME()").ValueGeneratedOnAdd();
            b.Property(x => x.ActualizadoUtc).HasDefaultValueSql("SYSUTCDATETIME()");
            b.Property(x => x.RowVersion).IsRowVersion();
            b.HasOne(x => x.Modulo).WithMany().HasForeignKey(x => x.ModuloId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Usuario>().WithMany().HasForeignKey(x => x.CreadoPorUsuarioId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<HorarioTurnoMensual>(b =>
        {
            b.ToTable("HorarioTurnoMensual", "operation");
            b.HasKey(x => x.HorarioTurnoMensualId);
            b.HasIndex(x => new { x.Anio, x.Mes, x.DiaSemana, x.CodigoTurno }).IsUnique();
            b.Property(x => x.CodigoTurno).HasMaxLength(30).IsRequired();
            b.Property(x => x.NombreTurno).HasMaxLength(60).IsRequired();
            b.Property(x => x.HoraInicio).HasColumnType("time(0)");
            b.Property(x => x.HoraFin).HasColumnType("time(0)");
            b.Property(x => x.ActualizadoUtc).HasDefaultValueSql("SYSUTCDATETIME()");
            b.Property(x => x.RowVersion).IsRowVersion();
            b.HasOne<Usuario>().WithMany().HasForeignKey(x => x.ActualizadoPorUsuarioId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<RegistroSinOperador>(b =>
        {
            b.ToTable("RegistroSinOperador", "operation");
            b.HasKey(x => x.RegistroSinOperadorId);
            b.HasIndex(x => new { x.Fecha, x.MaquinaId, x.CodigoTurno });
            b.HasIndex(x => new { x.MaquinaId, x.Fecha, x.CodigoTurno }).IsUnique().HasFilter("[Anulado] = 0");
            b.Property(x => x.CodigoTurno).HasMaxLength(30).IsRequired();
            b.Property(x => x.HorasAfectadas).HasPrecision(6, 2);
            b.Property(x => x.Motivo).HasMaxLength(40).IsRequired();
            b.Property(x => x.Observacion).HasMaxLength(500);
            b.Property(x => x.RegistradoUtc).HasDefaultValueSql("SYSUTCDATETIME()");
            b.Property(x => x.RowVersion).IsRowVersion();
            b.HasOne(x => x.Maquina).WithMany().HasForeignKey(x => x.MaquinaId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Usuario>().WithMany().HasForeignKey(x => x.RegistradoPorUsuarioId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Usuario>().WithMany().HasForeignKey(x => x.AnuladoPorUsuarioId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<OrdenMantenimiento>(b =>
        {
            b.ToTable("OrdenMantenimiento", "maintenance");
            b.HasKey(x => x.OrdenMantenimientoId);
            b.HasIndex(x => x.Codigo).IsUnique();
            b.HasIndex(x => new { x.MaquinaId, x.FechaInicio });
            b.Property(x => x.Codigo).HasMaxLength(60).IsRequired();
            b.Property(x => x.ReporteOrigen).HasMaxLength(60);
            b.Property(x => x.Estado).HasMaxLength(30).IsRequired();
            b.Property(x => x.HoraReinicio).HasColumnType("time(0)");
            b.Property(x => x.Falla).HasMaxLength(2000);
            b.Property(x => x.FallaEncontrada).HasMaxLength(2000);
            b.Property(x => x.AccionCorrectiva).HasMaxLength(2000);
            b.Property(x => x.Solucion).HasMaxLength(2000);
            b.Property(x => x.Observacion).HasColumnType("nvarchar(max)");
            b.Property(x => x.Turno).HasMaxLength(50);
            b.Property(x => x.TipoOrigen).HasMaxLength(50);
            b.Property(x => x.DiaSemanaOrigen).HasMaxLength(50);
            b.Property(x => x.CriticidadOrigen).HasMaxLength(50);
            b.Property(x => x.SerieOrigen).HasMaxLength(100);
            b.Property(x => x.ModeloOrigen).HasMaxLength(100);
            b.Property(x => x.RepuestosOrigen).HasColumnType("nvarchar(max)");
            b.Property(x => x.AtencionOrigen).HasMaxLength(255);
            b.Property(x => x.TotalTiempoOrigen).HasMaxLength(255);
            b.Property(x => x.TSolOrigen).HasMaxLength(255);
            b.Property(x => x.RegistradoUtc).HasDefaultValueSql("SYSUTCDATETIME()").ValueGeneratedOnAdd();
            b.Property(x => x.RowVersion).IsRowVersion();
        });
        modelBuilder.Entity<TipoMantenimiento>(b =>
        {
            b.ToTable("TipoMantenimiento", "maintenance");
            b.HasKey(x => x.TipoMantenimientoId);
            b.HasIndex(x => x.Codigo).IsUnique();
            b.Property(x => x.Codigo).HasMaxLength(40).IsRequired();
            b.Property(x => x.Nombre).HasMaxLength(100).IsRequired();
        });
        modelBuilder.Entity<Severidad>(b =>
        {
            b.ToTable("Severidad", "maintenance");
            b.HasKey(x => x.SeveridadId);
            b.HasIndex(x => x.Codigo).IsUnique();
            b.Property(x => x.Codigo).HasMaxLength(40).IsRequired();
            b.Property(x => x.Nombre).HasMaxLength(100).IsRequired();
        });
        modelBuilder.Entity<Rol>(b =>
        {
            b.ToTable("Rol", "security");
            b.HasKey(x => x.RolId);
            b.HasIndex(x => x.Codigo).IsUnique();
            b.Property(x => x.Codigo).HasMaxLength(50).IsRequired();
            b.Property(x => x.Nombre).HasMaxLength(100).IsRequired();
        });
        modelBuilder.Entity<Permiso>(b =>
        {
            b.ToTable("Permiso", "security");
            b.HasKey(x => x.PermisoId);
            b.HasIndex(x => x.Codigo).IsUnique();
            b.Property(x => x.Codigo).HasMaxLength(100).IsRequired();
            b.Property(x => x.Nombre).HasMaxLength(120).IsRequired();
        });
        modelBuilder.Entity<RolPermiso>(b =>
        {
            b.ToTable("RolPermiso", "security");
            b.HasKey(x => new { x.RolId, x.PermisoId });
            b.HasOne(x => x.Rol).WithMany(x => x.Permisos).HasForeignKey(x => x.RolId);
            b.HasOne(x => x.Permiso).WithMany().HasForeignKey(x => x.PermisoId);
        });
        modelBuilder.Entity<Usuario>(b =>
        {
            b.ToTable("Usuario", "security");
            b.HasKey(x => x.UsuarioId);
            b.HasIndex(x => x.Correo).IsUnique();
            b.HasIndex(x => x.NombreUsuario).IsUnique();
            b.Property(x => x.Nombre).HasMaxLength(100).IsRequired();
            b.Property(x => x.Apellido).HasMaxLength(100).IsRequired();
            b.Property(x => x.Correo).HasMaxLength(254).IsRequired();
            b.Property(x => x.NombreUsuario).HasMaxLength(100).IsRequired();
            b.Property(x => x.HashContrasena).HasMaxLength(500);
            b.Property(x => x.RowVersion).IsRowVersion();
            b.HasOne(x => x.Rol).WithMany().HasForeignKey(x => x.RolId);
        });
        modelBuilder.Entity<PerfilUsuario>(b =>
        {
            b.ToTable("PerfilUsuario", "security");
            b.HasKey(x => x.UsuarioId);
            b.Property(x => x.Foto).HasColumnType("varbinary(max)").IsRequired();
            b.Property(x => x.ContentType).HasMaxLength(80).IsRequired();
            b.Property(x => x.ActualizadoUtc).HasDefaultValueSql("SYSUTCDATETIME()");
            b.HasOne<Usuario>().WithOne().HasForeignKey<PerfilUsuario>(x => x.UsuarioId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<SolicitudRegistro>(b =>
        {
            b.ToTable("SolicitudRegistro", "security");
            b.HasKey(x => x.SolicitudRegistroId);
            b.HasIndex(x => x.Correo).IsUnique();
            b.HasIndex(x => x.NombreUsuario).IsUnique();
            b.Property(x => x.Nombre).HasMaxLength(100).IsRequired();
            b.Property(x => x.Apellido).HasMaxLength(100).IsRequired();
            b.Property(x => x.Correo).HasMaxLength(254).IsRequired();
            b.Property(x => x.NombreUsuario).HasMaxLength(100).IsRequired();
            b.Property(x => x.HashContrasena).HasMaxLength(500).IsRequired();
            b.Property(x => x.CreadoUtc).HasDefaultValueSql("SYSUTCDATETIME()");
        });
        modelBuilder.Entity<TokenRecuperacionContrasena>(b =>
        {
            b.ToTable("TokenRecuperacionContrasena", "security");
            b.HasKey(x => x.TokenRecuperacionContrasenaId);
            b.HasIndex(x => new { x.UsuarioId, x.ExpiraUtc });
            b.Property(x => x.TokenHash).HasColumnType("char(64)").HasMaxLength(64).IsRequired();
            b.Property(x => x.CreadoUtc).HasDefaultValueSql("SYSUTCDATETIME()");
            b.HasOne<Usuario>().WithMany().HasForeignKey(x => x.UsuarioId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<EventoAuditoria>(b =>
        {
            b.ToTable("EventoAuditoria", "security");
            b.HasKey(x => x.EventoAuditoriaId);
            b.Property(x => x.Accion).HasMaxLength(100).IsRequired();
            b.Property(x => x.Entidad).HasMaxLength(150).IsRequired();
            b.Property(x => x.ClaveEntidad).HasMaxLength(150);
            b.Property(x => x.CorrelationId).HasMaxLength(100);
            b.Property(x => x.Detalle).HasColumnType("nvarchar(max)");
            b.Property(x => x.FechaUtc).HasDefaultValueSql("SYSUTCDATETIME()").ValueGeneratedOnAdd();
        });
        modelBuilder.Entity<Repuesto>(b =>
        {
            b.ToTable("Repuesto", "inventory");
            b.HasKey(x => x.RepuestoId);
            b.HasIndex(x => x.Codigo).IsUnique();
            b.Property(x => x.Codigo).HasMaxLength(100).IsRequired();
            b.Property(x => x.Nombre).HasMaxLength(200).IsRequired();
            b.Property(x => x.Unidad).HasMaxLength(30).IsRequired();
            b.Property(x => x.CostoUnitario).HasPrecision(12, 2);
            b.Property(x => x.CostoMoneda).HasColumnType("char(3)");
            b.Property(x => x.DescripcionOrigen).HasColumnType("nvarchar(max)");
            b.Property(x => x.StockMinimo).HasPrecision(18, 3);
        });
        modelBuilder.Entity<Existencia>(b =>
        {
            b.ToTable("Existencia", "inventory");
            b.HasKey(x => new { x.RepuestoId, x.SedeId });
            b.Property(x => x.StockActual).HasPrecision(18, 3);
            b.Property(x => x.RowVersion).IsRowVersion();
        });
        modelBuilder.Entity<CostoMantenimiento>(b =>
        {
            b.ToTable("CostoMantenimiento", "billing");
            b.HasKey(x => x.CostoMantenimientoId);
            b.HasIndex(x => x.OrdenMantenimientoId);
            b.Property(x => x.Importe).HasPrecision(14, 2);
            b.Property(x => x.Horas).HasPrecision(8, 2);
            b.Property(x => x.Moneda).HasColumnType("char(3)");
        });
        modelBuilder.Entity<DetalleCosto>(b =>
        {
            b.ToTable("DetalleCosto", "billing");
            b.HasKey(x => x.DetalleCostoId);
            b.Property(x => x.Concepto).HasMaxLength(80).IsRequired();
            b.Property(x => x.Importe).HasPrecision(14, 2);
        });
        modelBuilder.Entity<FacturaServicio>(b =>
        {
            b.ToTable("FacturaServicio", "billing");
            b.HasKey(x => x.FacturaServicioId);
            b.HasIndex(x => x.HuellaOrigen).IsUnique();
            b.HasIndex(x => new { x.Fecha, x.FacturaServicioId });
            b.Property(x => x.HuellaOrigen).HasColumnType("varbinary(32)").IsRequired();
            b.Property(x => x.Reporte).HasMaxLength(60);
            b.Property(x => x.Maquina).HasMaxLength(50);
            b.Property(x => x.TipoDia).HasMaxLength(20).IsRequired();
            b.Property(x => x.Descripcion).HasMaxLength(50);
            b.Property(x => x.TiempoTramo75).HasMaxLength(20);
            b.Property(x => x.TiempoTramo100).HasMaxLength(20);
            b.Property(x => x.HoraSolucion).HasMaxLength(20);
            b.Property(x => x.MontoTramo75).HasPrecision(10, 2);
            b.Property(x => x.MontoTramo100).HasPrecision(10, 2);
            b.Property(x => x.MontoUsd).HasPrecision(10, 2);
            b.Property(x => x.Moneda).HasColumnType("char(3)");
        });
        modelBuilder.Entity<FacturaReglaCostoV2>(b =>
        {
            b.HasNoKey();
            b.ToView("FacturaReglaCosto", "billing");
            b.Property(x => x.Fecha).HasColumnType("date");
            b.Property(x => x.HoraLlegada).HasColumnType("time(0)");
            b.Property(x => x.HoraSalida).HasColumnType("time(0)");
            b.Property(x => x.TipoDia).HasMaxLength(30);
            b.Property(x => x.Descripcion).HasMaxLength(250);
            b.Property(x => x.MontoTramo75).HasPrecision(10, 2);
            b.Property(x => x.MontoTramo100).HasPrecision(10, 2);
            b.Property(x => x.MontoUsd).HasPrecision(10, 2);
            b.Property(x => x.TarifaHora).HasPrecision(10, 2);
        });
    }
}

public sealed class MachineReader(SegresDbContext db) : IMachineReader
{
    public async Task<PageResult<MachineListItem>> SearchAsync(string? search, int page, int pageSize, CancellationToken cancellationToken)
    {
        var query = db.Maquinas.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x => x.Codigo.Contains(term) || x.Nombre.Contains(term) ||
                (x.Modelo != null && x.Modelo.Contains(term)) || (x.Serie != null && x.Serie.Contains(term)));
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query.OrderBy(x => x.Nombre).ThenBy(x => x.Codigo)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new MachineListItem(x.MaquinaId, x.Codigo, x.Nombre, x.Serie, x.Modelo,
                x.Sede == null ? "Sin sede" : x.Sede.Nombre, x.SedeId, x.Fabricante,
                db.OrdenesMantenimiento.AsNoTracking()
                    .Where(order => order.MaquinaId == x.MaquinaId && order.Estado == "Completado" &&
                        order.ContadorFinal != null && order.ContadorFinal >= 0 &&
                        (order.FechaFin != null || order.FechaInicio != null || order.FechaSolicitud != null))
                    .OrderByDescending(order => order.FechaFin ?? order.FechaInicio ?? order.FechaSolicitud)
                    .ThenByDescending(order => order.OrdenMantenimientoId)
                    .Select(order => order.ContadorFinal).FirstOrDefault() ?? x.ContadorActual,
                x.UnidadContador,
                x.Critica, x.Activa, x.FechaPuestaServicio, x.ProduccionPorHora))
            .ToListAsync(cancellationToken);
        return new PageResult<MachineListItem>(items, page, pageSize, total);
    }

    public async Task<IReadOnlyList<MachineSiteOption>> ActiveSitesAsync(CancellationToken cancellationToken) =>
        await db.Sedes.AsNoTracking().Where(x => x.Activa).OrderBy(x => x.Nombre)
            .Select(x => new MachineSiteOption(x.SedeId, x.Codigo, x.Nombre)).ToListAsync(cancellationToken);

    public async Task<int?> CreateAsync(CreateMachineCommand command, int userId, CancellationToken cancellationToken)
    {
        var code = string.IsNullOrWhiteSpace(command.Code) ? await GenerateMachineCodeAsync(cancellationToken) : command.Code.Trim();
        if (await db.Maquinas.AnyAsync(x => x.Codigo == code, cancellationToken)) return null;
        var machine = new Maquina
        {
            Codigo = code,
            SedeId = command.SiteId,
            Nombre = command.Name.Trim(),
            Modelo = string.IsNullOrWhiteSpace(command.Model) ? null : command.Model.Trim(),
            Serie = string.IsNullOrWhiteSpace(command.Serial) ? null : command.Serial.Trim(),
            Fabricante = string.IsNullOrWhiteSpace(command.Manufacturer) ? null : command.Manufacturer.Trim(),
            ContadorActual = command.Counter,
            UnidadContador = string.IsNullOrWhiteSpace(command.CounterUnit) ? null : command.CounterUnit.Trim(),
            Critica = command.Critical,
            FechaPuestaServicio = command.ProductionStartDate,
            ProduccionPorHora = command.ProductionPerHour,
            Activa = true
        };
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        db.Maquinas.Add(machine);
        await db.SaveChangesAsync(cancellationToken);
        db.EventosAuditoria.Add(new EventoAuditoria
        {
            UsuarioId = userId, Accion = "MaquinaCreada", Entidad = "Maquina",
            ClaveEntidad = machine.MaquinaId.ToString(System.Globalization.CultureInfo.InvariantCulture),
            Detalle = $"Se registró la máquina {machine.Codigo}."
        });
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return machine.MaquinaId;
    }

    public async Task<MachineUpdateResult> UpdateAsync(int id, UpdateMachineCommand command, int userId, CancellationToken cancellationToken)
    {
        var machine = await db.Maquinas.SingleOrDefaultAsync(x => x.MaquinaId == id, cancellationToken);
        if (machine is null) return new MachineUpdateResult(false, false);
        var code = string.IsNullOrWhiteSpace(command.Code) ? machine.Codigo : command.Code.Trim();
        if (await db.Maquinas.AnyAsync(x => x.MaquinaId != id && x.Codigo == code, cancellationToken))
            return new MachineUpdateResult(true, true);

        machine.Codigo = code;
        machine.SedeId = command.SiteId;
        machine.Nombre = command.Name.Trim();
        machine.Modelo = string.IsNullOrWhiteSpace(command.Model) ? null : command.Model.Trim();
        machine.Serie = string.IsNullOrWhiteSpace(command.Serial) ? null : command.Serial.Trim();
        machine.Fabricante = string.IsNullOrWhiteSpace(command.Manufacturer) ? null : command.Manufacturer.Trim();
        machine.ContadorActual = command.Counter;
        machine.UnidadContador = string.IsNullOrWhiteSpace(command.CounterUnit) ? null : command.CounterUnit.Trim();
        machine.Critica = command.Critical;
        machine.FechaPuestaServicio = command.ProductionStartDate;
        machine.ProduccionPorHora = command.ProductionPerHour;
        db.EventosAuditoria.Add(new EventoAuditoria
        {
            UsuarioId = userId, Accion = "MaquinaActualizada", Entidad = "Maquina",
            ClaveEntidad = id.ToString(System.Globalization.CultureInfo.InvariantCulture),
            Detalle = $"Se actualizaron los datos de la máquina {machine.Codigo}."
        });
        await db.SaveChangesAsync(cancellationToken);
        return new MachineUpdateResult(true, false);
    }

    private async Task<string> GenerateMachineCodeAsync(CancellationToken cancellationToken)
    {
        string code;
        do
        {
            code = $"MAQ-{Guid.NewGuid():N}"[..12].ToUpperInvariant();
        } while (await db.Maquinas.AnyAsync(x => x.Codigo == code, cancellationToken));
        return code;
    }

    public async Task<bool> SetActiveAsync(int id, bool active, int userId, CancellationToken cancellationToken)
    {
        var machine = await db.Maquinas.SingleOrDefaultAsync(x => x.MaquinaId == id, cancellationToken);
        if (machine is null) return false;
        if (machine.Activa == active) return true;
        machine.Activa = active;
        db.EventosAuditoria.Add(new EventoAuditoria
        {
            UsuarioId = userId,
            Accion = active ? "MaquinaActivada" : "MaquinaDesactivada",
            Entidad = "Maquina",
            ClaveEntidad = id.ToString(System.Globalization.CultureInfo.InvariantCulture),
            Detalle = $"La máquina {machine.Codigo} fue {(active ? "activada" : "desactivada")}."
        });
        await db.SaveChangesAsync(cancellationToken);
        return true;
    }
}

public sealed class CredentialService(SegresDbContext db) : ICredentialService
{
    private readonly Microsoft.AspNetCore.Identity.PasswordHasher<Usuario> _hasher = new();

    public async Task<AuthenticatedUser?> SignInAsync(string username, string password, CancellationToken cancellationToken)
    {
        var key = username.Trim();
        var user = await db.Usuarios.Include(x => x.Rol)
            .SingleOrDefaultAsync(x => x.Activo && x.EliminadoUtc == null && (x.NombreUsuario == key || x.Correo == key), cancellationToken);
        var verified = false;
        if (user?.HashContrasena is { Length: > 0 } hash)
        {
            if (hash.StartsWith("AQAAAA", StringComparison.Ordinal))
            {
                var result = _hasher.VerifyHashedPassword(user, hash, password);
                verified = result != Microsoft.AspNetCore.Identity.PasswordVerificationResult.Failed;
                if (result == Microsoft.AspNetCore.Identity.PasswordVerificationResult.SuccessRehashNeeded)
                    user.HashContrasena = _hasher.HashPassword(user, password);
            }
            else if (hash.Length == 64 && hash.All(Uri.IsHexDigit))
            {
                try
                {
                    var actual = Convert.FromHexString(hash);
                    var expected = System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(password));
                    verified = System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(expected, actual);
                    if (verified) user.HashContrasena = _hasher.HashPassword(user, password);
                }
                catch (FormatException) { verified = false; }
            }
        }

        if (!verified || user is null)
        {
            db.EventosAuditoria.Add(new EventoAuditoria
            {
                Accion = "InicioSesionRechazado", Entidad = "Usuario",
                Detalle = "Credenciales no válidas.", CorrelationId = Guid.NewGuid().ToString("N")
            });
            await db.SaveChangesAsync(cancellationToken);
            return null;
        }

        db.EventosAuditoria.Add(new EventoAuditoria
        {
            UsuarioId = user.UsuarioId, Accion = "InicioSesion", Entidad = "Usuario",
            ClaveEntidad = user.UsuarioId.ToString(System.Globalization.CultureInfo.InvariantCulture),
            CorrelationId = Guid.NewGuid().ToString("N")
        });
        await db.SaveChangesAsync(cancellationToken);
        var permissions = await (from rolePermission in db.RolesPermisos.AsNoTracking()
                                 join permission in db.Permisos.AsNoTracking() on rolePermission.PermisoId equals permission.PermisoId
                                 where rolePermission.RolId == user.RolId
                                 select permission.Codigo).ToArrayAsync(cancellationToken);
        return new(user.UsuarioId, user.NombreUsuario, $"{user.Nombre} {user.Apellido}".Trim(), user.Rol.Codigo, user.Rol.Nombre, user.DebeCambiarContrasena, permissions, Convert.ToBase64String(user.RowVersion));
    }
}

public sealed class MaintenanceReader(SegresDbContext db) : IMaintenanceReader
{
    public async Task<PageResult<MaintenanceListItem>> SearchAsync(
        string? search, string? state, int? machineId, int page, int pageSize, CancellationToken cancellationToken)
    {
        var query = from order in db.OrdenesMantenimiento.AsNoTracking()
                    join machine in db.Maquinas.AsNoTracking() on order.MaquinaId equals machine.MaquinaId
                    join severityRow in db.Severidades.AsNoTracking() on order.SeveridadId equals (int?)severityRow.SeveridadId into severityGroup
                    from severity in severityGroup.DefaultIfEmpty()
                    join typeRow in db.TiposMantenimiento.AsNoTracking() on order.TipoMantenimientoId equals (int?)typeRow.TipoMantenimientoId into typeGroup
                    from type in typeGroup.DefaultIfEmpty()
                    select new { order, machine, severity, type };

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x => x.order.Codigo.Contains(term) || x.machine.Nombre.Contains(term) ||
                (x.order.Falla != null && x.order.Falla.Contains(term)) ||
                (x.order.ReporteOrigen != null && x.order.ReporteOrigen.Contains(term)));
        }
        if (!string.IsNullOrWhiteSpace(state)) query = query.Where(x => x.order.Estado == state);
        if (machineId.HasValue) query = query.Where(x => x.order.MaquinaId == machineId.Value);

        var total = await query.CountAsync(cancellationToken);
        var items = await query.OrderByDescending(x => x.order.FechaSolicitud ?? x.order.RegistradoUtc)
            .ThenByDescending(x => x.order.OrdenMantenimientoId)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new MaintenanceListItem(
                x.order.OrdenMantenimientoId, x.order.Codigo, x.machine.MaquinaId, x.order.TipoMantenimientoId,
                x.order.SeveridadId, x.machine.Nombre, x.type == null ? "Sin tipo" : x.type.Nombre,
                x.severity == null ? "Sin especificar" : x.severity.Nombre, x.order.Estado, x.order.FechaSolicitud, x.order.FechaInicio, x.order.HoraReinicio, x.order.FechaFin,
                x.order.Falla, x.order.ReporteOrigen, x.machine.Serie, x.machine.Modelo))
            .ToListAsync(cancellationToken);
        return new PageResult<MaintenanceListItem>(items, page, pageSize, total);
    }

    public async Task<MaintenanceFormOptions> GetFormOptionsAsync(CancellationToken cancellationToken)
    {
        var machines = await db.Maquinas.AsNoTracking().Where(x => x.Activa).OrderBy(x => x.Nombre)
            .Select(x => new LookupItem(x.MaquinaId, x.Nombre)).ToListAsync(cancellationToken);
        var types = await db.TiposMantenimiento.AsNoTracking().Where(x => x.Activo).OrderBy(x => x.Nombre)
            .Select(x => new LookupItem(x.TipoMantenimientoId, x.Nombre)).ToListAsync(cancellationToken);
        var severities = await db.Severidades.AsNoTracking().OrderBy(x => x.Orden)
            .Select(x => new LookupItem(x.SeveridadId, x.Nombre)).ToListAsync(cancellationToken);
        return new MaintenanceFormOptions(machines, types, severities);
    }

    public async Task<long?> CreateAsync(CreateMaintenanceCommand command, int userId, CancellationToken cancellationToken)
    {
        if (command.Date is null && (command.RequestTime is not null || command.ArrivalTime is not null || command.RestartTime is not null || command.ExitTime is not null))
            return null;
        var machine = await db.Maquinas.SingleOrDefaultAsync(x => x.MaquinaId == command.MachineId && x.Activa, cancellationToken);
        var validType = await db.TiposMantenimiento.AnyAsync(x => x.TipoMantenimientoId == command.TypeId && x.Activo, cancellationToken);
        var validSeverity = command.SeverityId is null || await db.Severidades.AnyAsync(x => x.SeveridadId == command.SeverityId.Value, cancellationToken);
        if (machine is null || !validType || !validSeverity) return null;

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var order = new OrdenMantenimiento
        {
            Codigo = $"SEG-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid():N}"[..22],
            MaquinaId = command.MachineId,
            ContadorInicial = machine.ContadorActual,
            TipoMantenimientoId = command.TypeId,
            SeveridadId = command.SeverityId,
            Estado = command.ExitTime is null ? "Registrado" : "Completado",
            FechaSolicitud = command.Date is not null
                ? DateTime.SpecifyKind(command.Date.Value.ToDateTime(command.RequestTime ?? TimeOnly.MinValue), DateTimeKind.Unspecified)
                : command.RequestedAt?.UtcDateTime ?? DateTime.UtcNow,
            FechaInicio = ComposeDateTime(command.Date, command.ArrivalTime),
            HoraReinicio = command.RestartTime,
            FechaFin = ComposeDateTime(command.Date, command.ExitTime),
            Falla = string.IsNullOrWhiteSpace(command.Failure) ? null : command.Failure.Trim(),
            ReporteOrigen = string.IsNullOrWhiteSpace(command.Report) ? null : command.Report.Trim(),
            Turno = string.IsNullOrWhiteSpace(command.Shift) ? null : command.Shift.Trim()
        };
        db.OrdenesMantenimiento.Add(order);
        await db.SaveChangesAsync(cancellationToken);
        db.EventosAuditoria.Add(new EventoAuditoria
        {
            UsuarioId = userId,
            Accion = "MantenimientoCreado", Entidad = "OrdenMantenimiento",
            ClaveEntidad = order.OrdenMantenimientoId.ToString(System.Globalization.CultureInfo.InvariantCulture),
            Detalle = "Se creó una orden de mantenimiento."
        });
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return order.OrdenMantenimientoId;
    }

    public async Task<bool> UpdateDetailsAsync(long id, UpdateMaintenanceCommand command, int userId, CancellationToken cancellationToken)
    {
        var order = await db.OrdenesMantenimiento.SingleOrDefaultAsync(x => x.OrdenMantenimientoId == id, cancellationToken);
        if (order is null) return false;
        var machineExists = await db.Maquinas.AnyAsync(x => x.MaquinaId == command.MachineId, cancellationToken);
        var severityExists = command.SeverityId is null || await db.Severidades.AnyAsync(x => x.SeveridadId == command.SeverityId.Value, cancellationToken);
        var typeExists = command.TypeId is null || await db.TiposMantenimiento.AnyAsync(x => x.TipoMantenimientoId == command.TypeId, cancellationToken);
        if (!machineExists || !severityExists || !typeExists || (command.Date is null && (command.RequestTime is not null || command.ArrivalTime is not null || command.RestartTime is not null || command.ExitTime is not null)))
            return false;

        var oldDate = order.FechaSolicitud?.ToString("yyyy-MM-dd") ?? "sin fecha";
        order.MaquinaId = command.MachineId;
        order.TipoMantenimientoId = command.TypeId;
        order.SeveridadId = command.SeverityId;
        order.ReporteOrigen = string.IsNullOrWhiteSpace(command.Report) ? null : command.Report.Trim();
        order.FechaSolicitud = command.Date is null ? null : DateTime.SpecifyKind(command.Date.Value.ToDateTime(command.RequestTime ?? TimeOnly.MinValue), DateTimeKind.Unspecified);
        order.FechaInicio = ComposeDateTime(command.Date, command.ArrivalTime);
        order.HoraReinicio = command.RestartTime;
        order.FechaFin = ComposeDateTime(command.Date, command.ExitTime);
        if (command.ExitTime is not null) order.Estado = "Completado";
        else if (order.Estado == "Completado") order.Estado = "Registrado";
        db.EventosAuditoria.Add(new EventoAuditoria
        {
            UsuarioId = userId, Accion = "MantenimientoActualizado", Entidad = "OrdenMantenimiento",
            ClaveEntidad = id.ToString(System.Globalization.CultureInfo.InvariantCulture),
            Detalle = $"Se actualizaron máquina, tipo, reporte y datos de horario. Fecha previa: {oldDate}."
        });
        await db.SaveChangesAsync(cancellationToken);
        return true;
    }

    private static DateTime? ComposeDateTime(DateOnly? date, TimeOnly? time) =>
        date is null || time is null ? null : DateTime.SpecifyKind(date.Value.ToDateTime(time.Value), DateTimeKind.Unspecified);

    public async Task<bool> DeleteMaintenanceIfSafeAsync(long id, int userId, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var deleted = await db.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM maintenance.OrdenMantenimiento
            WHERE OrdenMantenimientoId = {id}
              AND NOT EXISTS (SELECT 1 FROM maintenance.PiezaMantenimiento WHERE OrdenMantenimientoId = {id})
              AND NOT EXISTS (SELECT 1 FROM maintenance.DetalleModulo WHERE OrdenMantenimientoId = {id})
              AND NOT EXISTS (SELECT 1 FROM billing.CostoMantenimiento WHERE OrdenMantenimientoId = {id})
              AND NOT EXISTS (SELECT 1 FROM inventory.Movimiento WHERE OrdenMantenimientoId = {id})
              AND NOT EXISTS (SELECT 1 FROM maintenance.PiezaInstalada WHERE OrdenInstalacionId = {id} OR OrdenRetiroId = {id})
            """, cancellationToken);
        if (deleted != 1)
        {
            await transaction.RollbackAsync(cancellationToken);
            return false;
        }
        db.EventosAuditoria.Add(new EventoAuditoria
        {
            UsuarioId = userId, Accion = "MantenimientoSinFechaEliminado", Entidad = "OrdenMantenimiento",
            ClaveEntidad = id.ToString(System.Globalization.CultureInfo.InvariantCulture),
            Detalle = "Se eliminó una orden de mantenimiento sin registros asociados."
        });
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return true;
    }

    public async Task<bool> CompleteAsync(long id, CompleteMaintenanceCommand command, int userId, CancellationToken cancellationToken)
    {
        var order = await db.OrdenesMantenimiento.SingleOrDefaultAsync(x => x.OrdenMantenimientoId == id, cancellationToken);
        if (order is null || order.Estado == "Completado") return false;
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        order.Estado = "Completado";
        order.FechaFin = DateTime.UtcNow;
        order.ContadorFinal = command.FinalCounter;
        if (command.FinalCounter is not null)
        {
            var machine = await db.Maquinas.SingleOrDefaultAsync(x => x.MaquinaId == order.MaquinaId, cancellationToken);
            if (machine is not null && (machine.ContadorActual is null || command.FinalCounter >= machine.ContadorActual))
                machine.ContadorActual = command.FinalCounter;
        }
        order.FallaEncontrada = command.FailureFound;
        order.AccionCorrectiva = command.CorrectiveAction;
        order.Solucion = command.Solution;
        order.Observacion = command.Notes;
        db.EventosAuditoria.Add(new EventoAuditoria
        {
            UsuarioId = userId, Accion = "MantenimientoCompletado", Entidad = "OrdenMantenimiento",
            ClaveEntidad = id.ToString(System.Globalization.CultureInfo.InvariantCulture),
            Detalle = "Se cerró una orden de mantenimiento."
        });
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return true;
        }
        catch (DbUpdateConcurrencyException)
        {
            await transaction.RollbackAsync(cancellationToken);
            return false;
        }
    }
}

public sealed class DashboardReader(SegresDbContext db) : IDashboardReader
{
    public async Task<DashboardSummary> GetSummaryAsync(CancellationToken cancellationToken)
    {
        var machines = await db.Maquinas.CountAsync(x => x.Activa, cancellationToken);
        var maintenances = await db.OrdenesMantenimiento.CountAsync(cancellationToken);
        var spareParts = await db.Repuestos.CountAsync(x => x.Activo, cancellationToken);
        var snapshotInvoices = await db.FacturasServicio.AsNoTracking()
            .Select(x => new { x.Fecha, x.Reporte, x.Maquina, x.Descripcion, Amount = x.MontoUsd }).ToListAsync(cancellationToken);
        var ruleInvoices = await db.FacturasReglaCosto.AsNoTracking()
            .Select(x => new { x.Fecha, x.Reporte, x.Maquina, x.Descripcion, Amount = x.MontoUsd }).ToListAsync(cancellationToken);
        var snapshotKeys = snapshotInvoices.Select(x => InvoiceIdentity.Create(x.Fecha, x.Reporte, x.Maquina, x.Descripcion)).ToHashSet();
        var cost = snapshotInvoices.Sum(x => x.Amount) + ruleInvoices
            .Where(x => !snapshotKeys.Contains(InvoiceIdentity.Create(x.Fecha, x.Reporte, x.Maquina, x.Descripcion)))
            .Sum(x => x.Amount);
        var recentActivity = await (from order in db.OrdenesMantenimiento.AsNoTracking()
                                    join machine in db.Maquinas.AsNoTracking() on order.MaquinaId equals machine.MaquinaId
                                    join type in db.TiposMantenimiento.AsNoTracking() on order.TipoMantenimientoId equals (int?)type.TipoMantenimientoId into typeGroup
                                    from type in typeGroup.DefaultIfEmpty()
                                    orderby (order.FechaSolicitud ?? order.FechaInicio ?? order.FechaFin ?? order.RegistradoUtc) descending
                                    select new DashboardActivityItem(machine.Nombre,
                                        type == null ? (order.TipoOrigen ?? "OTROS") : type.Nombre,
                                        order.Estado, order.ReporteOrigen,
                                        order.FechaSolicitud ?? order.FechaInicio ?? order.FechaFin ?? order.RegistradoUtc))
            .Take(5).ToListAsync(cancellationToken);
        var inventoryBalancesLoaded = await db.Existencias.AnyAsync(cancellationToken);
        return new DashboardSummary(machines, maintenances, spareParts, cost, inventoryBalancesLoaded, recentActivity);
    }
}

public sealed class AnalyticsReader(SegresDbContext db) : IAnalyticsReader
{
    public async Task<CorrectiveMaintenanceOkr> GetCorrectiveMaintenanceOkrAsync(int baselineYear, int comparisonYear,
        int throughMonth, string maintenanceType, CancellationToken cancellationToken)
    {
        var baselineStart = new DateTime(baselineYear, 1, 1);
        var comparisonStart = new DateTime(comparisonYear, 1, 1);
        var baselineEnd = baselineStart.AddMonths(throughMonth);
        var comparisonEnd = comparisonStart.AddMonths(throughMonth);
        var years = await db.OrdenesMantenimiento.AsNoTracking()
            .Where(order => order.FechaSolicitud != null || order.FechaInicio != null)
            .Select(order => (order.FechaSolicitud ?? order.FechaInicio)!.Value.Year)
            .Distinct().OrderByDescending(year => year).ToListAsync(cancellationToken);
        years = years.Union([baselineYear, comparisonYear]).OrderByDescending(year => year).ToList();

        var source = await (from order in db.OrdenesMantenimiento.AsNoTracking()
                            join machine in db.Maquinas.AsNoTracking() on order.MaquinaId equals machine.MaquinaId
                            join typeRow in db.TiposMantenimiento.AsNoTracking()
                                on order.TipoMantenimientoId equals (int?)typeRow.TipoMantenimientoId into typeGroup
                            from type in typeGroup.DefaultIfEmpty()
                            let serviceDate = order.FechaSolicitud ?? order.FechaInicio
                            where serviceDate >= baselineStart && serviceDate < baselineEnd
                               || serviceDate >= comparisonStart && serviceDate < comparisonEnd
                            select new
                            {
                                Date = serviceDate,
                                MachineId = machine.MaquinaId,
                                SiteId = machine.SedeId,
                                Site = machine.Sede == null ? null : machine.Sede!.Nombre,
                                order.FechaInicio,
                                order.FechaFin,
                                order.TipoOrigen,
                                TypeCode = type == null ? null : type.Codigo,
                                TypeName = type == null ? null : type.Nombre,
                                Machine = machine.Nombre,
                            }).ToListAsync(cancellationToken);

        static string Normalize(string? value) => new(value?.Where(char.IsLetterOrDigit)
            .Select(char.ToUpperInvariant).ToArray() ?? []);
        static string ResolveType(string? origin, string? code, string? name)
        {
            var catalogName = Normalize(name);
            if (catalogName.Length > 0)
                return catalogName;

            var catalogCode = Normalize(code);
            if (catalogCode.Length > 0 && !catalogCode.StartsWith("LEGACY", StringComparison.Ordinal))
                return catalogCode;

            return Normalize(origin);
        }
        static decimal? Average(IEnumerable<decimal> values)
        {
            var list = values.ToList();
            return list.Count == 0 ? null : decimal.Round(list.Average(), 2, MidpointRounding.AwayFromZero);
        }

        static bool IsStandBy(string? origin, string? code, string? name, string machine) =>
            Normalize(machine).Contains("STANDBY", StringComparison.Ordinal) ||
            new[] { origin, code, name }.Any(value => Normalize(value).Contains("STANDBY", StringComparison.Ordinal));
        static bool IsIncluded(string? origin, string? code, string? name, string machine, string filter)
        {
            var type = ResolveType(origin, code, name);
            if (IsStandBy(origin, code, name, machine)) return false;
            var corrective = type.Contains("CORRECTIV", StringComparison.Ordinal) || type == "C";
            var preventive = type.Contains("PREVENTIV", StringComparison.Ordinal) || type == "P";
            return filter switch
            {
                "corrective" => corrective,
                "other" => !corrective && !preventive,
                _ => !preventive,
            };
        }

        var includedRows = source.Where(row => row.Date.HasValue &&
            IsIncluded(row.TipoOrigen, row.TypeCode, row.TypeName, row.Machine, maintenanceType)).ToList();
        var samples = includedRows.Select(row => new
            {
                Year = row.Date!.Value.Year,
                Month = row.Date.Value.Month,
                row.MachineId,
                row.Machine,
                row.SiteId,
                row.Site,
                Minutes = row.FechaInicio.HasValue && row.FechaFin.HasValue && row.FechaFin > row.FechaInicio
                    ? (decimal?)(row.FechaFin.Value - row.FechaInicio.Value).TotalMinutes
                    : null,
            }).ToList();

        CorrectiveOkrPeriod BuildPeriod(int year)
        {
            var rows = samples.Where(row => row.Year == year && row.Month <= throughMonth).ToList();
            var valid = rows.Where(row => row.Minutes.HasValue).Select(row => row.Minutes!.Value).ToList();
            return new CorrectiveOkrPeriod(year, Average(valid), valid.Count, rows.Count - valid.Count);
        }

        var baseline = BuildPeriod(baselineYear);
        var comparison = BuildPeriod(comparisonYear);
        decimal? reduction = baseline.AverageMinutes.HasValue && comparison.AverageMinutes.HasValue
            ? decimal.Round(baseline.AverageMinutes.Value - comparison.AverageMinutes.Value, 2, MidpointRounding.AwayFromZero)
            : (decimal?)null;
        var baselineAverage = baseline.AverageMinutes.GetValueOrDefault();
        decimal? reductionPercent = baselineAverage > 0 && reduction.HasValue
            ? decimal.Round(reduction.Value / baselineAverage * 100m, 2, MidpointRounding.AwayFromZero)
            : (decimal?)null;
        var monthly = Enumerable.Range(1, throughMonth).Select(month =>
        {
            var baselineMonth = samples.Where(row => row.Year == baselineYear && row.Month == month && row.Minutes.HasValue)
                .Select(row => row.Minutes!.Value).ToList();
            var comparisonMonth = samples.Where(row => row.Year == comparisonYear && row.Month == month && row.Minutes.HasValue)
                .Select(row => row.Minutes!.Value).ToList();
            return new CorrectiveOkrMonth(month, Average(baselineMonth), baselineMonth.Count,
                Average(comparisonMonth), comparisonMonth.Count, baselineMonth.Sum(), comparisonMonth.Sum());
        }).ToList();
        var scheduleMachineRows = await db.Maquinas.AsNoTracking()
            .Where(machine => machine.Activa && machine.SedeId != null)
            .Select(machine => new
            {
                machine.MaquinaId,
                machine.Nombre,
                machine.FechaPuestaServicio,
                machine.ProduccionPorHora,
                Site = machine.Sede == null ? "" : machine.Sede.Nombre
            })
            .ToListAsync(cancellationToken);
        var scheduleMachines = scheduleMachineRows
            .Where(machine => !Normalize(machine.Nombre).Contains("STANDBY", StringComparison.Ordinal))
            .Select(machine => new
            {
                machine.MaquinaId,
                machine.Nombre,
                machine.FechaPuestaServicio,
                machine.ProduccionPorHora,
                Site = machine.Site.Length > 0 ? machine.Site :
                    Normalize(machine.Nombre) is "DC1" or "MC2" ? "Miraflores" : "Independencia"
            })
            .ToList();
        var holidayStart = DateOnly.FromDateTime(baselineStart);
        var holidayEnd = DateOnly.FromDateTime(comparisonEnd);
        var holidays = await db.Feriados.AsNoTracking()
            .Where(holiday => holiday.Fecha >= holidayStart && holiday.Fecha < holidayEnd)
            .Select(holiday => holiday.Fecha)
            .ToListAsync(cancellationToken);
        var holidayDates = holidays.ToHashSet();
        var savedScheduleRows = new List<HorarioTurnoMensual>();
        try
        {
            savedScheduleRows = await db.HorariosTurnosMensuales.AsNoTracking()
                .Where(row => (row.Anio == baselineYear || row.Anio == comparisonYear) && row.Mes <= throughMonth ||
                    (row.Anio == baselineYear - 1 || row.Anio == comparisonYear - 1) && row.Mes == 12)
                .ToListAsync(cancellationToken);
        }
        catch (Microsoft.Data.SqlClient.SqlException exception) when (exception.Number == 208)
        {
            // If the optional schedule tables have not been installed, use the standard shift pattern.
        }
        var schedulesByPeriod = savedScheduleRows.GroupBy(row => (row.Anio, row.Mes))
            .ToDictionary(group => group.Key, group => group.ToList());

        List<(TimeOnly Start, TimeOnly End, bool EndNextDay)> DefaultShiftWindows(DateOnly date)
        {
            var windows = new List<(TimeOnly Start, TimeOnly End, bool EndNextDay)>();
            var day = ((int)date.DayOfWeek + 6) % 7 + 1;
            if (day <= 6)
            {
                windows.Add((new TimeOnly(7, 0), new TimeOnly(14, 30), false));
                windows.Add((new TimeOnly(14, 30), new TimeOnly(22, 0), false));
            }
            if (day == 1) windows.Add((new TimeOnly(0, 1), new TimeOnly(6, 0), false));
            if (day <= 5) windows.Add((new TimeOnly(23, 0), day == 5 ? new TimeOnly(6, 0) : new TimeOnly(7, 0), true));
            return windows;
        }

        (decimal Hours, decimal CleaningHours, int Days) MachineSchedule(DateOnly? machineStart, int year, int month)
        {
            var firstDay = new DateOnly(year, month, 1);
            var lastDay = new DateOnly(year, month, DateTime.DaysInMonth(year, month));
            decimal totalMinutes = 0;
            decimal cleaningMinutes = 0;
            var scheduledDates = new HashSet<DateOnly>();
            decimal AddShift(DateTime start, DateTime end)
            {
                var cursor = start;
                decimal eligibleMinutes = 0;
                while (cursor < end)
                {
                    var date = DateOnly.FromDateTime(cursor);
                    var midnight = date.AddDays(1).ToDateTime(TimeOnly.MinValue);
                    var sliceEnd = end < midnight ? end : midnight;
                    if (date.Year == year && date.Month == month && date.DayOfWeek != DayOfWeek.Sunday &&
                        !holidayDates.Contains(date) && (!machineStart.HasValue || machineStart.Value <= date))
                    {
                        var minutes = (decimal)(sliceEnd - cursor).TotalMinutes;
                        totalMinutes += minutes;
                        eligibleMinutes += minutes;
                        scheduledDates.Add(date);
                    }
                    cursor = sliceEnd;
                }
                return eligibleMinutes;
            }

            for (var date = firstDay.AddDays(-1); date <= lastDay; date = date.AddDays(1))
            {
                if (holidayDates.Contains(date)) continue;
                var isoDay = ((int)date.DayOfWeek + 6) % 7 + 1;
                List<(TimeOnly Start, TimeOnly End, bool EndNextDay)> shifts;
                if (schedulesByPeriod.TryGetValue((date.Year, date.Month), out var savedForMonth))
                    shifts = savedForMonth.Where(row => row.DiaSemana == isoDay && row.Activo)
                        .Select(row => (row.HoraInicio, row.HoraFin, row.TerminaDiaSiguiente)).ToList();
                else
                    shifts = DefaultShiftWindows(date);

                foreach (var shift in shifts)
                {
                    var start = date.ToDateTime(shift.Start);
                    var endDate = shift.EndNextDay ? date.AddDays(1) : date;
                    var end = endDate.ToDateTime(shift.End);
                    if (end > start)
                    {
                        var includedMinutes = AddShift(start, end);
                        var fullShiftMinutes = (decimal)(end - start).TotalMinutes;
                        if (includedMinutes > 0 && fullShiftMinutes > 0)
                            cleaningMinutes += Math.Min(includedMinutes, 70m * includedMinutes / fullShiftMinutes);
                    }
                }
            }
            return (totalMinutes / 60m, cleaningMinutes / 60m, scheduledDates.Count);
        }

        var machineMonthly = scheduleMachines.SelectMany(machine => Enumerable.Range(1, throughMonth).Select(month =>
        {
            var baselineSchedule = MachineSchedule(machine.FechaPuestaServicio, baselineYear, month);
            var comparisonSchedule = MachineSchedule(machine.FechaPuestaServicio, comparisonYear, month);
            var baselineDowntime = samples.Where(row => row.MachineId == machine.MaquinaId && row.Year == baselineYear && row.Month == month && row.Minutes.HasValue)
                .Sum(row => row.Minutes!.Value) / 60m;
            var comparisonDowntime = samples.Where(row => row.MachineId == machine.MaquinaId && row.Year == comparisonYear && row.Month == month && row.Minutes.HasValue)
                .Sum(row => row.Minutes!.Value) / 60m;
            var baselineProductiveBeforeStops = Math.Max(0, baselineSchedule.Hours - baselineSchedule.CleaningHours);
            var comparisonProductiveBeforeStops = Math.Max(0, comparisonSchedule.Hours - comparisonSchedule.CleaningHours);
            var baselineAvailable = Math.Max(0, baselineProductiveBeforeStops - baselineDowntime);
            var comparisonAvailable = Math.Max(0, comparisonProductiveBeforeStops - comparisonDowntime);
            var baselineLost = Math.Min(baselineDowntime, baselineProductiveBeforeStops);
            var comparisonLost = Math.Min(comparisonDowntime, comparisonProductiveBeforeStops);
            return new CorrectiveOkrMachineMonth(machine.MaquinaId, machine.Nombre, machine.Site, month,
                baselineSchedule.Days, baselineSchedule.Hours, baselineDowntime, baselineAvailable,
                baselineSchedule.CleaningHours, machine.ProduccionPorHora,
                machine.ProduccionPorHora is null ? null : decimal.Round(baselineAvailable * machine.ProduccionPorHora.Value, 2),
                machine.ProduccionPorHora is null ? null : decimal.Round(baselineLost * machine.ProduccionPorHora.Value, 2),
                comparisonSchedule.Days, comparisonSchedule.Hours, comparisonDowntime, comparisonAvailable,
                comparisonSchedule.CleaningHours,
                machine.ProduccionPorHora is null ? null : decimal.Round(comparisonAvailable * machine.ProduccionPorHora.Value, 2),
                machine.ProduccionPorHora is null ? null : decimal.Round(comparisonLost * machine.ProduccionPorHora.Value, 2));
        })).ToList();
        var sites = scheduleMachines.Select(machine => machine.Site).Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(site => site, StringComparer.OrdinalIgnoreCase).ToList();
        var siteMonthly = sites.SelectMany(site => Enumerable.Range(1, throughMonth).Select(month =>
        {
            int CalendarWorkingDays(int year) => Enumerable.Range(1, DateTime.DaysInMonth(year, month))
                .Count(day =>
                {
                    var date = new DateOnly(year, month, day);
                    return date.DayOfWeek != DayOfWeek.Sunday && !holidayDates.Contains(date);
                });
            var rows = machineMonthly.Where(row => row.Month == month && string.Equals(row.Site, site, StringComparison.OrdinalIgnoreCase)).ToList();
            var baselineScheduled = rows.Sum(row => row.BaselineScheduledHours);
            var comparisonScheduled = rows.Sum(row => row.ComparisonScheduledHours);
            var baselineCleaning = rows.Sum(row => row.BaselineCleaningHours);
            var comparisonCleaning = rows.Sum(row => row.ComparisonCleaningHours);
            var baselineDowntime = rows.Sum(row => row.BaselineDowntimeHours);
            var comparisonDowntime = rows.Sum(row => row.ComparisonDowntimeHours);
            var baselineAvailable = Math.Max(0, baselineScheduled - baselineCleaning - baselineDowntime);
            var comparisonAvailable = Math.Max(0, comparisonScheduled - comparisonCleaning - comparisonDowntime);
            return new CorrectiveOkrSiteMonth(site, month, CalendarWorkingDays(baselineYear), CalendarWorkingDays(comparisonYear),
                baselineScheduled, baselineDowntime, baselineAvailable, baselineCleaning,
                comparisonScheduled, comparisonDowntime, comparisonAvailable, comparisonCleaning);
        })).ToList();
        return new CorrectiveMaintenanceOkr(baselineYear, comparisonYear, throughMonth, maintenanceType, years, baseline, comparison,
            reduction, reductionPercent, monthly, siteMonthly, machineMonthly);
    }

    public async Task<MaintenanceAnalytics> GetMaintenanceAsync(int? requestedYear, CancellationToken cancellationToken)
    {
        var maintenanceYears = await db.OrdenesMantenimiento.AsNoTracking().Where(x => x.FechaSolicitud != null)
            .Select(x => x.FechaSolicitud!.Value.Year).Distinct().ToListAsync(cancellationToken);
        var invoiceYears = await db.FacturasServicio.AsNoTracking().Where(x => x.Fecha != null)
            .Select(x => x.Fecha!.Value.Year).Distinct().ToListAsync(cancellationToken);
        invoiceYears = invoiceYears.Union(await db.FacturasReglaCosto.AsNoTracking().Where(x => x.Fecha != null)
            .Select(x => x.Fecha!.Value.Year).Distinct().ToListAsync(cancellationToken)).ToList();
        var years = maintenanceYears.Union(invoiceYears).OrderByDescending(x => x).ToList();
        var year = requestedYear ?? years.FirstOrDefault(DateTime.UtcNow.Year);

        var rows = await (from order in db.OrdenesMantenimiento.AsNoTracking()
                          join machine in db.Maquinas.AsNoTracking() on order.MaquinaId equals machine.MaquinaId
                          where order.FechaSolicitud != null && order.FechaSolicitud.Value.Year == year
                          select new
                          {
                              Date = order.FechaSolicitud!.Value,
                              Machine = machine.Nombre,
                              Report = order.ReporteOrigen,
                              Type = order.TipoOrigen,
                              Shift = order.Turno,
                              Compliance = order.TotalTiempoOrigen
                          }).ToListAsync(cancellationToken);
        static int Kind(string? type)
        {
            var value = type?.Trim().ToUpperInvariant();
            return value is "P" or "PREVENTIVO" ? 1 : value is "C" or "CORRECTIVO" ? 0 : 2;
        }
        var snapshotInvoices = await db.FacturasServicio.AsNoTracking().Where(x => x.Fecha != null && x.Fecha.Value.Year == year)
            .Select(x => new AnalyticsInvoiceRow(x.Fecha, x.Reporte, x.Maquina, x.Descripcion, x.HoraLlegada, x.HoraSolucion, x.MontoUsd,
                x.MontoTramo75, x.MontoTramo100, x.TiempoTramo75, x.TiempoTramo100)).ToListAsync(cancellationToken);
        var ruleInvoices = await db.FacturasReglaCosto.AsNoTracking().Where(x => x.Fecha != null && x.Fecha.Value.Year == year)
            .Select(x => new AnalyticsInvoiceRow(x.Fecha, x.Reporte, x.Maquina, x.Descripcion, x.HoraLlegada, x.HoraSolucion, x.MontoUsd,
                x.MontoTramo75, x.MontoTramo100, x.TiempoTramo75, x.TiempoTramo100)).ToListAsync(cancellationToken);
        var snapshotInvoiceKeys = snapshotInvoices.Select(x => InvoiceIdentity.Create(x.Date, x.Report, x.Machine, x.Description)).ToHashSet();
        var invoices = snapshotInvoices.Concat(ruleInvoices.Where(x => !snapshotInvoiceKeys.Contains(
            InvoiceIdentity.Create(x.Date, x.Report, x.Machine, x.Description)))).ToList();
        var machineAliases = await db.Maquinas.AsNoTracking().Select(x => new { x.Nombre, x.Codigo }).ToListAsync(cancellationToken);
        var canonicalMachineByAlias = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var machine in machineAliases)
        {
            canonicalMachineByAlias.TryAdd(machine.Nombre.Trim(), machine.Nombre.Trim());
            canonicalMachineByAlias.TryAdd(machine.Codigo.Trim(), machine.Nombre.Trim());
        }
        string CanonicalMachine(string? value) => !string.IsNullOrWhiteSpace(value) && canonicalMachineByAlias.TryGetValue(value.Trim(), out var name)
            ? name : (value ?? string.Empty).Trim();
        var allowedSolutionOrders = rows.Where(x => Kind(x.Type) != 1)
            .Select(x => InvoiceIdentity.CreateOrderMatch(x.Date, x.Report, x.Machine)).ToHashSet();
        var arrivals = invoices.Where(x => x.Arrival.HasValue).Select(x => new
            {
                Hour = x.Arrival!.Value.Hours,
                Key = $"{x.Date?.Date:yyyyMMdd}|{x.Report?.Trim().ToUpperInvariant()}|{x.Machine?.Trim().ToUpperInvariant()}|{x.Arrival.Value.Ticks}"
            }).DistinctBy(x => x.Key).ToList();
        static decimal? ParseSolutionMinutes(string? value) =>
            TimeSpan.TryParse(value, out var duration) && duration.TotalMinutes > 0 ? (decimal)duration.TotalMinutes : null;
        var solutionEvents = invoices.Where(x => !string.IsNullOrWhiteSpace(x.Machine) &&
                !x.Machine.Trim().Equals("STAND BY", StringComparison.OrdinalIgnoreCase) &&
                !InvoiceIdentity.IsStandbyDescription(x.Description) &&
                allowedSolutionOrders.Contains(InvoiceIdentity.CreateOrderMatch(x.Date, x.Report, CanonicalMachine(x.Machine))))
            .Select(x => new { Invoice = x, Minutes = ParseSolutionMinutes(x.SolutionTime) })
            .Where(x => x.Minutes.HasValue)
            .Select(x => new
            {
                Machine = x.Invoice.Machine!.Trim(),
                Minutes = x.Minutes!.Value,
                Key = InvoiceIdentity.CreateService(x.Invoice.Date, x.Invoice.Report, x.Invoice.Machine, x.Minutes.Value)
            }).DistinctBy(x => x.Key)
            .GroupBy(x => x.Machine)
            .Select(group => new SolutionTimeByMachine(group.Key, decimal.Round(group.Average(x => x.Minutes), 2), group.Count()))
            .OrderByDescending(x => x.AverageMinutes).ToList();

        static decimal Hours(string? value) => TimeSpan.TryParse(value, out var duration) ? (decimal)duration.TotalHours : 0m;

        var byMonth = Enumerable.Range(1, 12).Select(month =>
        {
            var monthRows = rows.Where(x => x.Date.Month == month).ToList();
            var monthInvoices = invoices.Where(x => x.Date!.Value.Month == month).ToList();
            return new MonthlyAnalytics(month,
                monthRows.Count(x => Kind(x.Type) == 0),
                monthRows.Count(x => Kind(x.Type) == 1),
                monthRows.Count(x => Kind(x.Type) == 2),
                monthInvoices.Sum(x => x.Amount),
                monthInvoices.Sum(x => x.Amount75),
                monthInvoices.Sum(x => x.Amount100),
                monthInvoices.Sum(x => Hours(x.Time75)),
                monthInvoices.Sum(x => Hours(x.Time100)));
        }).ToList();

        var partCosts = await db.Database.SqlQueryRaw<MachinePartCostAnalytics>("""
            SELECT m.Nombre AS [Machine], CAST(SUM(CAST(CASE WHEN pm.Cantidad IS NULL OR pm.Cantidad = 0 THEN 1 ELSE pm.Cantidad END AS decimal(18,3)) * r.CostoUnitario) AS decimal(18,2)) AS [Cost]
            FROM maintenance.PiezaMantenimiento pm
            JOIN maintenance.OrdenMantenimiento o ON o.OrdenMantenimientoId = pm.OrdenMantenimientoId
            JOIN core.Maquina m ON m.MaquinaId = o.MaquinaId
            JOIN maintenance.PiezaCatalogo c ON c.PiezaId = pm.PiezaId
            JOIN inventory.Repuesto r ON r.Codigo = c.Codigo AND r.CostoUnitario IS NOT NULL
            WHERE o.FechaSolicitud >= DATEFROMPARTS({0}, 1, 1) AND o.FechaSolicitud < DATEFROMPARTS({0} + 1, 1, 1)
            GROUP BY m.Nombre
            """, year).ToDictionaryAsync(x => x.Machine, x => x.Cost, cancellationToken);
        var invoiceByMachine = invoices.Where(x => !string.IsNullOrWhiteSpace(x.Machine))
            .GroupBy(x => x.Machine!).ToDictionary(x => x.Key, x => x.Sum(y => y.Amount));
        var machineStats = rows.GroupBy(x => x.Machine)
            .Select(group => new MachineAnalytics(group.Key, group.Count(), invoiceByMachine.GetValueOrDefault(group.Key),
                invoices.Where(invoice => invoice.Machine == group.Key).Sum(invoice => invoice.Amount75),
                invoices.Where(invoice => invoice.Machine == group.Key).Sum(invoice => invoice.Amount100),
                partCosts.GetValueOrDefault(group.Key)))
            .OrderByDescending(x => x.Maintenances).Take(10).ToList();
        var shiftStats = rows.Where(x => !string.IsNullOrWhiteSpace(x.Shift))
            .GroupBy(x => new { x.Machine, Shift = x.Shift!.Trim() })
            .Select(group => new ShiftAnalytics(group.Key.Machine, group.Key.Shift, group.Count()))
            .Where(x => machineStats.Take(8).Any(machine => machine.Machine == x.Machine))
            .OrderBy(x => x.Machine).ThenBy(x => x.Shift).ToList();
        var compliance = rows.GroupBy(x => x.Machine).Select(group => new ComplianceAnalytics(group.Key,
                group.Count(x => string.Equals(x.Compliance?.Trim(), "OK", StringComparison.OrdinalIgnoreCase)),
                group.Count(x => string.Equals(x.Compliance?.Trim(), "NO CUMPLE", StringComparison.OrdinalIgnoreCase))))
            .Where(x => x.Ok + x.Failed > 0).OrderByDescending(x => x.Ok + x.Failed).Take(10).ToList();
        var kpis = new AnalyticsKpis(rows.Count, rows.Count(x => Kind(x.Type) == 0), rows.Count(x => Kind(x.Type) == 1),
            rows.Count(x => Kind(x.Type) == 2), invoices.Sum(x => x.Amount),
            rows.Count(x => string.Equals(x.Compliance?.Trim(), "OK", StringComparison.OrdinalIgnoreCase)),
            rows.Count(x => string.Equals(x.Compliance?.Trim(), "NO CUMPLE", StringComparison.OrdinalIgnoreCase)));
        var topParts = await db.Database.SqlQueryRaw<PartUsageAnalytics>("""
            SELECT TOP (10) CAST(COALESCE(NULLIF(LTRIM(RTRIM(c.Nombre)), N''), NULLIF(LTRIM(RTRIM(pm.PiezaNombreOrigen)), N''), N'Sin nombre') AS nvarchar(200)) AS [Name],
                   SUM(CASE WHEN pm.Cantidad IS NULL OR pm.Cantidad = 0 THEN 1 ELSE pm.Cantidad END) AS [Count]
            FROM maintenance.PiezaMantenimiento pm
            JOIN maintenance.OrdenMantenimiento o ON o.OrdenMantenimientoId = pm.OrdenMantenimientoId
            LEFT JOIN maintenance.PiezaCatalogo c ON c.PiezaId = pm.PiezaId
            WHERE o.FechaSolicitud >= DATEFROMPARTS({0}, 1, 1) AND o.FechaSolicitud < DATEFROMPARTS({0} + 1, 1, 1)
            GROUP BY COALESCE(NULLIF(LTRIM(RTRIM(c.Nombre)), N''), NULLIF(LTRIM(RTRIM(pm.PiezaNombreOrigen)), N''), N'Sin nombre')
            ORDER BY SUM(CASE WHEN pm.Cantidad IS NULL OR pm.Cantidad = 0 THEN 1 ELSE pm.Cantidad END) DESC
            """, year).ToListAsync(cancellationToken);
        var modules = await db.Database.SqlQueryRaw<ModuleAnalytics>("""
            SELECT machine.Nombre AS [Machine], module.Nombre AS [Module], COUNT(*) AS [Count]
            FROM maintenance.DetalleModulo detail
            JOIN maintenance.OrdenMantenimiento orderRow
              ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
            JOIN maintenance.TipoMantenimiento type
              ON type.TipoMantenimientoId = orderRow.TipoMantenimientoId
            JOIN core.Maquina machine ON machine.MaquinaId = orderRow.MaquinaId
            JOIN maintenance.Modulo module
              ON module.ModuloId = detail.ModuloId
             AND module.MaquinaId = orderRow.MaquinaId
            WHERE UPPER(LTRIM(RTRIM(type.Nombre))) IN (N'CORRECTIVO', N'OTROS')
              AND REPLACE(REPLACE(REPLACE(UPPER(LTRIM(RTRIM(machine.Nombre))), N' ', N''), N'-', N''), N'_', N'') <> N'STANDBY'
              AND COALESCE(orderRow.FechaSolicitud, orderRow.FechaInicio, orderRow.FechaFin) >= DATEFROMPARTS({0}, 1, 1)
              AND COALESCE(orderRow.FechaSolicitud, orderRow.FechaInicio, orderRow.FechaFin) < DATEFROMPARTS({0} + 1, 1, 1)
            GROUP BY machine.Nombre, module.Nombre
            ORDER BY COUNT(*) DESC, machine.Nombre, module.Nombre
            """, year).ToListAsync(cancellationToken);
        return new MaintenanceAnalytics(year, years, kpis, byMonth, machineStats,
            Enumerable.Range(0, 24).Select(hour => new HourAnalytics(hour, arrivals.Count(x => x.Hour == hour))).ToList(),
            compliance, shiftStats, topParts, modules, solutionEvents);
    }
}

public sealed record AnalyticsInvoiceRow(DateTime? Date, string? Report, string? Machine, string? Description, TimeSpan? Arrival, string? SolutionTime,
    decimal Amount, decimal Amount75, decimal Amount100, string? Time75, string? Time100);

public sealed class MachinePartCostAnalytics
{
    public string Machine { get; init; } = "";
    public decimal Cost { get; init; }
}

public sealed class PieceProjectionReader(SegresDbContext db) : IPieceProjectionReader
{
    public async Task<PieceProjectionPage> SearchAsync(string? search, string? state, string? machine, int page, int pageSize, CancellationToken cancellationToken)
    {
        const string sql = """
            WITH ChangeEvents AS (
                SELECT DISTINCT m.MaquinaId, m.Nombre AS Machine, p.PiezaId, LTRIM(RTRIM(p.Codigo)) AS Code,
                       p.VidaUtil AS CatalogLife, p.UnidadContador AS CatalogCounterUnit, m.UnidadContador AS MachineCounterUnit,
                       COALESCE(o.FechaFin, o.FechaInicio, o.FechaSolicitud, pm.FechaRegistroUtc) AS ChangeDate,
                       o.ReporteOrigen AS ChangeReport, o.OrdenMantenimientoId AS OrderId,
                       o.ContadorInicial AS CounterStart, o.ContadorFinal AS CounterEnd
                FROM maintenance.PiezaMantenimiento pm
                JOIN maintenance.PiezaCatalogo p ON p.PiezaId = pm.PiezaId
                JOIN maintenance.OrdenMantenimiento o ON o.OrdenMantenimientoId = pm.OrdenMantenimientoId
                JOIN core.Maquina m ON m.MaquinaId = o.MaquinaId
                WHERE o.Estado = N'Completado'
                  AND COALESCE(o.FechaFin, o.FechaInicio, o.FechaSolicitud, pm.FechaRegistroUtc) IS NOT NULL
                  AND NULLIF(LTRIM(RTRIM(p.Codigo)), N'') IS NOT NULL
                  AND LTRIM(RTRIM(p.Codigo)) NOT IN (N'Win10',N'Tarjetas',N'NO REGISTRO',N'Ninguno',N'Ninguna',N'general',N'750 GOLD',N'-')
                  AND EXISTS (
                      SELECT 1
                      FROM inventory.Repuesto r
                      JOIN billing.RepuestoFacturable rf ON rf.RepuestoId = r.RepuestoId
                      WHERE UPPER(LTRIM(RTRIM(r.Codigo))) = UPPER(LTRIM(RTRIM(p.Codigo)))
                        AND rf.Activo = 1
                  )
            ),
            Ordered AS (
                SELECT *,
                       LAG(CounterEnd) OVER(PARTITION BY PiezaId, MaquinaId ORDER BY ChangeDate, OrderId) AS PreviousCounter,
                       LAG(ChangeDate) OVER(PARTITION BY PiezaId, MaquinaId ORDER BY ChangeDate, OrderId) AS PreviousDate
                FROM ChangeEvents
            ),
            PositiveCycles AS (
                SELECT *, CounterEnd - PreviousCounter AS Production,
                       DATEDIFF(DAY, PreviousDate, ChangeDate) AS DaysBetween
                FROM Ordered
                WHERE PreviousCounter IS NOT NULL AND CounterEnd > PreviousCounter AND ChangeDate > PreviousDate
            ),
            Quartiles AS (
                SELECT DISTINCT PiezaId, MaquinaId,
                    PERCENTILE_CONT(0.25) WITHIN GROUP(ORDER BY Production) OVER(PARTITION BY PiezaId, MaquinaId) AS Q1,
                    PERCENTILE_CONT(0.75) WITHIN GROUP(ORDER BY Production) OVER(PARTITION BY PiezaId, MaquinaId) AS Q3
                FROM PositiveCycles
            ),
            Classified AS (
                SELECT c.*,
                       CASE WHEN c.Production < q.Q1 - 1.5 * (q.Q3 - q.Q1)
                                  OR c.Production > q.Q3 + 1.5 * (q.Q3 - q.Q1)
                            THEN NULL ELSE c.Production END AS ValidProduction
                FROM PositiveCycles c JOIN Quartiles q ON q.PiezaId = c.PiezaId AND q.MaquinaId = c.MaquinaId
            ),
            CycleStats AS (
                SELECT PiezaId, MaquinaId, COUNT(ValidProduction) AS ValidCycleCount,
                       AVG(CAST(ValidProduction AS float)) AS AverageLife,
                       STDEVP(CAST(ValidProduction AS float)) AS Deviation,
                       AVG(CASE WHEN ValidProduction IS NOT NULL THEN CAST(DaysBetween AS float) END) AS AverageDays,
                       STDEVP(CASE WHEN ValidProduction IS NOT NULL THEN CAST(DaysBetween AS float) END) AS DeviationDays,
                       SUM(CASE WHEN ValidProduction IS NOT NULL THEN CAST(ValidProduction AS float) END)
                           / NULLIF(SUM(CASE WHEN ValidProduction IS NOT NULL THEN CAST(DaysBetween AS float) END),0) AS AverageProductionPerDay
                FROM Classified GROUP BY PiezaId, MaquinaId
            ),
            CycleMedians AS (
                SELECT DISTINCT PiezaId, MaquinaId,
                       PERCENTILE_CONT(0.5) WITHIN GROUP(ORDER BY DaysBetween) OVER(PARTITION BY PiezaId, MaquinaId) AS MedianDays,
                       PERCENTILE_CONT(0.5) WITHIN GROUP(ORDER BY ValidProduction) OVER(PARTITION BY PiezaId, MaquinaId) AS MedianProduction
                FROM Classified WHERE ValidProduction IS NOT NULL
            ),
            RecentRates AS (
                SELECT DISTINCT PiezaId, MaquinaId,
                       PERCENTILE_CONT(0.5) WITHIN GROUP(ORDER BY CAST(ValidProduction AS float) / NULLIF(DaysBetween, 0))
                           OVER(PARTITION BY PiezaId, MaquinaId) AS RecentProductionPerDay
                FROM Classified
                WHERE ValidProduction IS NOT NULL AND DaysBetween > 0
            ),
            EventCounts AS (
                SELECT PiezaId, MaquinaId, COUNT(*) AS ChangeCount
                FROM ChangeEvents GROUP BY PiezaId, MaquinaId
            ),
            LatestChange AS (
                SELECT *, ROW_NUMBER() OVER(PARTITION BY PiezaId, MaquinaId ORDER BY ChangeDate DESC, OrderId DESC) AS RowNum
                FROM Ordered
            ),
            Estimate AS (
                SELECT l.Machine, l.Code, l.MaquinaId, l.PiezaId, l.ChangeDate, l.ChangeReport,
                       l.CounterStart AS CounterStartAtLastChange, l.CounterEnd AS CounterAtLastChange,
                       CASE WHEN l.PreviousCounter IS NOT NULL AND l.CounterStart >= l.PreviousCounter
                            THEN l.CounterStart - l.PreviousCounter END AS CounterUsedBetweenChanges,
                       s.ValidCycleCount, ec.ChangeCount, s.AverageLife, s.AverageDays, s.DeviationDays, md.MedianDays,
                       md.MedianProduction,
                       COALESCE(rr.RecentProductionPerDay, s.AverageProductionPerDay) AS AverageProductionPerDay,
                       s.Deviation,
                       CASE WHEN l.CatalogLife > 0
                                 AND NULLIF(UPPER(LTRIM(RTRIM(l.CatalogCounterUnit))), N'') = NULLIF(UPPER(LTRIM(RTRIM(m.UnidadContador))), N'')
                            THEN CAST(l.CatalogLife * 0.8 AS decimal(18,2))
                            ELSE CAST(md.MedianProduction * 0.8 AS decimal(18,2)) END AS PreventiveLife,
                       CASE WHEN l.CatalogLife > 0
                                 AND NULLIF(UPPER(LTRIM(RTRIM(l.CatalogCounterUnit))), N'') = NULLIF(UPPER(LTRIM(RTRIM(m.UnidadContador))), N'')
                            THEN CAST(l.CatalogLife AS float) ELSE md.MedianProduction END AS ReferenceLife,
                       CASE WHEN COALESCE(rr.RecentProductionPerDay, s.AverageProductionPerDay) > 0
                            THEN COALESCE(rr.RecentProductionPerDay, s.AverageProductionPerDay)
                                 * DATEDIFF(DAY, l.ChangeDate, GETDATE())
                       END AS EstimatedUsage,
                       DATEDIFF(DAY, l.ChangeDate, GETDATE()) AS DaysSinceChange
                FROM LatestChange l
                JOIN core.Maquina m ON m.MaquinaId = l.MaquinaId
                LEFT JOIN CycleStats s ON s.PiezaId = l.PiezaId AND s.MaquinaId = l.MaquinaId
                LEFT JOIN CycleMedians md ON md.PiezaId = l.PiezaId AND md.MaquinaId = l.MaquinaId
                LEFT JOIN RecentRates rr ON rr.PiezaId = l.PiezaId AND rr.MaquinaId = l.MaquinaId
                JOIN EventCounts ec ON ec.PiezaId = l.PiezaId AND ec.MaquinaId = l.MaquinaId
                WHERE l.RowNum = 1
            ),
            Projection AS (
                SELECT *,
                    CAST(EstimatedUsage * 100.0 / NULLIF(PreventiveLife,0) AS decimal(10,2)) AS UsePercent,
                    CASE WHEN ValidCycleCount < 3 OR PreventiveLife <= 0 OR AverageProductionPerDay <= 0 OR EstimatedUsage IS NULL THEN NULL
                         WHEN EstimatedUsage >= PreventiveLife THEN CONVERT(date, GETDATE())
                         ELSE DATEADD(DAY, CONVERT(int, CEILING((PreventiveLife - EstimatedUsage) / NULLIF(AverageProductionPerDay,0))), CONVERT(date, GETDATE())) END AS ProductionForecast,
                    CASE WHEN ValidCycleCount < 3 OR MedianDays <= 0 THEN NULL
                         ELSE DATEADD(DAY, CONVERT(int, CEILING(MedianDays * 0.8)), CONVERT(date, ChangeDate)) END AS DurationForecast,
                    CASE WHEN ValidCycleCount < 3 OR ReferenceLife <= 0 OR AverageProductionPerDay <= 0 OR EstimatedUsage IS NULL THEN NULL
                         WHEN EstimatedUsage >= ReferenceLife THEN CONVERT(date, GETDATE())
                         ELSE DATEADD(DAY, CONVERT(int, CEILING((ReferenceLife - EstimatedUsage) / NULLIF(AverageProductionPerDay,0))), CONVERT(date, GETDATE())) END AS ProductionChangeForecast,
                    CASE WHEN ValidCycleCount < 3 OR MedianDays <= 0 THEN NULL
                         ELSE DATEADD(DAY, CONVERT(int, CEILING(MedianDays)), CONVERT(date, ChangeDate)) END AS DurationChangeForecast,
                    CASE WHEN AverageProductionPerDay > 0 THEN N'ESTIMACIÓN BASADA EN CICLOS DEL REPUESTO'
                         ELSE N'SIN RITMO HISTÓRICO DE USO' END AS DataQuality
                FROM Estimate
            )
            SELECT Machine, Code, ChangeDate AS LastChange, ChangeReport AS LastChangeReport,
                   CounterStartAtLastChange, CounterAtLastChange, CounterUsedBetweenChanges,
                   PreventiveLife AS UsefulLifeProduction,
                   CASE WHEN EstimatedUsage IS NULL OR EstimatedUsage < 0 THEN NULL ELSE CONVERT(bigint, ROUND(EstimatedUsage,0)) END AS ProductionUsed,
                   UsePercent, CASE WHEN ProductionForecast > DATEADD(YEAR, 1, GETDATE()) THEN NULL ELSE ProductionForecast END AS ProductionForecast,
                   CAST(MedianDays AS decimal(18,2)) AS MedianLifeDays,
                   CASE WHEN DurationForecast > DATEADD(YEAR, 1, GETDATE()) THEN NULL ELSE DurationForecast END AS DurationForecast,
                   CASE
                       WHEN ProductionChangeForecast IS NULL THEN CASE WHEN DurationChangeForecast > DATEADD(YEAR, 1, GETDATE()) THEN NULL ELSE DurationChangeForecast END
                       WHEN DurationChangeForecast IS NULL THEN CASE WHEN ProductionChangeForecast > DATEADD(YEAR, 1, GETDATE()) THEN NULL ELSE ProductionChangeForecast END
                       WHEN ProductionChangeForecast <= DurationChangeForecast THEN CASE WHEN ProductionChangeForecast > DATEADD(YEAR, 1, GETDATE()) THEN NULL ELSE ProductionChangeForecast END
                       ELSE CASE WHEN DurationChangeForecast > DATEADD(YEAR, 1, GETDATE()) THEN NULL ELSE DurationChangeForecast END
                   END AS ExpectedChangeForecast,
                   CAST(AverageDays AS decimal(18,2)) AS AverageCycleDays,
                   CAST(DeviationDays * 100.0 / NULLIF(AverageDays,0) AS decimal(10,2)) AS CycleVariabilityPercent,
                   CASE WHEN ValidCycleCount < 3 THEN N'SIN DATOS'
                        WHEN PreventiveLife IS NULL OR PreventiveLife <= 0 THEN N'SIN CÁLCULO'
                        WHEN EstimatedUsage < 0 THEN N'REVISAR DATOS'
                        WHEN (EstimatedUsage IS NOT NULL AND ReferenceLife > 0 AND EstimatedUsage >= ReferenceLife)
                             OR DaysSinceChange >= MedianDays THEN N'URGENTE'
                        WHEN UsePercent >= 100 OR DaysSinceChange >= CEILING(MedianDays * 0.8) THEN N'CAMBIO YA'
                        WHEN DaysSinceChange >= CEILING(MedianDays * 0.72) THEN N'PRÓXIMO'
                        WHEN UsePercent >= 90 THEN N'PRÓXIMO'
                        ELSE N'OPERATIVO' END AS ProductionState,
                   CASE WHEN ValidCycleCount < 3 OR MedianDays IS NULL OR MedianDays <= 0 THEN N'SIN DATOS'
                        WHEN GETDATE() >= DurationForecast THEN N'PRÓXIMO'
                        ELSE N'OPERATIVO' END AS DurationState,
                   CASE WHEN ValidCycleCount < 5 THEN CONCAT(N'Inicial (', ValidCycleCount, N' ciclos)')
                        WHEN DeviationDays / NULLIF(AverageDays,0) >= 0.30 THEN N'Baja'
                        WHEN ValidCycleCount < 8 THEN N'Media'
                        WHEN DeviationDays / NULLIF(AverageDays,0) < 0.15 THEN N'Alta'
                        ELSE N'Media' END AS Confidence,
                   ChangeCount, COALESCE(ValidCycleCount,0) AS ValidCycleCount,
                   CAST(AverageProductionPerDay AS decimal(18,2)) AS AverageProductionPerDay, DataQuality
            FROM Projection
            """;
        var records = await db.Database.SqlQueryRaw<PieceProjection>(sql).ToListAsync(cancellationToken);
        var today = DateTime.Today;
        records = records.Select(item =>
        {
            var needsHistoryFallback = item.ProductionState.StartsWith("SIN DATOS", StringComparison.OrdinalIgnoreCase)
                || item.ProductionState.StartsWith("SIN C", StringComparison.OrdinalIgnoreCase)
                || item.ProductionState.Contains("REVISAR DATOS", StringComparison.OrdinalIgnoreCase);
            if (!needsHistoryFallback || item.ValidCycleCount < 3 || !item.DurationForecast.HasValue || !item.ExpectedChangeForecast.HasValue)
                return item;

            var reviewDate = item.DurationForecast.Value.Date;
            var expectedDate = item.ExpectedChangeForecast.Value.Date;
            var state = today >= expectedDate ? "URGENTE"
                : today >= reviewDate ? "CAMBIO YA"
                : reviewDate <= today.AddDays(30) ? "PRÓXIMO"
                : "OPERATIVO";
            return item with { ProductionState = state, DurationState = state };
        }).ToList();
        var machines = await db.Maquinas.AsNoTracking().Where(x => x.Activa).OrderBy(x => x.Nombre)
            .Select(x => x.Nombre).ToListAsync(cancellationToken);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            records = records.Where(x => x.Machine.Contains(term, StringComparison.OrdinalIgnoreCase) || x.Code.Contains(term, StringComparison.OrdinalIgnoreCase)).ToList();
        }
        if (!string.IsNullOrWhiteSpace(state))
        {
            static string NormalizeState(string value)
            {
                var decomposed = value.Normalize(System.Text.NormalizationForm.FormD);
                var normalized = new string(decomposed.Where(character =>
                    System.Globalization.CharUnicodeInfo.GetUnicodeCategory(character) != System.Globalization.UnicodeCategory.NonSpacingMark).ToArray())
                    .ToUpperInvariant();
                return normalized.StartsWith("PR", StringComparison.Ordinal) && normalized.EndsWith("XIMO", StringComparison.Ordinal)
                    ? "PROXIMO" : normalized;
            }
            var selectedStates = state.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Select(NormalizeState).ToHashSet(StringComparer.OrdinalIgnoreCase);
            records = records.Where(x => selectedStates.Contains(NormalizeState(x.ProductionState))).ToList();
        }
        if (!string.IsNullOrWhiteSpace(machine))
        {
            var selectedMachines = machine.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
            records = records.Where(x => selectedMachines.Contains(x.Machine)).ToList();
        }
        records = records.OrderBy(x => x.ExpectedChangeForecast ?? x.ProductionForecast ?? x.DurationForecast ?? DateTime.MaxValue)
            .ThenBy(x => x.Machine).ThenBy(x => x.Code).ToList();
        static bool HasPredictableProjection(PieceProjection item) =>
            item.ValidCycleCount >= 3 && item.ExpectedChangeForecast.HasValue &&
            !item.ProductionState.Contains("REVISAR", StringComparison.OrdinalIgnoreCase);
        static (string Code, string Title, string Explanation) ProjectionIssue(PieceProjection item)
        {
            if (item.ProductionState.Contains("REVISAR", StringComparison.OrdinalIgnoreCase))
                return ("counter-review", "Contadores del ciclo inconsistentes", "El contador inicial del cambio es menor que el contador final del cambio anterior; se excluye ese ciclo de la proyección.");
            if (item.ValidCycleCount < 3)
                return ("history", "Historial insuficiente", "Se necesitan al menos 3 ciclos válidos. Cada ciclo requiere cambios consecutivos con fechas y contadores crecientes; los valores atípicos se descartan.");
            if ((item.UsefulLifeProduction is null or <= 0) && !item.ExpectedChangeForecast.HasValue)
                return ("life-reference", "Sin vida útil de referencia", "No hay vida útil compatible con el contador ni historial suficiente para estimar la fecha del próximo cambio.");
            return ("usage-rate", "Sin ritmo de uso calculable", "El historial no permite calcular una fecha por producción ni una duración típica del ciclo.");
        }
        var unprojected = records.Where(item => !HasPredictableProjection(item))
            .Select(item => new { Item = item, Issue = ProjectionIssue(item) }).ToList();
        var projectionIssues = unprojected.GroupBy(x => x.Issue.Code)
            .Select(group => new PieceProjectionIssue(group.Key, group.First().Issue.Title, group.First().Issue.Explanation,
                group.Count(), group.OrderBy(x => x.Item.Machine).ThenBy(x => x.Item.Code).Take(10)
                    .Select(x => new PieceProjectionIssueExample(x.Item.Machine, x.Item.Code, x.Item.ChangeCount, x.Item.ValidCycleCount)).ToList()))
            .OrderByDescending(x => x.Count).ToList();
        static string PriorityGroup(string state)
        {
            if (state.Contains("URGENTE", StringComparison.OrdinalIgnoreCase)) return "overdue";
            if (state.Contains("CAMBIO YA", StringComparison.OrdinalIgnoreCase)) return "now";
            return state.StartsWith("PR", StringComparison.OrdinalIgnoreCase) ? "next" : "";
        }
        var priorityExamples = records.Select(item => new
            {
                Item = item,
                ForecastDate = item.ProductionForecast.HasValue && item.DurationForecast.HasValue
                    ? (item.ProductionForecast.Value <= item.DurationForecast.Value ? item.ProductionForecast : item.DurationForecast)
                    : item.ProductionForecast ?? item.DurationForecast
            })
            .Where(x => PriorityGroup(x.Item.ProductionState).Length > 0)
            .GroupBy(x => PriorityGroup(x.Item.ProductionState))
            .SelectMany(group => group.OrderBy(x => x.ForecastDate ?? DateTime.MaxValue).ThenBy(x => x.Item.Machine).ThenBy(x => x.Item.Code).Take(8)
                .Select(x => new PiecePriorityExample(x.Item.Machine, x.Item.Code, group.Key, x.ForecastDate,
                    x.Item.LastChange, x.Item.UsePercent)))
            .ToList();
        var statusCounts = records.GroupBy(x => x.ProductionState).OrderBy(x => x.Key)
            .Select(x => new PieceStatusCount(x.Key, x.Count())).ToList();
        var summary = new PieceProjectionSummary(records.Count,
            records.Count(HasPredictableProjection),
            records.Count(x => x.ProductionState is "URGENTE" or "CAMBIO YA"),
            records.Count(x => x.ProductionState.StartsWith("PR", StringComparison.OrdinalIgnoreCase)),
            records.Count(x => x.ProductionState.StartsWith("OPERATIV", StringComparison.OrdinalIgnoreCase)),
            records.Count(x => x.ProductionState is "SIN DATOS" or "SIN CÁLCULO" or "REVISAR DATOS"),
            records.Sum(x => x.ChangeCount), records.Sum(x => x.ValidCycleCount), statusCounts,
            records.Where(x => x.UsePercent is not null && x.ValidCycleCount >= 3)
                .OrderByDescending(x => x.UsePercent).Take(8)
                .Select(x => new PieceRiskItem(x.Machine, x.Code, x.UsePercent!.Value, x.ValidCycleCount)).ToList(),
            records.Select(item => new
                {
                    Item = item,
                    ForecastDate = item.ProductionForecast.HasValue && item.DurationForecast.HasValue
                        ? (item.ProductionForecast.Value <= item.DurationForecast.Value ? item.ProductionForecast : item.DurationForecast)
                        : item.ProductionForecast ?? item.DurationForecast
                })
                .Where(x => x.ForecastDate.HasValue && x.ForecastDate.Value >= DateTime.Today.AddDays(-30))
                .OrderBy(x => x.ForecastDate)
                .Take(8)
                .Select(x => new PieceForecastItem(x.Item.Machine, x.Item.Code, x.ForecastDate!.Value, x.Item.ProductionState))
                .ToList(), projectionIssues, priorityExamples, machines);
        var items = records.Skip((page - 1) * pageSize).Take(pageSize).ToList();
        return new PieceProjectionPage(items, page, pageSize, records.Count, summary);
    }

    public async Task<IReadOnlyList<PieceChangeHistoryItem>> GetHistoryAsync(string machine, string code, CancellationToken cancellationToken)
    {
        const string sql = """
            WITH Events AS (
                SELECT DISTINCT m.MaquinaId, p.PiezaId,
                       CONVERT(date, COALESCE(o.FechaFin, o.FechaInicio, o.FechaSolicitud, pm.FechaRegistroUtc)) AS ChangeDate,
                       o.ReporteOrigen AS Report, o.OrdenMantenimientoId AS OrderId,
                       o.ContadorInicial AS CounterStart, o.ContadorFinal AS CounterEnd
                FROM maintenance.PiezaMantenimiento pm
                JOIN maintenance.PiezaCatalogo p ON p.PiezaId = pm.PiezaId
                JOIN maintenance.OrdenMantenimiento o ON o.OrdenMantenimientoId = pm.OrdenMantenimientoId
                JOIN core.Maquina m ON m.MaquinaId = o.MaquinaId
                WHERE UPPER(LTRIM(RTRIM(o.Estado))) = N'COMPLETADO'
                  AND LTRIM(RTRIM(m.Nombre)) = {0}
                  AND LTRIM(RTRIM(p.Codigo)) = {1}
                  AND COALESCE(o.FechaFin, o.FechaInicio, o.FechaSolicitud, pm.FechaRegistroUtc) IS NOT NULL
                  AND EXISTS (
                      SELECT 1
                      FROM inventory.Repuesto r
                      JOIN billing.RepuestoFacturable rf ON rf.RepuestoId = r.RepuestoId
                      WHERE UPPER(LTRIM(RTRIM(r.Codigo))) = UPPER(LTRIM(RTRIM(p.Codigo)))
                        AND rf.Activo = 1
                  )
            ),
            OrderedEvents AS (
                SELECT *,
                       LAG(ChangeDate) OVER(PARTITION BY MaquinaId, PiezaId ORDER BY ChangeDate, OrderId) AS PreviousChangeDate,
                       LAG(CounterEnd) OVER(PARTITION BY MaquinaId, PiezaId ORDER BY ChangeDate, OrderId) AS PreviousCounterEnd
                FROM Events
            )
            SELECT ROW_NUMBER() OVER(ORDER BY event.ChangeDate DESC, event.OrderId DESC) AS ChangeId,
                   event.Report, event.ChangeDate, event.CounterStart, event.CounterEnd,
                   CASE WHEN event.PreviousCounterEnd IS NOT NULL AND event.CounterStart >= event.PreviousCounterEnd
                        THEN event.CounterStart - event.PreviousCounterEnd END AS CounterUsedSincePreviousChange,
                   CASE WHEN event.PreviousChangeDate IS NULL THEN NULL
                        ELSE DATEDIFF(day, event.PreviousChangeDate, event.ChangeDate) END AS DaysSincePreviousChange
            FROM OrderedEvents AS event
            ORDER BY event.ChangeDate DESC, event.OrderId DESC
            """;
        return await db.Database.SqlQueryRaw<PieceChangeHistoryItem>(sql, machine.Trim(), code.Trim()).ToListAsync(cancellationToken);
    }
}

public sealed class BillingReader(SegresDbContext db) : IBillingReader
{
    public async Task<PageResult<CostListItem>> SearchAsync(string? search, int page, int pageSize, CancellationToken cancellationToken)
    {
        var query = from cost in db.CostosMantenimiento.AsNoTracking()
                    join order in db.OrdenesMantenimiento.AsNoTracking() on cost.OrdenMantenimientoId equals order.OrdenMantenimientoId
                    join machine in db.Maquinas.AsNoTracking() on order.MaquinaId equals machine.MaquinaId
                    select new { cost, order, machine };
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x => x.machine.Nombre.Contains(term) ||
                (x.order.ReporteOrigen != null && x.order.ReporteOrigen.Contains(term)) || x.order.Codigo.Contains(term));
        }
        var total = await query.CountAsync(cancellationToken);
        var items = await query.OrderByDescending(x => x.order.FechaSolicitud ?? x.order.RegistradoUtc)
            .ThenByDescending(x => x.cost.CostoMantenimientoId).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new CostListItem(x.cost.CostoMantenimientoId, x.order.ReporteOrigen, x.machine.Nombre,
                x.order.FechaSolicitud, x.cost.Importe, x.cost.Moneda.Trim()))
            .ToListAsync(cancellationToken);
        return new PageResult<CostListItem>(items, page, pageSize, total);
    }

    public async Task<CostDetail?> GetDetailAsync(long id, CancellationToken cancellationToken)
    {
        var cost = await (from item in db.CostosMantenimiento.AsNoTracking()
                          join order in db.OrdenesMantenimiento.AsNoTracking() on item.OrdenMantenimientoId equals order.OrdenMantenimientoId
                          join machine in db.Maquinas.AsNoTracking() on order.MaquinaId equals machine.MaquinaId
                          where item.CostoMantenimientoId == id
                          select new CostListItem(item.CostoMantenimientoId, order.ReporteOrigen, machine.Nombre,
                              order.FechaSolicitud, item.Importe, item.Moneda.Trim())).SingleOrDefaultAsync(cancellationToken);
        if (cost is null) return null;
        var lines = await db.DetallesCosto.AsNoTracking().Where(x => x.CostoMantenimientoId == id)
            .OrderBy(x => x.Concepto).Select(x => new CostLine(x.Concepto, x.Importe)).ToListAsync(cancellationToken);
        return new CostDetail(cost, lines);
    }
}

public sealed class InvoiceReader(SegresDbContext db) : IInvoiceReader
{
    public async Task<InvoicePage> SearchAsync(DateTime? from, DateTime? to, string? search, int page, int pageSize, CancellationToken cancellationToken)
    {
        var snapshotQuery = db.FacturasServicio.AsNoTracking();
        if (from.HasValue) snapshotQuery = snapshotQuery.Where(x => x.Fecha >= from.Value.Date);
        if (to.HasValue) snapshotQuery = snapshotQuery.Where(x => x.Fecha < to.Value.Date.AddDays(1));
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            snapshotQuery = snapshotQuery.Where(x => (x.Reporte != null && x.Reporte.Contains(term)) ||
                (x.Maquina != null && x.Maquina.Contains(term)) || (x.Descripcion != null && x.Descripcion.Contains(term)));
        }

        var snapshotItems = await snapshotQuery.Select(x => new InvoiceListItem(
                x.FacturaServicioId, x.Fecha, x.Reporte, x.HoraLlegada, x.HoraSalida,
                db.OrdenesMantenimiento.AsNoTracking()
                    .Where(order => order.ReporteOrigen == x.Reporte && order.FechaSolicitud != null && x.Fecha != null &&
                        order.FechaSolicitud.Value.Date == x.Fecha.Value.Date &&
                        db.Maquinas.Any(machine => machine.MaquinaId == order.MaquinaId &&
                            (machine.Nombre.Trim() == x.Maquina!.Trim() || machine.Codigo.Trim() == x.Maquina.Trim())))
                    .OrderByDescending(order => order.RegistradoUtc).Select(order => order.HoraReinicio).FirstOrDefault(),
                x.Maquina,
                db.Maquinas.AsNoTracking().Where(machine => x.Maquina != null &&
                    (machine.Nombre.Trim() == x.Maquina.Trim() || machine.Codigo.Trim() == x.Maquina.Trim()))
                    .Select(machine => machine.Serie).FirstOrDefault(),
                x.TipoDia, x.Descripcion, (decimal?)null, x.TiempoTramo75, x.TiempoTramo100,
                x.MontoTramo75, x.MontoTramo100, x.HoraSolucion, x.MontoUsd, x.Moneda.Trim()))
            .ToListAsync(cancellationToken);
        snapshotItems = snapshotItems.Select(item => item with { HourlyRate = ResolveHourlyRate(item) }).ToList();

        var ruleQuery = db.FacturasReglaCosto.AsNoTracking();
        if (from.HasValue) ruleQuery = ruleQuery.Where(x => x.Fecha >= from.Value.Date);
        if (to.HasValue) ruleQuery = ruleQuery.Where(x => x.Fecha < to.Value.Date.AddDays(1));
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            ruleQuery = ruleQuery.Where(x => (x.Reporte != null && x.Reporte.Contains(term)) ||
                (x.Maquina != null && x.Maquina.Contains(term)));
        }

        var calculatedItems = await ruleQuery.Select(x => new InvoiceListItem(
                -x.RowId, x.Fecha, x.Reporte, x.HoraLlegada, x.HoraSalida,
                db.OrdenesMantenimiento.AsNoTracking()
                    .Where(order => order.ReporteOrigen == x.Reporte && order.FechaSolicitud != null && x.Fecha != null &&
                        order.FechaSolicitud.Value.Date == x.Fecha.Value.Date && order.MaquinaId == x.MaquinaId)
                    .OrderByDescending(order => order.RegistradoUtc).Select(order => order.HoraReinicio).FirstOrDefault(),
                x.Maquina,
                db.Maquinas.Where(machine => machine.MaquinaId == x.MaquinaId).Select(machine => machine.Serie).FirstOrDefault(),
                x.TipoDia, x.Descripcion, (decimal?)x.TarifaHora, x.TiempoTramo75, x.TiempoTramo100,
                x.MontoTramo75, x.MontoTramo100, x.HoraSolucion, x.MontoUsd, "USD"))
            .ToListAsync(cancellationToken);

        var snapshotKeys = snapshotItems.Select(item => InvoiceIdentity.Create(item.Date, item.Report, item.Machine, item.Description)).ToHashSet();
        var liveItems = calculatedItems.Where(item => !snapshotKeys.Contains(InvoiceIdentity.Create(item.Date, item.Report, item.Machine, item.Description)));
        var allItems = snapshotItems.Concat(liveItems)
            .OrderByDescending(item => item.Date).ThenByDescending(item => item.Id).ToList();
        var count = allItems.Count;
        var subtotal = allItems.Sum(item => item.Total);
        var summary = new InvoiceSummary(count, subtotal, decimal.Round(subtotal * 0.18m, 2),
            decimal.Round(subtotal * 1.18m, 2), "USD", BuildRateBreakdown(allItems));
        var items = allItems.Skip((page - 1) * pageSize).Take(pageSize).ToList();
        return new InvoicePage(items, page, pageSize, count, summary);
    }

    private static decimal? ResolveHourlyRate(InvoiceListItem item)
    {
        var description = new string((item.Description ?? string.Empty)
            .Where(char.IsLetterOrDigit).Select(char.ToUpperInvariant).ToArray());
        if (description.Contains("STANDBY", StringComparison.Ordinal)) return item.Total;
        if (description.Contains("100", StringComparison.Ordinal) || ParseMinutes(item.Time100) > 0) return 100m;
        if (description.Contains("75", StringComparison.Ordinal) || ParseMinutes(item.Time75) > 0) return 75m;
        return null;
    }

    private static IReadOnlyList<InvoiceRateSummary> BuildRateBreakdown(IEnumerable<InvoiceListItem> items) => items
        .Where(item => item.HourlyRate.HasValue)
        .GroupBy(item => item.HourlyRate!.Value)
        .OrderBy(group => group.Key)
        .Select(group => new InvoiceRateSummary(
            group.Key,
            group.Where(item => !IsStandby(item)).Sum(item => group.Key == 75m
                ? ParseMinutes(item.Time75)
                : group.Key == 100m ? ParseMinutes(item.Time100) : ParseMinutes(item.SolutionTime)),
            group.Count(IsStandby),
            group.Sum(item => item.Total)))
        .ToList();

    private static bool IsStandby(InvoiceListItem item) =>
        InvoiceIdentity.IsStandbyDescription(item.Description);

    private static int ParseMinutes(string? value) =>
        TimeSpan.TryParse(value, out var duration) ? (int)duration.TotalMinutes : 0;

}

internal static class InvoiceIdentity
{
    public static string Create(DateTime? date, string? report, string? machine, string? description) =>
        $"{date?.Date:yyyyMMdd}|{NormalizeReport(report)}|{(machine ?? "").Trim().ToUpperInvariant()}|{(description ?? "").Trim().ToUpperInvariant()}";

    public static string CreateService(DateTime? date, string? report, string? machine, decimal minutes) =>
        $"{date?.Date:yyyyMMdd}|{NormalizeReport(report)}|{(machine ?? "").Trim().ToUpperInvariant()}|{minutes}";

    public static string CreateOrderMatch(DateTime? date, string? report, string? machine) =>
        $"{date?.Date:yyyyMMdd}|{NormalizeReport(report)}|{(machine ?? "").Trim().ToUpperInvariant()}";

    private static string NormalizeReport(string? report)
    {
        var value = (report ?? "").Trim();
        return long.TryParse(value, out var number) ? number.ToString(System.Globalization.CultureInfo.InvariantCulture) : value.ToUpperInvariant();
    }

    public static bool IsStandbyDescription(string? description) =>
        new string((description ?? string.Empty).Where(char.IsLetterOrDigit).Select(char.ToUpperInvariant).ToArray())
            .Contains("STANDBY", StringComparison.Ordinal);
}
public sealed class CalendarReader(SegresDbContext db) : ICalendarReader
{
    public async Task<IReadOnlyList<CalendarEvent>> GetMonthAsync(int year, int month, int? machineId, string? maintenanceType, CancellationToken cancellationToken)
    {
        var start = new DateTime(year, month, 1);
        var end = start.AddMonths(1);
        return await GetRangeAsync(start, end, machineId, maintenanceType, 500, cancellationToken);
    }

    public async Task<IReadOnlyList<CalendarEvent>> GetYearAsync(int year, int? machineId, string? maintenanceType, CancellationToken cancellationToken)
    {
        return await GetRangeAsync(new DateTime(year, 1, 1), new DateTime(year + 1, 1, 1), machineId, maintenanceType, null, cancellationToken);
    }

    private async Task<IReadOnlyList<CalendarEvent>> GetRangeAsync(DateTime start, DateTime end, int? machineId, string? maintenanceType, int? limit, CancellationToken cancellationToken)
    {
        var query = from order in db.OrdenesMantenimiento.AsNoTracking()
                    join machine in db.Maquinas.AsNoTracking() on order.MaquinaId equals machine.MaquinaId
                    join severityRow in db.Severidades.AsNoTracking() on order.SeveridadId equals (int?)severityRow.SeveridadId into severityGroup
                    from severity in severityGroup.DefaultIfEmpty()
                    join typeRow in db.TiposMantenimiento.AsNoTracking() on order.TipoMantenimientoId equals (int?)typeRow.TipoMantenimientoId into typeGroup
                    from type in typeGroup.DefaultIfEmpty()
                    where order.FechaSolicitud >= start && order.FechaSolicitud < end
                    select new { order, machine, severity, type };
        if (machineId.HasValue) query = query.Where(x => x.order.MaquinaId == machineId.Value);
        if (!string.IsNullOrWhiteSpace(maintenanceType))
        {
            var normalizedType = maintenanceType.Trim().ToUpperInvariant();
            if (normalizedType == "CORRECTIVO") query = query.Where(x => x.order.TipoOrigen == "C" || x.order.TipoOrigen == "CORRECTIVO");
            else if (normalizedType == "PREVENTIVO") query = query.Where(x => x.order.TipoOrigen == "P" || x.order.TipoOrigen == "PREVENTIVO");
            else if (normalizedType == "OTROS") query = query.Where(x => x.order.TipoOrigen != "C" && x.order.TipoOrigen != "CORRECTIVO" && x.order.TipoOrigen != "P" && x.order.TipoOrigen != "PREVENTIVO");
        }
        var ordered = query.OrderBy(x => x.order.FechaSolicitud);
        var limited = limit.HasValue ? ordered.Take(limit.Value) : ordered;
        return await limited.Select(x => new CalendarEvent(x.order.OrdenMantenimientoId, x.order.FechaSolicitud!.Value,
                x.machine.Nombre, x.type == null ? (x.order.TipoOrigen ?? "Sin tipo") : x.type.Nombre, x.severity == null ? "Sin especificar" : x.severity.Nombre,
                x.order.Estado, x.order.Falla, x.order.ReporteOrigen))
            .ToListAsync(cancellationToken);
    }
}

public sealed class InventoryReader(SegresDbContext db) : IInventoryReader
{
    public async Task<InventoryPage> SearchAsync(string? search, int page, int pageSize, CancellationToken cancellationToken)
    {
        var query = db.Repuestos.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x => x.Codigo.Contains(term) || x.Nombre.Contains(term) ||
                (x.DescripcionOrigen != null && x.DescripcionOrigen.Contains(term)));
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query.OrderBy(x => x.Nombre).ThenBy(x => x.Codigo)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new InventoryListItem(x.RepuestoId, x.Codigo, x.Nombre, x.Unidad,
                x.CostoUnitario, x.CostoMoneda ?? "USD", x.Activo, x.DescripcionOrigen))
            .ToListAsync(cancellationToken);

        // The legacy database had no stock balances or movement rows to migrate.
        var balancesAvailable = await db.Existencias.AnyAsync(cancellationToken);
        return new InventoryPage(items, page, pageSize, total, balancesAvailable);
    }
}
