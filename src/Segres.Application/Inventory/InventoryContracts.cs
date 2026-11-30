namespace Segres.Application.Inventory;

public sealed record InventoryListItem(int Id, string Code, string Name, string Unit, decimal? UnitCost, string Currency, bool Active, string? SourceDescription);
public sealed record InventoryPage(IReadOnlyList<InventoryListItem> Items, int Page, int PageSize, int Total, bool BalancesAvailable);

public interface IInventoryReader
{
    Task<InventoryPage> SearchAsync(string? search, int page, int pageSize, CancellationToken cancellationToken);
}
