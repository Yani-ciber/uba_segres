/*
   Normaliza MX - SmartCard / MX - SamrtCard / MX - SC de DC4 y DC5 a MX - Smart Card.
   Conserva ReporteOrigen y Falla, enlaza ModuloId y registra alias.
   Ejecutar en UBA_SEGRES_V2.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51400, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @Targets TABLE (MaquinaId int PRIMARY KEY, Maquina nvarchar(80), ModuloId int NOT NULL);
INSERT @Targets(MaquinaId, Maquina, ModuloId)
SELECT machine.MaquinaId, machine.Nombre, MAX(module.ModuloId)
FROM core.Maquina machine
JOIN maintenance.Modulo module ON module.MaquinaId = machine.MaquinaId
WHERE module.Activo = 1
  AND UPPER(LTRIM(RTRIM(module.Nombre))) = N'MX - SMART CARD'
  AND (UPPER(LTRIM(RTRIM(machine.Nombre))) IN (N'DC4', N'DC5')
       OR UPPER(LTRIM(RTRIM(machine.Codigo))) IN (N'DC4', N'DC5'))
GROUP BY machine.MaquinaId, machine.Nombre
HAVING COUNT(*) = 1;

IF (SELECT COUNT(*) FROM @Targets) <> 2
    THROW 51401, 'Se requiere un MX - Smart Card activo y unico para cada maquina DC4 y DC5.', 1;

DECLARE @Aliases TABLE (Alias nvarchar(160) PRIMARY KEY, EsCanonico bit NOT NULL);
INSERT @Aliases(Alias, EsCanonico) VALUES
    (N'MX - Smart Card', 1),
    (N'MX - SmartCard', 0),
    (N'MX - SamrtCard', 0),
    (N'MX - SC', 0);

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE detail
    SET NombreModulo = N'MX - Smart Card',
        ModuloId = target.ModuloId
    FROM maintenance.DetalleModulo detail
    JOIN maintenance.OrdenMantenimiento orderRow
      ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
    JOIN @Targets target ON target.MaquinaId = orderRow.MaquinaId
    CROSS APPLY
    (
        SELECT UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(detail.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
            N'#', N''), N'.', N''), N',', N''), N'/', N'')) AS ModuleKey
    ) normalized
    WHERE normalized.ModuleKey IN (N'MXSMARTCARD', N'MXSAMRTCARD', N'MXSC');

    UPDATE existingAlias
    SET ModuloId = target.ModuloId,
        Activo = 1,
        EsCanonico = aliases.EsCanonico,
        Fuente = N'Normalizacion de fallas DC4/DC5'
    FROM maintenance.ModuloAlias existingAlias
    JOIN @Aliases aliases
      ON UPPER(LTRIM(RTRIM(existingAlias.Alias))) = UPPER(LTRIM(RTRIM(aliases.Alias)))
    JOIN @Targets target ON target.MaquinaId = existingAlias.MaquinaId;

    INSERT maintenance.ModuloAlias(MaquinaId, ModuloId, Alias, Activo, EsCanonico, Fuente)
    SELECT target.MaquinaId, target.ModuloId, aliases.Alias, 1, aliases.EsCanonico, N'Normalizacion de fallas DC4/DC5'
    FROM @Aliases aliases
    CROSS JOIN @Targets target
    WHERE NOT EXISTS
    (
        SELECT 1 FROM maintenance.ModuloAlias existingAlias
        WHERE existingAlias.MaquinaId = target.MaquinaId
          AND UPPER(LTRIM(RTRIM(existingAlias.Alias))) = UPPER(LTRIM(RTRIM(aliases.Alias)))
    );

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT detail.ReporteOrigen, target.Maquina, detail.NombreModulo, detail.Falla, detail.ModuloId
FROM maintenance.DetalleModulo detail
JOIN maintenance.OrdenMantenimiento orderRow
  ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
JOIN @Targets target ON target.MaquinaId = orderRow.MaquinaId
WHERE detail.NombreModulo = N'MX - Smart Card'
ORDER BY target.Maquina, detail.ReporteOrigen;
