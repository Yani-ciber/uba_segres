using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Segres.Domain.Entities;
using Segres.Infrastructure.SqlServer;

namespace Segres.Api.Controllers;

[ApiController]
[Authorize(Policy = "catalogos.manage")]
[Route("api/proveedor")]
public sealed class PreventivePlanController(SegresDbContext db) : ControllerBase
{
    [HttpGet("planes")]
    public async Task<IActionResult> List([FromQuery] int? year, CancellationToken cancellationToken)
    {
        var machines = await db.Maquinas.AsNoTracking().Where(x => x.Activa).OrderBy(x => x.Nombre)
            .Select(x => new { id = x.MaquinaId, name = x.Nombre }).ToListAsync(cancellationToken);
        var query = from plan in db.PlanesPreventivosProveedor.AsNoTracking()
                    join machine in db.Maquinas.AsNoTracking() on plan.MaquinaId equals machine.MaquinaId
                    select new { plan, machine };
        if (year.HasValue) query = query.Where(x => x.plan.FechaProgramada.Year == year.Value);
        var raw = await query.OrderByDescending(x => x.plan.FechaProgramada).ThenBy(x => x.machine.Nombre)
            .Select(x => new
            {
                id = x.plan.PlanPreventivoProveedorId,
                machineId = x.plan.MaquinaId,
                machine = x.machine.Nombre,
                provider = x.plan.Proveedor,
                scheduledDate = x.plan.FechaProgramada.ToString("yyyy-MM-dd"),
                scheduledTime = x.plan.HoraProgramada,
                note = x.plan.Observacion,
                state = x.plan.Estado
            }).ToListAsync(cancellationToken);
        var plans = raw.Select(x => new
        {
            x.id, x.machineId, x.machine, x.provider, x.scheduledDate,
            scheduledTime = x.scheduledTime.ToString("HH:mm", CultureInfo.InvariantCulture), x.note, x.state
        });
        return Ok(new { machines, plans });
    }

