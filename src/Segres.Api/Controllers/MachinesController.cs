using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Segres.Application.Machines;

namespace Segres.Api.Controllers;

[ApiController]
[Authorize(Policy = "maquinas.view")]
[Route("api/maquinas")]
public sealed class MachinesController(IMachineReader reader) : ControllerBase
{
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
                request.CounterUnit, request.Critical, request.ProductionStartDate, request.SiteId), userId, cancellationToken);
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
            request.CounterUnit, request.Critical, request.ProductionStartDate, request.SiteId), userId, cancellationToken);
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

public sealed class NewMachineRequest
{
    [StringLength(40, MinimumLength = 2)] public string? Code { get; init; }
    [Required, StringLength(120, MinimumLength = 2)] public string Name { get; init; } = "";
    [Range(1, int.MaxValue)] public int SiteId { get; init; }
    [StringLength(100)] public string? Model { get; init; }
    [StringLength(100)] public string? Serial { get; init; }
    [StringLength(100)] public string? Manufacturer { get; init; }
    [Range(0, long.MaxValue)] public long? Counter { get; init; }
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
    [StringLength(30)] public string? CounterUnit { get; init; }
    public bool Critical { get; init; }
    public DateOnly? ProductionStartDate { get; init; }
}

public sealed class MachineActiveRequest
{
    public bool Active { get; init; }
}
