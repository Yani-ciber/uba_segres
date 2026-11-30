namespace Segres.Application.Calendar;

public sealed record CalendarEvent(long Id, DateTime Date, string Machine, string Type, string Severity, string State, string? Failure, string? Report);

public interface ICalendarReader
{
    Task<IReadOnlyList<CalendarEvent>> GetMonthAsync(int year, int month, int? machineId, string? type, CancellationToken cancellationToken);
    Task<IReadOnlyList<CalendarEvent>> GetYearAsync(int year, int? machineId, string? type, CancellationToken cancellationToken);
}
