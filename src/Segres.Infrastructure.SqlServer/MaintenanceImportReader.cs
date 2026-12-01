using System.Data;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Segres.Application.Maintenance;
using Segres.Domain.Entities;

namespace Segres.Infrastructure.SqlServer;

public sealed class MaintenanceImportReader(SegresDbContext db) : IMaintenanceImportReader
{
    private static readonly Regex LegacyPartLinePattern = new(
        @"(?:^|\s)(?<quantity>\d{1,3})\s+(?<code>\d{6,8}-\d{3})\s+(?<name>.*?)(?=(?:\s+\d{1,3}\s+\d{6,8}-\d{3}\s+)|$)",
        RegexOptions.Compiled | RegexOptions.CultureInvariant);

    public async Task<MaintenanceImportPreview> PreviewAsync(IReadOnlyList<MaintenanceImportInputRow> rows, CancellationToken cancellationToken)
    {
        var (_, preview) = await ValidateAsync(rows, cancellationToken);
        return preview;
    }

    public async Task<MaintenanceImportResult> ImportAsync(IReadOnlyList<MaintenanceImportInputRow> rows, int userId, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        var (resolved, preview) = await ValidateAsync(rows, cancellationToken);
        var readyRows = resolved.Where(row => row.Preview.CanImport).ToList();
        if (readyRows.Count == 0)
        {
            await transaction.RollbackAsync(cancellationToken);
            return new MaintenanceImportResult(0, 0, preview);
        }

        var existingIds = readyRows.Where(item => item.ExistingOrderId.HasValue).Select(item => item.ExistingOrderId!.Value).ToArray();
        var existingOrders = existingIds.Length == 0
            ? new Dictionary<long, OrdenMantenimiento>()
            : await db.OrdenesMantenimiento.Where(order => existingIds.Contains(order.OrdenMantenimientoId))
                .ToDictionaryAsync(order => order.OrdenMantenimientoId, cancellationToken);
        var orders = new List<OrdenMantenimiento>(readyRows.Count);
        var addedRows = 0;
        var updatedRows = 0;
        foreach (var item in readyRows)
        {
            var isUpdate = item.ExistingOrderId.HasValue;
            if (isUpdate && !existingOrders.ContainsKey(item.ExistingOrderId!.Value))
                throw new InvalidOperationException($"El mantenimiento {item.Input.Report} cambió mientras se procesaba el archivo. Vuelve a validar el Excel.");
            var order = isUpdate ? existingOrders[item.ExistingOrderId!.Value] : new OrdenMantenimiento
            {
                Codigo = $"SEG-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid():N}"[..22],
                SeveridadId = null
            };
            ApplyInput(order, item);
            orders.Add(order);
            if (isUpdate) updatedRows++;
            else
            {
                addedRows++;
                db.OrdenesMantenimiento.Add(order);
            }
        }

        await db.SaveChangesAsync(cancellationToken);
        await EnsurePieceCatalogEntriesAsync(readyRows.SelectMany(item => ParseParts(item.Input.SpareParts)), cancellationToken);
        var pieceByCode = (await LoadPieceCatalogAsync(cancellationToken))
            .Where(piece => !string.IsNullOrWhiteSpace(piece.Codigo))
            .GroupBy(piece => NormalizeKey(piece.Codigo))
            .ToDictionary(group => group.Key, group => group.First());
        var moduleByMachineAndName = BuildModuleLookup(await LoadModuleCatalogAsync(cancellationToken));
        await EnsureModuleCatalogEntriesAsync(readyRows, moduleByMachineAndName, cancellationToken);
        moduleByMachineAndName = BuildModuleLookup(await LoadModuleCatalogAsync(cancellationToken));
        foreach (var (item, order) in readyRows.Zip(orders))
        {
            if (item.ExistingOrderId.HasValue)
            {
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    DELETE FROM maintenance.DetalleModulo
                    WHERE OrdenMantenimientoId = {order.OrdenMantenimientoId} AND ReporteOrigen = {order.ReporteOrigen}
                    """, cancellationToken);
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    DELETE FROM maintenance.PiezaMantenimiento
                    WHERE OrdenMantenimientoId = {order.OrdenMantenimientoId} AND ReporteOrigen = {order.ReporteOrigen}
                    """, cancellationToken);
            }
            await SaveModuleDetailsAsync(order, item.Input, moduleByMachineAndName, cancellationToken);
            await SaveRecognizedPartsAsync(order, item.Input, pieceByCode, cancellationToken);
        }
        db.EventosAuditoria.AddRange(readyRows.Zip(orders).Select(pair => new EventoAuditoria
        {
            UsuarioId = userId,
            Accion = pair.First.ExistingOrderId.HasValue ? "MantenimientoActualizadoExcel" : "MantenimientoImportadoExcel",
            Entidad = "OrdenMantenimiento",
            ClaveEntidad = pair.Second.OrdenMantenimientoId.ToString(CultureInfo.InvariantCulture),
            Detalle = $"{(pair.First.ExistingOrderId.HasValue ? "Registro actualizado" : "Registro importado")} desde Excel. Reporte: {pair.Second.ReporteOrigen}."
        }));
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new MaintenanceImportResult(addedRows, updatedRows, preview);
    }

    private async Task<(List<ResolvedRow> Resolved, MaintenanceImportPreview Preview)> ValidateAsync(
        IReadOnlyList<MaintenanceImportInputRow> rows, CancellationToken cancellationToken)
    {
        var machines = await db.Maquinas.AsNoTracking().Where(machine => machine.Activa).ToListAsync(cancellationToken);
        var machineGroupsBySerial = machines
            .Where(machine => !string.IsNullOrWhiteSpace(machine.Serie))
            .GroupBy(machine => NormalizeKey(machine.Serie!))
            .ToDictionary(group => group.Key, group => group.ToList());
        var types = await db.TiposMantenimiento.AsNoTracking().Where(type => type.Activo).ToListAsync(cancellationToken);
        var typeByName = types.GroupBy(type => NormalizeKey(type.Nombre)).ToDictionary(group => group.Key, group => group.First());
        var pieceCatalog = await LoadPieceCatalogAsync(cancellationToken);
        var pieceByCode = pieceCatalog
            .Where(piece => !string.IsNullOrWhiteSpace(piece.Codigo))
            .GroupBy(piece => NormalizeKey(piece.Codigo))
            .ToDictionary(group => group.Key, group => group.First());
        var moduleByMachineAndName = BuildModuleLookup(await LoadModuleCatalogAsync(cancellationToken));
        var registeredReports = (await db.OrdenesMantenimiento.AsNoTracking()
                .Where(order => order.ReporteOrigen != null)
                .Select(order => new ExistingReport(order.OrdenMantenimientoId, order.ReporteOrigen!, order.MaquinaId))
                .ToListAsync(cancellationToken))
            .GroupBy(order => NormalizeReport(order.Report))
            .ToDictionary(group => group.Key, group => group.ToList(), StringComparer.Ordinal);
        var seenReports = new HashSet<string>(StringComparer.Ordinal);
        var resolved = new List<ResolvedRow>(rows.Count);
        var previews = new List<MaintenanceImportPreviewRow>(rows.Count);

        foreach (var input in rows.OrderBy(row => row.RowNumber))
        {
            var errors = input.ParseErrors.ToList();
            var warnings = new List<string>();
            var report = TrimToNull(input.Report);
            var serial = TrimToNull(input.Serial);
            var typeName = TrimToNull(input.MaintenanceType);
            Maquina? machine = null;
            int? typeId = null;
            ExistingReport? existingReport = null;
            var operation = "Nuevo";

            if (serial is null) errors.Add("Falta la serie de la máquina.");
            else if (!machineGroupsBySerial.TryGetValue(NormalizeKey(serial), out var matchingMachines))
                errors.Add($"La serie '{serial}' no corresponde a una máquina activa.");
            else if (matchingMachines.Count != 1)
                errors.Add($"La serie '{serial}' corresponde a más de una máquina; no se puede importar con seguridad.");
            else machine = matchingMachines[0];

            if (report is null) errors.Add("Falta el número de reporte.");
            else
            {
                var reportKey = NormalizeReport(report);
                if (!seenReports.Add(reportKey)) errors.Add("El reporte está repetido en el mismo archivo.");
                else if (registeredReports.TryGetValue(reportKey, out var matchingReports))
                {
                    if (matchingReports.Count != 1) errors.Add("El reporte coincide con varios mantenimientos existentes; no se puede actualizar con seguridad.");
                    else
                    {
                        existingReport = matchingReports[0];
                        operation = machine is not null && existingReport.MaquinaId != machine.MaquinaId ? "Reasignar" : "Actualizar";
                        warnings.Add(operation == "Reasignar"
                            ? $"El reporte existe asociado a otra máquina; al confirmar se reasignará a {machine!.Nombre} y sus piezas se contarán para esa máquina."
                            : "Este reporte ya existe: al confirmar se actualizarán sus datos y se reemplazarán sus detalles importados.");
                    }
                }
            }

            if (typeName is null) errors.Add("Falta el tipo de mantenimiento.");
            else if (!typeByName.TryGetValue(NormalizeKey(typeName), out var type))
                warnings.Add($"El tipo de atención '{typeName}' no coincide con un tipo activo del catálogo; se conservará como texto de origen.");
            else typeId = type.TipoMantenimientoId;

            if (input.InitialCounter is < 0) errors.Add("El contador inicial no puede ser negativo.");
            if (input.FinalCounter is < 0) errors.Add("El contador final no puede ser negativo.");
            if (input.InitialCounter.HasValue && input.FinalCounter.HasValue && input.FinalCounter < input.InitialCounter)
                errors.Add("El contador final es menor que el contador inicial.");
            if (report?.Length > 60) errors.Add("El reporte supera los 60 caracteres permitidos.");
            if (serial?.Length > 100) errors.Add("La serie supera los 100 caracteres permitidos.");
            if (typeName?.Length > 50) errors.Add("El tipo de mantenimiento supera los 50 caracteres permitidos.");
            if (input.Model?.Trim().Length > 100) errors.Add("El modelo supera los 100 caracteres permitidos.");
            if (input.Criticality?.Trim().Length > 50) errors.Add("La criticidad supera los 50 caracteres permitidos.");
            if (input.ReportedFailure?.Trim().Length > 2000) errors.Add("La falla reportada supera los 2000 caracteres permitidos.");
            if (input.FailureFound?.Trim().Length > 2000) errors.Add("La falla encontrada supera los 2000 caracteres permitidos.");
            if (input.CorrectiveAction?.Trim().Length > 2000) errors.Add("La acción correctiva supera los 2000 caracteres permitidos.");
            if (HasLongModuleName(input.FailureFound) || HasLongModuleName(input.CorrectiveAction))
                errors.Add("Un nombre de módulo supera los 120 caracteres permitidos.");
            if (input.Date is null && (input.ArrivalTime is not null || input.RestartTime is not null || input.ExitTime is not null))
                errors.Add("Registra una fecha si la fila contiene horas de intervención.");

            if (machine is not null && !string.IsNullOrWhiteSpace(input.Model) && !string.IsNullOrWhiteSpace(machine.Modelo) &&
                !string.Equals(input.Model.Trim(), machine.Modelo.Trim(), StringComparison.OrdinalIgnoreCase))
                warnings.Add($"El modelo del Excel no coincide con el catálogo ({machine.Modelo}); se conservará como dato de origen.");

            var unknownPartCodes = ParseParts(input.SpareParts)
                .Where(part => !pieceByCode.ContainsKey(NormalizeKey(part.Code)))
                .Select(part => part.Code)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToArray();
            if (unknownPartCodes.Length > 0)
                warnings.Add($"Los códigos {string.Join(", ", unknownPartCodes)} no están en el catálogo. Se crearán como piezas inactivas para conservar sus eventos históricos; no se crearán existencias.");
            if (ParseParts(input.SpareParts).Count > 0 &&
                (input.Date is null || input.ExitTime is null || input.InitialCounter is null || input.FinalCounter is null || input.FinalCounter <= input.InitialCounter))
                warnings.Add("El repuesto quedará en el historial, pero esta fila no contará para la proyección hasta tener fecha, salida y contadores válidos.");
            if (HasUnparsedParts(input.SpareParts))
                warnings.Add("Hay líneas de repuestos que no siguen el formato cantidad, código y descripción; el texto se conservará, pero no se enlazará al historial de piezas.");

            var unrecognizedModules = ParseModuleLines(input.FailureFound).Concat(ParseModuleLines(input.CorrectiveAction))
                .Select(line => line.Module)
                .DistinctBy(NormalizeModuleKey)
                .Where(moduleName => machine is null || !moduleByMachineAndName.ContainsKey((machine.MaquinaId, NormalizeModuleKey(moduleName))))
                .ToArray();
            if (unrecognizedModules.Length > 0)
                warnings.Add($"Los módulos {string.Join(", ", unrecognizedModules)} se crearán en el catálogo de {machine?.Nombre} y se vincularán automáticamente a esta máquina.");

            var preview = new MaintenanceImportPreviewRow(input.RowNumber, report, serial, machine?.Nombre,
                typeName?.ToUpperInvariant(), input.Date, operation, errors.Count == 0, errors, warnings);
            previews.Add(preview);
            resolved.Add(new ResolvedRow(input, machine, typeId, existingReport?.OrderId, preview));
        }

        var previewResult = new MaintenanceImportPreview(previews, previews.Count,
            previews.Count(row => row.CanImport), previews.Count(row => row.CanImport && row.Operation == "Nuevo"),
            previews.Count(row => row.CanImport && row.Operation != "Nuevo"), previews.Count(row => !row.CanImport));
        return (resolved, previewResult);
    }

    private async Task SaveModuleDetailsAsync(OrdenMantenimiento order, MaintenanceImportInputRow input,
        IReadOnlyDictionary<(int MachineId, string Name), int> moduleByMachineAndName, CancellationToken cancellationToken)
    {
        var failureLines = ParseModuleLines(input.FailureFound);
        var actionLines = ParseModuleLines(input.CorrectiveAction);
        var failureByModule = failureLines.GroupBy(line => NormalizeKey(line.Module))
            .ToDictionary(group => group.Key, group => string.Join(Environment.NewLine, group.Select(line => line.Detail)));
        var actionsByModule = actionLines.GroupBy(line => NormalizeKey(line.Module))
            .ToDictionary(group => group.Key, group => string.Join(Environment.NewLine, group.Select(line => line.Detail)));
        var moduleNames = failureLines.Concat(actionLines)
            .GroupBy(line => NormalizeKey(line.Module))
            .Select(group => group.First().Module);
        var generalDetails = (input.FailureFound ?? string.Empty)
            .Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(line => !line.Contains(':'));
        var detail = string.Join(Environment.NewLine, generalDetails);
        foreach (var module in moduleNames)
        {
            var key = NormalizeKey(module);
            var failure = failureByModule.GetValueOrDefault(key);
            var action = actionsByModule.GetValueOrDefault(key);
            moduleByMachineAndName.TryGetValue((order.MaquinaId, NormalizeModuleKey(module)), out var moduleId);
            int? linkedModuleId = moduleId == 0 ? null : moduleId;
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO maintenance.DetalleModulo
                    (OrdenMantenimientoId, ModuloId, NombreModulo, Falla, Accion, FechaRegistroUtc, PiezaOrigen, DetalleOrigen, ReporteOrigen)
                VALUES
                    ({order.OrdenMantenimientoId}, {linkedModuleId}, {module}, {TrimToNull(failure)}, {TrimToNull(action)}, SYSUTCDATETIME(), NULL, {TrimToNull(detail)}, {order.ReporteOrigen})
                """, cancellationToken);
        }
    }

    private async Task EnsureModuleCatalogEntriesAsync(IEnumerable<ResolvedRow> rows,
        IReadOnlyDictionary<(int MachineId, string Name), int> existingModules, CancellationToken cancellationToken)
    {
        var known = existingModules.Keys.ToHashSet();
        foreach (var row in rows)
        {
            if (row.Machine is null) continue;
            var modules = ParseModuleLines(row.Input.FailureFound).Concat(ParseModuleLines(row.Input.CorrectiveAction));
            foreach (var name in modules.Select(line => CanonicalModuleName(line.Module)).DistinctBy(NormalizeModuleKey))
            {
                var key = (row.Machine.MaquinaId, NormalizeModuleKey(name));
                if (!known.Add(key)) continue;
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO maintenance.Modulo (MaquinaId, Codigo, Nombre, Activo)
                    SELECT {row.Machine.MaquinaId}, NULL, {name}, 1
                    WHERE NOT EXISTS
                    (
                        SELECT 1 FROM maintenance.Modulo
                        WHERE MaquinaId = {row.Machine.MaquinaId}
                          AND UPPER(LTRIM(RTRIM(Nombre))) = UPPER({name})
                    )
                    """, cancellationToken);
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO maintenance.CatalogoModulo (Codigo, Nombre, Activo)
                    SELECT NULL, {name}, 1
                    WHERE NOT EXISTS
                    (
                        SELECT 1 FROM maintenance.CatalogoModulo
                        WHERE UPPER(LTRIM(RTRIM(Nombre))) = UPPER({name})
                    )
                    """, cancellationToken);
            }
        }
    }

    private static string CanonicalModuleName(string value)
    {
        var name = value.Trim();
        var prefixEnd = name.IndexOf(" - ", StringComparison.Ordinal);
        if (prefixEnd is > 0 and <= 5) name = name[(prefixEnd + 3)..].Trim();
        return name;
    }

    private static List<ModuleLine> ParseModuleLines(string? source) => (source ?? string.Empty)
        .Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Select(line => line.IndexOf(':') is var separator && separator > 0
            ? new ModuleLine(line[..separator].Trim(), line[(separator + 1)..].Trim())
            : null)
        .Where(line => line is not null && line.Module.Length > 0)
        .Select(line => line!)
        .ToList();

    private static bool HasLongModuleName(string? source) => (source ?? string.Empty)
        .Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Any(line => line.IndexOf(':') is var separator && separator > 0 && line[..separator].Trim().Length > 120);

    private async Task SaveRecognizedPartsAsync(OrdenMantenimiento order, MaintenanceImportInputRow input,
        IReadOnlyDictionary<string, PieceCatalogLookup> pieceByCode, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(input.SpareParts)) return;

        foreach (var part in ParseParts(input.SpareParts))
        {
            if (!pieceByCode.TryGetValue(NormalizeKey(part.Code), out var catalogItem)) continue;
            var originName = part.Name.Length > 100 ? part.Name[..100] : part.Name;
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO maintenance.PiezaMantenimiento
                    (OrdenMantenimientoId, PiezaId, Cantidad, ReporteOrigen, FechaRegistroUtc, PiezaNombreOrigen)
                VALUES
                    ({order.OrdenMantenimientoId}, {catalogItem.PiezaId}, {part.Quantity}, {order.ReporteOrigen}, SYSUTCDATETIME(), {originName})
                """, cancellationToken);
        }
    }

    private async Task EnsurePieceCatalogEntriesAsync(IEnumerable<ImportedPart> importedParts, CancellationToken cancellationToken)
    {
        var catalog = await LoadPieceCatalogAsync(cancellationToken);
        var knownCodes = catalog.Where(piece => !string.IsNullOrWhiteSpace(piece.Codigo))
            .Select(piece => NormalizeKey(piece.Codigo)).ToHashSet(StringComparer.Ordinal);
        foreach (var part in importedParts.GroupBy(part => NormalizeKey(part.Code)).Select(group => group.First()))
        {
            if (!knownCodes.Add(NormalizeKey(part.Code))) continue;
            var name = part.Name.Length > 200 ? part.Name[..200] : part.Name;
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO maintenance.PiezaCatalogo (Codigo, Nombre, VidaUtil, UnidadContador, Activa)
                VALUES ({part.Code}, {name}, NULL, NULL, 0)
                """, cancellationToken);
        }
    }

    private Task<List<PieceCatalogLookup>> LoadPieceCatalogAsync(CancellationToken cancellationToken) =>
        db.Database.SqlQueryRaw<PieceCatalogLookup>("""
            SELECT PiezaId, Codigo, Nombre
            FROM maintenance.PiezaCatalogo
            """).ToListAsync(cancellationToken);

    private Task<List<ModuleCatalogLookup>> LoadModuleCatalogAsync(CancellationToken cancellationToken) =>
        db.Database.SqlQueryRaw<ModuleCatalogLookup>("""
            SELECT ModuloId, MaquinaId, Nombre
            FROM maintenance.Modulo
            """).ToListAsync(cancellationToken);

    private static Dictionary<(int MachineId, string Name), int> BuildModuleLookup(IEnumerable<ModuleCatalogLookup> modules)
    {
        var lookup = new Dictionary<(int MachineId, string Name), int>();
        foreach (var module in modules)
        {
            foreach (var key in new[] { NormalizeModuleKey(module.Nombre), NormalizeKey(module.Nombre) }.Distinct())
                lookup.TryAdd((module.MaquinaId, key), module.ModuloId);
        }
        return lookup;
    }

    private static IReadOnlyList<ImportedPart> ParseParts(string? source)
    {
        if (string.IsNullOrWhiteSpace(source)) return [];
        var parts = new List<ImportedPart>();
        foreach (var line in source.Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var matches = LegacyPartLinePattern.Matches(line);
            foreach (Match match in matches)
            {
                var quantity = match.Groups["quantity"].Success &&
                    int.TryParse(match.Groups["quantity"].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var parsedQuantity)
                    ? parsedQuantity : 1;
                var code = match.Groups["code"].Value.Trim();
                var name = match.Groups["name"].Value.Trim().Trim(',', ';');
                if (name.Length is > 0 and <= 200) parts.Add(new ImportedPart(quantity, code, name));
            }

            if (matches.Count > 0) continue;
            var columns = line.Split(' ', 3, StringSplitOptions.RemoveEmptyEntries);
            if (columns.Length >= 3 && int.TryParse(columns[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out var fallbackQuantity) && fallbackQuantity >= 0)
            {
                var fallbackCode = columns[1].Trim();
                var fallbackName = columns[2].Trim();
                if (fallbackCode.Length is > 0 and <= 100 && fallbackName.Length is > 0 and <= 200)
                    parts.Add(new ImportedPart(fallbackQuantity, fallbackCode, fallbackName));
            }
        }
        return parts;
    }

    private static bool HasUnparsedParts(string? source)
    {
        if (string.IsNullOrWhiteSpace(source)) return false;
        return source.Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Any(line => ParseParts(line).Count == 0);
    }

    private static string NormalizeKey(string value)
    {
        var decomposed = value.Trim().Normalize(NormalizationForm.FormD);
        var normalized = string.Concat(decomposed.Where(character => CharUnicodeInfo.GetUnicodeCategory(character) != UnicodeCategory.NonSpacingMark))
            .Where(char.IsLetterOrDigit)
            .Select(char.ToUpperInvariant)
            .ToArray();
        return new string(normalized);
    }

    private static string NormalizeModuleKey(string value)
    {
        var name = value.Trim();
        var prefixEnd = name.IndexOf(" - ", StringComparison.Ordinal);
        if (prefixEnd is > 0 and <= 5) name = name[(prefixEnd + 3)..];
        return NormalizeKey(name);
    }

    private static string NormalizeReport(string value) => value.Trim().ToUpperInvariant();

    private static string? TrimToNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static void ApplyInput(OrdenMantenimiento order, ResolvedRow item)
    {
        order.ReporteOrigen = item.Input.Report!.Trim();
        order.MaquinaId = item.Machine!.MaquinaId;
        if (item.TypeId.HasValue || !item.ExistingOrderId.HasValue)
            order.TipoMantenimientoId = item.TypeId;
        order.Estado = item.Input.ExitTime is null ? "Registrado" : "Completado";
        order.FechaSolicitud = ComposeDateTime(item.Input.Date, null);
        order.FechaInicio = ComposeDateTime(item.Input.Date, item.Input.ArrivalTime);
        order.HoraReinicio = item.Input.RestartTime;
        order.FechaFin = ComposeDateTime(item.Input.Date, item.Input.ExitTime);
        order.ContadorInicial = item.Input.InitialCounter;
        order.ContadorFinal = item.Input.FinalCounter;
        order.Falla = TrimToNull(item.Input.ReportedFailure);
        order.FallaEncontrada = TrimToNull(item.Input.FailureFound);
        order.AccionCorrectiva = TrimToNull(item.Input.CorrectiveAction);
        order.Observacion = TrimToNull(item.Input.Observation);
        order.TipoOrigen = TrimToNull(item.Input.MaintenanceType);
        order.AtencionOrigen = TrimToNull(item.Input.MaintenanceType);
        order.CriticidadOrigen = TrimToNull(item.Input.Criticality);
        order.SerieOrigen = TrimToNull(item.Input.Serial);
        order.ModeloOrigen = TrimToNull(item.Input.Model);
        order.RepuestosOrigen = TrimToNull(item.Input.SpareParts);
    }

    private static DateTime? ComposeDateTime(DateOnly? date, TimeOnly? time) => date is null
        ? null
        : DateTime.SpecifyKind(date.Value.ToDateTime(time ?? TimeOnly.MinValue), DateTimeKind.Unspecified);

    private sealed record ResolvedRow(MaintenanceImportInputRow Input, Maquina? Machine, int? TypeId, long? ExistingOrderId, MaintenanceImportPreviewRow Preview);
    private sealed record ExistingReport(long OrderId, string Report, int MaquinaId);
    private sealed record ImportedPart(int Quantity, string Code, string Name);
    private sealed record ModuleLine(string Module, string Detail);
}

public sealed class PieceCatalogLookup
{
    public int PiezaId { get; init; }
    public string Codigo { get; init; } = "";
    public string Nombre { get; init; } = "";
}

public sealed class ModuleCatalogLookup
{
    public int ModuloId { get; init; }
    public int MaquinaId { get; init; }
    public string Nombre { get; init; } = "";
}
