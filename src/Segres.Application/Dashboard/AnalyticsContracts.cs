namespace Segres.Application.Dashboard;

public sealed record AnalyticsKpis(int Maintenances, int Corrective, int Preventive, int Other, decimal InvoiceSubtotal, int ComplianceOk, int ComplianceFailed);
public sealed record MonthlyAnalytics(int Month, int Corrective, int Preventive, int Other, decimal InvoiceTotal, decimal Rate75, decimal Rate100, decimal Hours75, decimal Hours100);
public sealed record MachineAnalytics(string Machine, int Maintenances, decimal InvoiceTotal, decimal Rate75, decimal Rate100, decimal PartCost);
public sealed record HourAnalytics(int Hour, int Count);
public sealed record ComplianceAnalytics(string Machine, int Ok, int Failed);
public sealed record ShiftAnalytics(string Machine, string Shift, int Count);
public sealed record PartUsageAnalytics(string Name, int Count);
public sealed record ModuleAnalytics(string Machine, string Module, int Count);
public sealed record SolutionTimeByMachine(string Machine, decimal AverageMinutes, int ServiceCount);
public sealed record CorrectiveOkrPeriod(int Year, decimal? AverageMinutes, int ValidCount, int MissingTimeCount);
public sealed record CorrectiveOkrMonth(int Month, decimal? BaselineAverageMinutes, int BaselineCount,
    decimal? ComparisonAverageMinutes, int ComparisonCount, decimal BaselineTotalMinutes,
    decimal ComparisonTotalMinutes);
public sealed record CorrectiveOkrMachineMonth(int MachineId, string Machine, string Site, int Month,
    int BaselineWorkingDays, decimal BaselineScheduledHours, decimal BaselineDowntimeHours, decimal BaselineAvailableHours,
    decimal BaselineCleaningHours, decimal? ProductionPerHour, decimal? BaselineEstimatedUnits, decimal? BaselineLostUnits,
    int ComparisonWorkingDays, decimal ComparisonScheduledHours, decimal ComparisonDowntimeHours, decimal ComparisonAvailableHours,
    decimal ComparisonCleaningHours, decimal? ComparisonEstimatedUnits, decimal? ComparisonLostUnits);
public sealed record CorrectiveOkrSiteMonth(string Site, int Month,
    int BaselineWorkingDays, int ComparisonWorkingDays,
    decimal BaselineScheduledHours, decimal BaselineDowntimeHours, decimal BaselineAvailableHours, decimal BaselineCleaningHours,
    decimal ComparisonScheduledHours, decimal ComparisonDowntimeHours, decimal ComparisonAvailableHours, decimal ComparisonCleaningHours);
public sealed record CorrectiveMaintenanceOkr(int BaselineYear, int ComparisonYear, int ThroughMonth, string MaintenanceType,
    IReadOnlyList<int> Years, CorrectiveOkrPeriod Baseline, CorrectiveOkrPeriod Comparison,
    decimal? ReductionMinutes, decimal? ReductionPercent,
    IReadOnlyList<CorrectiveOkrMonth> Monthly, IReadOnlyList<CorrectiveOkrSiteMonth> SiteMonthly,
    IReadOnlyList<CorrectiveOkrMachineMonth> MachineMonthly);
public sealed record MaintenanceAnalytics(int Year, IReadOnlyList<int> Years, AnalyticsKpis Kpis,
    IReadOnlyList<MonthlyAnalytics> Monthly, IReadOnlyList<MachineAnalytics> Machines,
    IReadOnlyList<HourAnalytics> ByHour, IReadOnlyList<ComplianceAnalytics> Compliance,
    IReadOnlyList<ShiftAnalytics> ByShift, IReadOnlyList<PartUsageAnalytics> TopParts,
    IReadOnlyList<ModuleAnalytics> Modules, IReadOnlyList<SolutionTimeByMachine> SolutionTimes);

public interface IAnalyticsReader
{
    Task<MaintenanceAnalytics> GetMaintenanceAsync(int? year, CancellationToken cancellationToken);
    Task<CorrectiveMaintenanceOkr> GetCorrectiveMaintenanceOkrAsync(int baselineYear, int comparisonYear,
        int throughMonth, string maintenanceType, CancellationToken cancellationToken);
}
