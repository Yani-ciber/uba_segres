/*
   Normaliza las variantes del primer embosser de DC1 a MX - Emboser (1).
   Conserva ReporteOrigen y Falla, enlaza el ModuloId y registra variantes
   en ModuloAlias para que las siguientes cargas y KPI las reconozcan.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51220, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @MachineId int, @MachineCount int, @ModuleId int, @ModuleCount int;
SELECT @MachineCount = COUNT(*), @MachineId = MAX(MaquinaId)
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'DC1'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'DC1';

IF @MachineCount <> 1
    THROW 51221, 'No se encontro una maquina unica DC1.', 1;

SELECT @ModuleCount = COUNT(*), @ModuleId = MAX(ModuloId)
FROM maintenance.Modulo
WHERE MaquinaId = @MachineId
  AND Activo = 1
  AND UPPER(LTRIM(RTRIM(Nombre))) = N'MX - EMBOSER (1)';

IF @ModuleCount <> 1
    THROW 51222, 'Debe existir exactamente un MX - Emboser (1) activo para DC1 antes de enlazar.', 1;

DECLARE @Aliases TABLE (Alias nvarchar(160) PRIMARY KEY, EsCanonico bit NOT NULL);
INSERT @Aliases(Alias, EsCanonico) VALUES
    (N'MX - Emboser (1)', 1),
    (N'MX - Emboser', 0),
    (N'MX - Emboser 01', 0),
    (N'MX - Emboser 1', 0),
    (N'MX - Emboser #1', 0),
    (N'MX - Emboser (#1)', 0),
    (N'MX - Embosser', 0),
    (N'MX - Embosser (1)', 0),
    (N'MX - Embosser 01', 0),
    (N'MX - Embosser #1', 0),
    (N'MX - Embosser (#1)', 0);

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE detail
    SET NombreModulo = N'MX - Emboser (1)',
        ModuloId = @ModuleId
    FROM maintenance.DetalleModulo detail
    JOIN maintenance.OrdenMantenimiento orderRow
      ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
    WHERE orderRow.MaquinaId = @MachineId
      AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(detail.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
            N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
            (N'MXEMBOSER', N'MXEMBOSER01', N'MXEMBOSER1',
             N'MXEMBOSSER', N'MXEMBOSSER01', N'MXEMBOSSER1');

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
  AND detail.NombreModulo = N'MX - Emboser (1)'
ORDER BY detail.ReporteOrigen;

SELECT Alias, EsCanonico, ModuloId, Activo
FROM maintenance.ModuloAlias
WHERE MaquinaId = @MachineId AND ModuloId = @ModuleId
ORDER BY EsCanonico DESC, Alias;
