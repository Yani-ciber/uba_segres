namespace Segres.Application.Billing;

public sealed record InvoiceListItem(long Id, DateTime? Date, string? Report, TimeSpan? Arrival, TimeSpan? Departure,
    TimeOnly? RestartTime, string? Machine, string? Serial, string DayType, string? Description, decimal? HourlyRate,
    string? Time75, string? Time100, decimal Amount75, decimal Amount100, string? SolutionTime, decimal Total, string Currency);
public sealed record InvoiceRateSummary(decimal HourlyRate, int DurationMinutes, int StandbyDays, decimal Amount);
public sealed record InvoiceSummary(int Count, decimal Subtotal, decimal Tax, decimal Total, string Currency,
    IReadOnlyList<InvoiceRateSummary> RateBreakdown);
public sealed record InvoicePage(IReadOnlyList<InvoiceListItem> Items, int Page, int PageSize, int Total, InvoiceSummary Summary);

public interface IInvoiceReader
{
    Task<InvoicePage> SearchAsync(DateTime? from, DateTime? to, string? search, int page, int pageSize, CancellationToken cancellationToken);
}
