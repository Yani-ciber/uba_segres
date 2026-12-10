using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Segres.Application.Dashboard;
using Segres.Application.Operations;
using Segres.Infrastructure.SqlServer;
using Microsoft.EntityFrameworkCore;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Segres.Api.Controllers;

[ApiController]
[Authorize(Policy = "graficas.view")]
[Route("api/analitica")]
public sealed class AnalyticsController(IAnalyticsReader reader, SegresDbContext db, IPieceProjectionReader pieceProjections) : ControllerBase
{
    private static readonly Regex FailureModuleHeaderRegex = new(
        @"(?<![\p{L}\p{N}])(?<heading>MX(?:D|I)?\s*[-\u2013\u2014]\s*[^:\r\n]{1,100}?)\s*:",
        RegexOptions.Compiled | RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    [HttpGet("okr-vida-repuestos")]
    public async Task<IActionResult> SparePartLifeOkr([FromQuery] int page = 1, [FromQuery] int pageSize = 5000, CancellationToken cancellationToken = default)
    {
        // Return the complete list once; the UI paginates locally so summary cards do not reload.
        var projections = await pieceProjections.SearchAsync(null, null, null, Math.Max(1, page), Math.Clamp(pageSize, 5, 5000), cancellationToken);
        return Ok(new { projections.Summary.Total, projections.Summary.Predictable, projections.Summary.Urgent, projections.Summary.Preventive,
            projections.Summary.Operational, projections.Summary.InsufficientData, projections.Summary.ChangeEvents,
            projections.Summary.ValidCycles, projections.Summary.StateCounts, projections.Summary.UpcomingChanges,
            projections.Summary.ProjectionIssues, projections.Summary.PriorityExamples,
            projections.Page, projections.PageSize, Items = projections.Items.Select(item => new
            {
                item.Machine, item.Code, item.LastChange, item.LastChangeReport, item.UsePercent, item.ProductionUsed,
                item.CounterStartAtLastChange, item.CounterAtLastChange, item.CounterUsedBetweenChanges,

                item.UsefulLifeProduction, item.ValidCycleCount, item.ChangeCount,
                ReviewDate = item.ProductionForecast.HasValue && item.DurationForecast.HasValue
                    ? (item.ProductionForecast.Value <= item.DurationForecast.Value ? item.ProductionForecast : item.DurationForecast)
                    : item.ProductionForecast ?? item.DurationForecast,
                ExpectedChangeDate = item.ExpectedChangeForecast,
                item.MedianLifeDays, item.AverageCycleDays, item.CycleVariabilityPercent, item.Confidence,
                State = item.ProductionState
            }) });
    }

    [HttpGet("okr-vida-repuestos/historial")]
    public async Task<IActionResult> SparePartLifeHistory([FromQuery] string machine, [FromQuery] string code, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(machine) || string.IsNullOrWhiteSpace(code))
            return BadRequest(new { message = "Se requiere máquina y código de repuesto." });
        return Ok(await pieceProjections.GetHistoryAsync(machine, code, cancellationToken));
    }

    [HttpGet("okr-modulos-repetidos")]
    public async Task<IActionResult> RepeatedModuleOkr(CancellationToken cancellationToken)
    {
        const int year = 2026;
        var start = new DateTime(year, 1, 1);
        var end = start.AddYears(1);
        var moduleCatalog = await db.Database.SqlQueryRaw<MachineModuleLookup>("""
            SELECT module.ModuloId, module.MaquinaId, module.Nombre AS CanonicalName,
                   COALESCE(alias.Alias, module.Nombre) AS Alias,
                   CONVERT(bit, CASE WHEN alias.ModuloAliasId IS NULL THEN 0 ELSE 1 END) AS IsAlias
            FROM maintenance.Modulo module
            LEFT JOIN maintenance.ModuloAlias alias
              ON alias.ModuloId = module.ModuloId
             AND alias.MaquinaId = module.MaquinaId
             AND alias.Activo = 1
            WHERE module.Activo = 1
            """).ToListAsync(cancellationToken);

        var sourceRows = await db.Database.SqlQueryRaw<RepeatedModuleSource>("""
            SELECT o.OrdenMantenimientoId AS OrderId, o.MaquinaId AS MachineId, m.Nombre AS Machine,
                   COALESCE(o.FechaSolicitud, o.FechaInicio, o.FechaFin) AS IncidentDate,
                   COALESCE(o.FallaEncontrada, N'') AS FailureFound
            FROM maintenance.OrdenMantenimiento o
            JOIN maintenance.TipoMantenimiento t ON t.TipoMantenimientoId = o.TipoMantenimientoId
            JOIN core.Maquina m ON m.MaquinaId = o.MaquinaId
            WHERE UPPER(LTRIM(RTRIM(t.Nombre))) IN (N'CORRECTIVO', N'OTROS')
              AND REPLACE(REPLACE(REPLACE(UPPER(LTRIM(RTRIM(m.Nombre))), N' ', N''), N'-', N''), N'_', N'') <> N'STANDBY'
              AND COALESCE(o.FechaSolicitud, o.FechaInicio, o.FechaFin) >= {0}
              AND COALESCE(o.FechaSolicitud, o.FechaInicio, o.FechaFin) < {1}
            """, start, end).ToListAsync(cancellationToken);

        var incidents = new List<ModuleIncident>();
        foreach (var order in sourceRows)
        {
            var knownModules = moduleCatalog.Where(module => module.MaquinaId == order.MachineId).ToArray();
            // A single cell can contain several module headers and descriptions on the same line.
            var matches = FailureModuleHeaderRegex.Matches(order.FailureFound);
            for (var index = 0; index < matches.Count; index++)
            {
                var match = matches[index];
                var heading = match.Groups["heading"].Value.Trim().TrimStart('•', '-', '–', '—', '*').Trim();
                var canonicalName = ResolveModuleLabel(heading, knownModules);
                if (canonicalName is null) continue;
                var module = knownModules.FirstOrDefault(item => item.CanonicalName == canonicalName);
                if (module is null) continue;

                var reasonStart = match.Index + match.Length;
                var reasonEnd = index + 1 < matches.Count ? matches[index + 1].Index : order.FailureFound.Length;
                var reason = CleanModuleReason(order.FailureFound[reasonStart..reasonEnd]);
                incidents.Add(new ModuleIncident(order.OrderId, order.MachineId, order.Machine, order.IncidentDate,
                    canonicalName, NormalizeModule(canonicalName), reason));
            }
        }

        var uniqueIncidents = incidents
            .GroupBy(row => new { row.OrderId, row.MachineId, row.ModuleKey })
            .Select(group => group.First())
            .ToList();
        var machineModules = uniqueIncidents
            .GroupBy(row => new { row.MachineId, row.Machine, row.ModuleKey })
            .Select(group =>
            {
                var moduleName = group.Select(row => row.Module).Distinct(StringComparer.OrdinalIgnoreCase)
                    .OrderBy(name => name.Length).ThenBy(name => name).First();
                var orderCount = group.Select(row => row.OrderId).Distinct().Count();
                return new
                {
                    machineId = group.Key.MachineId,
                    machine = group.Key.Machine,
                    module = moduleName,
                    ordersWithFailure = orderCount,
                    repetitions = Math.Max(0, orderCount - 1),
                    firstDate = group.Min(row => row.Date),
                    lastDate = group.Max(row => row.Date)
                };
            })
            .OrderBy(row => row.machine)
            .ThenByDescending(row => row.ordersWithFailure)
            .ThenBy(row => row.module)
            .ToList();

        return Ok(new
        {
            year,
            eligibleOrders = sourceRows.Count,
            recognizedOrders = uniqueIncidents.Select(row => row.OrderId).Distinct().Count(),
            machineModules
        });
    }

