/* Retains the scheduled provider appointment time. Additive and safe to rerun. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'maintenance.PlanPreventivoProveedor', N'U') IS NULL
    THROW 51000, 'Aplica primero database/schema/024_preventive_provider_plan.sql.', 1;

IF COL_LENGTH(N'maintenance.PlanPreventivoProveedor', N'HoraProgramada') IS NULL
    ALTER TABLE maintenance.PlanPreventivoProveedor
        ADD HoraProgramada time(0) NOT NULL
            CONSTRAINT DF_PlanPreventivoProveedor_HoraProgramada DEFAULT '09:00:00';

COMMIT TRANSACTION;
