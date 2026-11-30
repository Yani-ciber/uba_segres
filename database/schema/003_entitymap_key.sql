/* Narrow the migration source key index and remove SQL Server's >900-byte warning. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;
ALTER TABLE migration.EntityMap DROP CONSTRAINT PK_EntityMap;
ALTER TABLE migration.EntityMap ADD SourceHash binary(32) NULL;
ALTER TABLE migration.EntityMap ALTER COLUMN SourceHash binary(32) NOT NULL;
ALTER TABLE migration.EntityMap ADD CONSTRAINT PK_EntityMap PRIMARY KEY(SourceHash);
COMMIT TRANSACTION;
