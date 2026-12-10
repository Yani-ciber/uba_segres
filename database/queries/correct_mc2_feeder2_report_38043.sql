/*
   Normaliza el reporte 38043 de MC2: MXI - Insertador #2 -> MXI - Feeder 2.
   Conserva ReporteOrigen y Falla, enlaza el ModuloId y registra el alias.
   Ejecutar en UBA_SEGRES_V2.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51450, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @MachineId int, @MachineCount int, @ModuleId int, @ModuleCount int, @UpdatedRows int;
SELECT @MachineCount = COUNT(*), @MachineId = MAX(MaquinaId)
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'MC2'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'MC2';

IF @MachineCount <> 1
    THROW 51451, 'No se encontro una maquina unica MC2.', 1;

SELECT @ModuleCount = COUNT(*), @ModuleId = MAX(ModuloId)
FROM maintenance.Modulo
WHERE MaquinaId = @MachineId
  AND Activo = 1
  AND UPPER(LTRIM(RTRIM(Nombre))) = N'MXI - FEEDER 2';

IF @ModuleCount <> 1
    THROW 51452, 'Debe existir exactamente un MXI - Feeder 2 activo para MC2.', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE detail
    SET NombreModulo = N'MXI - Feeder 2',
        ModuloId = @ModuleId
    FROM maintenance.DetalleModulo detail
    JOIN maintenance.OrdenMantenimiento orderRow
      ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
    WHERE orderRow.MaquinaId = @MachineId
      AND LTRIM(RTRIM(detail.ReporteOrigen)) = N'38043'
      AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(detail.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
            N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
            (N'MXIINSERTADOR2', N'MXIINSERTADOR02', N'MXIFEEDER2', N'MXIFEEDER02');

    SET @UpdatedRows = @@ROWCOUNT;
    IF @UpdatedRows = 0
        THROW 51453, 'No se encontro el detalle esperado del reporte 38043 de MC2.', 1;

    IF NOT EXISTS
    (
        SELECT 1 FROM maintenance.ModuloAlias
        WHERE MaquinaId = @MachineId
          AND ModuloId = @ModuleId
          AND UPPER(LTRIM(RTRIM(Alias))) = N'MXI - INSERTADOR #2'
    )
    BEGIN
        INSERT maintenance.ModuloAlias(MaquinaId, ModuloId, Alias, Activo, EsCanonico, Fuente)
        VALUES (@MachineId, @ModuleId, N'MXI - Insertador #2', 1, 0, N'Normalizacion del reporte 38043 de MC2');
    END
    ELSE
    BEGIN
        UPDATE maintenance.ModuloAlias
        SET Activo = 1, EsCanonico = 0, Fuente = N'Normalizacion del reporte 38043 de MC2'
        WHERE MaquinaId = @MachineId
          AND ModuloId = @ModuleId
          AND UPPER(LTRIM(RTRIM(Alias))) = N'MXI - INSERTADOR #2';
    END;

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
  AND LTRIM(RTRIM(detail.ReporteOrigen)) = N'38043';
