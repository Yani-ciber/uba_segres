/*
   Normaliza el reporte 38846 de MC2: MX - Folder -> MXD - Folder.
   Conserva ReporteOrigen y Falla, enlaza el ModuloId y registra el alias.
   Ejecutar en UBA_SEGRES_V2.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51430, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @MachineId int, @MachineCount int, @ModuleId int, @ModuleCount int, @UpdatedRows int;
SELECT @MachineCount = COUNT(*), @MachineId = MAX(MaquinaId)
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'MC2'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'MC2';

IF @MachineCount <> 1
    THROW 51431, 'No se encontro una maquina unica MC2.', 1;

SELECT @ModuleCount = COUNT(*), @ModuleId = MAX(ModuloId)
FROM maintenance.Modulo
WHERE MaquinaId = @MachineId
  AND Activo = 1
  AND UPPER(LTRIM(RTRIM(Nombre))) = N'MXD - FOLDER';

IF @ModuleCount <> 1
    THROW 51432, 'Debe existir exactamente un MXD - Folder activo para MC2.', 1;

DECLARE @Aliases TABLE (Alias nvarchar(160) PRIMARY KEY, EsCanonico bit NOT NULL);
INSERT @Aliases(Alias, EsCanonico) VALUES
    (N'MXD - Folder', 1),
    (N'MX - Folder', 0),
    (N'MXD Folder', 0),
    (N'MX Folder', 0);

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE detail
    SET NombreModulo = N'MXD - Folder',
        ModuloId = @ModuleId
    FROM maintenance.DetalleModulo detail
    JOIN maintenance.OrdenMantenimiento orderRow
      ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
    WHERE orderRow.MaquinaId = @MachineId
      AND LTRIM(RTRIM(detail.ReporteOrigen)) = N'38846'
      AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(detail.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
            N'#', N''), N'.', N''), N',', N'')) IN (N'MXFOLDER', N'MXDFOLDER');

    SET @UpdatedRows = @@ROWCOUNT;
    IF @UpdatedRows = 0
        THROW 51433, 'No se encontro el detalle esperado del reporte 38846 de MC2.', 1;

    UPDATE existingAlias
    SET ModuloId = @ModuleId,
        Activo = 1,
        EsCanonico = aliases.EsCanonico,
        Fuente = N'Normalizacion del reporte 38846 de MC2'
    FROM maintenance.ModuloAlias existingAlias
    JOIN @Aliases aliases
      ON UPPER(LTRIM(RTRIM(existingAlias.Alias))) = UPPER(LTRIM(RTRIM(aliases.Alias)))
    WHERE existingAlias.MaquinaId = @MachineId;

    INSERT maintenance.ModuloAlias(MaquinaId, ModuloId, Alias, Activo, EsCanonico, Fuente)
    SELECT @MachineId, @ModuleId, aliases.Alias, 1, aliases.EsCanonico, N'Normalizacion del reporte 38846 de MC2'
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
  AND LTRIM(RTRIM(detail.ReporteOrigen)) = N'38846'
ORDER BY detail.ReporteOrigen;