    [HttpPost("planes")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Create([FromBody] PreventivePlanRequest request, CancellationToken cancellationToken)
    {
        if (!Actor(out var actorId)) return Unauthorized();
        if (!ValidDate(request.Date)) return BadRequest(new { message = "La fecha debe estar entre 2000 y 2100." });
        if (!await db.Maquinas.AnyAsync(x => x.MaquinaId == request.MachineId && x.Activa, cancellationToken))
            return BadRequest(new { message = "Selecciona una máquina activa." });
        var plan = new PlanPreventivoProveedor
        {
            MaquinaId = request.MachineId, Proveedor = request.Provider.Trim(), FechaProgramada = request.Date,
            HoraProgramada = request.Time, Observacion = Clean(request.Note), Estado = "Programado",
            CreadoPorUsuarioId = actorId, ActualizadoUtc = DateTime.UtcNow
        };
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        db.PlanesPreventivosProveedor.Add(plan);
        await db.SaveChangesAsync(cancellationToken);
        db.EventosAuditoria.Add(Audit(actorId, "PlanPreventivoProveedorCreado", plan));
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return Created($"/api/proveedor/planes/{plan.PlanPreventivoProveedorId}", new { id = plan.PlanPreventivoProveedorId });
    }

    [HttpPut("planes/{id:long}")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Update(long id, [FromBody] PreventivePlanRequest request, CancellationToken cancellationToken)
    {
        if (!Actor(out var actorId)) return Unauthorized();
        if (!ValidDate(request.Date)) return BadRequest(new { message = "La fecha debe estar entre 2000 y 2100." });
        var plan = await db.PlanesPreventivosProveedor.SingleOrDefaultAsync(x => x.PlanPreventivoProveedorId == id, cancellationToken);
        if (plan is null) return NotFound();
        if (!await db.Maquinas.AnyAsync(x => x.MaquinaId == request.MachineId && x.Activa, cancellationToken))
            return BadRequest(new { message = "Selecciona una máquina activa." });
        plan.MaquinaId = request.MachineId;
        plan.Proveedor = request.Provider.Trim();
        plan.FechaProgramada = request.Date;
        plan.HoraProgramada = request.Time;
        plan.Observacion = Clean(request.Note);
        plan.ActualizadoUtc = DateTime.UtcNow;
        db.EventosAuditoria.Add(Audit(actorId, "PlanPreventivoProveedorActualizado", plan));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPut("planes/{id:long}/estado")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateState(long id, [FromBody] PreventivePlanStateRequest request, CancellationToken cancellationToken)
    {
        if (!Actor(out var actorId)) return Unauthorized();
        if (request.State is not ("Atendido" or "Programado" or "Cancelado"))
            return BadRequest(new { message = "El estado debe ser Atendido, Pendiente o Cancelado." });
        var plan = await db.PlanesPreventivosProveedor.SingleOrDefaultAsync(x => x.PlanPreventivoProveedorId == id, cancellationToken);
        if (plan is null) return NotFound();
        var previousState = plan.Estado;
        if (previousState == "Atendido" && request.State == "Cancelado")
            return Conflict(new { message = "Primero cambia el estado a Pendiente antes de cancelar una fecha atendida." });
        plan.Estado = request.State;
        plan.ActualizadoUtc = DateTime.UtcNow;
        var action = request.State switch
        {
            "Atendido" => "PlanPreventivoProveedorAtendido",
            "Cancelado" => "PlanPreventivoProveedorCancelado",
            "Programado" when previousState == "Atendido" => "PlanPreventivoProveedorPendiente",
            _ => "PlanPreventivoProveedorReactivado"
        };
        db.EventosAuditoria.Add(Audit(actorId, action, plan));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPut("planes/atendidos")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> MarkManyAttended([FromBody] PreventivePlansBulkRequest request, CancellationToken cancellationToken)
    {
        if (!Actor(out var actorId)) return Unauthorized();
        var ids = request.Ids.Distinct().ToArray();
        if (ids.Length == 0 || ids.Length > 200)
            return BadRequest(new { message = "Selecciona entre 1 y 200 fechas pendientes." });

        var plans = await db.PlanesPreventivosProveedor
            .Where(x => ids.Contains(x.PlanPreventivoProveedorId))
            .ToListAsync(cancellationToken);
        if (plans.Count != ids.Length)
            return BadRequest(new { message = "Una o más fechas ya no existen. Actualiza la lista e inténtalo nuevamente." });
        if (plans.Any(x => x.Estado == "Cancelado"))
            return Conflict(new { message = "La selección incluye fechas canceladas. Solo puedes marcar fechas pendientes como atendidas." });

        var pending = plans.Where(x => x.Estado == "Programado").ToList();
        if (pending.Count == 0)
            return Ok(new { updatedCount = 0, message = "Las fechas seleccionadas ya estaban atendidas." });

        var now = DateTime.UtcNow;
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        foreach (var plan in pending)
        {
            plan.Estado = "Atendido";
            plan.ActualizadoUtc = now;
            db.EventosAuditoria.Add(Audit(actorId, "PlanPreventivoProveedorAtendido", plan));
        }
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return Ok(new { updatedCount = pending.Count });
    }

    private static bool ValidDate(DateOnly date) => date.Year is >= 2000 and <= 2100;
    private bool Actor(out int id) => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id);
    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static EventoAuditoria Audit(int actorId, string action, PlanPreventivoProveedor plan) => new()
    {
        UsuarioId = actorId,
        Accion = action,
        Entidad = "PlanPreventivoProveedor",
        ClaveEntidad = plan.PlanPreventivoProveedorId.ToString(CultureInfo.InvariantCulture),
        Detalle = $"Máquina {plan.MaquinaId}; proveedor {plan.Proveedor}; fecha {plan.FechaProgramada:yyyy-MM-dd} {plan.HoraProgramada.ToString("HH:mm", CultureInfo.InvariantCulture)}; estado {plan.Estado}."
    };
}

public sealed class PreventivePlanRequest
{
    [Range(1, int.MaxValue)] public int MachineId { get; init; }
    [Required, StringLength(120, MinimumLength = 2)] public string Provider { get; init; } = "";
    public DateOnly Date { get; init; }
    public TimeOnly Time { get; init; } = new(9, 0);
    [StringLength(500)] public string? Note { get; init; }
}

public sealed class PreventivePlanStateRequest { [Required] public string State { get; init; } = ""; }
public sealed class PreventivePlansBulkRequest { [Required, MinLength(1), MaxLength(200)] public List<long> Ids { get; init; } = []; }
