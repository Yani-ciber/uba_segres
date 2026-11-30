namespace Segres.Application.Machines;

public sealed record MachineListItem(
    int Id, string Code, string Name, string? Serial, string? Model, string? Site,
    string? Manufacturer, long? Counter, string? CounterUnit, bool Critical, bool Active, DateOnly? ProductionStartDate);

public sealed record PageResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int Total);
public sealed record CreateMachineCommand(string? Code, string Name, string? Model, string? Serial, string? Manufacturer, long? Counter, string? CounterUnit, bool Critical, DateOnly? ProductionStartDate = null);
public sealed record UpdateMachineCommand(string? Code, string Name, string? Model, string? Serial, string? Manufacturer, long? Counter, string? CounterUnit, bool Critical, DateOnly? ProductionStartDate);
public sealed record MachineUpdateResult(bool Found, bool CodeConflict);

public interface IMachineReader
{
    Task<PageResult<MachineListItem>> SearchAsync(string? search, int page, int pageSize, CancellationToken cancellationToken);
    Task<int?> CreateAsync(CreateMachineCommand command, int userId, CancellationToken cancellationToken);
    Task<MachineUpdateResult> UpdateAsync(int id, UpdateMachineCommand command, int userId, CancellationToken cancellationToken);
    Task<bool> SetActiveAsync(int id, bool active, int userId, CancellationToken cancellationToken);
}
