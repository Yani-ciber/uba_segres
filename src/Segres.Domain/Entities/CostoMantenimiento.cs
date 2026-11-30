namespace Segres.Domain.Entities;

public sealed class CostoMantenimiento
{
    public long CostoMantenimientoId { get; set; }
    public long OrdenMantenimientoId { get; set; }
    public decimal Horas { get; set; }
    public decimal Importe { get; set; }
    public string Moneda { get; set; } = "PEN";
}
