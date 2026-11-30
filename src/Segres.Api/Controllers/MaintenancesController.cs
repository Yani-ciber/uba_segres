using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Segres.Application.Machines;
using Segres.Application.Maintenance;

namespace Segres.Api.Controllers;

[ApiController]
[Authorize(Policy = "mantenimientos.view")]
[Route("api/mantenimientos")]
public sealed class MaintenancesController(IMaintenanceReader reader) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType<PageResult<MaintenanceListItem>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<PageResult<MaintenanceListItem>>> Search(
        [FromQuery] string? q, [FromQuery] string? state, [FromQuery] int? machineId,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        if (page < 1 || pageSize is < 1 or > 100 || machineId is < 1)
            return BadRequest(new ValidationProblemDetails(new Dictionary<string, string[]>
            {
                ["page"] = ["La página y el tamaño deben ser positivos; el tamaño máximo es 100."],
                ["machineId"] = ["La máquina debe tener un identificador válido."]
            }) { Status = StatusCodes.Status400BadRequest, Title = "Parámetros de consulta inválidos." });

        return Ok(await reader.SearchAsync(q, state, machineId, page, pageSize, cancellationToken));
    }

    [HttpGet("opciones")]
    public async Task<ActionResult<MaintenanceFormOptions>> FormOptions(CancellationToken cancellationToken) =>
        Ok(await reader.GetFormOptionsAsync(cancellationToken));

    [HttpPost]
    [Authorize(Policy = "mantenimientos.create")]
    [ValidateAntiForgeryToken]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Create([FromBody] NewMaintenanceRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
        if (request.Date is null && (request.RequestTime is not null || request.ArrivalTime is not null || request.RestartTime is not null || request.ExitTime is not null))
            return BadRequest(new ProblemDetails { Status = 400, Title = "Registra la fecha antes de ingresar horas." });
        var id = await reader.CreateAsync(new CreateMaintenanceCommand(request.MachineId, request.TypeId,
            request.SeverityId, request.Failure, request.Report, request.Date, request.RequestedAt, request.RequestTime,
            request.ArrivalTime, request.RestartTime, request.ExitTime, request.Shift), userId, cancellationToken);
        if (id is null) return BadRequest(new ProblemDetails { Status = 400, Title = "La máquina, tipo o severidad seleccionados no están disponibles." });
        return StatusCode(StatusCodes.Status201Created, new { id });
    }

    [HttpPost("{id:long}/completar")]
    [Authorize(Policy = "mantenimientos.edit")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Complete(long id, [FromBody] CompleteMaintenanceRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
        var completed = await reader.CompleteAsync(id, new CompleteMaintenanceCommand(request.FinalCounter,
            request.FailureFound, request.CorrectiveAction, request.Solution, request.Notes), userId, cancellationToken);
        return completed ? NoContent() : Conflict(new ProblemDetails { Status = 409, Title = "La orden ya se cerró o fue modificada por otra persona." });
    }

    [HttpPut("{id:long}")]
    [Authorize(Policy = "mantenimientos.edit")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Update(long id, [FromBody] UpdateMaintenanceRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
        if (request.Date is null && (request.RequestTime is not null || request.ArrivalTime is not null || request.RestartTime is not null || request.ExitTime is not null))
            return BadRequest(new ProblemDetails { Status = 400, Title = "Registra la fecha antes de ingresar horas." });
        var updated = await reader.UpdateDetailsAsync(id, new UpdateMaintenanceCommand(request.MachineId,
            request.TypeId, request.SeverityId, request.Date, request.RequestTime, request.ArrivalTime,
            request.RestartTime, request.ExitTime, request.Report), userId, cancellationToken);
        return updated ? NoContent() : Conflict(new ProblemDetails { Status = 409, Title = "No se encontró la orden o uno de los datos seleccionados no está disponible." });
    }

    [HttpDelete("{id:long}")]
    [Authorize(Policy = "mantenimientos.delete")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> DeleteMaintenance(long id, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
        var deleted = await reader.DeleteMaintenanceIfSafeAsync(id, userId, cancellationToken);
        return deleted ? NoContent() : Conflict(new ProblemDetails
        {
            Status = 409,
            Title = "No se puede eliminar esta orden porque tiene piezas, costos u otros registros asociados."
        });
    }
}

public sealed class NewMaintenanceRequest
{
    [Range(1, int.MaxValue)] public int MachineId { get; init; }
    [Range(1, int.MaxValue)] public int TypeId { get; init; }
    public int? SeverityId { get; init; }
    [StringLength(2000)] public string? Failure { get; init; }
    [StringLength(60)] public string? Report { get; init; }
    public DateOnly? Date { get; init; }
    public DateTimeOffset? RequestedAt { get; init; }
    public TimeOnly? RequestTime { get; init; }
    public TimeOnly? ArrivalTime { get; init; }
    public TimeOnly? RestartTime { get; init; }
    public TimeOnly? ExitTime { get; init; }
    [StringLength(50)] public string? Shift { get; init; }
}

public sealed class CompleteMaintenanceRequest
{
    [Range(0, long.MaxValue)] public long? FinalCounter { get; init; }
    [StringLength(2000)] public string? FailureFound { get; init; }
    [StringLength(2000)] public string? CorrectiveAction { get; init; }
    [StringLength(2000)] public string? Solution { get; init; }
    [StringLength(4000)] public string? Notes { get; init; }
}

public sealed class UpdateMaintenanceRequest
{
    [Range(1, int.MaxValue)] public int MachineId { get; init; }
    public int? TypeId { get; init; }
    public int? SeverityId { get; init; }
    public DateOnly? Date { get; init; }
    public TimeOnly? RequestTime { get; init; }
    public TimeOnly? ArrivalTime { get; init; }
    public TimeOnly? RestartTime { get; init; }
    public TimeOnly? ExitTime { get; init; }
    [StringLength(60)] public string? Report { get; init; }
}