    [HttpGet("okr-modulos-comparacion")]
    public async Task<IActionResult> RepeatedModuleComparisonOkr(
        [FromQuery] int baselineYear = 2025, [FromQuery] int comparisonYear = 2026,
        [FromQuery] int throughMonth = 12, [FromQuery] string maintenanceType = "both",
        CancellationToken cancellationToken = default)
    {
        if (baselineYear is < 2000 or > 2100 || comparisonYear is < 2000 or > 2100 || baselineYear >= comparisonYear)
            return BadRequest(new ProblemDetails { Status = 400, Title = "Selecciona años válidos; el año base debe ser anterior al comparado." });
        if (throughMonth is < 1 or > 12)
            return BadRequest(new ProblemDetails { Status = 400, Title = "Selecciona un mes de corte entre enero y diciembre." });

        maintenanceType = maintenanceType.Trim().ToLowerInvariant();
        if (maintenanceType is not ("corrective" or "other" or "both"))
            return BadRequest(new ProblemDetails { Status = 400, Title = "Selecciona Correctivos, Otros o ambos." });

        var baselineStart = new DateTime(baselineYear, 1, 1);
        var comparisonStart = new DateTime(comparisonYear, 1, 1);
        var comparisonEnd = comparisonStart.AddMonths(throughMonth);
        var rows = await db.Database.SqlQueryRaw<ModuleComparisonSource>("""
            SELECT orderRow.OrdenMantenimientoId AS OrderId,
                   orderRow.MaquinaId AS MachineId,
                   machine.Nombre AS Machine,
                   module.ModuloId AS ModuleId,
                   module.Nombre AS Module,
                   COALESCE(orderRow.FechaSolicitud, orderRow.FechaInicio, orderRow.FechaFin) AS IncidentDate,
                   type.Nombre AS MaintenanceType
            FROM maintenance.DetalleModulo detail
            JOIN maintenance.OrdenMantenimiento orderRow
              ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
            JOIN maintenance.TipoMantenimiento type
              ON type.TipoMantenimientoId = orderRow.TipoMantenimientoId
            JOIN core.Maquina machine ON machine.MaquinaId = orderRow.MaquinaId
            JOIN maintenance.Modulo module
              ON module.ModuloId = detail.ModuloId
             AND module.MaquinaId = orderRow.MaquinaId
            WHERE UPPER(LTRIM(RTRIM(type.Nombre))) IN (N'CORRECTIVO', N'OTROS')
              AND (@p2 = N'both' OR (@p2 = N'corrective' AND UPPER(LTRIM(RTRIM(type.Nombre))) = N'CORRECTIVO')
                               OR (@p2 = N'other' AND UPPER(LTRIM(RTRIM(type.Nombre))) = N'OTROS'))
              AND REPLACE(REPLACE(REPLACE(UPPER(LTRIM(RTRIM(machine.Nombre))), N' ', N''), N'-', N''), N'_', N'') <> N'STANDBY'
              AND COALESCE(orderRow.FechaSolicitud, orderRow.FechaInicio, orderRow.FechaFin) >= @p0
              AND COALESCE(orderRow.FechaSolicitud, orderRow.FechaInicio, orderRow.FechaFin) < @p1
            """, baselineStart, comparisonEnd, maintenanceType).ToListAsync(cancellationToken);

        // Count each linked detail row: one maintenance order may register several modules.
        var combinations = rows
            .GroupBy(row => new { row.MachineId, row.Machine, row.ModuleId, row.Module })
            .Select(group =>
            {
                var baseline = group.Where(row => row.IncidentDate.Year == baselineYear && row.IncidentDate.Month <= throughMonth).ToList();
                var comparison = group.Where(row => row.IncidentDate.Year == comparisonYear && row.IncidentDate.Month <= throughMonth).ToList();
                var baselineCount = baseline.Count;
                var comparisonCount = comparison.Count;
                return new
                {
                    machineId = group.Key.MachineId,
                    machine = group.Key.Machine,
                    moduleId = group.Key.ModuleId,
                    module = group.Key.Module,
                    baselineCount,
                    comparisonCount,
                    change = comparisonCount - baselineCount,
                };
            })
            .Where(row => row.baselineCount > 0 || row.comparisonCount > 0)
            .OrderByDescending(row => row.comparisonCount)
            .ThenByDescending(row => row.baselineCount)
            .ThenBy(row => row.machine)
            .ThenBy(row => row.module)
            .ToList();

        var baselineOccurrences = combinations.Sum(row => row.baselineCount);
        var comparisonOccurrences = combinations.Sum(row => row.comparisonCount);

        return Ok(new
        {
            baselineYear, comparisonYear, throughMonth, maintenanceType,
            baseline = new { moduleOccurrences = baselineOccurrences },
            comparison = new { moduleOccurrences = comparisonOccurrences },
            changeCount = comparisonOccurrences - baselineOccurrences,
            topModule = combinations.Where(row => row.comparisonCount > 0).OrderByDescending(row => row.comparisonCount).ThenBy(row => row.machine).FirstOrDefault(),
            machineModules = combinations
        });
    }

