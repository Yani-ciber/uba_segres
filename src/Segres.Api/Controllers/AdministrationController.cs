using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using System.Security.Cryptography;
using Segres.Domain.Entities;
using Segres.Infrastructure.SqlServer;

namespace Segres.Api.Controllers;

[ApiController]
[Route("api/admin")]
public sealed class AdministrationController(SegresDbContext db) : ControllerBase
{
    private readonly PasswordHasher<Usuario> passwordHasher = new();
    [HttpGet("users")]
    [Authorize(Policy = "users.manage")]
    public async Task<IActionResult> Users(CancellationToken cancellationToken)
    {
        var users = await db.Usuarios.AsNoTracking().Where(x => x.EliminadoUtc == null).OrderBy(x => x.Nombre).ThenBy(x => x.Apellido)
            .Select(x => new
            {
                id = x.UsuarioId,
                username = x.NombreUsuario,
                firstName = x.Nombre,
                lastName = x.Apellido,
                email = x.Correo,
                active = x.Activo,
                mustChangePassword = x.DebeCambiarContrasena,
                roleId = x.RolId,
                roleName = x.Rol.Nombre
            }).ToListAsync(cancellationToken);
        var roles = await db.Roles.AsNoTracking().OrderBy(x => x.Nombre)
            .Select(x => new { id = x.RolId, name = x.Nombre }).ToListAsync(cancellationToken);
        return Ok(new { users, roles });
    }

    [HttpGet("roles")]
    [Authorize(Policy = "roles.manage")]
    public async Task<IActionResult> Roles(CancellationToken cancellationToken)
    {
        var roleRows = await db.Roles.AsNoTracking().OrderBy(x => x.Nombre)
            .Select(x => new { id = x.RolId, code = x.Codigo, name = x.Nombre }).ToListAsync(cancellationToken);
        var assignments = await db.RolesPermisos.AsNoTracking()
            .Join(db.Permisos.AsNoTracking(), rolePermission => rolePermission.PermisoId, permission => permission.PermisoId,
                (rolePermission, permission) => new { rolePermission.RolId, permission.Codigo })
            .ToListAsync(cancellationToken);
        var roles = roleRows.Select(role => new
        {
            role.id,
            role.code,
            role.name,
            permissions = assignments.Where(item => item.RolId == role.id).Select(item => item.Codigo).ToArray()
        }).ToArray();
        var permissions = await db.Permisos.AsNoTracking().OrderBy(x => x.Codigo)
            .Select(x => new { code = x.Codigo, name = x.Nombre }).ToListAsync(cancellationToken);
        return Ok(new { roles, permissions });
    }

