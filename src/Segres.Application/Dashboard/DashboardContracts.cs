namespace Segres.Application.Dashboard;

public sealed record DashboardSummary(
    int Machines, int Maintenances, int SpareParts, decimal MaintenanceCost, bool InventoryBalancesLoaded,
    IReadOnlyList<DashboardActivityItem> RecentActivity);

public sealed record DashboardActivityItem(string Machine, string Type, string State, string? Report, DateTime? Date);

public interface IDashboardReader
{
    Task<DashboardSummary> GetSummaryAsync(CancellationToken cancellationToken);
}
