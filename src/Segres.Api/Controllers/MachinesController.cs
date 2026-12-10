using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Segres.Application.Machines;
using Segres.Infrastructure.SqlServer;
using Microsoft.EntityFrameworkCore;

namespace Segres.Api.Controllers;

[ApiController]
[Authorize(Policy = "maquinas.view")]
[Route("api/maquinas")]
public sealed class MachinesController(IMachineReader reader, SegresDbContext db) : ControllerBase
{
    [HttpGet("modulos")]
    public async Task<IActionResult> ModulesByMachine(CancellationToken cancellationToken)
    {
        var machines = await db.Maquinas.AsNoTracking()
            .OrderBy(machine => machine.Nombre)
            .Select(machine => new
            {
                id = machine.MaquinaId,
                code = machine.Codigo,
                name = machine.Nombre,
                serial = machine.Serie,
                model = machine.Modelo,
                manufacturer = machine.Fabricante,
                active = machine.Activa,
                siteId = machine.SedeId,
                site = machine.Sede == null ? "Sin sede" : machine.Sede.Nombre
            })
            .ToListAsync(cancellationToken);

        var modules = await db.Modulos.AsNoTracking()
            .OrderBy(module => module.Nombre)
            .Select(module => new { id = module.ModuloId, machineId = module.MaquinaId, name = module.Nombre, code = module.Codigo, active = module.Activo })
            .ToListAsync(cancellationToken);

        // Show each catalog module's linked corrective/other maintenance occurrences
        // for the same 2025-to-current-year period used by the module KPI.
        var currentYear = DateTime.UtcNow.Year;
        var incidentCounts = await db.Database.SqlQueryRaw<MachineModuleIncidentCount>("""
            SELECT detail.ModuloId AS [ModuleId], COUNT_BIG(*) AS [IncidentCount]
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
              AND COALESCE(orderRow.FechaSolicitud, orderRow.FechaInicio, orderRow.FechaFin) < DATEFROMPARTS({1}, 1, 1)
            GROUP BY detail.ModuloId
            """, 2025, currentYear + 1).ToDictionaryAsync(row => row.ModuleId, row => row.IncidentCount, cancellationToken);

        return Ok(machines.Select(machine => new
        {
            machine.id,
            machine.code,
            machine.name,
            machine.serial,
            machine.model,
            machine.manufacturer,
            machine.active,
            machine.siteId,
            machine.site,
            modules = modules.Where(module => module.machineId == machine.id)
                .Select(module => new
                {
                    module.id,
                    module.name,
                    module.code,
                    module.active,
                    incidentCount = incidentCounts.GetValueOrDefault(module.id)
                }).ToArray()
        }));
    }

