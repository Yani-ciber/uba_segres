/*
   Creates a fresh, separate synthetic SEGRES database.
   SQLCMD mode is required. This script never drops, restores, or copies another DB.
   It refuses to continue if the target name already exists.
*/
:ON ERROR EXIT

USE [master];
GO

IF DB_ID(N'SEGRES_DEMO_ANONIMIZADA') IS NOT NULL
    THROW 52000, 'SEGRES_DEMO_ANONIMIZADA ya existe. No se modifico ni elimino.', 1;
GO

CREATE DATABASE [SEGRES_DEMO_ANONIMIZADA];
GO
USE [SEGRES_DEMO_ANONIMIZADA];
GO

IF DB_NAME() <> N'SEGRES_DEMO_ANONIMIZADA'
    THROW 52001, 'Base destino incorrecta; se cancela la instalacion.', 1;
GO

:r database/schema/001_initial.sql
:r database/schema/002_migration_ledger.sql
:r database/schema/003_entitymap_key.sql
:r database/schema/004_legacy_support.sql
:r database/schema/005_counter_raw_values.sql
:r database/schema/006_source_field_retention.sql
:r database/schema/007_piece_event_name.sql
:r database/schema/008_description_retention.sql
:r database/schema/009_module_report_source.sql
:r database/schema/010_legacy_optional_type.sql
:r database/schema/011_currency_correction.sql
:r database/schema/012_invoice_snapshot.sql
:r database/schema/013_invoice_credits.sql
:r database/schema/014_account_features.sql
:r database/schema/015_restart_time_and_standby_type.sql
:r database/schema/016_optional_maintenance_severity.sql
:r database/schema/017_factura_regla_costo_v2.sql
:r database/schema/018_feriados_peru_2026_2027.sql
:r database/schema/019_machine_sites.sql
:r database/schema/020_role_permissions.sql
:r database/schema/021_user_soft_delete.sql
:r database/schema/022_catalog_management_permission.sql
:r database/schema/023_global_module_catalog.sql
:r database/test/synthetic_seed.sql

PRINT N'Base SEGRES_DEMO_ANONIMIZADA creada con datos totalmente ficticios.';
