namespace Segres.Domain.Entities;

public sealed class ModuloAlias
{
    public int ModuloAliasId { get; set; }
    public int MaquinaId { get; set; }
    public int ModuloId { get; set; }
    public string Alias { get; set; } = "";
    public bool Activo { get; set; }
}
