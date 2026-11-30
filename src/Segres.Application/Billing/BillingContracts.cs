using Segres.Application.Machines;

namespace Segres.Application.Billing;

public sealed record CostListItem(long Id, string? Report, string Machine, DateTime? ServiceDate, decimal Amount, string Currency);
public sealed record CostLine(string Concept, decimal Amount);
public sealed record CostDetail(CostListItem Cost, IReadOnlyList<CostLine> Lines);

public interface IBillingReader
{
    Task<PageResult<CostListItem>> SearchAsync(string? search, int page, int pageSize, CancellationToken cancellationToken);
    Task<CostDetail?> GetDetailAsync(long id, CancellationToken cancellationToken);
}
