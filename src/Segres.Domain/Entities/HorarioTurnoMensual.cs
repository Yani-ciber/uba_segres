namespace Segres.Domain.Entities;

public sealed class HorarioTurnoMensual
{
    public long HorarioTurnoMensualId { get; set; }
    public int Anio { get; set; }
    public int Mes { get; set; }
    public int DiaSemana { get; set; } // ISO: Monday=1 ... Sunday=7
    public string CodigoTurno { get; set; } = "";
    public string NombreTurno { get; set; } = "";
    public TimeOnly HoraInicio { get; set; }
    public TimeOnly HoraFin { get; set; }
    public bool TerminaDiaSiguiente { get; set; }
    public bool Activo { get; set; }
    public int ActualizadoPorUsuarioId { get; set; }
    public DateTime ActualizadoUtc { get; set; }
    public byte[] RowVersion { get; set; } = [];
}
