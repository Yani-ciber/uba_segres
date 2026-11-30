/* The legacy billing views and screens identify these amounts as USD. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;
ALTER TABLE inventory.Repuesto ADD CostoMoneda char(3) NULL;
IF COL_LENGTH(N'billing.ReglaCosto', N'Moneda') IS NULL
    ALTER TABLE billing.ReglaCosto ADD Moneda char(3) NOT NULL CONSTRAINT DF_ReglaCosto_Moneda DEFAULT('USD');
ALTER TABLE billing.CostoMantenimiento DROP CONSTRAINT DF_Costo_Moneda;
ALTER TABLE billing.CostoMantenimiento ADD CONSTRAINT DF_Costo_Moneda DEFAULT('USD') FOR Moneda;
GO
UPDATE inventory.Repuesto SET CostoMoneda='USD' WHERE CostoUnitario IS NOT NULL;
UPDATE billing.CostoMantenimiento SET Moneda='USD' WHERE Moneda='PEN';
COMMIT TRANSACTION;
