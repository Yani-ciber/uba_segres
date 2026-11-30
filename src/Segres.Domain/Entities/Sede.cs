namespace Segres.Domain.Entities;

public sealed class Sede
{
    public int SedeId { get; set; }
    public string Codigo { get; set; } = "";
    public string Nombre { get; set; } = "";
    public bool Activa { get; set; }
}
