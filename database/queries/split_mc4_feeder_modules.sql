/*
   Separa el modulo combinado anterior de MC4 en:
   MXI - Feeder 1, MXI - Station blank y MXI - Feeder 3.
   Conserva inactivo el modulo combinado y sus detalles historicos.
   Solo clasifica detalles cuyo encabezado identifica un modulo individual.
   Ejecutar en UBA_SEGRES_V2.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51340, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @MachineId int, @MachineCount int;
SELECT @MachineCount = COUNT(*), @MachineId = MAX(MaquinaId)
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'MC4'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'MC4';

IF @MachineCount <> 1
    THROW 51341, 'No se encontro una maquina unica MC4.', 1;

DECLARE @Modules TABLE (Nombre nvarchar(120) PRIMARY KEY, ModuloId int NULL);
INSERT @Modules(Nombre) VALUES
    (N'MXI - Feeder 1'),
    (N'MXI - Station blank'),
    (N'MXI - Feeder 3');

DECLARE @Aliases TABLE
(
    Nombre nvarchar(120) NOT NULL,
    Alias nvarchar(160) NOT NULL,
    EsCanonico bit NOT NULL,
    PRIMARY KEY (Nombre, Alias)
);
INSERT @Aliases(Nombre, Alias, EsCanonico) VALUES
    (N'MXI - Feeder 1', N'MXI - Feeder 1', 1),
    (N'MXI - Feeder 1', N'MXI - Feeder 01', 0),
    (N'MXI - Station blank', N'MXI - Station blank', 1),
    (N'MXI - Station blank', N'MXI - Feeder 2', 0),
    (N'MXI - Station blank', N'MXI - Feeder 02', 0),
    (N'MXI - Feeder 3', N'MXI - Feeder 3', 1),
    (N'MXI - Feeder 3', N'MXI - Feeder 03', 0);

BEGIN TRY
    BEGIN TRANSACTION;

    IF EXISTS
    (
        SELECT 1
        FROM maintenance.Modulo module
        JOIN @Modules wanted ON UPPER(LTRIM(RTRIM(module.Nombre))) = UPPER(wanted.Nombre)
        WHERE module.MaquinaId = @MachineId
        GROUP BY module.Nombre
        HAVING COUNT(*) > 1
    )
        THROW 51342, 'Hay nombres duplicados entre los modulos Feeder de MC4; revisalos antes de continuar.', 1;

    INSERT maintenance.Modulo(MaquinaId, Codigo, Nombre, Activo)
    SELECT @MachineId, NULL, wanted.Nombre, 1
    FROM @Modules wanted
    WHERE NOT EXISTS
    (
        SELECT 1 FROM maintenance.Modulo module
        WHERE module.MaquinaId = @MachineId
          AND UPPER(LTRIM(RTRIM(module.Nombre))) = UPPER(wanted.Nombre)
    );

    UPDATE module
    SET Activo = 1
    FROM maintenance.Modulo module
    JOIN @Modules wanted
      ON module.MaquinaId = @MachineId
     AND UPPER(LTRIM(RTRIM(module.Nombre))) = UPPER(wanted.Nombre);

    UPDATE wanted
    SET ModuloId = module.ModuloId
    FROM @Modules wanted
    JOIN maintenance.Modulo module
      ON module.MaquinaId = @MachineId
     AND UPPER(LTRIM(RTRIM(module.Nombre))) = UPPER(wanted.Nombre);

    -- El nombre combinado no permite repartir sus fallas entre los tres modulos.
    UPDATE oldModule
    SET Activo = 0
    FROM maintenance.Modulo oldModule
    WHERE oldModule.MaquinaId = @MachineId
      AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(oldModule.Nombre)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
            N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
            (N'MXIFEEDER1STATIONBLANKY3', N'MXIFEEDER1STATIONBLANK3');

    UPDATE oldAlias
    SET Activo = 0
    FROM maintenance.ModuloAlias oldAlias
    JOIN maintenance.Modulo oldModule ON oldModule.ModuloId = oldAlias.ModuloId
    WHERE oldAlias.MaquinaId = @MachineId
      AND oldModule.MaquinaId = @MachineId
      AND oldModule.Activo = 0
      AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(oldModule.Nombre)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
            N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
            (N'MXIFEEDER1STATIONBLANKY3', N'MXIFEEDER1STATIONBLANK3');

    -- Los detalles existentes que aun conservan un nombre individual se enlazan con certeza.
    UPDATE detail
    SET NombreModulo = target.Nombre,
        ModuloId = target.ModuloId
    FROM maintenance.DetalleModulo detail
    JOIN maintenance.OrdenMantenimiento orderRow
      ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
    CROSS APPLY
    (
        SELECT UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(detail.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
            N'#', N''), N'.', N''), N',', N''), N'/', N''), N'(', N''), N')', N'')) AS ModuleKey
    ) normalized
    JOIN @Modules target
      ON target.Nombre = CASE
            WHEN normalized.ModuleKey IN (N'MXIFEEDER1', N'MXIFEEDER01') THEN N'MXI - Feeder 1'
            WHEN normalized.ModuleKey IN (N'MXIFEEDER2', N'MXIFEEDER02', N'MXISTATIONBLANK') THEN N'MXI - Station blank'
            WHEN normalized.ModuleKey IN (N'MXIFEEDER3', N'MXIFEEDER03') THEN N'MXI - Feeder 3'
         END
    WHERE orderRow.MaquinaId = @MachineId;

    UPDATE existingAlias
    SET ModuloId = module.ModuloId,
        Activo = 1,
        EsCanonico = aliases.EsCanonico,
        Fuente = N'Separacion de feeders MC4'
    FROM maintenance.ModuloAlias existingAlias
    JOIN @Aliases aliases
      ON UPPER(LTRIM(RTRIM(existingAlias.Alias))) = UPPER(LTRIM(RTRIM(aliases.Alias)))
    JOIN @Modules module ON module.Nombre = aliases.Nombre
    WHERE existingAlias.MaquinaId = @MachineId;

    INSERT maintenance.ModuloAlias(MaquinaId, ModuloId, Alias, Activo, EsCanonico, Fuente)
    SELECT @MachineId, module.ModuloId, aliases.Alias, 1, aliases.EsCanonico, N'Separacion de feeders MC4'
    FROM @Aliases aliases
    JOIN @Modules module ON module.Nombre = aliases.Nombre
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

SELECT machine.Nombre AS Maquina, module.ModuloId, module.Nombre, module.Activo
FROM maintenance.Modulo module
JOIN core.Maquina machine ON machine.MaquinaId = module.MaquinaId
WHERE module.MaquinaId = @MachineId
  AND (UPPER(module.Nombre) LIKE N'MXI%FEEDER%'
       OR UPPER(module.Nombre) LIKE N'MXI%STATION%')
ORDER BY module.Activo DESC, module.Nombre;

SELECT detail.ReporteOrigen, detail.NombreModulo, detail.Falla, detail.ModuloId
FROM maintenance.DetalleModulo detail
JOIN maintenance.OrdenMantenimiento orderRow
  ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
WHERE orderRow.MaquinaId = @MachineId
ORDER BY detail.ReporteOrigen, detail.NombreModulo;
