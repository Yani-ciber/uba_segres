/*
   Normaliza los detalles de DC4:
   - MX - Embose / Emboser -> MX - Emboser
   - MX - Laser -> MX - Laser Gen 325
   Conserva ReporteOrigen y Falla, enlaza los ModuloId y registra alias.
   Ejecutar en UBA_SEGRES_V2.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51270, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @MachineId int, @MachineCount int;
SELECT @MachineCount = COUNT(*), @MachineId = MAX(MaquinaId)
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'DC4'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'DC4';

IF @MachineCount <> 1
    THROW 51271, 'No se encontro una maquina unica DC4.', 1;

DECLARE @Targets TABLE
(
    NombreModulo nvarchar(120) PRIMARY KEY,
    ModuloId int NOT NULL
);

INSERT @Targets(NombreModulo, ModuloId)
SELECT module.Nombre, MAX(module.ModuloId)
FROM maintenance.Modulo module
WHERE module.MaquinaId = @MachineId
  AND module.Activo = 1
  AND module.Nombre IN (N'MX - Emboser', N'MX - Laser Gen 325')
GROUP BY module.Nombre
HAVING COUNT(*) = 1;

IF (SELECT COUNT(*) FROM @Targets) <> 2
    THROW 51272, 'DC4 debe tener exactamente un modulo activo MX - Emboser y MX - Laser Gen 325.', 1;

DECLARE @Aliases TABLE
(
    NombreModulo nvarchar(120) NOT NULL,
    Alias nvarchar(160) NOT NULL,
    EsCanonico bit NOT NULL,
    PRIMARY KEY (NombreModulo, Alias)
);

INSERT @Aliases(NombreModulo, Alias, EsCanonico) VALUES
    (N'MX - Emboser', N'MX - Emboser', 1),
    (N'MX - Emboser', N'MX - Embose', 0),
    (N'MX - Emboser', N'MX-Embose', 0),
    (N'MX - Emboser', N'MX - Embosser', 0),
    (N'MX - Emboser', N'MX-Embosser', 0),
    (N'MX - Laser Gen 325', N'MX - Laser Gen 325', 1),
    (N'MX - Laser Gen 325', N'MX - Laser', 0),
    (N'MX - Laser Gen 325', N'MX-Laser', 0),
    (N'MX - Laser Gen 325', N'MX - Laser Gen325', 0);

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE detail
    SET NombreModulo = target.NombreModulo,
        ModuloId = target.ModuloId
    FROM maintenance.DetalleModulo detail
    JOIN maintenance.OrdenMantenimiento orderRow
      ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
    JOIN @Targets target
      ON (target.NombreModulo = N'MX - Emboser'
          AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                LTRIM(RTRIM(detail.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
                N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
                (N'MXEMBOSE', N'MXEMBOSER', N'MXEMBOSSER'))
       OR (target.NombreModulo = N'MX - Laser Gen 325'
          AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                LTRIM(RTRIM(detail.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
                N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
                (N'MXLASER', N'MXLASERGEN325'))
    WHERE orderRow.MaquinaId = @MachineId;

    UPDATE existingAlias
    SET ModuloId = target.ModuloId,
        Activo = 1,
        EsCanonico = aliases.EsCanonico,
        Fuente = N'Normalizacion de fallas DC4'
    FROM maintenance.ModuloAlias existingAlias
    JOIN @Aliases aliases
      ON UPPER(LTRIM(RTRIM(existingAlias.Alias))) = UPPER(LTRIM(RTRIM(aliases.Alias)))
    JOIN @Targets target ON target.NombreModulo = aliases.NombreModulo
    WHERE existingAlias.MaquinaId = @MachineId;

    INSERT maintenance.ModuloAlias(MaquinaId, ModuloId, Alias, Activo, EsCanonico, Fuente)
    SELECT @MachineId, target.ModuloId, aliases.Alias, 1, aliases.EsCanonico, N'Normalizacion de fallas DC4'
    FROM @Aliases aliases
    JOIN @Targets target ON target.NombreModulo = aliases.NombreModulo
    WHERE NOT EXISTS
    (
        SELECT 1 FROM maintenance.ModuloAlias existingAlias
        WHERE existingAlias.MaquinaId = @MachineId
          AND UPPER(LTRIM(RTRIM(existingAlias.Alias))) = UPPER(LTRIM(RTRIM(aliases.Alias)))
    );

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT detail.ReporteOrigen, machine.Nombre AS Maquina, detail.NombreModulo,
       detail.Falla, detail.ModuloId
FROM maintenance.DetalleModulo detail
JOIN maintenance.OrdenMantenimiento orderRow
  ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
JOIN core.Maquina machine ON machine.MaquinaId = orderRow.MaquinaId
WHERE orderRow.MaquinaId = @MachineId
  AND detail.NombreModulo IN (N'MX - Emboser', N'MX - Laser Gen 325')
ORDER BY detail.ReporteOrigen, detail.NombreModulo;

SELECT aliases.Alias, aliases.EsCanonico, target.NombreModulo, target.ModuloId, existingAlias.Activo
FROM maintenance.ModuloAlias existingAlias
JOIN @Aliases aliases
  ON UPPER(LTRIM(RTRIM(existingAlias.Alias))) = UPPER(LTRIM(RTRIM(aliases.Alias)))
JOIN @Targets target ON target.NombreModulo = aliases.NombreModulo
WHERE existingAlias.MaquinaId = @MachineId
ORDER BY target.NombreModulo, aliases.EsCanonico DESC, aliases.Alias;
