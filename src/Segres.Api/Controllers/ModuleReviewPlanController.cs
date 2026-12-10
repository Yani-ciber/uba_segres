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
[Route("api/revisiones-modulos")]
public sealed class ModuleReviewPlanController(SegresDbContext db) : ControllerBase
{
    [HttpGet]
    [Authorize(Policy = "graficas.view")]
    public async Task<IActionResult> List(CancellationToken cancellationToken)
    {
        var rows = await db.RevisionesModulosPlan.AsNoTracking()
            .Where(x => x.Estado != "Cancelada")
            .OrderByDescending(x => x.FechaProgramada).ThenBy(x => x.Modulo!.Maquina!.Nombre)
            .Take(500)
            .Select(x => new
            {
                id = x.RevisionModuloPlanId,
                moduleId = x.ModuloId,
                machine = x.Modulo!.Maquina!.Nombre,
                site = x.Modulo!.Maquina!.Sede == null ? "Sin sede" : x.Modulo.Maquina.Sede.Nombre,
                module = x.Modulo!.Nombre,
                recommendedDate = x.FechaRecomendada,
                scheduledDate = x.FechaProgramada,
                reviewedDate = x.FechaRevisada,
                state = x.Estado,
                note = x.Observacion
            }).ToListAsync(cancellationToken);
        var items = rows.Select(x => new
        {
            x.id, x.moduleId, x.machine, x.site, x.module,
            recommendedDate = x.recommendedDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            scheduledDate = x.scheduledDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            reviewedDate = x.reviewedDate?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            x.state, x.note
        });
        return Ok(items);
    }

    [HttpGet("{moduleId:int}/historial")]
    [Authorize(Policy = "graficas.view")]
    public async Task<IActionResult> History(int moduleId, CancellationToken cancellationToken)
    {
        var exists = await db.Modulos.AsNoTracking().AnyAsync(x => x.ModuloId == moduleId, cancellationToken);
        if (!exists) return NotFound();

        var interventions = await db.Database.SqlQueryRaw<ModuleInterventionHistoryRow>("""
            SELECT CAST(COALESCE(orderRow.FechaInicio, orderRow.FechaSolicitud, orderRow.FechaFin) AS date) AS EventDate,
                   COALESCE(NULLIF(LTRIM(RTRIM(orderRow.ReporteOrigen)), N''), orderRow.Codigo) AS Report,
                   type.Nombre AS MaintenanceType,
                   COALESCE(NULLIF(LTRIM(RTRIM(detail.Falla)), N''), NULLIF(LTRIM(RTRIM(orderRow.Falla)), N''), N'Sin detalle registrado') AS Description
            FROM maintenance.DetalleModulo detail
            JOIN maintenance.OrdenMantenimiento orderRow ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
            JOIN maintenance.TipoMantenimiento type ON type.TipoMantenimientoId = orderRow.TipoMantenimientoId
            JOIN core.Maquina machine ON machine.MaquinaId = orderRow.MaquinaId
            JOIN maintenance.Modulo module ON module.ModuloId = detail.ModuloId AND module.MaquinaId = orderRow.MaquinaId
            WHERE detail.ModuloId = {0}
              AND module.Activo = 1
              AND UPPER(LTRIM(RTRIM(type.Nombre))) IN (N'CORRECTIVO', N'OTROS')
              AND REPLACE(REPLACE(REPLACE(UPPER(LTRIM(RTRIM(machine.Nombre))), N' ', N''), N'-', N''), N'_', N'') <> N'STANDBY'
              AND COALESCE(orderRow.FechaInicio, orderRow.FechaSolicitud, orderRow.FechaFin) IS NOT NULL
            ORDER BY EventDate DESC, Report DESC
            """, moduleId).ToListAsync(cancellationToken);

        var reviewRows = await db.RevisionesModulosPlan.AsNoTracking().Where(x => x.ModuloId == moduleId)
            .OrderByDescending(x => x.FechaRevisada ?? x.FechaProgramada)
            .Select(x => new
            {
                x.FechaRecomendada,
                x.FechaProgramada,
                x.FechaRevisada,
                x.Estado,
                x.Observacion
            }).ToListAsync(cancellationToken);
        var inspections = reviewRows.Select(x => new
        {
            recommendedDate = x.FechaRecomendada.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            scheduledDate = x.FechaProgramada.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            reviewedDate = x.FechaRevisada?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            state = x.Estado,
            note = x.Observacion
        });
        return Ok(new
        {
            interventions = interventions.Select(x => new
            {
                date = x.EventDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                x.Report,
                x.MaintenanceType,
                x.Description
            }),
            inspections
        });
    }

