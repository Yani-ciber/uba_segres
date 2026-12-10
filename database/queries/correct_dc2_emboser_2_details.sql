/*
   Normaliza Embose 02 de DC2 a MX - Emboser (2).
   Conserva ReporteOrigen y Falla, enlaza el ModuloId y registra alias.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51260, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @MachineId int, @MachineCount int, @ModuleId int, @ModuleCount int;
SELECT @MachineCount = COUNT(*), @MachineId = MAX(MaquinaId)
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'DC2'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'DC2';

IF @MachineCount <> 1
    THROW 51261, 'No se encontro una maquina unica DC2.', 1;

SELECT @ModuleCount = COUNT(*), @ModuleId = MAX(ModuloId)
FROM maintenance.Modulo
WHERE MaquinaId = @MachineId
  AND Activo = 1
  AND UPPER(LTRIM(RTRIM(Nombre))) = N'MX - EMBOSER (2)';

IF @ModuleCount <> 1
    THROW 51262, 'Debe existir exactamente un MX - Emboser (2) activo para DC2 antes de enlazar.', 1;

DECLARE @Aliases TABLE (Alias nvarchar(160) PRIMARY KEY, EsCanonico bit NOT NULL);
INSERT @Aliases(Alias, EsCanonico) VALUES
    (N'MX - Emboser (2)', 1),
    (N'MX - Embo 02', 0),
    (N'MX - Embo 2', 0),
    (N'MX - Embose 02', 0),
    (N'MX - Embose 2', 0),
    (N'MX - Emboser 02', 0),
    (N'MX - Emboser 2', 0),
    (N'MX - Emboser #2', 0),
    (N'MX - Embosser 02', 0),
    (N'MX - Embosser #02', 0),
    (N'MX - Embosser #2', 0),
    (N'MX - Embosser (2)', 0);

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
            (N'MXEMBO02', N'MXEMBO2', N'MXEMBOSE02', N'MXEMBOSE2', N'MXEMBOSER02', N'MXEMBOSER2',
             N'MXEMBOSSER02', N'MXEMBOSSER2');

    UPDATE existingAlias
    SET ModuloId = @ModuleId,
        Activo = 1,
        EsCanonico = aliases.EsCanonico,
        Fuente = N'Normalizacion de fallas DC2'
    FROM maintenance.ModuloAlias existingAlias
    JOIN @Aliases aliases
      ON UPPER(LTRIM(RTRIM(existingAlias.Alias))) = UPPER(LTRIM(RTRIM(aliases.Alias)))
    WHERE existingAlias.MaquinaId = @MachineId;

    INSERT maintenance.ModuloAlias(MaquinaId, ModuloId, Alias, Activo, EsCanonico, Fuente)
    SELECT @MachineId, @ModuleId, aliases.Alias, 1, aliases.EsCanonico, N'Normalizacion de fallas DC2'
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
