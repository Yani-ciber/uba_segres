/* Adds catalog administration for holidays, sites and machine modules. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (SELECT 1 FROM security.Permiso WHERE Codigo=N'catalogos.manage')
    INSERT security.Permiso(Codigo, Nombre) VALUES (N'catalogos.manage', N'Administrar feriados, sedes y módulos');

INSERT security.RolPermiso(RolId, PermisoId)
SELECT r.RolId, p.PermisoId
FROM security.Rol r
CROSS JOIN security.Permiso p
WHERE r.Nombre IN (N'Administrador', N'Admin')
  AND p.Codigo=N'catalogos.manage'
  AND NOT EXISTS (SELECT 1 FROM security.RolPermiso rp WHERE rp.RolId=r.RolId AND rp.PermisoId=p.PermisoId);

COMMIT TRANSACTION;
