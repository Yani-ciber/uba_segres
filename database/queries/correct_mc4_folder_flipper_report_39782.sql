/*
   Correccion puntual del reporte 39782 de MC4:
   MXD - Folder / Flipper -> MXD - Folder, segun indicacion del usuario.
   No registra alias global porque la etiqueta combina dos modulos distintos.
   Conserva ReporteOrigen y Falla. Ejecutar en UBA_SEGRES_V2.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51470, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @MachineId int, @MachineCount int, @ModuleId int, @ModuleCount int, @UpdatedRows int;
SELECT @MachineCount = COUNT(*), @MachineId = MAX(MaquinaId)
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'MC4'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'MC4';

IF @MachineCount <> 1
    THROW 51471, 'No se encontro una maquina unica MC4.', 1;

SELECT @ModuleCount = COUNT(*), @ModuleId = MAX(ModuloId)
FROM maintenance.Modulo
WHERE MaquinaId = @MachineId
  AND Activo = 1
  AND UPPER(LTRIM(RTRIM(Nombre))) = N'MXD - FOLDER';

IF @ModuleCount <> 1
    THROW 51472, 'Debe existir exactamente un MXD - Folder activo para MC4.', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE detail
    SET NombreModulo = N'MXD - Folder',
        ModuloId = @ModuleId
    FROM maintenance.DetalleModulo detail
    JOIN maintenance.OrdenMantenimiento orderRow
      ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
    WHERE orderRow.MaquinaId = @MachineId
      AND LTRIM(RTRIM(detail.ReporteOrigen)) = N'39782'
      AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(detail.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
            N'#', N''), N'.', N''), N',', N''), N'/', N'')) = N'MXDFOLDERFLIPPER';

    SET @UpdatedRows = @@ROWCOUNT;
    IF @UpdatedRows = 0
        THROW 51473, 'No se encontro el detalle esperado del reporte 39782 de MC4.', 1;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT detail.ReporteOrigen, machine.Nombre AS Maquina, detail.NombreModulo,
       detail.Falla, detail.ModuloId
FROM maintenance.DetalleModulo detail
JOIN maintenance.OrdenMantenimiento orderRow
  ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
JOIN core.Maquina machine ON machine.MaquinaId = orderRow.MaquinaId
WHERE orderRow.MaquinaId = @MachineId
  AND LTRIM(RTRIM(detail.ReporteOrigen)) = N'39782';
