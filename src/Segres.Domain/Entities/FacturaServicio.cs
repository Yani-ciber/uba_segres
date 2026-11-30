namespace Segres.Domain.Entities;

public sealed class FacturaServicio
{
    public long FacturaServicioId { get; set; }
    public DateTime? Fecha { get; set; }
    public string? Reporte { get; set; }
    public TimeSpan? HoraLlegada { get; set; }
    public TimeSpan? HoraSalida { get; set; }
    public string? Maquina { get; set; }
    public string TipoDia { get; set; } = "";
    public string? Descripcion { get; set; }
    public string? TiempoTramo75 { get; set; }
    public string? TiempoTramo100 { get; set; }
    public decimal MontoTramo75 { get; set; }
    public decimal MontoTramo100 { get; set; }
    public string? HoraSolucion { get; set; }
    public decimal MontoUsd { get; set; }
    public string Moneda { get; set; } = "USD";
    public byte[] HuellaOrigen { get; set; } = [];
}
