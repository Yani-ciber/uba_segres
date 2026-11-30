using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Segres.Application.Inventory;

namespace Segres.Api.Controllers;

[ApiController]
[Authorize(Policy = "inventario.view")]
[Route("api/inventario")]
public sealed class InventoryController(IInventoryReader reader) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType<InventoryPage>(StatusCodes.Status200OK)]
    public async Task<ActionResult<InventoryPage>> Search(
        [FromQuery] string? q, [FromQuery] int page = 1, [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        if (page < 1 || pageSize is < 1 or > 100)
            return BadRequest(new ValidationProblemDetails(new Dictionary<string, string[]>
            {
                ["page"] = ["La página debe ser positiva y el tamaño debe estar entre 1 y 100."]
            }));

        return Ok(await reader.SearchAsync(q, page, pageSize, cancellationToken));
    }
}
