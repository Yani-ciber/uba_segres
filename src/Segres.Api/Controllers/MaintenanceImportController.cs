using System.Globalization;
using System.Text;
using System.Text.Json;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Segres.Application.Maintenance;
using System.Security.Claims;

namespace Segres.Api.Controllers;

[ApiController]
[Authorize(Policy = "mantenimientos.import")]
[Route("api/mantenimientos/importar")]
public sealed class MaintenanceImportController(IMaintenanceImportReader importer) : ControllerBase
{
    private const long MaxFileBytes = 10 * 1024 * 1024;
    private const int MaxRows = 5000;
    private const string ExcelContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    private static readonly string[] TemplateHeaders =
    [
        "Serie", "Modelo", "Contador Inicial", "Contador Final", "Reporte", "Fecha de atención",
        "Hora Llegada", "Hora Reinicio", "Hora Salida", "Tipo de atención", "Crítico / No Crítico",
        "Falla Reportada", "Falla Encontrada", "Acción Correctiva", "Repuestos", "Observación"
    ];

    [HttpGet("plantilla")]
    public IActionResult DownloadTemplate()
    {
        using var workbook = new XLWorkbook();
        var sheet = workbook.AddWorksheet("Mantenimientos");
        for (var column = 0; column < TemplateHeaders.Length; column++)
            sheet.Cell(1, column + 1).Value = TemplateHeaders[column];

        var headers = sheet.Range(1, 1, 1, TemplateHeaders.Length);
        headers.Style.Font.Bold = true;
        headers.Style.Font.FontColor = XLColor.White;
        headers.Style.Fill.BackgroundColor = XLColor.FromHtml("#17324D");
        headers.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        sheet.Row(1).Height = 25;
        sheet.SheetView.FreezeRows(1);
        sheet.Range(1, 1, 1, TemplateHeaders.Length).SetAutoFilter();
        sheet.Column(3).Style.NumberFormat.Format = "#,##0";
        sheet.Column(4).Style.NumberFormat.Format = "#,##0";
        sheet.Column(6).Style.NumberFormat.Format = "dd/mm/yyyy";
        sheet.Column(7).Style.NumberFormat.Format = "hh:mm";
        sheet.Column(8).Style.NumberFormat.Format = "hh:mm";
        sheet.Column(9).Style.NumberFormat.Format = "hh:mm";
        sheet.Columns(1, TemplateHeaders.Length).AdjustToContents(12, 36);

        var instructions = workbook.AddWorksheet("Instrucciones");
        instructions.Cell("A1").Value = "Carga masiva de mantenimientos";
        instructions.Cell("A1").Style.Font.Bold = true;
        instructions.Cell("A1").Style.Font.FontSize = 16;
        instructions.Cell("A3").Value = "Completa la hoja Mantenimientos usando la fila 1 como encabezado. Puedes reordenar las columnas mientras conserves sus nombres.";
        instructions.Cell("A4").Value = "Serie, Reporte y Tipo de atención son obligatorios. La Serie debe coincidir con una máquina activa.";
        instructions.Cell("A5").Value = "Fecha de atención: dd/mm/aaaa; es necesaria para el calendario y la proyección. Si falta, el registro se conserva sin fecha. Horas: 24 horas (hh:mm).";
        instructions.Cell("A6").Value = "Tipo de atención se conserva aunque no exista en el catálogo; si coincide, también se vincula al tipo normalizado de SEGRES.";
        instructions.Cell("A7").Value = "El archivo se revisa antes de guardar. Si el reporte ya existe para la misma máquina, se actualiza; si pertenece a otra máquina, la fila se marca con error.";
        instructions.Cell("A8").Value = "Cada línea de repuesto requiere cantidad, código y descripción. Los códigos nuevos se registran como inactivos para el historial, sin modificar existencias.";
        instructions.Cell("A9").Value = "Severidad no forma parte del Excel anterior; se puede completar más adelante desde el mantenimiento.";
        instructions.Column(1).Width = 115;
        instructions.Range("A3:A9").Style.Alignment.WrapText = true;
        instructions.Range("A3:A9").Style.Alignment.Vertical = XLAlignmentVerticalValues.Top;
        instructions.Rows(3, 9).Height = 32;

        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return File(stream.ToArray(), ExcelContentType, "Plantilla_mantenimientos_SEGRES.xlsx");
    }

