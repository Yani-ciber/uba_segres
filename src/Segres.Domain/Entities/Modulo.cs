namespace Segres.Domain.Entities;

public sealed class Modulo
{
    public int ModuloId { get; set; }
    public int MaquinaId { get; set; }
    public Maquina? Maquina { get; set; }
    public string? Codigo { get; set; }
    public string Nombre { get; set; } = "";
    public bool Activo { get; set; }
}
