namespace Segres.Domain.Entities;

public sealed class PerfilUsuario
{
    public int UsuarioId { get; set; }
    public byte[] Foto { get; set; } = [];
    public string ContentType { get; set; } = "";
    public DateTime ActualizadoUtc { get; set; }
}
