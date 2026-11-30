namespace Segres.Domain.Entities;

public sealed class Rol
{
    public int RolId { get; set; }
    public string Codigo { get; set; } = "";
    public string Nombre { get; set; } = "";
    public ICollection<RolPermiso> Permisos { get; set; } = new List<RolPermiso>();
}
