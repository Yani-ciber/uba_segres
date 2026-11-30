using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Segres.Application.Dashboard;

namespace Segres.Api.Controllers;

[ApiController]
[Authorize(Policy = "graficas.view")]
[Route("api/analitica")]
public sealed class AnalyticsController(IAnalyticsReader reader) : ControllerBase
{
    [HttpGet("mantenimiento")]
    [ProducesResponseType<MaintenanceAnalytics>(StatusCodes.Status200OK)]
    public async Task<ActionResult<MaintenanceAnalytics>> Maintenance([FromQuery] int? year, CancellationToken cancellationToken)
    {
        if (year is < 2000 or > 2100)
            return BadRequest(new ProblemDetails { Status = 400, Title = "Selecciona un año válido." });
        return Ok(await reader.GetMaintenanceAsync(year, cancellationToken));
    }
}
