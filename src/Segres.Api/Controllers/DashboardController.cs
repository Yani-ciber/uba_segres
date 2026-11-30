using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Segres.Application.Dashboard;

namespace Segres.Api.Controllers;

[ApiController]
[Authorize(Policy = "dashboard.view")]
[Route("api/dashboard")]
public sealed class DashboardController(IDashboardReader reader) : ControllerBase
{
    [HttpGet("summary")]
    public async Task<ActionResult<DashboardSummary>> Summary(CancellationToken cancellationToken) =>
        Ok(await reader.GetSummaryAsync(cancellationToken));
}