    [HttpPost("previsualizar")]
    [ValidateAntiForgeryToken]
    [RequestSizeLimit(MaxFileBytes)]
    public async Task<ActionResult<MaintenanceImportPreview>> Preview([FromForm] IFormFile? archivo, CancellationToken cancellationToken)
    {
        var parsed = await ReadRowsAsync(archivo, cancellationToken);
        if (parsed.Error is not null) return BadRequest(new ProblemDetails { Status = 400, Title = parsed.Error });
        var preview = await importer.PreviewAsync(parsed.Rows, cancellationToken);
        return Ok(preview);
    }

    [HttpPost("confirmar")]
    [ValidateAntiForgeryToken]
    [RequestSizeLimit(MaxFileBytes)]
    public async Task<ActionResult<MaintenanceImportResult>> Confirm([FromForm] IFormFile? archivo,
        [FromForm] string? moduleCorrections, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
        var parsed = await ReadRowsAsync(archivo, cancellationToken);
        if (parsed.Error is not null) return BadRequest(new ProblemDetails { Status = 400, Title = parsed.Error });
        IReadOnlyList<MaintenanceImportModuleCorrection> corrections;
        try
        {
            corrections = string.IsNullOrWhiteSpace(moduleCorrections)
                ? []
                : JsonSerializer.Deserialize<List<MaintenanceImportModuleCorrection>>(
                    moduleCorrections, new JsonSerializerOptions(JsonSerializerDefaults.Web)) ?? [];
        }
        catch (JsonException)
        {
            return BadRequest(new ProblemDetails { Status = 400, Title = "Las correcciones de módulos tienen un formato no válido." });
        }
        try
        {
            var result = await importer.ImportAsync(parsed.Rows, corrections, userId, cancellationToken);
            return Ok(result);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            var detail = exception.GetBaseException().Message.Replace('\r', ' ').Replace('\n', ' ').Trim();
            if (detail.Length > 400) detail = detail[..400];
            return StatusCode(StatusCodes.Status500InternalServerError, new ProblemDetails
            {
                Status = StatusCodes.Status500InternalServerError,
                Title = "No se completó la carga de mantenimientos.",
                Detail = $"No se guardó ningún registro. Detalle: {detail}"
            });
        }
    }

    private static async Task<ParsedWorkbook> ReadRowsAsync(IFormFile? file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0) return new([], "Selecciona un archivo Excel válido.");
        if (file.Length > MaxFileBytes) return new([], "El archivo supera el límite de 10 MB.");
        if (!string.Equals(Path.GetExtension(file.FileName), ".xlsx", StringComparison.OrdinalIgnoreCase))
            return new([], "La carga mejorada acepta archivos .xlsx. Descarga la plantilla para usar el formato correcto.");

