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
public sealed record MaintenanceAnalytics(int Year, IReadOnlyList<int> Years, AnalyticsKpis Kpis,
    IReadOnlyList<MonthlyAnalytics> Monthly, IReadOnlyList<MachineAnalytics> Machines,
    IReadOnlyList<HourAnalytics> ByHour, IReadOnlyList<ComplianceAnalytics> Compliance,
    IReadOnlyList<ShiftAnalytics> ByShift, IReadOnlyList<PartUsageAnalytics> TopParts,
    IReadOnlyList<ModuleAnalytics> Modules, IReadOnlyList<SolutionTimeByMachine> SolutionTimes);

public interface IAnalyticsReader
{
    Task<MaintenanceAnalytics> GetMaintenanceAsync(int? year, CancellationToken cancellationToken);
}
