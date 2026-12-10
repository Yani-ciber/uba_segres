using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Segres.Application.Billing;
using Segres.Infrastructure.SqlServer;

namespace Segres.Api.Controllers;

[ApiController]
[Authorize(Policy = "facturacion.view")]
[Route("api/facturas")]
public sealed class InvoicesController(IInvoiceReader reader, SegresDbContext db) : ControllerBase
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

    [HttpGet("repuestos")]
    public async Task<IActionResult> SearchBilledParts(
        [FromQuery] int year, [FromQuery] int month, [FromQuery] string? q,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 5,
        CancellationToken cancellationToken = default)
    {
        if (year is < 2000 or > 2100 || month is < 1 or > 12 || page < 1 || pageSize is < 1 or > 100)
            return BadRequest(new { message = "Indica un año, mes y página válidos." });

        var from = new DateTime(year, month, 1);
        var to = from.AddMonths(1);
        var term = string.IsNullOrWhiteSpace(q) ? null : q.Trim();
        var rows = await db.Database.SqlQueryRaw<BilledPartRow>("""
            SELECT
                COALESCE(o.FechaSolicitud, o.FechaInicio, o.FechaFin) AS [Date],
                NULLIF(LTRIM(RTRIM(o.ReporteOrigen)), N'') AS [Report],
                m.Nombre AS [Machine],
                LTRIM(RTRIM(r.Codigo)) AS [Code],
                COALESCE(NULLIF(LTRIM(RTRIM(r.Nombre)), N''), NULLIF(LTRIM(RTRIM(c.Nombre)), N''), N'Sin descripción') AS [Description],
                CONVERT(int, COALESCE(pm.Cantidad, 1)) AS [Quantity],
                price.PrecioUnitario AS [UnitPrice],
                CONVERT(decimal(18,2), COALESCE(pm.Cantidad, 1) * price.PrecioUnitario) AS [LineTotal]
            FROM maintenance.PiezaMantenimiento AS pm
            JOIN maintenance.OrdenMantenimiento AS o ON o.OrdenMantenimientoId = pm.OrdenMantenimientoId
            JOIN core.Maquina AS m ON m.MaquinaId = o.MaquinaId
            JOIN maintenance.PiezaCatalogo AS c ON c.PiezaId = pm.PiezaId
            JOIN inventory.Repuesto AS r ON UPPER(LTRIM(RTRIM(r.Codigo))) = UPPER(LTRIM(RTRIM(c.Codigo)))
            CROSS APPLY (
                SELECT TOP (1) rf.PrecioUnitario
                FROM billing.RepuestoFacturable AS rf
                WHERE rf.RepuestoId = r.RepuestoId
                  AND rf.Activo = 1
                  AND rf.VigenteDesde <= CONVERT(date, COALESCE(o.FechaSolicitud, o.FechaInicio, o.FechaFin))
                  AND (rf.VigenteHasta IS NULL OR rf.VigenteHasta >= CONVERT(date, COALESCE(o.FechaSolicitud, o.FechaInicio, o.FechaFin)))
                ORDER BY rf.VigenteDesde DESC
            ) AS price
            WHERE COALESCE(o.FechaSolicitud, o.FechaInicio, o.FechaFin) >= {0}
              AND COALESCE(o.FechaSolicitud, o.FechaInicio, o.FechaFin) < {1}
              AND ({2} IS NULL OR o.ReporteOrigen LIKE N'%' + {2} + N'%'
                   OR m.Nombre LIKE N'%' + {2} + N'%' OR r.Codigo LIKE N'%' + {2} + N'%'
                   OR r.Nombre LIKE N'%' + {2} + N'%')
            ORDER BY COALESCE(o.FechaSolicitud, o.FechaInicio, o.FechaFin) DESC,
                     o.ReporteOrigen, m.Nombre, r.Codigo
            """, from, to, term).ToListAsync(cancellationToken);

        var subtotal = rows.Sum(row => row.LineTotal);
        var total = rows.Count;
        return Ok(new
        {
            Items = rows.Skip((page - 1) * pageSize).Take(pageSize),
            Page = page,
            PageSize = pageSize,
            Total = total,
            Summary = new
            {
                Lines = total,
                Quantity = rows.Sum(row => row.Quantity),
                Subtotal = subtotal,
                Tax = decimal.Round(subtotal * 0.18m, 2),
                Total = decimal.Round(subtotal * 1.18m, 2),
                Currency = "USD"
            }
        });
    }
}

public sealed class BilledPartRow
{
    public DateTime? Date { get; init; }
    public string? Report { get; init; }
    public string Machine { get; init; } = "";
    public string Code { get; init; } = "";
    public string Description { get; init; } = "";
    public int Quantity { get; init; }
    public decimal UnitPrice { get; init; }
    public decimal LineTotal { get; init; }
}
