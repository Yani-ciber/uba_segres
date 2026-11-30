/* Add-only migration from the read-only backup restore. Target: UBA_SEGRES_V2 only. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_ID(N'UBA_SEGRES_MIGRATION_SOURCE') IS NULL
    THROW 51200, 'No existe la fuente inmutable UBA_SEGRES_MIGRATION_SOURCE.', 1;
IF NOT EXISTS (SELECT 1 FROM sys.databases WHERE name=N'UBA_SEGRES_MIGRATION_SOURCE' AND is_read_only=1)
    THROW 51201, 'La fuente de facturación debe permanecer en solo lectura.', 1;

CREATE TABLE #InvoiceSource (
    Huella varbinary(32) NOT NULL PRIMARY KEY,
    Fecha date NULL,
    Reporte nvarchar(60) NULL,
    HoraLlegada time(7) NULL,
    HoraSalida time(7) NULL,
    Maquina nvarchar(50) NULL,
    TipoDia varchar(20) NOT NULL,
    Descripcion varchar(50) NULL,
    TiempoTramo75 varchar(20) NULL,
    TiempoTramo100 varchar(20) NULL,
    MontoTramo75 decimal(10,2) NOT NULL,
    MontoTramo100 decimal(10,2) NOT NULL,
    HoraSolucion varchar(20) NULL,
    MontoUsd decimal(10,2) NOT NULL
);

INSERT #InvoiceSource
SELECT HASHBYTES('SHA2_256', CONCAT(
        COALESCE(CONVERT(nvarchar(10), Fecha, 23), N'<null>'), NCHAR(31), COALESCE(Reporte, N'<null>'), NCHAR(31),
        COALESCE(CONVERT(nvarchar(32), HoraLlegada, 126), N'<null>'), NCHAR(31), COALESCE(CONVERT(nvarchar(32), HoraSalida, 126), N'<null>'), NCHAR(31),
        COALESCE(Maquina, N'<null>'), NCHAR(31), COALESCE(TipoDia, N'<null>'), NCHAR(31), COALESCE(Descripcion, N'<null>'), NCHAR(31),
        COALESCE(TiempoTramo75, N'<null>'), NCHAR(31), COALESCE(TiempoTramo100, N'<null>'), NCHAR(31),
        COALESCE(CONVERT(nvarchar(30), MontoTramo75), N'<null>'), NCHAR(31), COALESCE(CONVERT(nvarchar(30), MontoTramo100), N'<null>'), NCHAR(31),
        COALESCE(HoraSolucion, N'<null>'), NCHAR(31), COALESCE(CONVERT(nvarchar(30), MontoUsd), N'<null>'))),
    Fecha, Reporte, HoraLlegada, HoraSalida, Maquina, TipoDia, Descripcion,
    TiempoTramo75, TiempoTramo100, COALESCE(MontoTramo75, 0), COALESCE(MontoTramo100, 0), HoraSolucion, COALESCE(MontoUsd, 0)
FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.FacturaReglaCosto;

DECLARE @SourceCount int = (SELECT COUNT(*) FROM #InvoiceSource);
DECLARE @SourceTotal decimal(18,2) = (SELECT SUM(MontoUsd) FROM #InvoiceSource);
IF @SourceCount <> 270 OR @SourceTotal <> 36495.42
    THROW 51202, 'La vista de facturas fuente cambió: no se cumplen los conteos e importes auditados.', 1;

IF EXISTS (SELECT 1 FROM billing.FacturaServicio)
BEGIN
    IF (SELECT COUNT(*) FROM billing.FacturaServicio) <> @SourceCount OR
       (SELECT SUM(MontoUsd) FROM billing.FacturaServicio) <> @SourceTotal OR
       EXISTS (SELECT Huella FROM #InvoiceSource EXCEPT SELECT HuellaOrigen FROM billing.FacturaServicio)
        THROW 51203, 'La tabla destino de facturas ya tiene datos distintos; se cancela sin sobrescribirlos.', 1;
    PRINT 'La instantánea histórica de facturación ya está reconciliada; no se modificaron filas.';
    RETURN;
END;

DECLARE @BatchId bigint;
BEGIN TRANSACTION;
BEGIN TRY
    INSERT migration.Batch(SourceDatabase,SourceBackup,Status,SourceFingerprint,Notes)
    VALUES(N'UBA_SEGRES_MIGRATION_SOURCE',N'UBA_SEGRES_pre_modernizacion_20261128_164315.bak',N'Started',
        CONVERT(nvarchar(128),HASHBYTES('SHA2_256',N'FacturaReglaCosto|2026-11-28'),2),
        N'Instantánea aditiva de la vista usada por FacturaController. Se preservan montos/rangos históricos; moneda USD.');
    SET @BatchId = SCOPE_IDENTITY();

    INSERT billing.FacturaServicio(Fecha,Reporte,HoraLlegada,HoraSalida,Maquina,TipoDia,Descripcion,TiempoTramo75,TiempoTramo100,MontoTramo75,MontoTramo100,HoraSolucion,MontoUsd,Moneda,HuellaOrigen)
    SELECT Fecha,Reporte,HoraLlegada,HoraSalida,Maquina,TipoDia,Descripcion,TiempoTramo75,TiempoTramo100,MontoTramo75,MontoTramo100,HoraSolucion,MontoUsd,'USD',Huella
    FROM #InvoiceSource;

    INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
    SELECT s.Huella,N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'FacturaReglaCosto',CONVERT(nvarchar(64),s.Huella,2),
           N'billing',N'FacturaServicio',CONVERT(nvarchar(30),t.FacturaServicioId),@BatchId
    FROM #InvoiceSource s JOIN billing.FacturaServicio t ON t.HuellaOrigen=s.Huella;

    IF (SELECT COUNT(*) FROM billing.FacturaServicio) <> @SourceCount OR
       (SELECT SUM(MontoUsd) FROM billing.FacturaServicio) <> @SourceTotal
        THROW 51204, 'No coinciden los datos migrados de facturación; se revierte la transacción.', 1;

    UPDATE migration.Batch SET Status=N'Reconciled',CompletedUtc=SYSUTCDATETIME(),
        Notes=CONCAT(Notes,N' Conteo=',@SourceCount,N'; total USD=',CONVERT(nvarchar(40),@SourceTotal),N'.')
    WHERE BatchId=@BatchId;
    COMMIT TRANSACTION;
    PRINT CONCAT('Facturación reconciliada: ',@SourceCount,' filas; USD ',CONVERT(varchar(40),@SourceTotal));
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
