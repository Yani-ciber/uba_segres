namespace Segres.Domain.Entities;

public sealed class Feriado
{
    public DateOnly Fecha { get; set; }
    public string? Nombre { get; set; }
}
