/* Add-only migration traceability. Apply to UBA_SEGRES_V2 after 001_initial.sql. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF SCHEMA_ID(N'migration') IS NULL EXEC(N'CREATE SCHEMA migration');

CREATE TABLE migration.Batch (
    BatchId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_MigrationBatch PRIMARY KEY,
    SourceDatabase sysname NOT NULL,
    SourceBackup nvarchar(260) NOT NULL,
    StartedUtc datetime2(0) NOT NULL CONSTRAINT DF_MigrationBatch_Started DEFAULT SYSUTCDATETIME(),
    CompletedUtc datetime2(0) NULL,
    Status nvarchar(20) NOT NULL,
    SourceFingerprint nvarchar(128) NULL,
    Notes nvarchar(2000) NULL,
    CONSTRAINT CK_MigrationBatch_Status CHECK(Status IN ('Started','Validated','Failed','Reconciled'))
);
CREATE TABLE migration.EntityMap (
    SourceDatabase sysname NOT NULL,
    SourceSchema sysname NOT NULL,
    SourceTable sysname NOT NULL,
    SourceKey nvarchar(200) NOT NULL,
    TargetSchema sysname NOT NULL,
    TargetTable sysname NOT NULL,
    TargetKey nvarchar(200) NOT NULL,
    BatchId bigint NOT NULL,
    MigratedUtc datetime2(0) NOT NULL CONSTRAINT DF_EntityMap_Migrated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_EntityMap PRIMARY KEY(SourceDatabase,SourceSchema,SourceTable,SourceKey),
    CONSTRAINT FK_EntityMap_Batch FOREIGN KEY(BatchId) REFERENCES migration.Batch(BatchId)
);
CREATE INDEX IX_EntityMap_Target ON migration.EntityMap(TargetSchema,TargetTable,TargetKey);

CREATE TABLE billing.DetalleCosto (
    DetalleCostoId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_DetalleCosto PRIMARY KEY,
    CostoMantenimientoId bigint NOT NULL,
    Concepto nvarchar(80) NOT NULL,
    Horas decimal(8,2) NULL,
    Importe decimal(14,2) NOT NULL,
    CONSTRAINT FK_DetalleCosto_Costo FOREIGN KEY(CostoMantenimientoId) REFERENCES billing.CostoMantenimiento(CostoMantenimientoId),
    CONSTRAINT CK_DetalleCosto_Importe CHECK(Importe >= 0)
);
COMMIT TRANSACTION;
