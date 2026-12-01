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
[Route("api/catalogos")]
public sealed class CatalogsController(SegresDbContext db) : ControllerBase
{
    [HttpGet("feriados")]
    [Authorize(Policy = "catalogos.manage")]
    public async Task<IActionResult> Holidays([FromQuery] int? year, CancellationToken cancellationToken)
    {
        var query = db.Feriados.AsNoTracking();
        if (year is not null) query = query.Where(x => x.Fecha.Year == year);
        var rows = await query.OrderByDescending(x => x.Fecha).ToListAsync(cancellationToken);
        return Ok(rows.Select(x => new { date = x.Fecha.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), name = x.Nombre }));
    }

    [HttpPost("feriados")]
    [Authorize(Policy = "catalogos.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateHoliday([FromBody] HolidayRequest request, CancellationToken cancellationToken)
    {
        if (!TryActor(out var actorId)) return Unauthorized();
        if (request.Date.Year is < 1900 or > 2100) return BadRequest(new { message = "La fecha debe estar entre 1900 y 2100." });
        if (await db.Feriados.AnyAsync(x => x.Fecha == request.Date, cancellationToken))
            return Conflict(new { message = "Ya existe un feriado registrado para esa fecha." });
        var holiday = new Feriado { Fecha = request.Date, Nombre = request.Name.Trim() };
        db.Feriados.Add(holiday);
        db.EventosAuditoria.Add(Audit(actorId, "FeriadoCreado", "Feriado", request.Date.ToString("yyyy-MM-dd"), request.Name.Trim()));
        await db.SaveChangesAsync(cancellationToken);
        return StatusCode(StatusCodes.Status201Created, new { date = holiday.Fecha.ToString("yyyy-MM-dd"), name = holiday.Nombre });
    }

    [HttpPut("feriados/{date}")]
    [Authorize(Policy = "catalogos.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateHoliday(string date, [FromBody] HolidayRequest request, CancellationToken cancellationToken)
    {
        if (!TryActor(out var actorId)) return Unauthorized();
        if (!DateOnly.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var originalDate)) return BadRequest();
        if (request.Date.Year is < 1900 or > 2100) return BadRequest(new { message = "La fecha debe estar entre 1900 y 2100." });
        var holiday = await db.Feriados.SingleOrDefaultAsync(x => x.Fecha == originalDate, cancellationToken);
        if (holiday is null) return NotFound();
        if (request.Date != originalDate && await db.Feriados.AnyAsync(x => x.Fecha == request.Date, cancellationToken))
            return Conflict(new { message = "Ya existe un feriado registrado para la nueva fecha." });
        if (request.Date != originalDate)
        {
            var originalStart = originalDate.ToDateTime(TimeOnly.MinValue);
            var originalEnd = originalStart.AddDays(1);
            if (await db.OrdenesMantenimiento.AnyAsync(x =>
                    (x.FechaSolicitud >= originalStart && x.FechaSolicitud < originalEnd) ||
                    (x.FechaInicio >= originalStart && x.FechaInicio < originalEnd), cancellationToken))
                return Conflict(new { message = "No se puede mover este feriado porque ya tiene mantenimientos asociados y cambiaría la facturación histórica. Solo puedes actualizar su nombre." });
        }

        var oldName = holiday.Nombre;
        if (request.Date == originalDate)
        {
            holiday.Nombre = request.Name.Trim();
            db.EventosAuditoria.Add(Audit(actorId, "FeriadoActualizado", "Feriado", originalDate.ToString("yyyy-MM-dd"), $"Nombre: {oldName} -> {holiday.Nombre}"));
            await db.SaveChangesAsync(cancellationToken);
        }
        else
        {
            var changed = await db.Feriados.Where(x => x.Fecha == originalDate)
                .ExecuteUpdateAsync(update => update.SetProperty(x => x.Fecha, request.Date).SetProperty(x => x.Nombre, request.Name.Trim()), cancellationToken);
            if (changed == 0) return NotFound();
            db.EventosAuditoria.Add(Audit(actorId, "FeriadoActualizado", "Feriado", originalDate.ToString("yyyy-MM-dd"), $"Fecha: {originalDate:yyyy-MM-dd} -> {request.Date:yyyy-MM-dd}; nombre: {oldName} -> {request.Name.Trim()}"));
            await db.SaveChangesAsync(cancellationToken);
        }
        return NoContent();
    }

    [HttpDelete("feriados/{date}")]
    [Authorize(Policy = "catalogos.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> DeleteHoliday(string date, CancellationToken cancellationToken)
    {
        if (!TryActor(out var actorId)) return Unauthorized();
        if (!DateOnly.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var holidayDate)) return BadRequest();
        var holiday = await db.Feriados.SingleOrDefaultAsync(x => x.Fecha == holidayDate, cancellationToken);
        if (holiday is null) return NotFound();
        var start = holidayDate.ToDateTime(TimeOnly.MinValue);
        var end = start.AddDays(1);
        if (await db.OrdenesMantenimiento.AnyAsync(x =>
                (x.FechaSolicitud >= start && x.FechaSolicitud < end) || (x.FechaInicio >= start && x.FechaInicio < end), cancellationToken))
            return Conflict(new { message = "No se puede quitar: hay mantenimientos en esa fecha y el feriado afecta su facturación. Edita la fecha o el nombre en su lugar." });
        db.Feriados.Remove(holiday);
        db.EventosAuditoria.Add(Audit(actorId, "FeriadoEliminado", "Feriado", date, holiday.Nombre));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpGet("sedes")]
    [Authorize(Policy = "catalogos.manage")]
    public async Task<IActionResult> Sites(CancellationToken cancellationToken)
    {
        var rows = await db.Sedes.AsNoTracking().OrderBy(x => x.Nombre).Select(x => new
        {
            id = x.SedeId, code = x.Codigo, name = x.Nombre, active = x.Activa,
            machineCount = db.Maquinas.Count(m => m.SedeId == x.SedeId)
        }).ToListAsync(cancellationToken);
        return Ok(rows);
    }

    [HttpPost("sedes")]
    [Authorize(Policy = "catalogos.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateSite([FromBody] SiteRequest request, CancellationToken cancellationToken)
    {
        if (!TryActor(out var actorId)) return Unauthorized();
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.Sedes.AnyAsync(x => x.Codigo == code, cancellationToken)) return Conflict(new { message = "Ya existe una sede con ese código." });
        var site = new Sede { Codigo = code, Nombre = request.Name.Trim(), Activa = true };
        db.Sedes.Add(site);
        db.EventosAuditoria.Add(Audit(actorId, "SedeCreada", "Sede", code, site.Nombre));
        try { await db.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException) { return Conflict(new { message = "Ya existe una sede con ese código." }); }
        return StatusCode(StatusCodes.Status201Created, new { id = site.SedeId, code = site.Codigo, name = site.Nombre, active = site.Activa, machineCount = 0 });
    }

    [HttpPut("sedes/{id:int}")]
    [Authorize(Policy = "catalogos.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateSite(int id, [FromBody] UpdateSiteRequest request, CancellationToken cancellationToken)
    {
        if (!TryActor(out var actorId)) return Unauthorized();
        var site = await db.Sedes.SingleOrDefaultAsync(x => x.SedeId == id, cancellationToken);
        if (site is null) return NotFound();
        if (site.Activa && !request.Active && await db.Maquinas.AnyAsync(x => x.SedeId == id && x.Activa, cancellationToken))
            return Conflict(new { message = "La sede tiene máquinas activas asignadas. Reasígnalas antes de desactivarla." });
        var previous = $"{site.Nombre} ({(site.Activa ? "activa" : "inactiva")})";
        site.Nombre = request.Name.Trim(); site.Activa = request.Active;
        db.EventosAuditoria.Add(Audit(actorId, "SedeActualizada", "Sede", site.Codigo, $"{previous} -> {site.Nombre} ({(site.Activa ? "activa" : "inactiva")})"));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpDelete("sedes/{id:int}")]
    [Authorize(Policy = "catalogos.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> DeleteSite(int id, CancellationToken cancellationToken)
    {
        if (!TryActor(out var actorId)) return Unauthorized();
        var site = await db.Sedes.SingleOrDefaultAsync(x => x.SedeId == id, cancellationToken);
        if (site is null) return NotFound();
        if (await db.Maquinas.AnyAsync(x => x.SedeId == id, cancellationToken))
            return Conflict(new { message = "No se puede eliminar esta sede porque tiene máquinas asignadas. Reasígnalas primero o desactiva la sede." });
        db.Sedes.Remove(site);
        db.EventosAuditoria.Add(Audit(actorId, "SedeEliminada", "Sede", site.Codigo, site.Nombre));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpGet("modulos")]
    [Authorize(Policy = "catalogos.manage")]
    public async Task<IActionResult> Modules(CancellationToken cancellationToken)
    {
        var rows = await db.CatalogoModulos.AsNoTracking().OrderBy(x => x.Nombre)
            .Select(x => new { id = x.CatalogoModuloId, code = x.Codigo, name = x.Nombre, active = x.Activo })
            .ToListAsync(cancellationToken);
        return Ok(rows);
    }

    [HttpPost("modulos")]
    [Authorize(Policy = "catalogos.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateModule([FromBody] ModuleRequest request, CancellationToken cancellationToken)
    {
        if (!TryActor(out var actorId)) return Unauthorized();
        var code = string.IsNullOrWhiteSpace(request.Code) ? null : request.Code.Trim();
        var name = request.Name.Trim();
        if (await db.CatalogoModulos.AnyAsync(x => x.Nombre == name, cancellationToken))
            return Conflict(new { message = "Ese módulo ya existe en el catálogo." });
        var module = new CatalogoModulo { Codigo = code, Nombre = name, Activo = true };
        db.CatalogoModulos.Add(module);
        db.EventosAuditoria.Add(Audit(actorId, "ModuloCatalogoCreado", "CatalogoModulo", name, code));
        try { await db.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException) { return Conflict(new { message = "Ese módulo ya existe en el catálogo." }); }
        return StatusCode(StatusCodes.Status201Created, new { id = module.CatalogoModuloId });
    }

    [HttpPut("modulos/{id:int}")]
    [Authorize(Policy = "catalogos.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateModule(int id, [FromBody] UpdateModuleRequest request, CancellationToken cancellationToken)
    {
        if (!TryActor(out var actorId)) return Unauthorized();
        var module = await db.CatalogoModulos.SingleOrDefaultAsync(x => x.CatalogoModuloId == id, cancellationToken);
        if (module is null) return NotFound();
        var name = request.Name.Trim();
        if (await db.CatalogoModulos.AnyAsync(x => x.CatalogoModuloId != id && x.Nombre == name, cancellationToken))
            return Conflict(new { message = "Ese módulo ya existe en el catálogo." });
        var previous = $"{module.Codigo}: {module.Nombre} ({(module.Activo ? "activo" : "inactivo")})";
        module.Codigo = string.IsNullOrWhiteSpace(request.Code) ? null : request.Code.Trim();
        module.Nombre = name; module.Activo = request.Active;
        db.EventosAuditoria.Add(Audit(actorId, "ModuloCatalogoActualizado", "CatalogoModulo", id.ToString(), $"{previous} -> {module.Codigo}: {module.Nombre} ({(module.Activo ? "activo" : "inactivo")})"));
        try { await db.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException) { return Conflict(new { message = "Ese módulo ya existe en el catálogo." }); }
        return NoContent();
    }

    [HttpDelete("modulos/{id:int}")]
    [Authorize(Policy = "catalogos.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> DeleteModule(int id, CancellationToken cancellationToken)
    {
        if (!TryActor(out var actorId)) return Unauthorized();
        var module = await db.CatalogoModulos.SingleOrDefaultAsync(x => x.CatalogoModuloId == id, cancellationToken);
        if (module is null) return NotFound();
        if (await db.Modulos.AnyAsync(x => x.Nombre == module.Nombre, cancellationToken))
            return Conflict(new { message = "No se puede eliminar este módulo porque está vinculado a máquinas o a su historial. Puedes desactivarlo para evitar nuevos usos." });
        db.CatalogoModulos.Remove(module);
        db.EventosAuditoria.Add(Audit(actorId, "ModuloCatalogoEliminado", "CatalogoModulo", module.Nombre, module.Codigo));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    private bool TryActor(out int actorId) => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out actorId);

    private static EventoAuditoria Audit(int actorId, string action, string entity, string key, string? details) => new()
    {
        UsuarioId = actorId, Accion = action, Entidad = entity, ClaveEntidad = key, Detalle = details
    };
}

public sealed class HolidayRequest
{
    public DateOnly Date { get; init; }
    [Required, StringLength(150, MinimumLength = 2)] public string Name { get; init; } = "";
}

public sealed class SiteRequest
{
    [Required, StringLength(30, MinimumLength = 2)] public string Code { get; init; } = "";
    [Required, StringLength(120, MinimumLength = 2)] public string Name { get; init; } = "";
}

public sealed class UpdateSiteRequest
{
    [Required, StringLength(120, MinimumLength = 2)] public string Name { get; init; } = "";
    public bool Active { get; init; }
}

public sealed class ModuleRequest
{
    [StringLength(50)] public string? Code { get; init; }
    [Required, StringLength(120, MinimumLength = 2)] public string Name { get; init; } = "";
}

public sealed class UpdateModuleRequest
{
    [StringLength(50)] public string? Code { get; init; }
    [Required, StringLength(120, MinimumLength = 2)] public string Name { get; init; } = "";
    public bool Active { get; init; }
}
