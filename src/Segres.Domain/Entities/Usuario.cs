namespace Segres.Domain.Entities;

public sealed class Usuario
{
    public int UsuarioId { get; set; }
    public int RolId { get; set; }
    public Rol Rol { get; set; } = null!;
    public string Nombre { get; set; } = "";
    public string Apellido { get; set; } = "";
    public string Correo { get; set; } = "";
    public string NombreUsuario { get; set; } = "";
    public string? HashContrasena { get; set; }
    public bool Activo { get; set; }
    public DateTime? EliminadoUtc { get; set; }
    public bool DebeCambiarContrasena { get; set; }
    public byte[] RowVersion { get; set; } = [];
}
