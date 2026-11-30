namespace Segres.Domain.Entities;

public sealed class EventoAuditoria
{
    public long EventoAuditoriaId { get; set; }
    public int? UsuarioId { get; set; }
    public DateTime FechaUtc { get; set; }
    public string Accion { get; set; } = "";
    public string Entidad { get; set; } = "";
    public string? ClaveEntidad { get; set; }
    public string? CorrelationId { get; set; }
    public string? Detalle { get; set; }
}
