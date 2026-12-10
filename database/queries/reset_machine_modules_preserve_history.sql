/*
   Reinicia maintenance.Modulo conservando el historial.
   - Hace una copia recuperable de los modulos, alias y vinculos de detalles.
   - Desvincula DetalleModulo.ModuloId, sin borrar fallas, acciones ni reportes.
   - Borra los alias y las filas de maintenance.Modulo.
   - No modifica OrdenMantenimiento, PiezaInstalada ni CatalogoModulo.

   Ejecutar una sola vez en UBA_SEGRES_V2. Todo se revierte si hay un error.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51100, 'Base de datos incorrecta. Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

IF OBJECT_ID(N'maintenance.Modulo_ResetBackup_20261209', N'U') IS NOT NULL
   OR OBJECT_ID(N'maintenance.ModuloAlias_ResetBackup_20261209', N'U') IS NOT NULL
   OR OBJECT_ID(N'maintenance.DetalleModuloVinculos_ResetBackup_20261209', N'U') IS NOT NULL
    THROW 51101, 'Ya existe una copia de este reinicio. No se sobrescribio; revisa las tablas de respaldo.', 1;

IF EXISTS (SELECT 1 FROM maintenance.PiezaInstalada WHERE ModuloId IS NOT NULL)
    THROW 51102, 'Hay piezas instaladas vinculadas a modulos. Se cancelo el reinicio para proteger esas relaciones.', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    SELECT *
    INTO maintenance.Modulo_ResetBackup_20261209
    FROM maintenance.Modulo;

    SELECT *
    INTO maintenance.ModuloAlias_ResetBackup_20261209
    FROM maintenance.ModuloAlias;

    SELECT DetalleModuloId, ModuloId
    INTO maintenance.DetalleModuloVinculos_ResetBackup_20261209
    FROM maintenance.DetalleModulo
    WHERE ModuloId IS NOT NULL;

    UPDATE maintenance.DetalleModulo
    SET ModuloId = NULL
    WHERE ModuloId IS NOT NULL;

    DELETE FROM maintenance.ModuloAlias;
    DELETE FROM maintenance.Modulo;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT N'maintenance.Modulo' AS Tabla, COUNT_BIG(*) AS RegistrosRestantes
FROM maintenance.Modulo
UNION ALL
SELECT N'maintenance.ModuloAlias', COUNT_BIG(*)
FROM maintenance.ModuloAlias
UNION ALL
SELECT N'DetalleModulo aun vinculado', COUNT_BIG(*)
FROM maintenance.DetalleModulo
WHERE ModuloId IS NOT NULL
UNION ALL
SELECT N'DetalleModulo conservado', COUNT_BIG(*)
FROM maintenance.DetalleModulo
UNION ALL
SELECT N'PiezaInstalada vinculada', COUNT_BIG(*)
FROM maintenance.PiezaInstalada
WHERE ModuloId IS NOT NULL;

SELECT N'Respaldos creados' AS Resultado,
       N'Modulo_ResetBackup_20261209, ModuloAlias_ResetBackup_20261209, DetalleModuloVinculos_ResetBackup_20261209' AS Tablas;
