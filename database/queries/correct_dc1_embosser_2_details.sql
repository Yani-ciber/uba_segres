/*
   Corrige variantes historicas del segundo embosser de DC1 para usar
   el nombre oficial MX - Emboser (2), sin alterar ReporteOrigen ni Falla.
   Si el modulo oficial ya esta registrado, tambien establece su ModuloId.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51190, 'Base de datos incorrecta. Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @MachineId int, @MachineCount int, @ModuleId int;
SELECT @MachineCount = COUNT(*), @MachineId = MAX(MaquinaId)
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'DC1'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'DC1';

IF @MachineCount <> 1
    THROW 51191, 'No se encontro una maquina unica DC1.', 1;

SELECT @ModuleId = MAX(ModuloId)
FROM maintenance.Modulo
WHERE MaquinaId = @MachineId
  AND Activo = 1
  AND UPPER(LTRIM(RTRIM(Nombre))) = N'MX - EMBOSER (2)';

IF @ModuleId IS NULL
    THROW 51192, 'Debe existir MX - Emboser (2) para DC1 antes de enlazar sus variantes.', 1;

DECLARE @Aliases TABLE (Alias nvarchar(160) PRIMARY KEY, EsCanonico bit NOT NULL);
INSERT @Aliases(Alias, EsCanonico) VALUES
    (N'MX - Emboser (2)', 1),
    (N'MX - Módulo 09 (2do. Embosser)', 0),
    (N'MX - Modulo 09 (2do. Embosser)', 0),
    (N'MX - Embose 02', 0),
    (N'MX - Embose 2', 0),
    (N'MX - Embose 2 (#9)', 0),
    (N'MX - Emboser 02', 0),
    (N'MX - Emboser 2', 0),
    (N'MX - Emboser #09', 0),
    (N'MX - Emboser #9', 0),
    (N'MX - Emboser 02 (#9)', 0),
    (N'MX - Embosser 02', 0),
    (N'MX - Embosser 2', 0),
    (N'MX - Embosser #2', 0),
    (N'MX - Embosser (#2)', 0),
    (N'MX - Embosser (09)', 0),
    (N'MX - Embosser #09', 0),
    (N'MX - Embosser #9', 0),
    (N'MX - Embosser 02 (#9)', 0);

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE detail
    SET NombreModulo = N'MX - Emboser (2)',
        ModuloId = @ModuleId
    FROM maintenance.DetalleModulo detail
    JOIN maintenance.OrdenMantenimiento orderRow
      ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
    WHERE orderRow.MaquinaId = @MachineId
      AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(detail.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
            N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
            (N'MXEMBOSSER09', N'MXEMBOSSER9', N'MXEMBOSSER2',
             N'MXEMBOSER09', N'MXEMBOSER9', N'MXEMBOSER02', N'MXEMBOSER2',
             N'MXEMBOSSER02', N'MXEMBOSE02', N'MXEMBOSE2', N'MXEMBOSE29',
             N'MXEMBOSSER029', N'MXEMBOSER029',
             N'MXMÓDULO092DOEMBOSSER', N'MXMODULO092DOEMBOSSER');

    UPDATE existingAlias
    SET ModuloId = @ModuleId,
        Activo = 1,
        EsCanonico = aliases.EsCanonico,
        Fuente = N'Normalizacion de fallas DC1'
    FROM maintenance.ModuloAlias existingAlias
    JOIN @Aliases aliases
      ON UPPER(LTRIM(RTRIM(existingAlias.Alias))) = UPPER(LTRIM(RTRIM(aliases.Alias)))
    WHERE existingAlias.MaquinaId = @MachineId;

    INSERT maintenance.ModuloAlias(MaquinaId, ModuloId, Alias, Activo, EsCanonico, Fuente)
    SELECT @MachineId, @ModuleId, aliases.Alias, 1, aliases.EsCanonico, N'Normalizacion de fallas DC1'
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
  AND detail.NombreModulo = N'MX - Emboser (2)'
ORDER BY detail.ReporteOrigen;

SELECT Alias, EsCanonico, ModuloId, Activo
FROM maintenance.ModuloAlias
WHERE MaquinaId = @MachineId AND ModuloId = @ModuleId
ORDER BY EsCanonico DESC, Alias;