    [HttpPut("users/{id:int}/role")]
    [Authorize(Policy = "users.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateUserRole(int id, [FromBody] UpdateUserRoleRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId)) return Unauthorized();
        if (id == actorId) return BadRequest(new { message = "No puedes cambiar tu propio rol desde esta pantalla." });
        var user = await db.Usuarios.SingleOrDefaultAsync(x => x.UsuarioId == id, cancellationToken);
        if (user is null) return NotFound();
        var role = await db.Roles.SingleOrDefaultAsync(x => x.RolId == request.RoleId, cancellationToken);
        if (role is null) return BadRequest(new { message = "Selecciona un rol válido." });
        var adminRoleIds = await AdministratorRoleIds(cancellationToken);
        if (adminRoleIds.Contains(user.RolId) && !adminRoleIds.Contains(role.RolId) &&
            await db.Usuarios.CountAsync(x => x.Activo && x.EliminadoUtc == null && adminRoleIds.Contains(x.RolId), cancellationToken) <= 1)
            return Conflict(new { message = "Debe quedar al menos una cuenta administradora activa." });

        var previousRoleId = user.RolId;
        user.RolId = role.RolId;
        db.EventosAuditoria.Add(Audit(actorId, "RolUsuarioActualizado", "Usuario", id.ToString(), $"Rol {previousRoleId} → {role.Nombre}."));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPut("users/{id:int}")]
    [Authorize(Policy = "users.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateUser(int id, [FromBody] UpdateUserRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId)) return Unauthorized();
        var user = await db.Usuarios.SingleOrDefaultAsync(x => x.UsuarioId == id, cancellationToken);
        if (user is null || user.EliminadoUtc is not null) return NotFound();

        var username = request.Username.Trim();
        var email = request.Email.Trim();
        if (await db.Usuarios.AnyAsync(x => x.UsuarioId != id && (x.NombreUsuario == username || x.Correo == email), cancellationToken))
            return Conflict(new { message = "Ya existe una cuenta con ese usuario o correo." });

        var oldValues = $"{user.Nombre} {user.Apellido} · {user.NombreUsuario} · {user.Correo}";
        user.Nombre = request.FirstName.Trim();
        user.Apellido = request.LastName.Trim();
        user.NombreUsuario = username;
        user.Correo = email;
        db.EventosAuditoria.Add(Audit(actorId, "UsuarioActualizado", "Usuario", id.ToString(), $"Antes: {oldValues}."));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPost("users/{id:int}/reset-password")]
    [Authorize(Policy = "users.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> ResetUserPassword(int id, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId)) return Unauthorized();
        if (id == actorId) return BadRequest(new { message = "Para cambiar tu propia contraseña, usa Mi perfil." });
        var user = await db.Usuarios.SingleOrDefaultAsync(x => x.UsuarioId == id && x.EliminadoUtc == null, cancellationToken);
        if (user is null) return NotFound();
        if (!user.Activo) return Conflict(new { message = "Activa la cuenta antes de restablecer su contraseña." });

        var temporaryPassword = CreateTemporaryPassword();
        user.HashContrasena = passwordHasher.HashPassword(user, temporaryPassword);
        user.DebeCambiarContrasena = true;
        var now = DateTime.UtcNow;
        await db.TokensRecuperacionContrasena.Where(x => x.UsuarioId == id && x.UsadoUtc == null)
            .ExecuteUpdateAsync(update => update.SetProperty(x => x.UsadoUtc, now), cancellationToken);
        db.EventosAuditoria.Add(Audit(actorId, "ContrasenaRestablecidaPorAdmin", "Usuario", id.ToString(), $"Contraseña temporal emitida para {user.NombreUsuario}; cambio requerido al ingresar."));
        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { temporaryPassword });
    }

    [HttpDelete("users/{id:int}")]
    [Authorize(Policy = "users.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> DeleteUser(int id, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId)) return Unauthorized();
        if (id == actorId) return BadRequest(new { message = "No puedes eliminar tu propia cuenta." });
        var user = await db.Usuarios.SingleOrDefaultAsync(x => x.UsuarioId == id, cancellationToken);
        if (user is null || user.EliminadoUtc is not null) return NotFound();
        var adminRoleIds = await AdministratorRoleIds(cancellationToken);
        if (user.Activo && adminRoleIds.Contains(user.RolId) &&
            await db.Usuarios.CountAsync(x => x.Activo && x.EliminadoUtc == null && adminRoleIds.Contains(x.RolId), cancellationToken) <= 1)
            return Conflict(new { message = "Debe quedar al menos una cuenta administradora activa." });

        // Retire the account without breaking foreign keys or deleting its audit/history records.
        user.Activo = false;
        user.EliminadoUtc = DateTime.UtcNow;
        db.EventosAuditoria.Add(Audit(actorId, "UsuarioEliminado", "Usuario", id.ToString(), $"Cuenta {user.NombreUsuario} dada de baja; historial conservado."));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPut("users/{id:int}/active")]
    [Authorize(Policy = "users.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateUserActive(int id, [FromBody] UpdateUserActiveRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId)) return Unauthorized();
        if (id == actorId && !request.Active) return BadRequest(new { message = "No puedes desactivar tu propia cuenta." });
        var user = await db.Usuarios.SingleOrDefaultAsync(x => x.UsuarioId == id, cancellationToken);
        if (user is null || user.EliminadoUtc is not null) return NotFound();
        var adminRoleIds = await AdministratorRoleIds(cancellationToken);
        if (user.Activo && !request.Active && adminRoleIds.Contains(user.RolId) &&
            await db.Usuarios.CountAsync(x => x.Activo && x.EliminadoUtc == null && adminRoleIds.Contains(x.RolId), cancellationToken) <= 1)
            return Conflict(new { message = "Debe quedar al menos una cuenta administradora activa." });

        user.Activo = request.Active;
        db.EventosAuditoria.Add(Audit(actorId, request.Active ? "UsuarioActivado" : "UsuarioDesactivado", "Usuario", id.ToString(), null));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPut("roles/{id:int}/permissions")]
    [Authorize(Policy = "roles.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateRolePermissions(int id, [FromBody] UpdateRolePermissionsRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId)) return Unauthorized();
        var role = await db.Roles.SingleOrDefaultAsync(x => x.RolId == id, cancellationToken);
        if (role is null) return NotFound();
        var adminRoleIds = await AdministratorRoleIds(cancellationToken);
        if (adminRoleIds.Contains(role.RolId))
            return BadRequest(new { message = "Los permisos del rol Administrador están protegidos." });

        var requestedCodes = request.PermissionCodes.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        var requested = requestedCodes.ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (requested.Any(code => code.StartsWith("mantenimientos.", StringComparison.OrdinalIgnoreCase) && !string.Equals(code, "mantenimientos.view", StringComparison.OrdinalIgnoreCase)) &&
            !requested.Contains("mantenimientos.view"))
            return BadRequest(new { message = "Para habilitar acciones de mantenimiento también debes permitir consultar esa vista." });
        if ((requested.Contains("maquinas.create") || requested.Contains("maquinas.edit")) && !requested.Contains("maquinas.view"))
            return BadRequest(new { message = "Para habilitar acciones de máquinas también debes permitir consultar esa vista." });
        if (requestedCodes.Any(code => string.Equals(code, "users.manage", StringComparison.OrdinalIgnoreCase) ||
                                       string.Equals(code, "roles.manage", StringComparison.OrdinalIgnoreCase)))
            return BadRequest(new { message = "La administración de usuarios y roles solo se concede al rol Administrador." });
        var permissionRows = await db.Permisos.Where(x => requestedCodes.Contains(x.Codigo)).ToListAsync(cancellationToken);
        if (permissionRows.Count != requestedCodes.Length)
            return BadRequest(new { message = "La selección contiene permisos desconocidos." });

        var current = await db.RolesPermisos.Where(x => x.RolId == role.RolId).ToListAsync(cancellationToken);
        var desiredIds = permissionRows.Select(x => x.PermisoId).ToHashSet();
        var currentIds = current.Select(x => x.PermisoId).ToHashSet();
        db.RolesPermisos.RemoveRange(current.Where(x => !desiredIds.Contains(x.PermisoId)));
        db.RolesPermisos.AddRange(permissionRows.Where(x => !currentIds.Contains(x.PermisoId))
            .Select(permission => new RolPermiso { RolId = role.RolId, PermisoId = permission.PermisoId }));
        db.EventosAuditoria.Add(Audit(actorId, "PermisosRolActualizados", "Rol", role.Codigo, string.Join(", ", requestedCodes)));
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPost("roles")]
    [Authorize(Policy = "roles.manage")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateRole([FromBody] CreateRoleRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId)) return Unauthorized();
        var code = request.Code.Trim().ToUpperInvariant();
        var name = request.Name.Trim();
        if (code is "ADMIN" or "ADMINISTRADOR" || name.Equals("Admin", StringComparison.OrdinalIgnoreCase) || name.Equals("Administrador", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { message = "Ese código o nombre está reservado para el rol administrador." });
        if (await db.Roles.AnyAsync(x => x.Codigo == code || x.Nombre == name, cancellationToken))
            return Conflict(new { message = "Ya existe un rol con ese código o nombre." });

        var role = new Rol { Codigo = code, Nombre = name };
        db.Roles.Add(role);
        db.EventosAuditoria.Add(Audit(actorId, "RolCreado", "Rol", code, name));
        try { await db.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException) { return Conflict(new { message = "Ya existe un rol con ese código." }); }
        return StatusCode(StatusCodes.Status201Created, new { id = role.RolId, code = role.Codigo, name = role.Nombre, permissions = Array.Empty<string>() });
    }

    private Task<int[]> AdministratorRoleIds(CancellationToken cancellationToken) => db.Roles.AsNoTracking()
        .Where(x => x.Nombre == "Administrador" || x.Nombre == "Admin")
        .Select(x => x.RolId).ToArrayAsync(cancellationToken);

    private static EventoAuditoria Audit(int actorId, string action, string entity, string key, string? detail) => new()
    {
        UsuarioId = actorId,
        Accion = action,
        Entidad = entity,
        ClaveEntidad = key,
        Detalle = detail
    };

    private static string CreateTemporaryPassword()
    {
        const string upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
        const string lower = "abcdefghijkmnopqrstuvwxyz";
        const string digits = "23456789";
        const string symbols = "!@#$%";
        const string all = upper + lower + digits + symbols;
        var characters = new char[20];
        characters[0] = upper[RandomNumberGenerator.GetInt32(upper.Length)];
        characters[1] = lower[RandomNumberGenerator.GetInt32(lower.Length)];
        characters[2] = digits[RandomNumberGenerator.GetInt32(digits.Length)];
        characters[3] = symbols[RandomNumberGenerator.GetInt32(symbols.Length)];
        for (var index = 4; index < characters.Length; index++) characters[index] = all[RandomNumberGenerator.GetInt32(all.Length)];
        for (var index = characters.Length - 1; index > 0; index--)
        {
            var swapIndex = RandomNumberGenerator.GetInt32(index + 1);
            (characters[index], characters[swapIndex]) = (characters[swapIndex], characters[index]);
        }
        return new string(characters);
    }
}

public sealed class UpdateUserRoleRequest
{
    [Range(1, int.MaxValue)] public int RoleId { get; init; }
}

public sealed class UpdateUserActiveRequest
{
    public bool Active { get; init; }
}

public sealed class UpdateUserRequest
{
    [Required, StringLength(100)] public string FirstName { get; init; } = "";
    [Required, StringLength(100)] public string LastName { get; init; } = "";
    [Required, StringLength(100)] public string Username { get; init; } = "";
    [Required, EmailAddress, StringLength(254)] public string Email { get; init; } = "";
}

public sealed class UpdateRolePermissionsRequest
{
    [Required] public string[] PermissionCodes { get; init; } = [];
}

public sealed class CreateRoleRequest
{
    [Required, RegularExpression(@"^[A-Za-z0-9_-]{2,50}$")] public string Code { get; init; } = "";
    [Required, StringLength(100, MinimumLength = 2)] public string Name { get; init; } = "";
}
