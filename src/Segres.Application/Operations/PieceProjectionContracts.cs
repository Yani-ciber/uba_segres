namespace Segres.Application.Operations;

public sealed record PieceProjection(
    string Machine, string Code, DateTime? LastChange, long? CurrentCounter,
    decimal? UsefulLifeProduction, long? ProductionUsed, decimal? UsePercent,
    DateTime? ProductionForecast, decimal? MedianLifeDays, DateTime? DurationForecast,
    string ProductionState, string DurationState, string Confidence,
    int ChangeCount, int ValidCycleCount, DateTime? LastCounterReading,
    decimal? AverageProductionPerDay, string DataQuality);

public sealed record PieceStatusCount(string State, int Count);
public sealed record PieceRiskItem(string Machine, string Code, decimal UsePercent, int ValidCycleCount);
public sealed record PieceForecastItem(string Machine, string Code, DateTime ForecastDate, string State);
public sealed record PieceChangeHistoryItem(long ChangeId, DateTime ChangeDate, int? DaysSincePreviousChange);
public sealed record PieceProjectionSummary(
    int Total, int Urgent, int Preventive, int Operational, int InsufficientData,
    int ChangeEvents, int ValidCycles, IReadOnlyList<PieceStatusCount> StateCounts,
    IReadOnlyList<PieceRiskItem> HighestUsage, IReadOnlyList<PieceForecastItem> UpcomingChanges, IReadOnlyList<string> Machines);
public sealed record PieceProjectionPage(IReadOnlyList<PieceProjection> Items, int Page, int PageSize, int Total, PieceProjectionSummary Summary);

public interface IPieceProjectionReader
{
    Task<PieceProjectionPage> SearchAsync(string? search, string? state, string? machine, int page, int pageSize, CancellationToken cancellationToken);
    Task<IReadOnlyList<PieceChangeHistoryItem>> GetHistoryAsync(string machine, string code, CancellationToken cancellationToken);
}
