/*
   Normaliza MXI - Vertical de MC4 al modulo oficial MXI - Stacker.
   Conserva ReporteOrigen y Falla, enlaza ModuloId y registra el alias.
   Ejecutar en UBA_SEGRES_V2.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51370, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @MachineId int, @MachineCount int, @ModuleId int, @ModuleCount int;
SELECT @MachineCount = COUNT(*), @MachineId = MAX(MaquinaId)
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'MC4'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'MC4';

IF @MachineCount <> 1
    THROW 51371, 'No se encontro una maquina unica MC4.', 1;

SELECT @ModuleCount = COUNT(*), @ModuleId = MAX(ModuloId)
FROM maintenance.Modulo
WHERE MaquinaId = @MachineId
  AND Activo = 1
  AND UPPER(LTRIM(RTRIM(Nombre))) = N'MXI - STACKER';

IF @ModuleCount <> 1
    THROW 51372, 'Debe existir exactamente un MXI - Stacker activo para MC4.', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE detail
    SET NombreModulo = N'MXI - Stacker',
        ModuloId = @ModuleId
    FROM maintenance.DetalleModulo detail
    JOIN maintenance.OrdenMantenimiento orderRow
      ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
    WHERE orderRow.MaquinaId = @MachineId
      AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(detail.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
            N'#', N''), N'.', N''), N',', N'')) IN (N'MXIVERTICAL', N'MXISTACKER');

    UPDATE existingAlias
    SET ModuloId = @ModuleId,
        Activo = 1,
        EsCanonico = CASE WHEN UPPER(LTRIM(RTRIM(Alias))) = N'MXI - STACKER' THEN 1 ELSE 0 END,
        Fuente = N'Normalizacion de fallas MC4'
    FROM maintenance.ModuloAlias existingAlias
    WHERE MaquinaId = @MachineId
      AND UPPER(LTRIM(RTRIM(Alias))) IN (N'MXI - VERTICAL', N'MXI - STACKER');

    IF NOT EXISTS
    (
        SELECT 1 FROM maintenance.ModuloAlias
        WHERE MaquinaId = @MachineId AND UPPER(LTRIM(RTRIM(Alias))) = N'MXI - VERTICAL'
    )
        INSERT maintenance.ModuloAlias(MaquinaId, ModuloId, Alias, Activo, EsCanonico, Fuente)
        VALUES(@MachineId, @ModuleId, N'MXI - Vertical', 1, 0, N'Normalizacion de fallas MC4');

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
  AND detail.NombreModulo = N'MXI - Stacker'
ORDER BY detail.ReporteOrigen;
