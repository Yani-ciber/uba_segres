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
[Authorize(Policy = "turnos.manage")]
[Route("api/turnos")]
public sealed class ShiftCoverageController(SegresDbContext db) : ControllerBase
{
    private static readonly string[] Reasons = ["Salud", "Permiso", "Vacaciones", "Ausencia", "Otro"];

    [HttpGet]
    public async Task<IActionResult> Get([FromQuery] int year, [FromQuery] int month, CancellationToken cancellationToken)
    {
        if (!ValidPeriod(year, month)) return BadRequest(new { message = "Selecciona un mes y año válidos." });
        var saved = await db.HorariosTurnosMensuales.AsNoTracking()
            .Where(row => row.Anio == year && row.Mes == month)
            .OrderBy(row => row.DiaSemana).ThenBy(row => row.HoraInicio)
            .Select(row => new ShiftDto(row.HorarioTurnoMensualId, row.DiaSemana, row.CodigoTurno,
                row.NombreTurno, row.HoraInicio, row.HoraFin, row.TerminaDiaSiguiente, row.Activo))
            .ToListAsync(cancellationToken);
        var shifts = saved.Count > 0 ? saved : Defaults();
        var machinesRaw = await db.Maquinas.AsNoTracking().Where(machine => machine.Activa)
            .OrderBy(machine => machine.Nombre)
            .Select(machine => new { id = machine.MaquinaId, name = machine.Nombre, site = machine.Sede == null ? "Sin sede" : machine.Sede.Nombre })
            .ToListAsync(cancellationToken);
        var machines = machinesRaw.Where(machine => !Normalize(machine.name).Contains("STANDBY", StringComparison.Ordinal)).ToList();
        var startDate = new DateOnly(year, month, 1);
        var endDate = startDate.AddMonths(1);
        var absences = await (from absence in db.RegistrosSinOperador.AsNoTracking()
                              join machine in db.Maquinas.AsNoTracking() on absence.MaquinaId equals machine.MaquinaId
                              where absence.Fecha >= startDate && absence.Fecha < endDate
                              orderby absence.Fecha descending, machine.Nombre
                              select new
                              {
                                  id = absence.RegistroSinOperadorId,
                                  machineId = absence.MaquinaId,
                                  machine = machine.Nombre,
                                  site = machine.Sede == null ? "Sin sede" : machine.Sede.Nombre,
                                  date = absence.Fecha,
                                  shiftCode = absence.CodigoTurno,
                                  hours = absence.HorasAfectadas,
                                  reason = absence.Motivo,
                                  note = absence.Observacion,
                                  cancelled = absence.Anulado
                              }).ToListAsync(cancellationToken);
        return Ok(new { year, month, configured = saved.Count > 0, shifts, machines,
            absences = absences.Select(row => new { row.id, row.machineId, row.machine, row.site,
                date = row.date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), row.shiftCode, row.hours, row.reason, row.note, row.cancelled }),
            reasons = Reasons });
    }

    [HttpPut("horario")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SaveSchedule([FromBody] ShiftScheduleRequest request, CancellationToken cancellationToken)
    {
        if (!Actor(out var actorId)) return Unauthorized();
        if (!ValidPeriod(request.Year, request.Month)) return BadRequest(new { message = "Selecciona un mes y año válidos." });
        var defaults = Defaults();
        if (request.Shifts.Count != defaults.Count || request.Shifts.Select(row => (row.DayOfWeek, row.Code)).Distinct().Count() != defaults.Count)
            return BadRequest(new { message = "El horario debe incluir los 18 tramos semanales de la plantilla." });
        if (request.Shifts.Any(row => !defaults.Any(defaultRow => defaultRow.DayOfWeek == row.DayOfWeek && defaultRow.Code == row.Code) ||
                row.DayOfWeek is < 1 or > 6 || row.Start == row.End && !row.EndNextDay ||
                row.Start < row.End && row.EndNextDay || row.Start > row.End && !row.EndNextDay))
            return BadRequest(new { message = "Revisa los días y horarios de los tres turnos." });

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var current = await db.HorariosTurnosMensuales
            .Where(row => row.Anio == request.Year && row.Mes == request.Month).ToListAsync(cancellationToken);
        foreach (var input in request.Shifts)
        {
            var row = current.SingleOrDefault(item => item.DiaSemana == input.DayOfWeek && item.CodigoTurno == input.Code);
            var template = defaults.Single(item => item.DayOfWeek == input.DayOfWeek && item.Code == input.Code);
            if (row is null)
            {
                row = new HorarioTurnoMensual { Anio = request.Year, Mes = request.Month, DiaSemana = input.DayOfWeek, CodigoTurno = input.Code };
                db.HorariosTurnosMensuales.Add(row);
            }
            row.NombreTurno = template.Name;
            row.HoraInicio = input.Start;
            row.HoraFin = input.End;
            row.TerminaDiaSiguiente = input.EndNextDay;
            row.Activo = input.Active;
            row.ActualizadoPorUsuarioId = actorId;
            row.ActualizadoUtc = DateTime.UtcNow;
        }
        db.EventosAuditoria.Add(Audit(actorId, "HorarioTurnoMensualActualizado", "HorarioTurnoMensual", $"{request.Year}-{request.Month:00}",
            $"Se actualizaron {request.Shifts.Count} tramos de horario."));
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return NoContent();
    }

    [HttpPost("sin-operador")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateAbsence([FromBody] OperatorAbsenceRequest request, CancellationToken cancellationToken)
    {
        if (!Actor(out var actorId)) return Unauthorized();
        var validation = await ValidateAbsence(request, null, cancellationToken);
        if (validation is not null) return validation;
        var row = new RegistroSinOperador
        {
            MaquinaId = request.MachineId, Fecha = request.Date, CodigoTurno = request.ShiftCode,
            HorasAfectadas = request.Hours, Motivo = request.Reason, Observacion = Clean(request.Note),
            RegistradoPorUsuarioId = actorId
        };
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        db.RegistrosSinOperador.Add(row);
        await db.SaveChangesAsync(cancellationToken);
        db.EventosAuditoria.Add(Audit(actorId, "AusenciaOperadorRegistrada", "RegistroSinOperador", row.RegistroSinOperadorId.ToString(CultureInfo.InvariantCulture),
            $"Máquina {row.MaquinaId}; fecha {row.Fecha:yyyy-MM-dd}; turno {row.CodigoTurno}; {row.HorasAfectadas:0.##} h; motivo {row.Motivo}."));
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return Created($"/api/turnos/sin-operador/{row.RegistroSinOperadorId}", new { id = row.RegistroSinOperadorId });
    }

    [HttpPut("sin-operador/{id:long}")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateAbsence(long id, [FromBody] OperatorAbsenceRequest request, CancellationToken cancellationToken)
    {
        if (!Actor(out var actorId)) return Unauthorized();
        var row = await db.RegistrosSinOperador.SingleOrDefaultAsync(item => item.RegistroSinOperadorId == id && !item.Anulado, cancellationToken);
        if (row is null) return NotFound();
        var validation = await ValidateAbsence(request, id, cancellationToken);
        if (validation is not null) return validation;
        row.MaquinaId = request.MachineId;
        row.Fecha = request.Date;
        row.CodigoTurno = request.ShiftCode;
        row.HorasAfectadas = request.Hours;
        row.Motivo = request.Reason;
        row.Observacion = Clean(request.Note);
        db.EventosAuditoria.Add(Audit(actorId, "AusenciaOperadorActualizada", "RegistroSinOperador", id.ToString(CultureInfo.InvariantCulture),
            $"Máquina {row.MaquinaId}; fecha {row.Fecha:yyyy-MM-dd}; turno {row.CodigoTurno}; {row.HorasAfectadas:0.##} h; motivo {row.Motivo}."));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPut("sin-operador/{id:long}/anular")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CancelAbsence(long id, CancellationToken cancellationToken)
    {
        if (!Actor(out var actorId)) return Unauthorized();
        var row = await db.RegistrosSinOperador.SingleOrDefaultAsync(item => item.RegistroSinOperadorId == id, cancellationToken);
        if (row is null) return NotFound();
        if (!row.Anulado)
        {
            row.Anulado = true;
            row.AnuladoPorUsuarioId = actorId;
            row.AnuladoUtc = DateTime.UtcNow;
            db.EventosAuditoria.Add(Audit(actorId, "AusenciaOperadorAnulada", "RegistroSinOperador", id.ToString(CultureInfo.InvariantCulture),
                $"Máquina {row.MaquinaId}; fecha {row.Fecha:yyyy-MM-dd}; turno {row.CodigoTurno}; motivo {row.Motivo}. El registro se conserva."));
            await db.SaveChangesAsync(cancellationToken);
        }
        return NoContent();
    }

    private async Task<IActionResult?> ValidateAbsence(OperatorAbsenceRequest request, long? exceptId, CancellationToken cancellationToken)
    {
        if (request.Date.Year is < 2000 or > 2100 || request.MachineId < 1 || request.Hours <= 0 || request.Hours > 24 ||
            !Reasons.Contains(request.Reason, StringComparer.Ordinal) || string.IsNullOrWhiteSpace(request.ShiftCode))
            return BadRequest(new { message = "Completa fecha, máquina, turno, horas y motivo con valores válidos." });
        var machine = await db.Maquinas.AsNoTracking().Where(item => item.MaquinaId == request.MachineId && item.Activa)
            .Select(item => new { item.MaquinaId, item.Nombre }).SingleOrDefaultAsync(cancellationToken);
        if (machine is null || Normalize(machine.Nombre).Contains("STANDBY", StringComparison.Ordinal))
            return BadRequest(new { message = "Selecciona una máquina de producción activa." });
        var isoDay = ((int)request.Date.DayOfWeek + 6) % 7 + 1;
        var shift = await db.HorariosTurnosMensuales.AsNoTracking()
            .Where(item => item.Anio == request.Date.Year && item.Mes == request.Date.Month && item.DiaSemana == isoDay && item.CodigoTurno == request.ShiftCode)
            .Select(item => new { item.HoraInicio, item.HoraFin, item.TerminaDiaSiguiente, item.Activo }).SingleOrDefaultAsync(cancellationToken);
        var defaultShift = Defaults().SingleOrDefault(item => item.DayOfWeek == isoDay && item.Code == request.ShiftCode);
        var active = shift?.Activo ?? defaultShift?.Active ?? false;
        if (!active) return BadRequest(new { message = "Ese turno no está programado para la fecha seleccionada." });
        var start = shift?.HoraInicio ?? defaultShift!.Start;
        var end = shift?.HoraFin ?? defaultShift!.End;
        var endNextDay = shift?.TerminaDiaSiguiente ?? defaultShift!.EndNextDay;
        var duration = (decimal)(end.ToTimeSpan() - start.ToTimeSpan()).TotalHours + (endNextDay ? 24m : 0m);
        if (duration < request.Hours)
            return BadRequest(new { message = $"Las horas sin operador no pueden superar las {duration:0.##} h del turno." });
        var duplicate = await db.RegistrosSinOperador.AnyAsync(item => item.MaquinaId == request.MachineId && item.Fecha == request.Date &&
            item.CodigoTurno == request.ShiftCode && !item.Anulado && (!exceptId.HasValue || item.RegistroSinOperadorId != exceptId.Value), cancellationToken);
        return duplicate ? Conflict(new { message = "Ya existe un registro activo para esa máquina, fecha y turno. Puedes editarlo." }) : null;
    }

    private static List<ShiftDto> Defaults()
    {
        var rows = new List<ShiftDto>();
        for (var day = 1; day <= 6; day++)
        {
            rows.Add(new(0, day, "MANANA", "Mañana", new TimeOnly(7, 0), new TimeOnly(14, 30), false, true));
            rows.Add(new(0, day, "TARDE", "Tarde", new TimeOnly(14, 30), new TimeOnly(22, 0), false, true));
        }
        rows.Add(new(0, 1, "NOCHE_MADRUGADA", "Noche · madrugada", TimeOnly.MinValue, new TimeOnly(6, 0), false, true));
        for (var day = 1; day <= 5; day++)
            rows.Add(new(0, day, "NOCHE", "Noche", new TimeOnly(23, 0), day == 5 ? new TimeOnly(6, 0) : new TimeOnly(7, 0), true, true));
        return rows.OrderBy(row => row.DayOfWeek).ThenBy(row => row.Start).ToList();
    }

    private static bool ValidPeriod(int year, int month) => year is >= 2000 and <= 2100 && month is >= 1 and <= 12;
    private bool Actor(out int actorId) => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out actorId);
    private static string Normalize(string value) => new(value.Where(char.IsLetterOrDigit).Select(char.ToUpperInvariant).ToArray());
    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static EventoAuditoria Audit(int actorId, string action, string entity, string key, string detail) => new()
    {
        UsuarioId = actorId, Accion = action, Entidad = entity, ClaveEntidad = key, Detalle = detail
    };
}

public sealed record ShiftDto(long Id, int DayOfWeek, string Code, string Name, TimeOnly Start, TimeOnly End, bool EndNextDay, bool Active);
public sealed class ShiftScheduleRequest
{
    [Range(2000, 2100)] public int Year { get; init; }
    [Range(1, 12)] public int Month { get; init; }
    [Required, MinLength(18), MaxLength(18)] public List<ShiftScheduleRowRequest> Shifts { get; init; } = [];
}
public sealed class ShiftScheduleRowRequest
{
    [Range(1, 6)] public int DayOfWeek { get; init; }
    [Required, StringLength(30)] public string Code { get; init; } = "";
    public TimeOnly Start { get; init; }
    public TimeOnly End { get; init; }
    public bool EndNextDay { get; init; }
    public bool Active { get; init; }
}
public sealed class OperatorAbsenceRequest
{
    [Range(1, int.MaxValue)] public int MachineId { get; init; }
    public DateOnly Date { get; init; }
    [Required, StringLength(30)] public string ShiftCode { get; init; } = "";
    [Range(typeof(decimal), "0.01", "24")] public decimal Hours { get; init; }
    [Required, StringLength(40)] public string Reason { get; init; } = "";
    [StringLength(500)] public string? Note { get; init; }
}
