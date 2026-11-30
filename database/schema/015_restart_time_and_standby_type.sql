/* Add-only maintenance update. Safe to run repeatedly; does not replace orders. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF COL_LENGTH(N'maintenance.OrdenMantenimiento', N'HoraReinicio') IS NULL
    ALTER TABLE maintenance.OrdenMantenimiento ADD HoraReinicio time(0) NULL;

/* Recover the legacy value only when the immutable source snapshot is attached. */
IF DB_ID(N'UBA_SEGRES_MIGRATION_SOURCE') IS NOT NULL
   AND OBJECT_ID(N'migration.EntityMap', N'U') IS NOT NULL
   AND OBJECT_ID(N'UBA_SEGRES_MIGRATION_SOURCE.dbo.Mantenimiento', N'U') IS NOT NULL
BEGIN
    EXEC sys.sp_executesql N'
        UPDATE target
        SET target.HoraReinicio = TRY_CONVERT(time(0), source.HoraReinicio)
        FROM maintenance.OrdenMantenimiento AS target
        JOIN migration.EntityMap AS entityMap
          ON entityMap.TargetSchema = N''maintenance''
         AND entityMap.TargetTable = N''OrdenMantenimiento''
         AND entityMap.TargetKey = CONVERT(nvarchar(200), target.OrdenMantenimientoId)
         AND entityMap.SourceDatabase = N''UBA_SEGRES_MIGRATION_SOURCE''
         AND entityMap.SourceSchema = N''dbo''
         AND entityMap.SourceTable = N''Mantenimiento''
        JOIN UBA_SEGRES_MIGRATION_SOURCE.dbo.Mantenimiento AS source
          ON entityMap.SourceKey = CONVERT(nvarchar(200), source.Id)
        WHERE target.HoraReinicio IS NULL
          AND source.HoraReinicio IS NOT NULL;
    ';
END;

IF NOT EXISTS (
    SELECT 1 FROM maintenance.TipoMantenimiento
    WHERE UPPER(LTRIM(RTRIM(Codigo))) = N'STANDBY'
       OR UPPER(LTRIM(RTRIM(Nombre))) = N'STAND BY'
)
    INSERT maintenance.TipoMantenimiento(Codigo, Nombre, Activo)
    VALUES (N'STANDBY', N'STAND BY', 1);

UPDATE maintenance.TipoMantenimiento
SET Nombre = N'STAND BY'
WHERE (UPPER(LTRIM(RTRIM(Codigo))) = N'STANDBY'
    OR UPPER(LTRIM(RTRIM(Nombre))) = N'STAND BY')
  AND Nombre COLLATE Latin1_General_100_BIN2 <> N'STAND BY';

COMMIT TRANSACTION;
