using System.Globalization;
using System.Security.Claims;
using System.Text;
using System.Text.RegularExpressions;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Segres.Domain.Entities;
using Segres.Infrastructure.SqlServer;

namespace Segres.Api.Controllers;

[ApiController]
[Route("api/catalogos/importar")]
[Authorize(Policy = "catalogos.manage")]
public sealed class CatalogImportController(SegresDbContext db) : ControllerBase
{
    private const long MaxFileBytes = 10 * 1024 * 1024;
    private const int MaxRows = 5000;

    [HttpPost("feriados/previsualizar")]
    [ValidateAntiForgeryToken]
    [RequestSizeLimit(MaxFileBytes)]
    public async Task<IActionResult> PreviewHolidays([FromForm] IFormFile? archivo, CancellationToken cancellationToken)
    {
        var parsed = await ReadWorkbookAsync(archivo, CatalogKind.Holiday, cancellationToken);
        if (parsed.Error is not null) return BadRequest(new { message = parsed.Error });
        return Ok(await BuildPreviewAsync(parsed.Rows, CatalogKind.Holiday, cancellationToken));
    }

    [HttpPost("feriados/confirmar")]
    [ValidateAntiForgeryToken]
    [RequestSizeLimit(MaxFileBytes)]
    public Task<IActionResult> ConfirmHolidays([FromForm] IFormFile? archivo, CancellationToken cancellationToken) =>
        ConfirmAsync(archivo, CatalogKind.Holiday, cancellationToken);

    [HttpPost("modulos/previsualizar")]
    [ValidateAntiForgeryToken]
    [RequestSizeLimit(MaxFileBytes)]
    public async Task<IActionResult> PreviewModules([FromForm] IFormFile? archivo, CancellationToken cancellationToken)
    {
        var parsed = await ReadWorkbookAsync(archivo, CatalogKind.Module, cancellationToken);
        if (parsed.Error is not null) return BadRequest(new { message = parsed.Error });
        return Ok(await BuildPreviewAsync(parsed.Rows, CatalogKind.Module, cancellationToken));
    }

    [HttpPost("modulos/confirmar")]
    [ValidateAntiForgeryToken]
    [RequestSizeLimit(MaxFileBytes)]
    public Task<IActionResult> ConfirmModules([FromForm] IFormFile? archivo, CancellationToken cancellationToken) =>
        ConfirmAsync(archivo, CatalogKind.Module, cancellationToken);