        try
        {
            await using var stream = new MemoryStream();
            await file.CopyToAsync(stream, cancellationToken);
            stream.Position = 0;
            using var workbook = new XLWorkbook(stream);
            var sheet = workbook.Worksheets.FirstOrDefault();
            if (sheet is null) return new([], "El archivo no contiene hojas de cálculo.");
            var used = sheet.RangeUsed();
            if (used is null) return new([], "La hoja está vacía.");
            var firstRow = used.RangeAddress.FirstAddress.RowNumber;
            var lastRow = used.RangeAddress.LastAddress.RowNumber;
            var lastColumn = used.RangeAddress.LastAddress.ColumnNumber;
            var columns = ReadColumns(sheet, firstRow, lastColumn);
            if (columns.Error is not null) return new([], columns.Error);
            if (lastRow - firstRow > MaxRows) return new([], $"El archivo supera el máximo de {MaxRows:N0} filas.");

            var result = new List<MaintenanceImportInputRow>();
            for (var rowNumber = firstRow + 1; rowNumber <= lastRow; rowNumber++)
            {
                var parseErrors = new List<string>();
                var values = new Dictionary<string, string>(StringComparer.Ordinal);
                foreach (var column in columns.Map)
                    values[column.Key] = ReadText(sheet.Cell(rowNumber, column.Value));
                if (values.Values.All(string.IsNullOrWhiteSpace)) continue;
                if (IsLegacySummaryRow(Get(values, "serie"))) continue;
                var hasDetailsBeyondSerial = values.Any(value => value.Key != "serie" && !string.IsNullOrWhiteSpace(value.Value));
                if (string.IsNullOrWhiteSpace(Get(values, "reporte")) && !hasDetailsBeyondSerial) continue;

                var date = ReadDate(sheet.Cell(rowNumber, columns.Map["fecha"]), parseErrors, rowNumber);
                var arrival = ReadTime(sheet.Cell(rowNumber, columns.Map["horallegada"]), parseErrors, rowNumber, "Hora Llegada");
                var restart = ReadTime(sheet.Cell(rowNumber, columns.Map["horareinicio"]), parseErrors, rowNumber, "Hora Reinicio");
                var exit = ReadTime(sheet.Cell(rowNumber, columns.Map["horasalida"]), parseErrors, rowNumber, "Hora Salida");
                var initialCounter = ReadCounter(sheet.Cell(rowNumber, columns.Map["contadorinicial"]), parseErrors, rowNumber, "Contador Inicial");
                var finalCounter = ReadCounter(sheet.Cell(rowNumber, columns.Map["contadorfinal"]), parseErrors, rowNumber, "Contador Final");

                result.Add(new MaintenanceImportInputRow(
                    rowNumber,
                    Get(values, "serie"), Get(values, "modelo"), initialCounter, finalCounter,
                    Get(values, "reporte"), date, arrival, restart, exit,
                    Get(values, "tipomantenimiento"), Get(values, "criticidad"),
                    Get(values, "fallareportada"), Get(values, "fallaencontrada"),
                    Get(values, "accioncorrectiva"), Get(values, "repuestos"), Get(values, "observacion"), parseErrors));
            }
            return result.Count == 0
                ? new([], "No se encontraron filas con datos debajo de los encabezados.")
                : new(result, null);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            return new([], "No se pudo leer el archivo. Verifica que sea un Excel .xlsx válido y que no esté protegido con contraseña.");
        }
    }

    private static (Dictionary<string, int> Map, string? Error) ReadColumns(IXLWorksheet sheet, int headerRow, int lastColumn)
    {
        var map = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var column = 1; column <= lastColumn; column++)
        {
            var canonical = CanonicalHeader(ReadText(sheet.Cell(headerRow, column)));
            if (canonical is not null && !map.ContainsKey(canonical)) map.Add(canonical, column);
        }

        var required = new[] { "serie", "modelo", "contadorinicial", "contadorfinal", "reporte", "fecha", "horallegada", "horareinicio", "horasalida", "tipomantenimiento", "criticidad", "fallareportada", "fallaencontrada", "accioncorrectiva", "repuestos", "observacion" };
        if (map.Count == 0 || !map.ContainsKey("serie"))
        {
            if (lastColumn < TemplateHeaders.Length)
                return (map, "No reconocí la fila de encabezados. Usa la plantilla oficial o conserva las 16 columnas del formato anterior.");
            map = required.Select((key, index) => (key, index: index + 1)).ToDictionary(item => item.key, item => item.index, StringComparer.Ordinal);
        }

        var missing = new[] { "serie", "reporte", "fecha", "tipomantenimiento" }.Where(key => !map.ContainsKey(key)).ToArray();
        if (missing.Length > 0)
            return (map, $"Faltan encabezados obligatorios: {string.Join(", ", missing.Select(DisplayHeader))}.");

        foreach (var optional in required)
            if (!map.ContainsKey(optional)) map[optional] = lastColumn + 1;
        return (map, null);
    }

    private static string? CanonicalHeader(string value)
    {
        var normalized = NormalizeHeader(value);
        return normalized switch
        {
            "serie" or "serial" => "serie",
            "modelo" or "model" => "modelo",
            "contadorinicial" or "lecturainicial" => "contadorinicial",
            "contadorfinal" or "lecturafinal" => "contadorfinal",
            "reporte" or "numeroreporte" => "reporte",
            "fecha" or "fechamantenimiento" or "fechadeatencion" or "fechaatencion" => "fecha",
            "horallegada" or "iniciosolucion" => "horallegada",
            "horareinicio" or "terminosolucion" => "horareinicio",
            "horasalida" => "horasalida",
            "tipomantenimiento" or "tipodemantenimiento" or "tipoatencion" or "tipodeatencion" or "tipo" => "tipomantenimiento",
            "critic(o)nocritico" or "criticonocritico" or "criticidad" or "estado" => "criticidad",
            "fallareportada" or "falla" => "fallareportada",
            "fallaencontrada" => "fallaencontrada",
            "accioncorrectiva" => "accioncorrectiva",
            "repuestos" or "piezas" => "repuestos",
            "observacion" or "observaciones" => "observacion",
            _ => null
        };
    }

    private static string NormalizeHeader(string value)
    {
        var decomposed = value.Trim().Normalize(NormalizationForm.FormD);
        var normalized = string.Concat(decomposed.Where(character => CharUnicodeInfo.GetUnicodeCategory(character) != UnicodeCategory.NonSpacingMark))
            .Where(char.IsLetterOrDigit)
            .Select(char.ToLowerInvariant)
            .ToArray();
        return new string(normalized);
    }

    private static string DisplayHeader(string key) => key switch
    {
        "serie" => "Serie", "reporte" => "Reporte", "fecha" => "Fecha de atención", "tipomantenimiento" => "Tipo de atención", _ => key
    };

    private static string ReadText(IXLCell cell) => cell.IsEmpty()
        ? string.Empty
        : cell.GetFormattedString(CultureInfo.GetCultureInfo("es-PE")).Trim();

    private static string? Get(IReadOnlyDictionary<string, string> values, string key) => values.TryGetValue(key, out var value) ? value : null;

    private static bool IsLegacySummaryRow(string? serial) => serial?.Trim().ToUpperInvariant() is
        "PREVENTIVO" or "CORRECTIVO" or "OTROS" or "INSTALACION" or "INSTALACIÓN" or "TELEFONICA" or "TELEFÓNICA" or "CAPACITACION" or "CAPACITACIÓN";

    private static DateOnly? ReadDate(IXLCell cell, List<string> errors, int row)
    {
        if (cell.IsEmpty()) return null;
        if (cell.TryGetValue<DateTime>(out var dateTime)) return DateOnly.FromDateTime(dateTime);
        var text = ReadText(cell);
        var formats = new[] { "d/M/yyyy", "dd/MM/yyyy", "M/d/yyyy", "MM/dd/yyyy", "yyyy-MM-dd", "d-M-yyyy", "dd-MM-yyyy" };
        if (DateOnly.TryParseExact(text, formats, CultureInfo.GetCultureInfo("es-PE"), DateTimeStyles.None, out var date) ||
            DateOnly.TryParseExact(text, formats, CultureInfo.InvariantCulture, DateTimeStyles.None, out date)) return date;
        if (cell.TryGetValue<double>(out var serial) && serial >= 1 && serial < 2958466)
        {
            try { return DateOnly.FromDateTime(DateTime.FromOADate(serial)); }
            catch (ArgumentException) { }
        }
        errors.Add($"Fila {row}: Fecha no válida; usa dd/mm/aaaa.");
        return null;
    }

    private static TimeOnly? ReadTime(IXLCell cell, List<string> errors, int row, string label)
    {
        if (cell.IsEmpty()) return null;
        if (cell.TryGetValue<TimeSpan>(out var span) && span >= TimeSpan.Zero && span < TimeSpan.FromDays(1))
            return TimeOnly.FromTimeSpan(span);
        if (cell.TryGetValue<DateTime>(out var dateTime)) return TimeOnly.FromDateTime(dateTime);
        if (cell.TryGetValue<double>(out var serial) && serial >= 0)
        {
            var fraction = serial % 1;
            if (fraction < 0) fraction += 1;
            return TimeOnly.FromTimeSpan(TimeSpan.FromDays(fraction));
        }
        var text = ReadText(cell);
        if (TimeOnly.TryParse(text, CultureInfo.GetCultureInfo("es-PE"), DateTimeStyles.None, out var time) ||
            TimeOnly.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.None, out time)) return time;
        errors.Add($"Fila {row}: {label} no válida; usa formato de 24 horas, hh:mm.");
        return null;
    }

    private static long? ReadCounter(IXLCell cell, List<string> errors, int row, string label)
    {
        if (cell.IsEmpty()) return null;
        if (cell.TryGetValue<double>(out var number))
        {
            if (number >= 0 && number <= long.MaxValue && Math.Truncate(number) == number) return (long)number;
            errors.Add($"Fila {row}: {label} debe ser un entero no negativo.");
            return null;
        }
        var text = ReadText(cell);
        if (long.TryParse(text, NumberStyles.Integer | NumberStyles.AllowThousands, CultureInfo.InvariantCulture, out var value) && value >= 0)
            return value;
        errors.Add($"Fila {row}: {label} no válido; ingresa un entero sin decimales.");
        return null;
    }

    private sealed record ParsedWorkbook(IReadOnlyList<MaintenanceImportInputRow> Rows, string? Error);
}
