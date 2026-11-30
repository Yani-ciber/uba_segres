using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Segres.Application.Billing;
using Segres.Application.Machines;

namespace Segres.Api.Controllers;

[ApiController]
[Authorize(Policy = "costos.view")]
[Route("api/costos")]
public sealed class BillingController(IBillingReader reader) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PageResult<CostListItem>>> Search(
        [FromQuery] string? q, [FromQuery] int page = 1, [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        if (page < 1 || pageSize is < 1 or > 100)
            return BadRequest(new ValidationProblemDetails(new Dictionary<string, string[]>
            {
                ["page"] = ["La página debe ser positiva y el tamaño debe estar entre 1 y 100."]
            }) { Status = 400, Title = "Parámetros de paginación inválidos." });
        return Ok(await reader.SearchAsync(q, page, pageSize, cancellationToken));
    }

    [HttpGet("{id:long}")]
    public async Task<ActionResult<CostDetail>> Detail(long id, CancellationToken cancellationToken)
    {
        var detail = await reader.GetDetailAsync(id, cancellationToken);
        return detail is null ? NotFound() : Ok(detail);
    }
}
