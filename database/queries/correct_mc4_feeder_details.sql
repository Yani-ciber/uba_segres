/*
   Obsoleto: este archivo agrupaba feeders distintos y ya no debe ejecutarse.
   Usa split_mc4_feeder_modules.sql, que los separa sin asignar encabezados ambiguos.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51310, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

THROW 51313, 'Este script agrupaba feeders distintos y quedo obsoleto. Ejecuta split_mc4_feeder_modules.sql.', 1;

DECLARE @MachineId int, @MachineCount int, @ModuleId int, @ModuleCount int;
SELECT @MachineCount = COUNT(*), @MachineId = MAX(MaquinaId)
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'MC4'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'MC4';

IF @MachineCount <> 1
    THROW 51311, 'No se encontro una maquina unica MC4.', 1;

SELECT @ModuleCount = COUNT(*), @ModuleId = MAX(ModuloId)
FROM maintenance.Modulo
WHERE MaquinaId = @MachineId
  AND Activo = 1
  AND UPPER(LTRIM(RTRIM(Nombre))) = N'MXI - FEEDER 1, STATION BLANK Y 3';

IF @ModuleCount <> 1
    THROW 51312, 'Debe existir exactamente un MXI - Feeder 1, station blank y 3 activo para MC4.', 1;

DECLARE @Aliases TABLE (Alias nvarchar(160) PRIMARY KEY, EsCanonico bit NOT NULL);
INSERT @Aliases(Alias, EsCanonico) VALUES
    (N'MXI - Feeder 1, station blank y 3', 1),
    (N'MXI - Feeder 01', 0),
    (N'MXI - Feeder 01 / 02', 0),
    (N'MXI - Feeder 01 / 03', 0),
    (N'MXI - Feeder 03', 0),
    (N'MXI - Feeder 1', 0);

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE detail
    SET NombreModulo = N'MXI - Feeder 1, station blank y 3',
        ModuloId = @ModuleId
    FROM maintenance.DetalleModulo detail
    JOIN maintenance.OrdenMantenimiento orderRow
      ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
    WHERE orderRow.MaquinaId = @MachineId
      AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(detail.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
            N'#', N''), N'.', N''), N',', N''), N'/', N''), N'(', N''), N')', N'')) IN
            (N'MXIFEEDER1', N'MXIFEEDER01', N'MXIFEEDER0102', N'MXIFEEDER0103', N'MXIFEEDER03',
             N'MXIFEEDER1STATIONBLANKY3');

    UPDATE existingAlias
    SET ModuloId = @ModuleId,
        Activo = 1,
        EsCanonico = aliases.EsCanonico,
        Fuente = N'Normalizacion de fallas MC4'
    FROM maintenance.ModuloAlias existingAlias
    JOIN @Aliases aliases
      ON UPPER(LTRIM(RTRIM(existingAlias.Alias))) = UPPER(LTRIM(RTRIM(aliases.Alias)))
    WHERE existingAlias.MaquinaId = @MachineId;

    INSERT maintenance.ModuloAlias(MaquinaId, ModuloId, Alias, Activo, EsCanonico, Fuente)
    SELECT @MachineId, @ModuleId, aliases.Alias, 1, aliases.EsCanonico, N'Normalizacion de fallas MC4'
    FROM @Aliases aliases
    WHERE NOT EXISTS
    (
        SELECT 1 FROM maintenance.ModuloAlias existingAlias
        WHERE existingAlias.MaquinaId = @MachineId
          AND UPPER(LTRIM(RTRIM(existingAlias.Alias))) = UPPER(LTRIM(RTRIM(aliases.Alias)))
    );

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
  AND detail.NombreModulo = N'MXI - Feeder 1, station blank y 3'
ORDER BY detail.ReporteOrigen;

SELECT Alias, EsCanonico, ModuloId, Activo
FROM maintenance.ModuloAlias
WHERE MaquinaId = @MachineId AND ModuloId = @ModuleId
ORDER BY EsCanonico DESC, Alias;
