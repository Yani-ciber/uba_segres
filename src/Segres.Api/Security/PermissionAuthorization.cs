using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Segres.Infrastructure.SqlServer;

namespace Segres.Api.Security;

public sealed record PermissionRequirement(string Code) : IAuthorizationRequirement;

public sealed class PermissionAuthorizationHandler(SegresDbContext db)
    : AuthorizationHandler<PermissionRequirement>
{
    protected override async Task HandleRequirementAsync(
        AuthorizationHandlerContext context,
        PermissionRequirement requirement)
    {
        if (!int.TryParse(context.User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return;
        var cancellationToken = (context.Resource as HttpContext)?.RequestAborted ?? CancellationToken.None;
        var granted = await (from user in db.Usuarios.AsNoTracking()
                             join rolePermission in db.RolesPermisos.AsNoTracking() on user.RolId equals rolePermission.RolId
                             join permission in db.Permisos.AsNoTracking() on rolePermission.PermisoId equals permission.PermisoId
                             where user.UsuarioId == userId && user.Activo && user.EliminadoUtc == null && permission.Codigo == requirement.Code
                             select user.UsuarioId).AnyAsync(cancellationToken);
        if (granted) context.Succeed(requirement);
    }
}

public static class PermissionCatalog
{
    public static readonly string[] Codes =
    [
        "dashboard.view",
        "mantenimientos.view", "mantenimientos.create", "mantenimientos.edit", "mantenimientos.delete", "mantenimientos.import",
        "maquinas.view", "maquinas.create", "maquinas.edit",
        "inventario.view", "costos.view", "operaciones.view", "graficas.view", "facturacion.view", "calendario.view",
        "users.manage", "roles.manage", "catalogos.manage", "turnos.manage"
    ];
}
