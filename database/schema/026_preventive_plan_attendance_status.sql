SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'maintenance.PlanPreventivoProveedor', N'U') IS NULL
    THROW 51000, 'No existe maintenance.PlanPreventivoProveedor. Ejecuta primero el esquema 024.', 1;

IF EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE parent_object_id = OBJECT_ID(N'maintenance.PlanPreventivoProveedor')
      AND name = N'CK_PlanPreventivoProveedor_Estado'
)
    ALTER TABLE maintenance.PlanPreventivoProveedor DROP CONSTRAINT CK_PlanPreventivoProveedor_Estado;

ALTER TABLE maintenance.PlanPreventivoProveedor
    ADD CONSTRAINT CK_PlanPreventivoProveedor_Estado
    CHECK (Estado IN (N'Programado', N'Atendido', N'Cancelado'));

COMMIT TRANSACTION;
