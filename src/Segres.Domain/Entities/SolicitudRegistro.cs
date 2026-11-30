namespace Segres.Domain.Entities;

public sealed class SolicitudRegistro
{
    public long SolicitudRegistroId { get; set; }
    public string Nombre { get; set; } = "";
    public string Apellido { get; set; } = "";
    public string Correo { get; set; } = "";
    public string NombreUsuario { get; set; } = "";
    public string HashContrasena { get; set; } = "";
    public DateTime CreadoUtc { get; set; }
}
