namespace Segres.Domain.Entities;

public sealed class CatalogoModulo
{
    public int CatalogoModuloId { get; set; }
    public string? Codigo { get; set; }
    public string Nombre { get; set; } = "";
    public bool Activo { get; set; }
    public DateTime CreadoUtc { get; set; }
}
