namespace Segres.Domain.Entities;

public sealed class Severidad
{
    public int SeveridadId { get; set; }
    public string Codigo { get; set; } = "";
    public string Nombre { get; set; } = "";
    public byte Orden { get; set; }
}
