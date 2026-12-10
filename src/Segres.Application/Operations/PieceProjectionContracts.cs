namespace Segres.Application.Operations;

public sealed record PieceProjection(
    string Machine, string Code, DateTime? LastChange, string? LastChangeReport,
    long? CounterStartAtLastChange, long? CounterAtLastChange, long? CounterUsedBetweenChanges,
    decimal? UsefulLifeProduction, long? ProductionUsed, decimal? UsePercent,
    DateTime? ProductionForecast, decimal? MedianLifeDays, DateTime? DurationForecast,
    DateTime? ExpectedChangeForecast, decimal? AverageCycleDays, decimal? CycleVariabilityPercent,
    string ProductionState, string DurationState, string Confidence,
    int ChangeCount, int ValidCycleCount, decimal? AverageProductionPerDay, string DataQuality);

public sealed record PieceStatusCount(string State, int Count);
public sealed record PieceProjectionIssueExample(string Machine, string Code, int ChangeCount, int ValidCycleCount);
public sealed record PieceProjectionIssue(string Code, string Title, string Explanation, int Count,
    IReadOnlyList<PieceProjectionIssueExample> Examples);
public sealed record PiecePriorityExample(string Machine, string Code, string State, DateTime? ForecastDate,
    DateTime? LastChange, decimal? UsePercent);
public sealed record PieceRiskItem(string Machine, string Code, decimal UsePercent, int ValidCycleCount);
public sealed record PieceForecastItem(string Machine, string Code, DateTime ForecastDate, string State);
public sealed record PieceChangeHistoryItem(long ChangeId, string? Report, DateTime ChangeDate, long? CounterStart,
    long? CounterEnd, long? CounterUsedSincePreviousChange, int? DaysSincePreviousChange);
public sealed record PieceProjectionSummary(
    int Total, int Predictable, int Urgent, int Preventive, int Operational, int InsufficientData,
    int ChangeEvents, int ValidCycles, IReadOnlyList<PieceStatusCount> StateCounts,
    IReadOnlyList<PieceRiskItem> HighestUsage, IReadOnlyList<PieceForecastItem> UpcomingChanges,
    IReadOnlyList<PieceProjectionIssue> ProjectionIssues, IReadOnlyList<PiecePriorityExample> PriorityExamples,
    IReadOnlyList<string> Machines);
public sealed record PieceProjectionPage(IReadOnlyList<PieceProjection> Items, int Page, int PageSize, int Total, PieceProjectionSummary Summary);

public interface IPieceProjectionReader
{
    Task<PieceProjectionPage> SearchAsync(string? search, string? state, string? machine, int page, int pageSize, CancellationToken cancellationToken);
    Task<IReadOnlyList<PieceChangeHistoryItem>> GetHistoryAsync(string machine, string code, CancellationToken cancellationToken);
}