    [HttpGet("okr-revision-modulos")]
    public async Task<IActionResult> ModuleInspectionProjection(CancellationToken cancellationToken)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var historyStart = new DateTime(2025, 1, 1);
        var historyEnd = today.AddDays(1).ToDateTime(TimeOnly.MinValue);
        var catalog = await db.Database.SqlQueryRaw<ModuleInspectionCatalogRow>("""
            SELECT machine.MaquinaId AS MachineId, machine.Nombre AS Machine,
                   COALESCE(site.Nombre, N'Sin sede') AS Site,
                   module.ModuloId AS ModuleId, module.Nombre AS Module
            FROM maintenance.Modulo module
            JOIN core.Maquina machine ON machine.MaquinaId = module.MaquinaId
            LEFT JOIN core.Sede site ON site.SedeId = machine.SedeId
            WHERE module.Activo = 1 AND machine.Activa = 1
              AND REPLACE(REPLACE(REPLACE(UPPER(LTRIM(RTRIM(machine.Nombre))), N' ', N''), N'-', N''), N'_', N'') <> N'STANDBY'
            """).ToListAsync(cancellationToken);

        var incidents = await db.Database.SqlQueryRaw<ModuleInspectionIncident>("""
            SELECT detail.ModuloId AS ModuleId,
                   orderRow.OrdenMantenimientoId AS OrderId,
                   CAST(COALESCE(orderRow.FechaInicio, orderRow.FechaSolicitud, orderRow.FechaFin) AS date) AS IncidentDate
            FROM maintenance.DetalleModulo detail
            JOIN maintenance.OrdenMantenimiento orderRow
              ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
            JOIN maintenance.TipoMantenimiento type
              ON type.TipoMantenimientoId = orderRow.TipoMantenimientoId
            JOIN core.Maquina machine ON machine.MaquinaId = orderRow.MaquinaId
            JOIN maintenance.Modulo module
              ON module.ModuloId = detail.ModuloId
             AND module.MaquinaId = orderRow.MaquinaId
            WHERE module.Activo = 1 AND machine.Activa = 1
              AND UPPER(LTRIM(RTRIM(type.Nombre))) IN (N'CORRECTIVO', N'OTROS')
              AND REPLACE(REPLACE(REPLACE(UPPER(LTRIM(RTRIM(machine.Nombre))), N' ', N''), N'-', N''), N'_', N'') <> N'STANDBY'
              AND COALESCE(orderRow.FechaInicio, orderRow.FechaSolicitud, orderRow.FechaFin) >= {0}
              AND COALESCE(orderRow.FechaInicio, orderRow.FechaSolicitud, orderRow.FechaFin) < {1}
            """, historyStart, historyEnd).ToListAsync(cancellationToken);

        // A completed inspection becomes the latest planning baseline, without changing
        // the maintenance incident history. A later incident still takes precedence.
        var completedReviews = await db.RevisionesModulosPlan.AsNoTracking()
            .Where(row => row.Estado == "Revisada" && row.FechaRevisada.HasValue)
            .Select(row => new { row.ModuloId, Fecha = row.FechaRevisada!.Value })
            .ToListAsync(cancellationToken);
        var latestReviewByModule = completedReviews
            .GroupBy(row => row.ModuloId)
            .ToDictionary(group => group.Key, group => group.Max(row => row.Fecha));

        var incidentsByModule = incidents.GroupBy(row => row.ModuleId).ToDictionary(group => group.Key, group => group.ToList());
        var modules = catalog.Select(module =>
        {
            var history = incidentsByModule.GetValueOrDefault(module.ModuleId) ?? [];
            var incidentDates = history.Select(row => row.IncidentDate).Distinct().Order().ToArray();
            var reportCount = history.Select(row => row.OrderId).Distinct().Count();
            if (incidentDates.Length < 3)
                return new ModuleInspectionProjectionRow(module.MachineId, module.Machine, module.Site, module.ModuleId, module.Module,
                    reportCount, incidentDates.Length, incidentDates.Length > 0 ? incidentDates[^1] : null, null, null, null, 0, null, "insufficient", "insufficient");

            var intervals = incidentDates.Zip(incidentDates.Skip(1), (previous, current) => current.DayNumber - previous.DayNumber)
                .Where(days => days > 0).TakeLast(5).Order().ToArray();
            if (intervals.Length < 2)
                return new ModuleInspectionProjectionRow(module.MachineId, module.Machine, module.Site, module.ModuleId, module.Module,
                    reportCount, incidentDates.Length, incidentDates.Length > 0 ? incidentDates[^1] : null, null, null, null, intervals.Length, null, "insufficient", "insufficient");

            var middle = intervals.Length / 2;
            var medianDays = intervals.Length % 2 == 0
                ? (intervals[middle - 1] + intervals[middle]) / 2m
                : intervals[middle];
            var deviations = intervals.Select(days => Math.Abs(days - medianDays)).Order().ToArray();
            var deviationMiddle = deviations.Length / 2;
            var medianDeviation = deviations.Length % 2 == 0
                ? (deviations[deviationMiddle - 1] + deviations[deviationMiddle]) / 2m
                : deviations[deviationMiddle];
            var variabilityPercent = decimal.Round(medianDeviation / medianDays * 100m, 1, MidpointRounding.AwayFromZero);
            var confidence = intervals.Length >= 5 && variabilityPercent <= 20m ? "high"
                : intervals.Length >= 3 && variabilityPercent <= 35m ? "medium" : "low";
            var reviewOffset = Math.Max(1, (int)Math.Floor(medianDays * 0.8m));
            var recurrenceOffset = Math.Max(1, (int)Math.Round(medianDays, MidpointRounding.AwayFromZero));
            var lastIncidentDate = incidentDates[^1];
            var reviewBaseline = latestReviewByModule.TryGetValue(module.ModuleId, out var lastReviewedDate)
                && lastReviewedDate > lastIncidentDate
                    ? lastReviewedDate
                    : lastIncidentDate;
            var reviewDate = reviewBaseline.AddDays(reviewOffset);
            var nextIncidentDate = incidentDates[^1].AddDays(recurrenceOffset);
            var status = reviewDate <= today ? "review" : reviewDate <= today.AddDays(30) ? "soon" : "planned";
            return new ModuleInspectionProjectionRow(module.MachineId, module.Machine, module.Site, module.ModuleId, module.Module,
                reportCount, incidentDates.Length, incidentDates[^1], decimal.Round(medianDays, 1), reviewDate, nextIncidentDate,
                intervals.Length, variabilityPercent, confidence, status);
        })
        .OrderBy(row => row.State == "review" ? 0 : row.State == "soon" ? 1 : row.State == "planned" ? 2 : 3)
        .ThenBy(row => row.ReviewDate ?? DateOnly.MaxValue)
        .ThenByDescending(row => row.ReportCount)
        .ThenBy(row => row.Machine)
        .ThenBy(row => row.Module)
        .ToList();

