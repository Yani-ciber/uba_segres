using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Segres.Application.Calendar;

namespace Segres.Api.Controllers;

[ApiController]
[Authorize(Policy = "calendario.view")]
[Route("api/calendario")]
public sealed class CalendarController(ICalendarReader reader) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<CalendarEvent>>> Month(
        [FromQuery] int year, [FromQuery] int? month, [FromQuery] int? machineId, [FromQuery] string? type,
        CancellationToken cancellationToken)
    {
        if (year is < 2000 or > 2100 || month is < 1 or > 12 || machineId is < 1)
            return BadRequest(new ProblemDetails { Status = 400, Title = "El año, mes o máquina no son válidos." });
        var events = month.HasValue
            ? await reader.GetMonthAsync(year, month.Value, machineId, type, cancellationToken)
            : await reader.GetYearAsync(year, machineId, type, cancellationToken);
        return Ok(events);
    }
}
