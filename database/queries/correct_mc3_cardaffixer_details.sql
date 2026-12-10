/*
   Normaliza MXD - CardAffixing de MC3 a MXD - Card Affixer,
   nombre oficial registrado para esta maquina.
   Conserva ReporteOrigen y Falla, enlaza ModuloId y registra alias.
   Ejecutar en UBA_SEGRES_V2.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51390, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @MachineId int, @MachineCount int, @ModuleId int, @ModuleCount int;
SELECT @MachineCount = COUNT(*), @MachineId = MAX(MaquinaId)
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'MC3'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'MC3';

IF @MachineCount <> 1
    THROW 51391, 'No se encontro una maquina unica MC3.', 1;

SELECT @ModuleCount = COUNT(*), @ModuleId = MAX(ModuloId)
FROM maintenance.Modulo
WHERE MaquinaId = @MachineId
  AND Activo = 1
  AND UPPER(LTRIM(RTRIM(Nombre))) = N'MXD - CARD AFFIXER';

IF @ModuleCount <> 1
    THROW 51392, 'Debe existir exactamente un MXD - Card Affixer activo para MC3.', 1;

DECLARE @Aliases TABLE (Alias nvarchar(160) PRIMARY KEY, EsCanonico bit NOT NULL);
INSERT @Aliases(Alias, EsCanonico) VALUES
    (N'MXD - Card Affixer', 1),
    (N'MXD - CardAffixer', 0),
    (N'MXD - CardAffixing', 0),
    (N'MXD - CardAffdixer', 0);

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE detail
    SET NombreModulo = N'MXD - Card Affixer',
        ModuloId = @ModuleId
    FROM maintenance.DetalleModulo detail
    JOIN maintenance.OrdenMantenimiento orderRow
      ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
    WHERE orderRow.MaquinaId = @MachineId
      AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(detail.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
            N'#', N''), N'.', N''), N',', N''), N'/', N'')) IN
            (N'MXDCARDAFFIXING', N'MXDCARDAFFIXER', N'MXDCARDAFFDIXER');

    UPDATE existingAlias
    SET ModuloId = @ModuleId,
        Activo = 1,
        EsCanonico = aliases.EsCanonico,
        Fuente = N'Normalizacion de fallas MC3'
    FROM maintenance.ModuloAlias existingAlias
    JOIN @Aliases aliases
      ON UPPER(LTRIM(RTRIM(existingAlias.Alias))) = UPPER(LTRIM(RTRIM(aliases.Alias)))
    WHERE existingAlias.MaquinaId = @MachineId;

    INSERT maintenance.ModuloAlias(MaquinaId, ModuloId, Alias, Activo, EsCanonico, Fuente)
    SELECT @MachineId, @ModuleId, aliases.Alias, 1, aliases.EsCanonico, N'Normalizacion de fallas MC3'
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
  AND detail.NombreModulo = N'MXD - Card Affixer'
ORDER BY detail.ReporteOrigen;
