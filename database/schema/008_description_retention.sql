/* Do not truncate free-form descriptions and maintenance-module notes on migration. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;
ALTER TABLE inventory.Repuesto ADD DescripcionOrigen nvarchar(max) NULL;
ALTER TABLE maintenance.DetalleModulo ADD DetalleOrigen nvarchar(max) NULL;
ALTER TABLE maintenance.DetalleModulo ALTER COLUMN Accion nvarchar(max) NULL;
ALTER TABLE maintenance.DetalleModulo ALTER COLUMN Falla nvarchar(max) NULL;
COMMIT TRANSACTION;
