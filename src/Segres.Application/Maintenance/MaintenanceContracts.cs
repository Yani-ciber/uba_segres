using Segres.Application.Machines;

namespace Segres.Application.Maintenance;

public sealed record MaintenanceListItem(
    long Id, string Code, int MachineId, int? TypeId, int? SeverityId,
    string Machine, string Type, string Severity, string State,
    DateTime? RequestedAt, DateTime? StartedAt, TimeOnly? RestartTime, DateTime? FinishedAt,
    string? Failure, string? Report, string? Serial, string? Model);

public interface IMaintenanceReader
{
    Task<PageResult<MaintenanceListItem>> SearchAsync(
        string? search, string? state, int? machineId, int page, int pageSize, CancellationToken cancellationToken);
    Task<MaintenanceFormOptions> GetFormOptionsAsync(CancellationToken cancellationToken);
    Task<long?> CreateAsync(CreateMaintenanceCommand command, int userId, CancellationToken cancellationToken);
    Task<bool> CompleteAsync(long id, CompleteMaintenanceCommand command, int userId, CancellationToken cancellationToken);
    Task<bool> UpdateDetailsAsync(long id, UpdateMaintenanceCommand command, int userId, CancellationToken cancellationToken);
    Task<bool> DeleteMaintenanceIfSafeAsync(long id, int userId, CancellationToken cancellationToken);
}

public sealed record LookupItem(int Id, string Name);
public sealed record MaintenanceFormOptions(IReadOnlyList<LookupItem> Machines, IReadOnlyList<LookupItem> Types, IReadOnlyList<LookupItem> Severities);
public sealed record CreateMaintenanceCommand(int MachineId, int TypeId, int? SeverityId, string? Failure, string? Report,
    DateOnly? Date, DateTimeOffset? RequestedAt = null, TimeOnly? RequestTime = null, TimeOnly? ArrivalTime = null,
    TimeOnly? RestartTime = null, TimeOnly? ExitTime = null, string? Shift = null);
public sealed record CompleteMaintenanceCommand(long? FinalCounter, string? FailureFound, string? CorrectiveAction, string? Solution, string? Notes);
public sealed record UpdateMaintenanceCommand(int MachineId, int? TypeId, int? SeverityId, DateOnly? Date,
    TimeOnly? RequestTime, TimeOnly? ArrivalTime, TimeOnly? RestartTime, TimeOnly? ExitTime, string? Report);
