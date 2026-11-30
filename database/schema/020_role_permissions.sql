/* Seed the access matrix for existing SEGRES V2 roles. Additive and safe to rerun. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

DECLARE @PermissionCatalog TABLE (Codigo nvarchar(100) NOT NULL, Nombre nvarchar(120) NOT NULL);
INSERT INTO @PermissionCatalog(Codigo, Nombre) VALUES
    (N'dashboard.view', N'Consultar resumen'),
    (N'mantenimientos.view', N'Consultar mantenimientos'),
    (N'mantenimientos.create', N'Registrar mantenimientos'),
    (N'mantenimientos.edit', N'Editar mantenimientos'),
    (N'mantenimientos.delete', N'Eliminar mantenimientos'),
    (N'mantenimientos.import', N'Cargar mantenimientos desde Excel'),
    (N'maquinas.view', N'Consultar máquinas'),
    (N'maquinas.create', N'Registrar máquinas'),
    (N'maquinas.edit', N'Editar y activar máquinas'),
    (N'inventario.view', N'Consultar inventario'),
    (N'costos.view', N'Consultar costos'),
    (N'operaciones.view', N'Consultar operaciones y proyecciones'),
    (N'graficas.view', N'Consultar gráficas'),
    (N'facturacion.view', N'Consultar facturación'),
    (N'calendario.view', N'Consultar calendario'),
    (N'users.manage', N'Administrar usuarios'),
    (N'roles.manage', N'Administrar roles y permisos');

INSERT INTO security.Permiso(Codigo, Nombre)
SELECT catalog.Codigo, catalog.Nombre
FROM @PermissionCatalog catalog
WHERE NOT EXISTS (SELECT 1 FROM security.Permiso existing WHERE existing.Codigo = catalog.Codigo);

/* The built-in administrator role receives the full application matrix. */
INSERT INTO security.RolPermiso(RolId, PermisoId)
SELECT roleRow.RolId, permission.PermisoId
FROM security.Rol roleRow
CROSS JOIN security.Permiso permission
JOIN @PermissionCatalog catalog ON catalog.Codigo = permission.Codigo
WHERE roleRow.Nombre IN (N'Administrador', N'Admin')
  AND NOT EXISTS (SELECT 1 FROM security.RolPermiso existing WHERE existing.RolId = roleRow.RolId AND existing.PermisoId = permission.PermisoId);

/* The standard user starts with read access to the six approved views. */
INSERT INTO security.RolPermiso(RolId, PermisoId)
SELECT roleRow.RolId, permission.PermisoId
FROM security.Rol roleRow
JOIN security.Permiso permission ON permission.Codigo IN
    (N'dashboard.view', N'mantenimientos.view', N'operaciones.view', N'graficas.view', N'facturacion.view', N'calendario.view')
WHERE roleRow.Nombre = N'Usuario'
  AND NOT EXISTS (SELECT 1 FROM security.RolPermiso existing WHERE existing.RolId = roleRow.RolId AND existing.PermisoId = permission.PermisoId);

COMMIT TRANSACTION;