    private async Task<IActionResult> ConfirmAsync(IFormFile? file, CatalogKind kind, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId)) return Unauthorized();
        var parsed = await ReadWorkbookAsync(file, kind, cancellationToken);
        if (parsed.Error is not null) return BadRequest(new { message = parsed.Error });

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var preview = await BuildPreviewAsync(parsed.Rows, kind, cancellationToken);
        var inserted = 0;
        var updated = 0;
        foreach (var row in preview.Rows)
        {
            if (row.Status == "Nuevo" && kind == CatalogKind.Holiday)
            {
                var holiday = new Feriado { Fecha = row.Date!.Value, Nombre = row.Name };
                db.Feriados.Add(holiday);
                db.EventosAuditoria.Add(Audit(actorId, "FeriadoImportadoExcel", "Feriado", row.Date.Value.ToString("yyyy-MM-dd"), row.Name));
                inserted++;
            }
            else if (row.Status == "Actualizar" && kind == CatalogKind.Holiday)
            {
                var holiday = await db.Feriados.SingleAsync(x => x.Fecha == row.Date!.Value, cancellationToken);
                var previous = holiday.Nombre;
                holiday.Nombre = row.Name;
                db.EventosAuditoria.Add(Audit(actorId, "FeriadoActualizadoExcel", "Feriado", row.Date!.Value.ToString("yyyy-MM-dd"), $"{previous} -> {row.Name}"));
                updated++;
            }
            else if (row.Status == "Nuevo" && kind == CatalogKind.Module)
            {
                db.CatalogoModulos.Add(new CatalogoModulo { Codigo = row.Code, Nombre = row.Name, Activo = true });
                db.EventosAuditoria.Add(Audit(actorId, "ModuloCatalogoImportadoExcel", "CatalogoModulo", row.Name, row.Code));
                inserted++;
            }
        }

        try
        {
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            await transaction.RollbackAsync(cancellationToken);
            return Conflict(new { message = "El catálogo cambió mientras se preparaba la importación. No se guardó ningún cambio; vuelve a generar la vista previa." });
        }
        return Ok(new { insertedRows = inserted, updatedRows = updated, duplicateRows = preview.DuplicateRows, invalidRows = preview.InvalidRows, preview });
    }

    private async Task<CatalogImportPreview> BuildPreviewAsync(IReadOnlyList<ImportLine> source, CatalogKind kind, CancellationToken cancellationToken)
    {
        var existingHolidays = kind == CatalogKind.Holiday
            ? await db.Feriados.AsNoTracking().ToDictionaryAsync(x => x.Fecha, x => x.Nombre ?? "", cancellationToken)
            : new Dictionary<DateOnly, string>();
        var existingModules = kind == CatalogKind.Module
            ? await db.CatalogoModulos.AsNoTracking().Select(x => new { x.Nombre, x.Codigo }).ToListAsync(cancellationToken)
            : [];
        var knownModuleNames = existingModules.Select(x => NormalizeName(x.Nombre)).ToHashSet(StringComparer.Ordinal);
        var fileKeys = new Dictionary<string, string>(StringComparer.Ordinal);
        var rows = new List<CatalogImportPreviewRow>(source.Count);

        foreach (var line in source)
        {
            var error = line.Error;
            if (string.IsNullOrWhiteSpace(error) && kind == CatalogKind.Holiday)
            {
                var date = line.Date!.Value;
                var key = date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                if (fileKeys.TryGetValue(key, out var priorName))
                    error = string.Equals(priorName, line.Name, StringComparison.OrdinalIgnoreCase) ? "La fila repite una fecha del mismo archivo." : "La fecha aparece varias veces con diferentes descripciones.";
                else fileKeys.Add(key, line.Name);

                if (error is not null && error.StartsWith("La fila repite", StringComparison.Ordinal))
                    rows.Add(new CatalogImportPreviewRow(line.RowNumber, key, line.Name, line.Code, "Duplicado", error, date));
                else if (error is not null)
                    rows.Add(new CatalogImportPreviewRow(line.RowNumber, key, line.Name, line.Code, "Error", error, date));
                else if (!existingHolidays.TryGetValue(date, out var oldName))
                    rows.Add(new CatalogImportPreviewRow(line.RowNumber, key, line.Name, line.Code, "Nuevo", "Se agregará el feriado.", date));
                else if (string.Equals(oldName.Trim(), line.Name, StringComparison.OrdinalIgnoreCase))
                    rows.Add(new CatalogImportPreviewRow(line.RowNumber, key, line.Name, line.Code, "Sin cambios", "La fecha y descripción ya existen.", date));
                else
                    rows.Add(new CatalogImportPreviewRow(line.RowNumber, key, line.Name, line.Code, "Actualizar", "Se actualizará la descripción del feriado.", date));
            }
            else if (!string.IsNullOrWhiteSpace(error))
            {
                rows.Add(new CatalogImportPreviewRow(line.RowNumber, line.Date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "", line.Name, line.Code, "Error", error, line.Date));
            }
            else
            {
                var key = NormalizeName(line.Name);
                if (!fileKeys.TryAdd(key, line.Name))
                    rows.Add(new CatalogImportPreviewRow(line.RowNumber, "", line.Name, line.Code, "Duplicado", "El módulo se repite en el archivo y solo se contará una vez."));
                else if (!knownModuleNames.Add(key))
                    rows.Add(new CatalogImportPreviewRow(line.RowNumber, "", line.Name, line.Code, "Duplicado", "El módulo ya existe en el catálogo; se omitirá."));
                else
                    rows.Add(new CatalogImportPreviewRow(line.RowNumber, "", line.Name, line.Code, "Nuevo", "Se agregará al catálogo global."));
            }
        }

        return new CatalogImportPreview(rows, rows.Count,
            rows.Count(x => x.Status == "Nuevo"), rows.Count(x => x.Status == "Actualizar"),
            rows.Count(x => x.Status is "Duplicado" or "Sin cambios"), rows.Count(x => x.Status == "Error"));
    }

    private static async Task<ParsedImport> ReadWorkbookAsync(IFormFile? file, CatalogKind kind, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0) return new([], "Selecciona un archivo Excel .xlsx.");
        if (file.Length > MaxFileBytes) return new([], "El archivo supera el límite de 10 MB.");
        if (!string.Equals(Path.GetExtension(file.FileName), ".xlsx", StringComparison.OrdinalIgnoreCase))
            return new([], "La importación acepta archivos .xlsx. Guarda tu Excel en ese formato y vuelve a intentarlo.");
        try
        {
            await using var stream = new MemoryStream();
            await file.CopyToAsync(stream, cancellationToken);
            stream.Position = 0;
            using var workbook = new XLWorkbook(stream);
            var sheet = workbook.Worksheets.FirstOrDefault();
            var used = sheet?.RangeUsed();
            if (sheet is null || used is null) return new([], "La primera hoja del archivo está vacía.");
            var first = used.RangeAddress.FirstAddress.RowNumber;
            var last = used.RangeAddress.LastAddress.RowNumber;
            var lastColumn = used.RangeAddress.LastAddress.ColumnNumber;
            if (last - first > MaxRows) return new([], $"El archivo supera el máximo de {MaxRows:N0} filas.");
            var headers = new Dictionary<string, int>(StringComparer.Ordinal);
            for (var column = 1; column <= lastColumn; column++)
            {
                var header = NormalizeHeader(sheet.Cell(first, column).GetFormattedString());
                if (header.Length > 0 && !headers.ContainsKey(header)) headers[header] = column;
            }
            var valueColumn = kind == CatalogKind.Holiday
                ? FindHeader(headers, "fecha")
                : FindHeader(headers, "modulo", "nombredelmodulo", "nombre");
            var nameColumn = kind == CatalogKind.Holiday
                ? FindHeader(headers, "descripcion", "nombre", "feriado", "descripcionferiado")
                : valueColumn;
            var codeColumn = kind == CatalogKind.Module ? FindHeader(headers, "codigo", "codigomodulo", "code") : 0;
            if (valueColumn == 0 || nameColumn == 0)
                return new([], kind == CatalogKind.Holiday
                    ? "No reconocí los encabezados. La hoja debe tener las columnas Fecha y Descripción (o Nombre)."
                    : "No reconocí los encabezados. La hoja debe tener Nombre de módulo (o Módulo); Código es opcional.");

            var lines = new List<ImportLine>();
            for (var row = first + 1; row <= last; row++)
            {
                cancellationToken.ThrowIfCancellationRequested();
                var mainCell = sheet.Cell(row, valueColumn);
                var nameCell = sheet.Cell(row, nameColumn);
                var rawMain = mainCell.GetFormattedString().Trim();
                var name = kind == CatalogKind.Holiday ? nameCell.GetFormattedString().Trim() : rawMain;
                var code = codeColumn > 0 ? sheet.Cell(row, codeColumn).GetFormattedString().Trim() : "";
                if (rawMain.Length == 0 && name.Length == 0 && code.Length == 0) continue;

                DateOnly? date = null;
                var error = (string?)null;
                if (kind == CatalogKind.Holiday)
                {
                    if (mainCell.TryGetValue<DateTime>(out var dateValue)) date = DateOnly.FromDateTime(dateValue);
                    else if (DateOnly.TryParseExact(rawMain, ["dd/MM/yyyy", "d/M/yyyy", "yyyy-MM-dd", "dd-MM-yyyy"], CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsedDate)) date = parsedDate;
                    else error = "La fecha no es válida. Usa dd/mm/aaaa.";
                    if (name.Length is < 2 or > 150) error = AppendError(error, "La descripción debe tener entre 2 y 150 caracteres.");
                }
                else
                {
                    name = Regex.Replace(name, @"\s+", " ").Trim();
                    if (name.Length is < 2 or > 120) error = "El nombre del módulo debe tener entre 2 y 120 caracteres.";
                    if (code.Length > 50) error = AppendError(error, "El código no puede superar 50 caracteres.");
                }
                lines.Add(new ImportLine(row, date, name, string.IsNullOrWhiteSpace(code) ? null : code, error));
            }
            return lines.Count == 0 ? new([], "No hay filas con datos debajo de los encabezados.") : new(lines, null);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            return new([], "No se pudo leer el archivo. Verifica que sea un .xlsx válido y que no esté protegido con contraseña.");
        }
    }

    private static int FindHeader(IReadOnlyDictionary<string, int> headers, params string[] names)
    {
        foreach (var name in names) if (headers.TryGetValue(name, out var column)) return column;
        return 0;
    }

    private static string NormalizeHeader(string value)
    {
        var decomposed = value.Trim().Normalize(NormalizationForm.FormD);
        return new string(decomposed.Where(character => CharUnicodeInfo.GetUnicodeCategory(character) != UnicodeCategory.NonSpacingMark && char.IsLetterOrDigit(character)).ToArray()).ToLowerInvariant();
    }

    private static string NormalizeName(string value) => NormalizeHeader(Regex.Replace(value.Trim(), @"\s+", " "));
    private static string? AppendError(string? prior, string next) => string.IsNullOrEmpty(prior) ? next : $"{prior} {next}";
    private static EventoAuditoria Audit(int actorId, string action, string entity, string key, string? detail) => new()
    {
        UsuarioId = actorId, Accion = action, Entidad = entity, ClaveEntidad = key, Detalle = detail
    };

    private enum CatalogKind { Holiday, Module }
    private sealed record ImportLine(int RowNumber, DateOnly? Date, string Name, string? Code, string? Error);
    private sealed record ParsedImport(IReadOnlyList<ImportLine> Rows, string? Error);
    private sealed record CatalogImportPreviewRow(int RowNumber, string Key, string Name, string? Code, string Status, string Message, DateOnly? Date = null);
    private sealed record CatalogImportPreview(IReadOnlyList<CatalogImportPreviewRow> Rows, int TotalRows, int NewRows, int UpdatedRows, int DuplicateRows, int InvalidRows);
}