    [HttpPost("{machineId:int}/modulos")]
    [Authorize(Policy = "maquinas.edit")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> AddModule(int machineId, [FromBody] MachineModuleRequest request, CancellationToken cancellationToken)
    {
        if (!TryActor(out var actorId)) return Unauthorized();
        var machine = await db.Maquinas.SingleOrDefaultAsync(item => item.MaquinaId == machineId, cancellationToken);
        if (machine is null) return NotFound(new { message = "No se encontró la máquina." });
        if (!machine.Activa) return Conflict(new { message = "Activa la máquina antes de agregarle módulos." });
        var name = request.Name.Trim();
        if (await db.Modulos.AnyAsync(module => module.MaquinaId == machineId && module.Nombre.ToUpper() == name.ToUpper(), cancellationToken))
            return Conflict(new { message = "La máquina ya tiene un módulo con ese nombre." });

        var module = new Segres.Domain.Entities.Modulo { MaquinaId = machineId, Nombre = name, Codigo = string.IsNullOrWhiteSpace(request.Code) ? null : request.Code.Trim(), Activo = true };
        db.Modulos.Add(module);
        db.EventosAuditoria.Add(ModuleAudit(actorId, "ModuloMaquinaCreado", module, machine.Nombre, name));
        await db.SaveChangesAsync(cancellationToken);
        return StatusCode(StatusCodes.Status201Created, new { id = module.ModuloId });
    }

    [HttpPut("modulos/{id:int}")]
    [Authorize(Policy = "maquinas.edit")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateModule(int id, [FromBody] MachineModuleRequest request, CancellationToken cancellationToken)
    {
        if (!TryActor(out var actorId)) return Unauthorized();
        var module = await db.Modulos.Include(item => item.Maquina).SingleOrDefaultAsync(item => item.ModuloId == id, cancellationToken);
        if (module is null) return NotFound();
        var name = request.Name.Trim();
        if (await db.Modulos.AnyAsync(item => item.MaquinaId == module.MaquinaId && item.ModuloId != id && item.Nombre.ToUpper() == name.ToUpper(), cancellationToken))
            return Conflict(new { message = "La máquina ya tiene otro módulo con ese nombre." });

        var previous = module.Nombre;
        var previousCode = module.Codigo;
        module.Nombre = name;
        module.Codigo = string.IsNullOrWhiteSpace(request.Code) ? null : request.Code.Trim();
        db.EventosAuditoria.Add(ModuleAudit(actorId, "ModuloMaquinaActualizado", module, module.Maquina?.Nombre ?? "", $"{previous} ({previousCode ?? "sin código"}) -> {module.Nombre} ({module.Codigo ?? "sin código"})"));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPut("modulos/{id:int}/estado")]
    [Authorize(Policy = "maquinas.edit")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SetModuleActive(int id, [FromBody] MachineModuleActiveRequest request, CancellationToken cancellationToken)
    {
        if (!TryActor(out var actorId)) return Unauthorized();
        var module = await db.Modulos.Include(item => item.Maquina).SingleOrDefaultAsync(item => item.ModuloId == id, cancellationToken);
        if (module is null) return NotFound();
        if (module.Activo == request.Active) return NoContent();
        module.Activo = request.Active;
        db.EventosAuditoria.Add(ModuleAudit(actorId, request.Active ? "ModuloMaquinaActivado" : "ModuloMaquinaDesactivado", module,
            module.Maquina?.Nombre ?? "", module.Nombre));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    private bool TryActor(out int actorId) => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out actorId);

    private static Segres.Domain.Entities.EventoAuditoria ModuleAudit(int actorId, string action,
        Segres.Domain.Entities.Modulo module, string machine, string details) => new()
    {
        UsuarioId = actorId,
        FechaUtc = DateTime.UtcNow,
        Accion = action,
        Entidad = "ModuloMaquina",
        ClaveEntidad = module.ModuloId.ToString(),
        Detalle = $"Máquina {machine}: {details}"
    };

    [HttpGet]
    [ProducesResponseType<PageResult<MachineListItem>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<PageResult<MachineListItem>>> Search(
        [FromQuery] string? q, [FromQuery] int page = 1, [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        if (page < 1 || pageSize is < 1 or > 100)
            return BadRequest(new ValidationProblemDetails(new Dictionary<string, string[]>
            {
                ["page"] = ["La página debe ser positiva y el tamaño debe estar entre 1 y 100."]
            }) { Status = StatusCodes.Status400BadRequest, Title = "Parámetros de paginación inválidos." });

        return Ok(await reader.SearchAsync(q, page, pageSize, cancellationToken));
    }

    [HttpGet("sedes")]
    public async Task<ActionResult<IReadOnlyList<MachineSiteOption>>> ActiveSites(CancellationToken cancellationToken) =>
        Ok(await reader.ActiveSitesAsync(cancellationToken));

    [HttpPost]
    [Authorize(Policy = "maquinas.create")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Create([FromBody] NewMachineRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
        if (!(await reader.ActiveSitesAsync(cancellationToken)).Any(site => site.Id == request.SiteId))
            return BadRequest(new { message = "Selecciona una sede activa para la máquina." });
        try
        {
            var id = await reader.CreateAsync(new CreateMachineCommand(request.Code, request.Name,
                request.Model, request.Serial, request.Manufacturer, request.Counter,
                request.CounterUnit, request.Critical, request.ProductionStartDate, request.SiteId, request.ProductionPerHour), userId, cancellationToken);
            return id is null
                ? Conflict(new ProblemDetails { Status = 409, Title = "Ya existe una máquina con ese código." })
                : StatusCode(StatusCodes.Status201Created, new { id });
        }
        catch (Microsoft.EntityFrameworkCore.DbUpdateException)
        {
            return Conflict(new ProblemDetails { Status = 409, Title = "El código de máquina ya está registrado." });
        }
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = "maquinas.edit")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Update(int id, [FromBody] UpdateMachineRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
        if (!(await reader.ActiveSitesAsync(cancellationToken)).Any(site => site.Id == request.SiteId))
            return BadRequest(new { message = "Selecciona una sede activa para la máquina." });
        var result = await reader.UpdateAsync(id, new UpdateMachineCommand(request.Code, request.Name,
            request.Model, request.Serial, request.Manufacturer, request.Counter,
            request.CounterUnit, request.Critical, request.ProductionStartDate, request.SiteId, request.ProductionPerHour), userId, cancellationToken);
        if (!result.Found) return NotFound();
        if (result.CodeConflict)
            return Conflict(new ProblemDetails { Status = 409, Title = "Ya existe una máquina con ese código." });
        return NoContent();
    }

    [HttpPut("{id:int}/estado")]
    [Authorize(Policy = "maquinas.edit")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SetActive(int id, [FromBody] MachineActiveRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
        return await reader.SetActiveAsync(id, request.Active, userId, cancellationToken) ? NoContent() : NotFound();
    }
}

internal sealed record MachineModuleIncidentCount(int ModuleId, long IncidentCount);

public sealed class NewMachineRequest
{
    [StringLength(40, MinimumLength = 2)] public string? Code { get; init; }
    [Required, StringLength(120, MinimumLength = 2)] public string Name { get; init; } = "";
    [Range(1, int.MaxValue)] public int SiteId { get; init; }
    [StringLength(100)] public string? Model { get; init; }
    [StringLength(100)] public string? Serial { get; init; }
    [StringLength(100)] public string? Manufacturer { get; init; }
    [Range(0, long.MaxValue)] public long? Counter { get; init; }
    [Range(typeof(decimal), "0", "9999999999.99")] public decimal? ProductionPerHour { get; init; }
    [StringLength(30)] public string? CounterUnit { get; init; }
    public bool Critical { get; init; }
    public DateOnly? ProductionStartDate { get; init; }
}

public sealed class UpdateMachineRequest
{
    [StringLength(40, MinimumLength = 2)] public string? Code { get; init; }
    [Required, StringLength(120, MinimumLength = 2)] public string Name { get; init; } = "";
    [Range(1, int.MaxValue)] public int SiteId { get; init; }
    [StringLength(100)] public string? Model { get; init; }
    [StringLength(100)] public string? Serial { get; init; }
    [StringLength(100)] public string? Manufacturer { get; init; }
    [Range(0, long.MaxValue)] public long? Counter { get; init; }
    [Range(typeof(decimal), "0", "9999999999.99")] public decimal? ProductionPerHour { get; init; }
    [StringLength(30)] public string? CounterUnit { get; init; }
    public bool Critical { get; init; }
    public DateOnly? ProductionStartDate { get; init; }
}

public sealed class MachineActiveRequest
{
    public bool Active { get; init; }
}

public sealed class MachineModuleRequest
{
    [Required, StringLength(120, MinimumLength = 2)] public string Name { get; init; } = "";
    [StringLength(50)] public string? Code { get; init; }
}

public sealed class MachineModuleActiveRequest
{
    public bool Active { get; init; }
}
