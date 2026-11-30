/* Preserve both parsed counters and their original legacy text. Counter resets exist in source data. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;
ALTER TABLE maintenance.OrdenMantenimiento DROP CONSTRAINT CK_Orden_Contadores;
ALTER TABLE maintenance.OrdenMantenimiento ADD
    ContadorInicialOrigen nvarchar(50) NULL,
    ContadorFinalOrigen nvarchar(50) NULL;
ALTER TABLE maintenance.OrdenMantenimiento ADD CONSTRAINT CK_Orden_Contadores_NoNegativos
    CHECK((ContadorInicial IS NULL OR ContadorInicial >= 0) AND (ContadorFinal IS NULL OR ContadorFinal >= 0));
COMMIT TRANSACTION;
