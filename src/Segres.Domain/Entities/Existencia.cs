namespace Segres.Domain.Entities;

public sealed class Existencia
{
    public int RepuestoId { get; set; }
    public int SedeId { get; set; }
    public decimal StockActual { get; set; }
    public byte[] RowVersion { get; set; } = [];
}