        return Ok(new
        {
            asOf = today,
            historyStart = DateOnly.FromDateTime(historyStart),
            safetyFactor = 0.8m,
            modules
        });
    }

    [HttpGet("mantenimiento")]
    [ProducesResponseType<MaintenanceAnalytics>(StatusCodes.Status200OK)]
    public async Task<ActionResult<MaintenanceAnalytics>> Maintenance([FromQuery] int? year, CancellationToken cancellationToken)
    {
        if (year is < 2000 or > 2100)
            return BadRequest(new ProblemDetails { Status = 400, Title = "Selecciona un año válido." });
        return Ok(await reader.GetMaintenanceAsync(year, cancellationToken));
    }

    [HttpGet("okr-tiempo-correctivo")]
    [ProducesResponseType<CorrectiveMaintenanceOkr>(StatusCodes.Status200OK)]
    public async Task<ActionResult<CorrectiveMaintenanceOkr>> CorrectiveMaintenanceOkr(
        [FromQuery] int baselineYear = 2025, [FromQuery] int comparisonYear = 2026,
        [FromQuery] int throughMonth = 11, [FromQuery] string maintenanceType = "both",
        CancellationToken cancellationToken = default)
    {
        if (baselineYear is < 2000 or > 2100 || comparisonYear is < 2000 or > 2100 || baselineYear >= comparisonYear)
            return BadRequest(new ProblemDetails { Status = 400, Title = "Selecciona años válidos; el año base debe ser anterior al año comparado." });
        if (throughMonth is < 1 or > 12)
            return BadRequest(new ProblemDetails { Status = 400, Title = "Selecciona un mes de corte entre enero y diciembre." });
        maintenanceType = maintenanceType.Trim().ToLowerInvariant();
        if (maintenanceType is not ("corrective" or "other" or "both"))
            return BadRequest(new ProblemDetails { Status = 400, Title = "Selecciona correctivos, otros o ambos tipos de mantenimiento." });

        return Ok(await reader.GetCorrectiveMaintenanceOkrAsync(baselineYear, comparisonYear, throughMonth, maintenanceType, cancellationToken));
    }

    [HttpGet("okr-incidencias-repetidas")]
    public async Task<IActionResult> RepeatedIncidentOkr([FromQuery] int baselineYear = 2025,
        [FromQuery] int comparisonYear = 2026, [FromQuery] int throughMonth = 10,
        CancellationToken cancellationToken = default)
    {
        if (baselineYear is < 2000 or > 2100 || comparisonYear is < 2000 or > 2100 || baselineYear >= comparisonYear)
            return BadRequest(new ProblemDetails { Status = 400, Title = "Selecciona años válidos; el año base debe ser anterior al comparado." });
        if (throughMonth is < 1 or > 12)
            return BadRequest(new ProblemDetails { Status = 400, Title = "Selecciona un mes de corte entre enero y diciembre." });

        var baselineStart = new DateTime(baselineYear, 1, 1);
        var comparisonStart = new DateTime(comparisonYear, 1, 1);
        var baselineEnd = baselineStart.AddMonths(throughMonth);
        var comparisonEnd = comparisonStart.AddMonths(throughMonth);
        var rows = await (
            from order in db.OrdenesMantenimiento.AsNoTracking()
            join type in db.TiposMantenimiento.AsNoTracking()
                on order.TipoMantenimientoId equals (int?)type.TipoMantenimientoId
            join machine in db.Maquinas.AsNoTracking() on order.MaquinaId equals machine.MaquinaId
            let incidentDate = order.FechaSolicitud ?? order.FechaInicio ?? order.FechaFin
            where (type.Nombre == "CORRECTIVO" || type.Nombre == "OTROS") && machine.Nombre != "STAND BY" &&
                  incidentDate != null && incidentDate >= baselineStart && incidentDate < comparisonEnd &&
                  order.Falla != null && order.Falla.Trim() != ""
            select new { order.OrdenMantenimientoId, order.MaquinaId, machine.Nombre, Date = incidentDate!.Value, Failure = order.Falla! }
        ).ToListAsync(cancellationToken);

        var years = rows.Select(x => x.Date.Year).Distinct()
            .Union([baselineYear, comparisonYear]).OrderByDescending(x => x).ToList();
        var BuildPeriod = (int year) =>
        {
            var incidents = rows.Where(x => x.Date.Year == year && x.Date < (year == baselineYear ? baselineEnd : comparisonEnd))
                .Select(x => new { x.OrdenMantenimientoId, x.MaquinaId, Machine = x.Nombre, x.Date, FailureKey = NormalizeFailure(x.Failure) })
                .Where(x => x.FailureKey.Length > 0).ToList();
            var repeatedIds = incidents.GroupBy(x => new { x.MaquinaId, x.FailureKey })
                .SelectMany(group => group.OrderBy(x => x.Date).ThenBy(x => x.OrdenMantenimientoId).Skip(1).Select(x => x.OrdenMantenimientoId))
                .ToHashSet();
            var repeatedCount = repeatedIds.Count;
            var repeatRate = incidents.Count == 0 ? (decimal?)null
                : decimal.Round(repeatedCount * 100m / incidents.Count, 2, MidpointRounding.AwayFromZero);
            var monthly = Enumerable.Range(1, throughMonth).Select(month =>
            {
                var monthIncidents = incidents.Where(x => x.Date.Month == month).ToList();
                var monthRepeated = monthIncidents.Count(x => repeatedIds.Contains(x.OrdenMantenimientoId));
                return new
                {
                    month,
                    incidentCount = monthIncidents.Count,
                    repeatedCount = monthRepeated,
                    repeatRate = monthIncidents.Count == 0 ? (decimal?)null
                        : decimal.Round(monthRepeated * 100m / monthIncidents.Count, 2, MidpointRounding.AwayFromZero)
                };
            }).ToList();
            var machines = incidents.GroupBy(x => new { x.MaquinaId, x.Machine }).Select(group =>
            {
                var repeated = group.Count(x => repeatedIds.Contains(x.OrdenMantenimientoId));
                return new
                {
                    machineId = group.Key.MaquinaId,
                    machine = group.Key.Machine,
                    incidentCount = group.Count(),
                    repeatedCount = repeated,
                    repeatRate = group.Count() == 0 ? (decimal?)null
                        : decimal.Round(repeated * 100m / group.Count(), 2, MidpointRounding.AwayFromZero)
                };
            }).ToList();
            return new { year, incidentCount = incidents.Count, repeatedCount, repeatRate, monthly, machines };
        };
        var baseline = BuildPeriod(baselineYear);
        var comparison = BuildPeriod(comparisonYear);
        var baselineRate = baseline.repeatRate;
        var comparisonRate = comparison.repeatRate;
        var reductionPoints = baselineRate.HasValue && comparisonRate.HasValue ? baselineRate.Value - comparisonRate.Value : (decimal?)null;
        var reductionPercent = baselineRate is > 0 && comparisonRate.HasValue
            ? decimal.Round((baselineRate.Value - comparisonRate.Value) * 100m / baselineRate.Value, 2, MidpointRounding.AwayFromZero)
            : (decimal?)null;

        var machineIds = baseline.machines.Select(x => x.machineId).Union(comparison.machines.Select(x => x.machineId)).Distinct();
        var baselineMachines = baseline.machines.ToDictionary(x => x.machineId);
        var comparisonMachines = comparison.machines.ToDictionary(x => x.machineId);
        var machineSummary = machineIds.Select(id =>
        {
            baselineMachines.TryGetValue(id, out var first);
            comparisonMachines.TryGetValue(id, out var second);
            var firstRate = first?.repeatRate;
            var secondRate = second?.repeatRate;
            return new
            {
                machineId = id,
                machine = first?.machine ?? second!.machine,
                baselineIncidentCount = first?.incidentCount ?? 0,
                baselineRepeatedCount = first?.repeatedCount ?? 0,
                baselineRate = firstRate,
                comparisonIncidentCount = second?.incidentCount ?? 0,
                comparisonRepeatedCount = second?.repeatedCount ?? 0,
                comparisonRate = secondRate,
                reductionPoints = firstRate.HasValue && secondRate.HasValue ? firstRate.Value - secondRate.Value : (decimal?)null
            };
        }).OrderByDescending(x => x.comparisonRate ?? -1).ThenBy(x => x.machine).ToList();

        var repeatedFailures = rows
            .Select(x => new { x.OrdenMantenimientoId, x.MaquinaId, Machine = x.Nombre, x.Date, x.Failure, FailureKey = NormalizeFailure(x.Failure) })
            .GroupBy(x => new { x.MaquinaId, x.Machine, x.FailureKey })
            .Select(group =>
            {
                var baselineOccurrences = group.Count(x => x.Date.Year == baselineYear && x.Date < baselineEnd);
                var comparisonOccurrences = group.Count(x => x.Date.Year == comparisonYear && x.Date < comparisonEnd);
                return new
                {
                    machineId = group.Key.MaquinaId,
                    machine = group.Key.Machine,
                    failure = DisplayFailure(group.OrderBy(x => x.Date).ThenBy(x => x.OrdenMantenimientoId).First().Failure),
                    baselineOccurrences,
                    baselineRepeatedCount = Math.Max(0, baselineOccurrences - 1),
                    comparisonOccurrences,
                    comparisonRepeatedCount = Math.Max(0, comparisonOccurrences - 1),
                    change = Math.Max(0, comparisonOccurrences - 1) - Math.Max(0, baselineOccurrences - 1)
                };
            })
            .Where(x => x.baselineRepeatedCount > 0 || x.comparisonRepeatedCount > 0)
            .OrderByDescending(x => x.comparisonRepeatedCount).ThenByDescending(x => x.baselineRepeatedCount)
            .ThenBy(x => x.machine).ThenBy(x => x.failure).ToList();

        return Ok(new { baselineYear, comparisonYear, throughMonth, years, baseline, comparison,
            reductionPoints, reductionPercent, machines = machineSummary, repeatedFailures });

    }

    private static string NormalizeFailure(string value) => Regex.Replace(value.Normalize(NormalizationForm.FormKC), @"\s+", " ").Trim().ToUpperInvariant();
    private static string DisplayFailure(string value) => Regex.Replace(value.Normalize(NormalizationForm.FormKC), @"\s+", " ").Trim();

    private static IEnumerable<ModuleIncident> ResolveModuleIncidents(RepeatedModuleSource source,
        IReadOnlyCollection<MachineModuleLookup> catalog)
    {
        var machineModules = catalog.Where(module => module.MaquinaId == source.MachineId).ToList();
        if (machineModules.Count == 0) yield break;

        var direct = ResolveModuleLabel(source.Module, machineModules);
        if (direct is null && source.ModuleId.HasValue)
            direct = machineModules.FirstOrDefault(module => module.ModuloId == source.ModuleId.Value)?.CanonicalName;
        if (!string.IsNullOrWhiteSpace(direct))
        {
            yield return ToIncident(source, direct, source.Failure ?? source.Module ?? "");
            yield break;
        }

        // Old imports may have no detail rows or may contain a misspelled module name.
        // Read module labels at the start of each failure/action line and keep only unambiguous matches.
        var lines = $"{source.FailureText}\n{source.ActionText}"
            .Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        foreach (var line in lines)
        {
            var inferred = ResolveModuleLabel(line, machineModules, allowDescriptionSuffix: true);
            if (!string.IsNullOrWhiteSpace(inferred)) yield return ToIncident(source, inferred, line);
        }
    }

    private static ModuleIncident ToIncident(RepeatedModuleSource source, string module, string failure)
    {
        var display = CanonicalModule(module);
        return new ModuleIncident(source.OrderId, source.MachineId, source.Machine, source.IncidentDate,
            display, NormalizeModule(display), DisplayFailure(failure));
    }

    private static string? ResolveModuleLabel(string? value, IReadOnlyCollection<MachineModuleLookup> catalog,
        bool allowDescriptionSuffix = false)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var source = value.Trim().TrimStart('•', '-', '–', '—', '*').Trim();
        var header = source;
        var delimiter = source.IndexOfAny([':', '.']);
        if (delimiter >= 0) header = source[..delimiter];
        else if (!allowDescriptionSuffix && source.Length > 160) header = source[..160];

        var key = NormalizeModuleLabelKey(header);
        if (key.Length == 0) return null;

        var aliases = catalog.Select(module => new
            {
                module.CanonicalName,
                module.Alias,
                module.ModuloId,
                module.IsAlias,
                Key = NormalizeModuleLabelKey(module.Alias)
            })
            .Where(module => module.Key.Length > 0)
            .ToList();

        var exact = aliases.Where(module => key == module.Key || key.StartsWith(module.Key, StringComparison.Ordinal))
            .OrderByDescending(module => module.Key.Length)
            .ThenByDescending(module => module.IsAlias)
            .ToList();
        if (exact.Count > 0)
        {
            var bestLength = exact[0].Key.Length;
            var best = exact.Where(module => module.Key.Length == bestLength)
                .GroupBy(module => module.ModuloId).Select(group => group.First()).ToList();
            return best.Count == 1 ? best[0].CanonicalName : null;
        }

        // Permit one typo only for longer module labels, and only if the closest result is unique.
        var fuzzy = aliases.Where(module => module.Key.Length >= 8)
            .SelectMany(module => new[] { module.Key.Length - 1, module.Key.Length, module.Key.Length + 1 }
                .Where(length => length > 0 && length <= key.Length)
                .Select(length => new { module.CanonicalName, module.ModuloId, module.IsAlias, module.Key,
                    Distance = EditDistanceAtMostOne(key[..length], module.Key) ? 1 : int.MaxValue }))
            .Where(candidate => candidate.Distance == 1)
            .OrderBy(candidate => Math.Abs(candidate.Key.Length - key.Length))
            .ThenByDescending(candidate => candidate.IsAlias)
            .ToList();
        if (fuzzy.Count == 0) return null;
        var rank = (Math.Abs(fuzzy[0].Key.Length - key.Length), fuzzy[0].IsAlias);
        var candidates = fuzzy.Where(candidate => (Math.Abs(candidate.Key.Length - key.Length), candidate.IsAlias) == rank)
            .GroupBy(candidate => candidate.ModuloId).Select(group => group.First()).ToList();
        return candidates.Count == 1 ? candidates[0].CanonicalName : null;
    }

    private static bool EditDistanceAtMostOne(string left, string right)
    {
        if (Math.Abs(left.Length - right.Length) > 1) return false;
        var i = 0; var j = 0; var edits = 0;
        while (i < left.Length && j < right.Length)
        {
            if (left[i] == right[j]) { i++; j++; continue; }
            if (++edits > 1) return false;
            if (left.Length > right.Length) i++;
            else if (right.Length > left.Length) j++;
            else { i++; j++; }
        }
        return edits + (i < left.Length || j < right.Length ? 1 : 0) <= 1;
    }

    private static string CanonicalModule(string value)
    {
        // Preserve the family prefix from the official PDF catalog (MX, MXD, MXI).
        return value.Trim();
    }
    private static string NormalizeModule(string value)
    {
        var decomposed = value.Normalize(NormalizationForm.FormD);
        var withoutMarks = string.Concat(decomposed.Where(character => CharUnicodeInfo.GetUnicodeCategory(character) != UnicodeCategory.NonSpacingMark));
        return Regex.Replace(withoutMarks.Normalize(NormalizationForm.FormKC), @"[^\p{L}\p{N}]", "").ToUpperInvariant();
    }

    private static string NormalizeModuleLabelKey(string value) => Regex.Replace(
        NormalizeModule(value), "^MX[DI]?", "", RegexOptions.CultureInvariant);

    private static string CleanModuleReason(string value)
    {
        var reason = DisplayFailure(value);
        string[] statusOrMetadata =
        [
            "Equipo se encontro", "Equipo se encontró", "Equipo detenido", "Equipo operativo",
            "Equipo requiere mantenimiento", "Equipo estuvo", "Produccion detenida", "Producción detenida",
            "TPHCardCount:", "TPH:"
        ];
        var end = statusOrMetadata.Select(marker => reason.IndexOf(marker, StringComparison.OrdinalIgnoreCase))
            .Where(index => index >= 0).DefaultIfEmpty(reason.Length).Min();
        reason = reason[..end].Trim(' ', '.', ';', ',', ':', '-');
        if (reason.Length > 220) reason = reason[..217].TrimEnd() + "...";
        return reason;
    }

    private static List<ModuleReasonSummary> SummarizeModuleReasons(IEnumerable<ModuleIncident> incidents)
    {
        var labeled = incidents
            .Where(item => !string.IsNullOrWhiteSpace(item.Reason))
            .SelectMany(item => ClassifyModuleReasons(item.Reason).Select(reason => new { Incident = item, Reason = reason }))
            .GroupBy(item => new { item.Incident.OrderId, item.Incident.MachineId, item.Incident.ModuleKey, item.Reason })
            .Select(group => group.First())
            .GroupBy(item => item.Reason)
            .Select(group => new ModuleReasonSummary(group.Key, group.Count(), group
                .Select(item => item.Incident.Reason).Where(reason => !string.IsNullOrWhiteSpace(reason))
                .Distinct(StringComparer.OrdinalIgnoreCase).Take(2).ToArray()))
            .OrderByDescending(item => item.Orders)
            .ThenBy(item => item.Reason)
            .Take(5)
            .ToList();
        return labeled;
    }

    private static IReadOnlyList<string> ClassifyModuleReasons(string value)
    {
        var key = NormalizeModule(value);
        var reasons = new List<string>();
        if (ContainsAny(key, "DESGAST", "GASTAD", "FATIGA", "ROTURA", "ROTO")) reasons.Add("Desgaste de componentes");
        if (ContainsAny(key, "AJUST", "CALIBR", "PRESION", "TENSION", "LUBRIC", "POSICION", "OFFSET")) reasons.Add("Ajuste o calibración");
        if (ContainsAny(key, "LIMPI", "IMPUREZ", "SUCIED", "RESIDUO", "CONTAMIN")) reasons.Add("Limpieza o impurezas");
        if (ContainsAny(key, "AVER", "DEFECT", "FALLA", "ERROR", "SENSOR", "MOTOR", "DANAD", "NOFUNCION")) reasons.Add("Falla de componente");
        if (ContainsAny(key, "CAMBIO", "CAMBIAR", "REEMPLAZ", "SUSTITU")) reasons.Add("Cambio o reemplazo");
        if (ContainsAny(key, "REVISION", "VERIFIC", "INSPECCION", "DIAGNOST")) reasons.Add("Revisión o diagnóstico");
        if (reasons.Count == 0)
            reasons.Add(ContainsAny(key, "NINGUNERROR", "NINGUNAFALLA", "SINFALLA") ? "Sin falla observada" : "Otro motivo o detalle insuficiente");
        return reasons;
    }

    private static bool ContainsAny(string value, params string[] terms) =>
        terms.Any(term => value.Contains(term, StringComparison.Ordinal));

    private static string BuildModuleComparisonSummary(
        string? top2025Module, int top2025Count, string? top2026Module, int top2026Count,
        IReadOnlyCollection<ModuleReasonSummary> reasons2025, IReadOnlyCollection<ModuleReasonSummary> reasons2026,
        int baselineYear, int comparisonYear)
    {
        if (top2025Module is null && top2026Module is null)
            return "No se encontraron encabezados de módulos oficiales en las fallas registradas de 2025 y 2026.";

        var summary = new List<string>();
        if (top2025Module is not null)
            summary.Add($"En {baselineYear}, el módulo con más reportes fue {top2025Module} ({top2025Count}).");
        if (top2026Module is not null)
            summary.Add($"En {comparisonYear}, el módulo con más reportes fue {top2026Module} ({top2026Count}).");
        if (top2025Module is not null && top2026Module is not null)
        {
            if (string.Equals(top2025Module, top2026Module, StringComparison.OrdinalIgnoreCase))
            {
                var difference = top2026Count - top2025Count;
                summary.Add(difference == 0
                    ? "El módulo líder mantuvo la misma cantidad de reportes en ambos años."
                    : $"Para ese módulo, {comparisonYear} tuvo {Math.Abs(difference)} reportes {(difference > 0 ? "más" : "menos")} que {baselineYear}.");
            }
            else
            {
                summary.Add($"El módulo con más reportes cambió de {top2025Module} a {top2026Module}.");
            }
        }

        var reasons25 = string.Join(", ", reasons2025.Take(3).Select(reason => $"{reason.Reason.ToLowerInvariant()} ({reason.Orders})"));
        var reasons26 = string.Join(", ", reasons2026.Take(3).Select(reason => $"{reason.Reason.ToLowerInvariant()} ({reason.Orders})"));
        if (reasons25.Length > 0) summary.Add($"Los motivos más descritos en {baselineYear} fueron: {reasons25}.");
        if (reasons26.Length > 0) summary.Add($"En {comparisonYear} fueron: {reasons26}.");
        summary.Add("Cada reporte cuenta una vez por módulo; una misma orden puede incluir varios módulos. Los motivos se agrupan por palabras clave del texto y sus categorías pueden coincidir en una orden.");
        return string.Join(" ", summary);
    }

    private sealed record ModuleReasonSummary(string Reason, int Orders, string[] Examples);

    private sealed record ModuleIncident(long OrderId, int MachineId, string Machine, DateTime Date,
        string Module, string ModuleKey, string Reason);

    [HttpGet("okr-plan-preventivo")]
    public async Task<IActionResult> PreventivePlanOkr([FromQuery] int? year, [FromQuery] int throughMonth = 12,
        CancellationToken cancellationToken = default)
    {
        var selectedYear = year ?? DateTime.UtcNow.Year;
        if (selectedYear is < 2000 or > 2100)
            return BadRequest(new ProblemDetails { Status = 400, Title = "Selecciona un año válido." });
        if (throughMonth is < 1 or > 12)
            return BadRequest(new ProblemDetails { Status = 400, Title = "Selecciona un mes de corte entre enero y diciembre." });

        var start = new DateOnly(selectedYear, 1, 1);
        var requestedEnd = start.AddMonths(throughMonth);
        // Evalúa el período completo seleccionado. Las visitas futuras del proveedor
        // deben permanecer como pendientes hasta que se registre su atención.
        var end = requestedEnd;
        var years = await db.PlanesPreventivosProveedor.AsNoTracking().Select(x => x.FechaProgramada.Year)
            .Distinct().OrderByDescending(x => x).ToListAsync(cancellationToken);
        years = years.Append(selectedYear).Distinct().OrderByDescending(x => x).ToList();
        var plans = await db.PlanesPreventivosProveedor.AsNoTracking()
            .Where(x => x.FechaProgramada >= start && x.FechaProgramada < end && x.Estado != "Cancelado")
            .Select(x => new { x.MaquinaId, x.FechaProgramada, x.Estado })
            .ToListAsync(cancellationToken);

        var startDateTime = start.ToDateTime(TimeOnly.MinValue);
        var endDateTime = end.ToDateTime(TimeOnly.MinValue);
        var preventiveOrders = await (
            from order in db.OrdenesMantenimiento.AsNoTracking()
            join type in db.TiposMantenimiento.AsNoTracking()
                on order.TipoMantenimientoId equals (int?)type.TipoMantenimientoId
            let maintenanceDate = order.FechaSolicitud ?? order.FechaInicio ?? order.FechaFin
            where type.Nombre == "PREVENTIVO" && order.Estado == "Completado" &&
                  maintenanceDate != null && maintenanceDate >= startDateTime && maintenanceDate < endDateTime
            select new { order.MaquinaId, Date = maintenanceDate!.Value }
        ).ToListAsync(cancellationToken);
        var completedDates = preventiveOrders
            .Select(x => (x.MaquinaId, DateOnly.FromDateTime(x.Date)))
            .ToHashSet();
        bool IsAttended(int machineId, DateOnly date, string planState) =>
            string.Equals(planState, "Atendido", StringComparison.OrdinalIgnoreCase) ||
            completedDates.Contains((machineId, date));
        var attended = plans.Count(x => IsAttended(x.MaquinaId, x.FechaProgramada, x.Estado));
        var overallPercent = plans.Count == 0 ? (decimal?)null
            : decimal.Round(attended * 100m / plans.Count, 2, MidpointRounding.AwayFromZero);
        var monthly = Enumerable.Range(1, throughMonth).Select(month =>
        {
            var rows = plans.Where(x => x.FechaProgramada.Month == month).ToList();
            var done = rows.Count(x => IsAttended(x.MaquinaId, x.FechaProgramada, x.Estado));
            return new
            {
                month,
                plannedCount = rows.Count,
                attendedCount = done,
                pendingCount = rows.Count - done,
                compliancePercent = rows.Count == 0 ? (decimal?)null
                    : decimal.Round(done * 100m / rows.Count, 2, MidpointRounding.AwayFromZero)
            };
        }).ToList();

        var machineRows = await db.Maquinas.AsNoTracking().Where(x => x.Activa).OrderBy(x => x.Nombre)
            .Select(x => new { id = x.MaquinaId, name = x.Nombre }).ToListAsync(cancellationToken);
        var machineSummary = machineRows.Select(machine =>
        {
            var rows = plans.Where(x => x.MaquinaId == machine.id).ToList();
            var done = rows.Count(x => IsAttended(x.MaquinaId, x.FechaProgramada, x.Estado));
            return new
            {
                machine = machine.name,
                plannedCount = rows.Count,
                attendedCount = done,
                pendingCount = rows.Count - done,
                pendingDates = rows.Where(x => !IsAttended(x.MaquinaId, x.FechaProgramada, x.Estado))
                    .Select(x => x.FechaProgramada).Distinct().OrderBy(x => x).ToList(),
                compliancePercent = rows.Count == 0 ? (decimal?)null
                    : decimal.Round(done * 100m / rows.Count, 2, MidpointRounding.AwayFromZero)
            };
        }).Where(x => x.plannedCount > 0).ToList();

        return Ok(new
        {
            year = selectedYear, throughMonth, targetPercent = 95,
            plannedCount = plans.Count, attendedCount = attended, pendingCount = plans.Count - attended,
            compliancePercent = overallPercent, years, monthly, machines = machineSummary
        });
    }
}

