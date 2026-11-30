/* Allow new maintenance orders to be recorded before severity is known. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF COL_LENGTH(N'maintenance.OrdenMantenimiento', N'SeveridadId') IS NOT NULL
   AND EXISTS (
       SELECT 1
       FROM sys.columns
       WHERE object_id = OBJECT_ID(N'maintenance.OrdenMantenimiento')
         AND name = N'SeveridadId'
         AND is_nullable = 0
   )
    ALTER TABLE maintenance.OrdenMantenimiento ALTER COLUMN SeveridadId int NULL;

COMMIT TRANSACTION;
