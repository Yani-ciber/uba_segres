namespace Segres.Domain.Entities;

public sealed class DetalleCosto
{
    public long DetalleCostoId { get; set; }
    public long CostoMantenimientoId { get; set; }
    public string Concepto { get; set; } = "";
    public decimal Importe { get; set; }
}