public sealed class RepeatedModuleSource
{
    public long OrderId { get; init; }
    public int MachineId { get; init; }
    public string Machine { get; init; } = "";
    public DateTime IncidentDate { get; init; }
    public string? Module { get; init; }
    public int? ModuleId { get; init; }
    public string? Failure { get; init; }
    public string FailureText { get; init; } = "";
    public string ActionText { get; init; } = "";
    public string FailureFound { get; init; } = "";
}

public sealed class MachineModuleLookup
{
    public int ModuloId { get; init; }
    public int MaquinaId { get; init; }
    public string CanonicalName { get; init; } = "";
    public string Alias { get; init; } = "";
    public bool IsAlias { get; init; }
}

public sealed class ModuleComparisonSource
{
    public long OrderId { get; init; }
    public int MachineId { get; init; }
    public string Machine { get; init; } = "";
    public int ModuleId { get; init; }
    public string Module { get; init; } = "";
    public DateTime IncidentDate { get; init; }
    public string MaintenanceType { get; init; } = "";
}

public sealed class ModuleInspectionCatalogRow
{
    public int MachineId { get; init; }
    public string Machine { get; init; } = "";
    public string Site { get; init; } = "";
    public int ModuleId { get; init; }
    public string Module { get; init; } = "";
}

public sealed class ModuleInspectionIncident
{
    public int ModuleId { get; init; }
    public long OrderId { get; init; }
    public DateOnly IncidentDate { get; init; }
}

public sealed record ModuleInspectionProjectionRow(
    int MachineId, string Machine, string Site, int ModuleId, string Module,
    int ReportCount, int IncidentDayCount, DateOnly? LastIncidentDate, decimal? MedianIntervalDays,
    DateOnly? ReviewDate, DateOnly? NextIncidentDate, int ValidIntervals, decimal? VariabilityPercent,
    string Confidence, string State);
