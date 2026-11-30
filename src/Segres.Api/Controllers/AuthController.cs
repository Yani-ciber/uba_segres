using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using System.Text;
using System.Net;
using System.Net.Mail;
using Segres.Domain.Entities;
using Segres.Infrastructure.SqlServer;
using Segres.Application.Security;

namespace Segres.Api.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController(ICredentialService credentials, IAntiforgery antiforgery, SegresDbContext db, IConfiguration configuration, ILogger<AuthController> logger) : ControllerBase
{
    private readonly PasswordHasher<Usuario> passwordHasher = new();
    [AllowAnonymous]
    [HttpGet("csrf")]
    public IActionResult GetCsrfToken()
    {
        var tokens = antiforgery.GetAndStoreTokens(HttpContext);
        return Ok(new { token = tokens.RequestToken });
    }

    [AllowAnonymous]
    [EnableRateLimiting("login")]
    [ValidateAntiForgeryToken]
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request, CancellationToken cancellationToken)
    {
        var user = await credentials.SignInAsync(request.Username, request.Password, cancellationToken);
        if (user is null) return Unauthorized(new ProblemDetails { Status = 401, Title = "Usuario o contraseña no válidos." });

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString(System.Globalization.CultureInfo.InvariantCulture)),
            new(ClaimTypes.Name, user.Username),
            new("display_name", user.DisplayName),
            new("role_name", user.RoleName),
            new(ClaimTypes.Role, user.RoleCode),
            new("credential_version", user.CredentialVersion)
        };
        var canReviewRegistrations = user.Permissions.Contains("users.manage", StringComparer.OrdinalIgnoreCase);
        claims.Add(new Claim("can_review_registrations", canReviewRegistrations ? "true" : "false"));
        claims.AddRange(user.Permissions.Select(permission => new Claim("permission", permission)));
        if (user.MustChangePassword) claims.Add(new Claim("must_change_password", "true"));
        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme));
        await HttpContext.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, principal,
            new AuthenticationProperties { IsPersistent = false, AllowRefresh = true });
        return Ok(new { user.Id, user.Username, user.DisplayName, role = user.RoleName, user.MustChangePassword, canReviewRegistrations, permissions = user.Permissions });
    }

    [HttpGet("me")]
    public async Task<IActionResult> Me(CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
        var account = await db.Usuarios.AsNoTracking().Where(x => x.UsuarioId == userId && x.Activo && x.EliminadoUtc == null)
            .Select(x => new { x.RolId, x.NombreUsuario, x.Nombre, x.Apellido, Role = x.Rol.Nombre })
            .SingleOrDefaultAsync(cancellationToken);
        if (account is null) return Unauthorized();
        var permissions = await (from rolePermission in db.RolesPermisos.AsNoTracking()
                                 join permission in db.Permisos.AsNoTracking() on rolePermission.PermisoId equals permission.PermisoId
                                 where rolePermission.RolId == account.RolId
                                 select permission.Codigo).ToArrayAsync(cancellationToken);
        return Ok(new
        {
            id = userId.ToString(System.Globalization.CultureInfo.InvariantCulture),
            username = account.NombreUsuario,
            displayName = $"{account.Nombre} {account.Apellido}".Trim(),
            role = account.Role,
            mustChangePassword = User.HasClaim("must_change_password", "true"),
            canReviewRegistrations = permissions.Contains("users.manage", StringComparer.OrdinalIgnoreCase),
            permissions
        });
    }

    [HttpGet("profile-photo")]
    public async Task<IActionResult> ProfilePhoto(CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
        var profile = await db.PerfilesUsuario.AsNoTracking().SingleOrDefaultAsync(x => x.UsuarioId == userId, cancellationToken);
        Response.Headers.CacheControl = "private, no-store";
        return profile?.Foto is { Length: > 0 } photo
            ? File(photo, profile.ContentType)
            : NoContent();
    }

    [ValidateAntiForgeryToken]
    [HttpPost("profile-photo")]
    [RequestSizeLimit(2_100_000)]
    public async Task<IActionResult> UpdateProfilePhoto([FromForm] IFormFile photo, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
        if (photo is null || photo.Length is < 1 or > 2_000_000) return BadRequest(new { message = "La imagen debe pesar menos de 2 MB." });
        var bytes = new byte[checked((int)photo.Length)];
        await using (var stream = photo.OpenReadStream()) await stream.ReadExactlyAsync(bytes, cancellationToken);
        var contentType = DetectImageType(bytes);
        if (contentType is null) return BadRequest(new { message = "Usa una imagen JPG, PNG o WebP válida." });
        var userExists = await db.Usuarios.AnyAsync(x => x.UsuarioId == userId, cancellationToken);
        if (!userExists) return Unauthorized();
        var profile = await db.PerfilesUsuario.SingleOrDefaultAsync(x => x.UsuarioId == userId, cancellationToken);
        if (profile is null) db.PerfilesUsuario.Add(new PerfilUsuario { UsuarioId = userId, Foto = bytes, ContentType = contentType, ActualizadoUtc = DateTime.UtcNow });
        else { profile.Foto = bytes; profile.ContentType = contentType; profile.ActualizadoUtc = DateTime.UtcNow; }
        db.EventosAuditoria.Add(new EventoAuditoria { UsuarioId = userId, Accion = "FotoPerfilActualizada", Entidad = "Usuario", ClaveEntidad = userId.ToString(System.Globalization.CultureInfo.InvariantCulture) });
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [ValidateAntiForgeryToken]
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
        if (request.NewPassword.Length < 10 || request.NewPassword.Length > 128 || !HasPasswordComplexity(request.NewPassword))
            return BadRequest(new { message = "Usa al menos 10 caracteres, con mayúscula, minúscula y número." });
        var user = await db.Usuarios.SingleOrDefaultAsync(x => x.UsuarioId == userId && x.Activo && x.EliminadoUtc == null, cancellationToken);
        if (user?.HashContrasena is not { Length: > 0 } hash || !VerifyPassword(user, hash, request.CurrentPassword))
            return BadRequest(new { message = "La contraseña actual no es correcta." });
        user.HashContrasena = passwordHasher.HashPassword(user, request.NewPassword);
        user.DebeCambiarContrasena = false;
        db.EventosAuditoria.Add(new EventoAuditoria { UsuarioId = userId, Accion = "ContrasenaCambiada", Entidad = "Usuario", ClaveEntidad = userId.ToString(System.Globalization.CultureInfo.InvariantCulture) });
        await db.SaveChangesAsync(cancellationToken);
        var claims = User.Claims.Where(claim => claim.Type != "must_change_password" && claim.Type != "credential_version").ToList();
        claims.Add(new Claim("credential_version", Convert.ToBase64String(user.RowVersion)));
        await HttpContext.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme,
            new ClaimsPrincipal(new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme)),
            new AuthenticationProperties { IsPersistent = false, AllowRefresh = true });
        return NoContent();
    }

    [AllowAnonymous]
    [EnableRateLimiting("login")]
    [ValidateAntiForgeryToken]
    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterRequest request, CancellationToken cancellationToken)
    {
        var username = request.Username.Trim();
        var email = request.Email.Trim().ToLowerInvariant();
        if (request.Password.Length < 10 || request.Password.Length > 128 || !HasPasswordComplexity(request.Password))
            return BadRequest(new { message = "Usa al menos 10 caracteres, con mayúscula, minúscula y número." });
        if (string.IsNullOrWhiteSpace(request.FirstName) || string.IsNullOrWhiteSpace(request.LastName) || username.Length is < 3 or > 100 || !new EmailAddressAttribute().IsValid(email))
            return BadRequest(new { message = "Revisa los datos ingresados." });
        var accountExists = await db.Usuarios.AnyAsync(x => x.Correo == email || x.NombreUsuario == username, cancellationToken);
        var requestExists = await db.SolicitudesRegistro.AnyAsync(x => x.Correo == email || x.NombreUsuario == username, cancellationToken);
        if (accountExists || requestExists)
            return Conflict(new { message = "No se creó una nueva solicitud: ese usuario o correo ya está registrado o tiene una solicitud pendiente. Verifica los datos o pide al administrador que revise el acceso existente." });
        var requestRow = new SolicitudRegistro
        {
            Nombre = request.FirstName.Trim(), Apellido = request.LastName.Trim(), Correo = email,
            NombreUsuario = username, CreadoUtc = DateTime.UtcNow
        };
        requestRow.HashContrasena = new PasswordHasher<SolicitudRegistro>().HashPassword(requestRow, request.Password);
        db.SolicitudesRegistro.Add(requestRow);
        db.EventosAuditoria.Add(new EventoAuditoria { Accion = "RegistroSolicitado", Entidad = "SolicitudRegistro", ClaveEntidad = username });
        await db.SaveChangesAsync(cancellationToken);
        return Accepted(new { message = "Solicitud recibida. Un administrador debe aprobar la cuenta antes de que puedas ingresar." });
    }

    [AllowAnonymous]
    [EnableRateLimiting("login")]
    [ValidateAntiForgeryToken]
    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequest request, CancellationToken cancellationToken)
    {
        var mail = configuration.GetSection("Email");
        if (string.IsNullOrWhiteSpace(mail["Host"]) || string.IsNullOrWhiteSpace(mail["From"]))
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "La recuperación por correo todavía no está configurada. Contacta al administrador." });
        var email = request.Email.Trim().ToLowerInvariant();
        var user = await db.Usuarios.SingleOrDefaultAsync(x => x.Activo && x.EliminadoUtc == null && x.Correo == email, cancellationToken);
        if (user is null) return Accepted(new { message = "Si existe una cuenta activa con ese correo, recibirá instrucciones." });
        var rawToken = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var now = DateTime.UtcNow;
        await db.TokensRecuperacionContrasena.Where(x => x.UsuarioId == user.UsuarioId && x.UsadoUtc == null)
            .ExecuteUpdateAsync(update => update.SetProperty(x => x.UsadoUtc, now), cancellationToken);
        var recoveryToken = new TokenRecuperacionContrasena
        {
            UsuarioId = user.UsuarioId, TokenHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(rawToken))),
            ExpiraUtc = DateTime.UtcNow.AddMinutes(30), CreadoUtc = DateTime.UtcNow
        };
        db.TokensRecuperacionContrasena.Add(recoveryToken);
        db.EventosAuditoria.Add(new EventoAuditoria { UsuarioId = user.UsuarioId, Accion = "RecuperacionSolicitada", Entidad = "Usuario", ClaveEntidad = user.UsuarioId.ToString(System.Globalization.CultureInfo.InvariantCulture) });
        await db.SaveChangesAsync(cancellationToken);
        var frontend = configuration["PublicAppUrl"]?.TrimEnd('/') ?? "http://localhost:5173";
        var link = $"{frontend}/?resetToken={Uri.EscapeDataString(rawToken)}";
        try
        {
            using var message = new MailMessage(mail["From"]!, email, "Recuperar contraseña de SEGRES", $"Usa este enlace antes de 30 minutos para crear una contraseña nueva: {link}") { IsBodyHtml = false };
            using var smtp = new SmtpClient(mail["Host"]!, int.TryParse(mail["Port"], out var port) ? port : 587)
            {
                EnableSsl = !bool.TryParse(mail["EnableSsl"], out var ssl) || ssl,
                Credentials = string.IsNullOrWhiteSpace(mail["Username"]) ? CredentialCache.DefaultNetworkCredentials : new NetworkCredential(mail["Username"], mail["Password"])
            };
            await smtp.SendMailAsync(message, cancellationToken);
        }
        catch (Exception exception) when (exception is SmtpException or InvalidOperationException or FormatException or ArgumentException)
        {
            recoveryToken.UsadoUtc = DateTime.UtcNow;
            await db.SaveChangesAsync(cancellationToken);
            logger.LogError(exception, "No se pudo enviar el correo de recuperación.");
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "No se pudo enviar el correo. Contacta al administrador." });
        }
        return Accepted(new { message = "Si existe una cuenta activa con ese correo, recibirá instrucciones." });
    }

    [AllowAnonymous]
    [ValidateAntiForgeryToken]
    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest request, CancellationToken cancellationToken)
    {
        if (request.Password.Length < 10 || request.Password.Length > 128 || !HasPasswordComplexity(request.Password))
            return BadRequest(new { message = "Usa al menos 10 caracteres, con mayúscula, minúscula y número." });
        try { _ = WebEncoders.Base64UrlDecode(request.Token); }
        catch (FormatException) { return BadRequest(new { message = "El enlace no es válido o venció." }); }
        var tokenHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(request.Token)));
        var token = await db.TokensRecuperacionContrasena.FirstOrDefaultAsync(x => x.TokenHash == tokenHash && x.UsadoUtc == null && x.ExpiraUtc > DateTime.UtcNow, cancellationToken);
        if (token is null) return BadRequest(new { message = "El enlace no es válido o venció." });
        var user = await db.Usuarios.SingleOrDefaultAsync(x => x.UsuarioId == token.UsuarioId && x.Activo && x.EliminadoUtc == null, cancellationToken);
        if (user is null) return BadRequest(new { message = "El enlace no es válido o venció." });
        user.HashContrasena = passwordHasher.HashPassword(user, request.Password);
        user.DebeCambiarContrasena = false;
        token.UsadoUtc = DateTime.UtcNow;
        db.EventosAuditoria.Add(new EventoAuditoria { UsuarioId = user.UsuarioId, Accion = "ContrasenaRestablecida", Entidad = "Usuario", ClaveEntidad = user.UsuarioId.ToString(System.Globalization.CultureInfo.InvariantCulture) });
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpGet("registration-requests")]
    [Authorize(Policy = "users.manage")]
    public async Task<IActionResult> RegistrationRequests(CancellationToken cancellationToken)
    {
        var requests = await db.SolicitudesRegistro.AsNoTracking().OrderBy(x => x.CreadoUtc)
            .Select(x => new { id = x.SolicitudRegistroId, firstName = x.Nombre, lastName = x.Apellido, email = x.Correo, username = x.NombreUsuario, createdUtc = x.CreadoUtc }).ToListAsync(cancellationToken);
        var roles = await db.Roles.AsNoTracking().OrderBy(x => x.Nombre).Select(x => new { id = x.RolId, name = x.Nombre }).ToListAsync(cancellationToken);
        return Ok(new { requests, roles });
    }

    [ValidateAntiForgeryToken]
    [HttpPost("registration-requests/{id:long}/approve")]
    [Authorize(Policy = "users.manage")]
    public async Task<IActionResult> ApproveRegistration(long id, [FromBody] ApproveRegistrationRequest request, CancellationToken cancellationToken)
    {
        var pending = await db.SolicitudesRegistro.SingleOrDefaultAsync(x => x.SolicitudRegistroId == id, cancellationToken);
        if (pending is null) return NotFound();
        var role = await db.Roles.SingleOrDefaultAsync(x => x.RolId == request.RoleId, cancellationToken);
        if (role is null) return BadRequest(new { message = "Selecciona un rol válido." });
        if (await db.Usuarios.AnyAsync(x => x.Correo == pending.Correo || x.NombreUsuario == pending.NombreUsuario, cancellationToken))
            return Conflict(new { message = "El usuario o correo ya existe. Revisa la solicitud antes de aprobarla." });
        var user = new Usuario
        {
            RolId = role.RolId, Nombre = pending.Nombre, Apellido = pending.Apellido, Correo = pending.Correo,
            NombreUsuario = pending.NombreUsuario, HashContrasena = pending.HashContrasena, Activo = true, DebeCambiarContrasena = false
        };
        db.Usuarios.Add(user);
        db.SolicitudesRegistro.Remove(pending);
        db.EventosAuditoria.Add(new EventoAuditoria
        {
            UsuarioId = int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var adminId) ? adminId : null,
            Accion = "RegistroAprobado", Entidad = "Usuario", ClaveEntidad = pending.NombreUsuario,
            Detalle = $"Cuenta aprobada con rol {role.Codigo}."
        });
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [ValidateAntiForgeryToken]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return NoContent();
    }

    private bool VerifyPassword(Usuario user, string hash, string password)
    {
        if (hash.StartsWith("AQAAAA", StringComparison.Ordinal))
            return passwordHasher.VerifyHashedPassword(user, hash, password) != PasswordVerificationResult.Failed;
        if (hash.Length != 64 || !hash.All(Uri.IsHexDigit)) return false;
        try
        {
            var expected = Convert.FromHexString(hash);
            var actual = SHA256.HashData(Encoding.UTF8.GetBytes(password));
            return CryptographicOperations.FixedTimeEquals(expected, actual);
        }
        catch (FormatException) { return false; }
    }

    private static bool HasPasswordComplexity(string password) => password.Any(char.IsUpper) && password.Any(char.IsLower) && password.Any(char.IsDigit);

    private static string? DetectImageType(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF) return "image/jpeg";
        if (bytes.Length >= 8 && bytes[..8].SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })) return "image/png";
        if (bytes.Length >= 12 && bytes[..4].SequenceEqual("RIFF"u8) && bytes.Slice(8, 4).SequenceEqual("WEBP"u8)) return "image/webp";
        return null;
    }
}

