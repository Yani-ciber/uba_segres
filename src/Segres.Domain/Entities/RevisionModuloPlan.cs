namespace Segres.Domain.Entities;

/// <summary>Snapshot of a recommended module inspection and its actual completion.</summary>
public sealed class RevisionModuloPlan
{
    public long RevisionModuloPlanId { get; set; }
    public int ModuloId { get; set; }
    public Modulo Modulo { get; set; } = null!;
    public DateOnly FechaRecomendada { get; set; }
    public DateOnly FechaProgramada { get; set; }
    public DateOnly? FechaRevisada { get; set; }
    public string Estado { get; set; } = "Programada";
    public string? Observacion { get; set; }
    public int CreadoPorUsuarioId { get; set; }
    public DateTime CreadoUtc { get; set; }
    public DateTime ActualizadoUtc { get; set; }
    public byte[] RowVersion { get; set; } = [];
}
