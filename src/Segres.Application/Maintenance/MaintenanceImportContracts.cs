namespace Segres.Application.Maintenance;

public sealed record MaintenanceImportInputRow(
    int RowNumber,
    string? Serial,
    string? Model,
    long? InitialCounter,
    long? FinalCounter,
    string? Report,
    DateOnly? Date,
    TimeOnly? ArrivalTime,
    TimeOnly? RestartTime,
    TimeOnly? ExitTime,
    string? MaintenanceType,
    string? Criticality,
    string? ReportedFailure,
    string? FailureFound,
    string? CorrectiveAction,
    string? SpareParts,
    string? Observation,
    IReadOnlyList<string> ParseErrors);

public sealed record MaintenanceImportPreviewRow(
    int RowNumber,
    string? Report,
    string? Serial,
    string? Machine,
    string? MaintenanceType,
    DateOnly? Date,
    string Operation,
    bool CanImport,
    IReadOnlyList<string> Errors,
    IReadOnlyList<string> Warnings,
    IReadOnlyList<MaintenanceImportModuleReview> UnrecognizedModules);

public sealed record MaintenanceImportModuleOption(int ModuleId, string Name);

public sealed record MaintenanceImportModuleReview(
    string DetectedName,
    IReadOnlyList<MaintenanceImportModuleOption> Options);

public sealed record MaintenanceImportModuleCorrection(int RowNumber, string DetectedName, int ModuleId);

public sealed record MaintenanceImportPreview(
    IReadOnlyList<MaintenanceImportPreviewRow> Rows,
    int TotalRows,
    int ReadyRows,
    int NewRows,
    int UpdateRows,
    int InvalidRows);

public sealed record MaintenanceImportResult(int AddedRows, int UpdatedRows, MaintenanceImportPreview Preview);

public interface IMaintenanceImportReader
{
    Task<MaintenanceImportPreview> PreviewAsync(IReadOnlyList<MaintenanceImportInputRow> rows, CancellationToken cancellationToken);
    Task<MaintenanceImportResult> ImportAsync(IReadOnlyList<MaintenanceImportInputRow> rows,
        IReadOnlyList<MaintenanceImportModuleCorrection> moduleCorrections, int userId, CancellationToken cancellationToken);
}