    [HttpPost]
    [Authorize(Policy = "mantenimientos.edit")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Create([FromBody] ModuleReviewPlanRequest request, CancellationToken cancellationToken)
    {
        if (!Actor(out var actorId)) return Unauthorized();
        if (!ValidDate(request.RecommendedDate) || !ValidDate(request.ScheduledDate))
            return BadRequest(new { message = "Las fechas deben estar entre 2000 y 2100." });

        var module = await db.Modulos.AsNoTracking()
            .Where(x => x.ModuloId == request.ModuleId && x.Activo && x.Maquina!.Activa)
            .Select(x => new { x.ModuloId, Machine = x.Maquina!.Nombre, Module = x.Nombre })
            .SingleOrDefaultAsync(cancellationToken);
        if (module is null) return BadRequest(new { message = "El módulo ya no está activo o no existe." });

        var exists = await db.RevisionesModulosPlan.AnyAsync(x => x.ModuloId == request.ModuleId
            && x.FechaProgramada == request.ScheduledDate && x.Estado != "Cancelada", cancellationToken);
        if (exists) return Conflict(new { message = "Ya existe una revisión programada para ese módulo y fecha." });

        var plan = new RevisionModuloPlan
        {
            ModuloId = module.ModuloId,
            FechaRecomendada = request.RecommendedDate,
            FechaProgramada = request.ScheduledDate,
            Observacion = Clean(request.Note),
            Estado = "Programada",
            CreadoPorUsuarioId = actorId,
            ActualizadoUtc = DateTime.UtcNow
        };
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        db.RevisionesModulosPlan.Add(plan);
        await db.SaveChangesAsync(cancellationToken);
        db.EventosAuditoria.Add(Audit(actorId, "RevisionModuloProgramada", plan,
            $"Máquina {module.Machine}; módulo {module.Module}; recomendada {plan.FechaRecomendada:yyyy-MM-dd}; programada {plan.FechaProgramada:yyyy-MM-dd}."));
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return Created($"/api/revisiones-modulos/{plan.RevisionModuloPlanId}", new { id = plan.RevisionModuloPlanId });
    }

    [HttpPut("{id:long}/revisada")]
    [Authorize(Policy = "mantenimientos.edit")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> MarkReviewed(long id, [FromBody] ModuleReviewCompletionRequest request, CancellationToken cancellationToken)
    {
        if (!Actor(out var actorId)) return Unauthorized();
        if (!ValidDate(request.ReviewedDate)) return BadRequest(new { message = "La fecha real debe estar entre 2000 y 2100." });
        var plan = await db.RevisionesModulosPlan.Include(x => x.Modulo).ThenInclude(x => x.Maquina)
            .SingleOrDefaultAsync(x => x.RevisionModuloPlanId == id, cancellationToken);
        if (plan is null) return NotFound();
        if (plan.Estado == "Cancelada") return Conflict(new { message = "La revisión fue cancelada." });
        if (plan.Estado == "Revisada") return Conflict(new { message = "Esta revisión ya está registrada como realizada." });

        plan.FechaRevisada = request.ReviewedDate;
        plan.Estado = "Revisada";
        plan.Observacion = Clean(request.Note) ?? plan.Observacion;
        plan.ActualizadoUtc = DateTime.UtcNow;
        db.EventosAuditoria.Add(Audit(actorId, "RevisionModuloCompletada", plan,
            $"Máquina {plan.Modulo!.Maquina!.Nombre}; módulo {plan.Modulo.Nombre}; recomendada {plan.FechaRecomendada:yyyy-MM-dd}; programada {plan.FechaProgramada:yyyy-MM-dd}; realizada {plan.FechaRevisada:yyyy-MM-dd}."));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPut("{id:long}/reprogramada")]
    [Authorize(Policy = "mantenimientos.edit")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Reschedule(long id, [FromBody] ModuleReviewRescheduleRequest request, CancellationToken cancellationToken)
    {
        if (!Actor(out var actorId)) return Unauthorized();
        if (!ValidDate(request.ScheduledDate)) return BadRequest(new { message = "La nueva fecha debe estar entre 2000 y 2100." });
        var plan = await db.RevisionesModulosPlan.SingleOrDefaultAsync(x => x.RevisionModuloPlanId == id, cancellationToken);
        if (plan is null) return NotFound();
        if (plan.Estado != "Programada") return Conflict(new { message = "Solo se pueden reprogramar revisiones pendientes." });
        var exists = await db.RevisionesModulosPlan.AnyAsync(x => x.RevisionModuloPlanId != id && x.ModuloId == plan.ModuloId
            && x.FechaProgramada == request.ScheduledDate && x.Estado != "Cancelada", cancellationToken);
        if (exists) return Conflict(new { message = "Ya existe una revisión para ese módulo y fecha." });
        var previousDate = plan.FechaProgramada;
        plan.FechaProgramada = request.ScheduledDate;
        plan.Observacion = Clean(request.Note) ?? plan.Observacion;
        plan.ActualizadoUtc = DateTime.UtcNow;
        db.EventosAuditoria.Add(Audit(actorId, "RevisionModuloReprogramada", plan,
            $"Fecha anterior {previousDate:yyyy-MM-dd}; nueva fecha {plan.FechaProgramada:yyyy-MM-dd}."));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPut("{id:long}/cancelada")]
    [Authorize(Policy = "mantenimientos.edit")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Cancel(long id, CancellationToken cancellationToken)
    {
        if (!Actor(out var actorId)) return Unauthorized();
        var plan = await db.RevisionesModulosPlan.SingleOrDefaultAsync(x => x.RevisionModuloPlanId == id, cancellationToken);
        if (plan is null) return NotFound();
        if (plan.Estado != "Programada") return Conflict(new { message = "Solo se pueden cancelar revisiones pendientes." });
        plan.Estado = "Cancelada";
        plan.ActualizadoUtc = DateTime.UtcNow;
        db.EventosAuditoria.Add(Audit(actorId, "RevisionModuloCancelada", plan,
            $"Fecha recomendada {plan.FechaRecomendada:yyyy-MM-dd}; fecha programada {plan.FechaProgramada:yyyy-MM-dd}."));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    private static bool ValidDate(DateOnly date) => date.Year is >= 2000 and <= 2100;
    private bool Actor(out int id) => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id);
    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static EventoAuditoria Audit(int actorId, string action, RevisionModuloPlan plan, string detail) => new()
    {
        UsuarioId = actorId,
        FechaUtc = DateTime.UtcNow,
        Accion = action,
        Entidad = "RevisionModuloPlan",
        ClaveEntidad = plan.RevisionModuloPlanId.ToString(CultureInfo.InvariantCulture),
        Detalle = detail
    };
}

public sealed class ModuleReviewPlanRequest
{
    [Range(1, int.MaxValue)] public int ModuleId { get; init; }
    public DateOnly RecommendedDate { get; init; }
    public DateOnly ScheduledDate { get; init; }
    [StringLength(500)] public string? Note { get; init; }
}

public sealed class ModuleReviewCompletionRequest
{
    public DateOnly ReviewedDate { get; init; }
    [StringLength(500)] public string? Note { get; init; }
}

public sealed class ModuleReviewRescheduleRequest
{
    public DateOnly ScheduledDate { get; init; }
    [StringLength(500)] public string? Note { get; init; }
}

public sealed class ModuleInterventionHistoryRow
{
    public DateOnly EventDate { get; init; }
    public string Report { get; init; } = "";
    public string MaintenanceType { get; init; } = "";
    public string Description { get; init; } = "";
}
