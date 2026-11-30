using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Segres.Application.Operations;

namespace Segres.Api.Controllers;

[ApiController]
[Authorize(Policy = "operaciones.view")]
[Route("api/operaciones/proyecciones")]
public sealed class OperationsController(IPieceProjectionReader reader) : ControllerBase
{
    [HttpGet("historial")]
    [ProducesResponseType<IReadOnlyList<PieceChangeHistoryItem>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<PieceChangeHistoryItem>>> History(
        [FromQuery] string machine, [FromQuery] string code, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(machine) || string.IsNullOrWhiteSpace(code))
            return BadRequest(new { message = "Machine and part code are required." });
        return Ok(await reader.GetHistoryAsync(machine, code, cancellationToken));
    }

    [HttpGet]
    [ProducesResponseType<PieceProjectionPage>(StatusCodes.Status200OK)]
    public async Task<ActionResult<PieceProjectionPage>> Search(
        [FromQuery] string? q, [FromQuery] string? state, [FromQuery] string? machine, [FromQuery] int page = 1,
        [FromQuery] int pageSize = 5, CancellationToken cancellationToken = default)
    {
        if (page < 1 || pageSize is < 1 or > 100)
        {
            var errors = new Dictionary<string, string[]> { ["page"] = ["Page must be positive and pageSize must be between 1 and 100."] };
            return BadRequest(new ValidationProblemDetails(errors) { Status = 400, Title = "Invalid pagination." });
        }
        return Ok(await reader.SearchAsync(q, state, machine, page, pageSize, cancellationToken));
    }
}
