namespace Segres.Domain.Entities;

public sealed class OrdenMantenimiento
{
    public long OrdenMantenimientoId { get; set; }
    public string Codigo { get; set; } = "";
    public string? ReporteOrigen { get; set; }
    public int MaquinaId { get; set; }
    public int? TipoMantenimientoId { get; set; }
    public int? SeveridadId { get; set; }
    public string Estado { get; set; } = "Registrado";
    public DateTime? FechaSolicitud { get; set; }
    public DateTime RegistradoUtc { get; set; }
    public DateTime? FechaInicio { get; set; }
    public TimeOnly? HoraReinicio { get; set; }
    public DateTime? FechaFin { get; set; }
    public long? ContadorInicial { get; set; }
    public long? ContadorFinal { get; set; }
    public string? Falla { get; set; }
    public string? FallaEncontrada { get; set; }
    public string? AccionCorrectiva { get; set; }
    public string? Solucion { get; set; }
    public string? Observacion { get; set; }
    public string? Turno { get; set; }
    public string? TipoOrigen { get; set; }
    public string? DiaSemanaOrigen { get; set; }
    public string? CriticidadOrigen { get; set; }
    public string? SerieOrigen { get; set; }
    public string? ModeloOrigen { get; set; }
    public string? RepuestosOrigen { get; set; }
    public string? AtencionOrigen { get; set; }
    public string? TotalTiempoOrigen { get; set; }
    public string? TSolOrigen { get; set; }
    public byte[] RowVersion { get; set; } = [];
}