public sealed class LoginRequest
{
    [Required, StringLength(254)] public string Username { get; init; } = "";
    [Required, StringLength(256, MinimumLength = 1)] public string Password { get; init; } = "";
}

public sealed class ChangePasswordRequest
{
    [Required, StringLength(256)] public string CurrentPassword { get; init; } = "";
    [Required, StringLength(128, MinimumLength = 10)] public string NewPassword { get; init; } = "";
}

public sealed class RegisterRequest
{
    [Required, StringLength(100)] public string FirstName { get; init; } = "";
    [Required, StringLength(100)] public string LastName { get; init; } = "";
    [Required, EmailAddress, StringLength(254)] public string Email { get; init; } = "";
    [Required, StringLength(100, MinimumLength = 3)] public string Username { get; init; } = "";
    [Required, StringLength(128, MinimumLength = 10)] public string Password { get; init; } = "";
}

public sealed class ForgotPasswordRequest
{
    [Required, EmailAddress, StringLength(254)] public string Email { get; init; } = "";
}

public sealed class ResetPasswordRequest
{
    [Required, StringLength(128)] public string Token { get; init; } = "";
    [Required, StringLength(128, MinimumLength = 10)] public string Password { get; init; } = "";
}

public sealed class ApproveRegistrationRequest
{
    [Range(1, int.MaxValue)] public int RoleId { get; init; }
}
