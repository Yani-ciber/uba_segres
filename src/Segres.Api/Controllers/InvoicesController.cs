using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Segres.Application.Billing;

namespace Segres.Api.Controllers;

[ApiController]
[Authorize(Policy = "facturacion.view")]
[Route("api/facturas")]
public sealed class InvoicesController(IInvoiceReader reader) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType<InvoicePage>(StatusCodes.Status200OK)]
    public async Task<ActionResult<InvoicePage>> Search(
        [FromQuery] DateTime? from, [FromQuery] DateTime? to, [FromQuery] string? q,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        if (page < 1 || pageSize is < 1 or > 100 || from > to)
            return BadRequest(new ValidationProblemDetails(new Dictionary<string, string[]>
            {
                ["page"] = ["La página debe ser positiva y el tamaño máximo es 100."],
                ["dateRange"] = ["La fecha inicial no puede ser posterior a la final."]
            }));
        return Ok(await reader.SearchAsync(from, to, q, page, pageSize, cancellationToken));
    }
}
