namespace Segres.Domain.Entities;

public sealed class RegistroSinOperador
{
    public long RegistroSinOperadorId { get; set; }
    public int MaquinaId { get; set; }
    public Maquina Maquina { get; set; } = null!;
    public DateOnly Fecha { get; set; }
    public string CodigoTurno { get; set; } = "";
    public decimal HorasAfectadas { get; set; }
    public string Motivo { get; set; } = "";
    public string? Observacion { get; set; }
    public bool Anulado { get; set; }
    public int RegistradoPorUsuarioId { get; set; }
    public DateTime RegistradoUtc { get; set; }
    public int? AnuladoPorUsuarioId { get; set; }
    public DateTime? AnuladoUtc { get; set; }
    public byte[] RowVersion { get; set; } = [];
}
