namespace Segres.Domain.Entities;

public sealed class Repuesto
{
    public int RepuestoId { get; set; }
    public string Codigo { get; set; } = "";
    public string Nombre { get; set; } = "";
    public string Unidad { get; set; } = "unidad";
    public decimal StockMinimo { get; set; }
    public decimal? CostoUnitario { get; set; }
    public string? CostoMoneda { get; set; }
    public string? DescripcionOrigen { get; set; }
    public bool Activo { get; set; }
}
