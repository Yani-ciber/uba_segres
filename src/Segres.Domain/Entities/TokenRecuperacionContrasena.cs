namespace Segres.Domain.Entities;

public sealed class TokenRecuperacionContrasena
{
    public long TokenRecuperacionContrasenaId { get; set; }
    public int UsuarioId { get; set; }
    public string TokenHash { get; set; } = "";
    public DateTime ExpiraUtc { get; set; }
    public DateTime? UsadoUtc { get; set; }
    public DateTime CreadoUtc { get; set; }
}
