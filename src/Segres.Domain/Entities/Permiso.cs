namespace Segres.Domain.Entities;

public sealed class Permiso
{
    public int PermisoId { get; set; }
    public string Codigo { get; set; } = "";
    public string Nombre { get; set; } = "";
}
