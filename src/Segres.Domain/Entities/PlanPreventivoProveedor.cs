namespace Segres.Domain.Entities;

public sealed class PlanPreventivoProveedor
{
    public long PlanPreventivoProveedorId { get; set; }
    public int MaquinaId { get; set; }
    public Maquina Maquina { get; set; } = null!;
    public string Proveedor { get; set; } = "";
    public DateOnly FechaProgramada { get; set; }
    public TimeOnly HoraProgramada { get; set; } = new(9, 0);
    public string? Observacion { get; set; }
    public string Estado { get; set; } = "Programado";
    public long? OrdenMantenimientoId { get; set; }
    public OrdenMantenimiento? OrdenMantenimiento { get; set; }
    public int CreadoPorUsuarioId { get; set; }
    public DateTime CreadoUtc { get; set; }
    public DateTime ActualizadoUtc { get; set; }
    public byte[] RowVersion { get; set; } = [];
}
