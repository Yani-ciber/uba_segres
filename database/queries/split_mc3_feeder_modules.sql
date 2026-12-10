/*
   Separa el antiguo modulo combinado de MC3 en Feeder 1, Feeder 2 y Feeder 3.
   Conserva el modulo combinado como inactivo para no perder referencias historicas.
   Registra alias solo para las variantes que identifican un feeder individual.
   Ejecutar en UBA_SEGRES_V2.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51320, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @MachineId int, @MachineCount int;
SELECT @MachineCount = COUNT(*), @MachineId = MAX(MaquinaId)
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'MC3'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'MC3';

IF @MachineCount <> 1
    THROW 51321, 'No se encontro una maquina unica MC3.', 1;

DECLARE @Modules TABLE
(
    Nombre nvarchar(120) PRIMARY KEY,
    ModuloId int NULL
);
INSERT @Modules(Nombre) VALUES
    (N'MXI - Feeder 1'),
    (N'MXI - Feeder 2'),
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
    (N'MXI - Feeder 1', N'MXI - Inserter 01', 0),
    (N'MXI - Feeder 2', N'MXI - Feeder 2', 1),
    (N'MXI - Feeder 2', N'MXI - Feeder 02', 0),
    (N'MXI - Feeder 2', N'MXI - Inserte 02', 0),
    (N'MXI - Feeder 2', N'MXI - Inserter 02', 0),
    (N'MXI - Feeder 2', N'MXI - Inserter 02/03', 0),
    (N'MXI - Feeder 3', N'MXI - Feeder 3', 1),
    (N'MXI - Feeder 3', N'MXI - Feeder 03', 0),
    (N'MXI - Feeder 3', N'MXI - Inserter 03', 0);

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
        THROW 51322, 'Hay nombres de feeder duplicados en el catalogo de MC3; revisalos antes de continuar.', 1;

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

    -- El conjunto anterior no permite saber a cual feeder pertenece cada falla.
    -- Se conserva inactivo para mantener intactos sus detalles historicos.
    UPDATE maintenance.Modulo
    SET Activo = 0
    WHERE MaquinaId = @MachineId
      AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(Nombre)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
            N',', N''), N'.', N''), N'(', N''), N')', N'')) IN
            (N'MXIFEEDER12Y3', N'MXIFEEDER1Y2Y3');

    UPDATE oldAlias
    SET Activo = 0
    FROM maintenance.ModuloAlias oldAlias
    JOIN maintenance.Modulo oldModule ON oldModule.ModuloId = oldAlias.ModuloId
    WHERE oldAlias.MaquinaId = @MachineId
      AND oldModule.MaquinaId = @MachineId
      AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(oldModule.Nombre)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
            N',', N''), N'.', N''), N'(', N''), N')', N'')) IN
            (N'MXIFEEDER12Y3', N'MXIFEEDER1Y2Y3');

    -- Actualiza los detalles existentes cuando el encabezado identifica un feeder.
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
            WHEN normalized.ModuleKey IN (N'MXIFEEDER1', N'MXIFEEDER01', N'MXIINSERTER01') THEN N'MXI - Feeder 1'
            WHEN normalized.ModuleKey IN (N'MXIFEEDER2', N'MXIFEEDER02', N'MXIINSERTE02', N'MXIINSERTER02', N'MXIINSERTER0203') THEN N'MXI - Feeder 2'
            WHEN normalized.ModuleKey IN (N'MXIFEEDER3', N'MXIFEEDER03', N'MXIINSERTER03') THEN N'MXI - Feeder 3'
         END
    WHERE orderRow.MaquinaId = @MachineId;

    UPDATE existingAlias
    SET ModuloId = module.ModuloId,
        Activo = 1,
        EsCanonico = aliases.EsCanonico,
        Fuente = N'Separacion de feeders MC3'
    FROM maintenance.ModuloAlias existingAlias
    JOIN @Aliases aliases
      ON UPPER(LTRIM(RTRIM(existingAlias.Alias))) = UPPER(LTRIM(RTRIM(aliases.Alias)))
    JOIN @Modules module ON module.Nombre = aliases.Nombre
    WHERE existingAlias.MaquinaId = @MachineId;

    INSERT maintenance.ModuloAlias(MaquinaId, ModuloId, Alias, Activo, EsCanonico, Fuente)
    SELECT @MachineId, module.ModuloId, aliases.Alias, 1, aliases.EsCanonico, N'Separacion de feeders MC3'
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
  AND (module.Nombre LIKE N'MXI - Feeder %'
       OR UPPER(module.Nombre) LIKE N'MXI%FEEDER%')
ORDER BY module.Activo DESC, module.Nombre;

SELECT detail.ReporteOrigen, detail.NombreModulo, detail.Falla, detail.ModuloId
FROM maintenance.DetalleModulo detail
JOIN maintenance.OrdenMantenimiento orderRow
  ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
WHERE orderRow.MaquinaId = @MachineId
  AND detail.NombreModulo IN (N'MXI - Feeder 1', N'MXI - Feeder 2', N'MXI - Feeder 3')
ORDER BY detail.ReporteOrigen, detail.NombreModulo;
