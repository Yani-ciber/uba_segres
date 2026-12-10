/*
   Machine-specific MX module catalog from Modulos_MX.pdf.
   Additive and repeatable: keeps all existing modules and maintenance history.
*/
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'maintenance.ModuloAlias', N'U') IS NULL
BEGIN
    CREATE TABLE maintenance.ModuloAlias (
        ModuloAliasId int IDENTITY(1,1) NOT NULL CONSTRAINT PK_ModuloAlias PRIMARY KEY,
        MaquinaId int NOT NULL,
        ModuloId int NOT NULL,
        Alias nvarchar(160) NOT NULL,
        Activo bit NOT NULL CONSTRAINT DF_ModuloAlias_Activo DEFAULT(1),
        EsCanonico bit NOT NULL CONSTRAINT DF_ModuloAlias_EsCanonico DEFAULT(0),
        Fuente nvarchar(80) NOT NULL CONSTRAINT DF_ModuloAlias_Fuente DEFAULT(N'Catálogo de módulos MX'),
        CreadoUtc datetime2(0) NOT NULL CONSTRAINT DF_ModuloAlias_CreadoUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ModuloAlias_Maquina FOREIGN KEY(MaquinaId) REFERENCES core.Maquina(MaquinaId),
        CONSTRAINT FK_ModuloAlias_Modulo FOREIGN KEY(ModuloId) REFERENCES maintenance.Modulo(ModuloId)
    );
    CREATE UNIQUE INDEX UX_ModuloAlias_Maquina_Alias ON maintenance.ModuloAlias(MaquinaId, Alias) INCLUDE(ModuloId, Activo);
END;

IF COL_LENGTH(N'maintenance.ModuloAlias', N'EsCanonico') IS NULL
    ALTER TABLE maintenance.ModuloAlias ADD EsCanonico bit NOT NULL
        CONSTRAINT DF_ModuloAlias_EsCanonico DEFAULT(0) WITH VALUES;

-- Force SQL Server to compile the following batch after the column exists.
GO

DECLARE @Machines TABLE (MachineKey nvarchar(20) PRIMARY KEY, Serie nvarchar(60) NOT NULL, Modelo nvarchar(60) NOT NULL);
INSERT @Machines(MachineKey, Serie, Modelo) VALUES
    (N'DC1', N'MX60420', N'MX6100'),
    (N'MC2', N'MX61054', N'MX6000'),
    (N'DC2', N'MX60651', N'MX6000'),
    (N'DC4', N'MX110294', N'MX1100'),
    (N'DC5', N'MX210525', N'MX2100'),
    (N'MC3', N'MX61168', N'MX6000'),
    (N'MC4', N'MX610372', N'MX6100');

IF EXISTS (
    SELECT 1
    FROM @Machines x
    OUTER APPLY (
        SELECT COUNT_BIG(*) AS MatchCount
        FROM core.Maquina m
        WHERE UPPER(LTRIM(RTRIM(m.Nombre))) = x.MachineKey
           OR UPPER(LTRIM(RTRIM(m.Codigo))) = x.MachineKey
           OR UPPER(LTRIM(RTRIM(COALESCE(m.Serie, N'')))) = x.Serie
    ) found
    WHERE found.MatchCount <> 1
)
    THROW 51027, 'El catálogo MX requiere una coincidencia única por máquina (DC1, MC2, DC2, DC4, DC5, MC3 y MC4). Verifica nombre, código y serie antes de ejecutar.', 1;

DECLARE @Modules TABLE (MachineKey nvarchar(20), Nombre nvarchar(120), ModuleKey nvarchar(120), PRIMARY KEY(MachineKey, Nombre));
INSERT @Modules(MachineKey, Nombre, ModuleKey) VALUES
-- MX6100 / MX60420 / DC1
(N'DC1',N'MX - Input',N'INPUT'),(N'DC1',N'MX - Cleaning',N'CLEANING'),(N'DC1',N'MX - MagStripe',N'MAGSTRIPE'),(N'DC1',N'MX - SmartCard',N'SMARTCARD'),(N'DC1',N'MX - Laser Gen350',N'LASERGEN350'),(N'DC1',N'MX - Grafix',N'GRAFIX'),(N'DC1',N'MX - CardGard',N'CARDGARD'),(N'DC1',N'MX - Emboser (1)',N'EMBOSER1'),(N'DC1',N'MX - Emboser (2)',N'EMBOSER2'),(N'DC1',N'MX - Topper',N'TOPPER'),(N'DC1',N'MX - Output',N'OUTPUT'),
-- MX6000 / MX61054 / MC2
(N'MC2',N'MX - Input',N'INPUT'),(N'MC2',N'MX - MagStripe',N'MAGSTRIPE'),(N'MC2',N'MX - Label',N'LABEL'),(N'MC2',N'MX - MulticardBuffer',N'MULTICARDBUFFER'),(N'MC2',N'MX - Output',N'OUTPUT'),(N'MC2',N'MXD - HPM806',N'HPM806'),(N'MC2',N'MXD - FormBuffer',N'FORMBUFFER'),(N'MC2',N'MXD - Sticker',N'STICKER'),(N'MC2',N'MXD - CardAffixer',N'CARDAFFIXER'),(N'MC2',N'MXD - Folder',N'FOLDER'),(N'MC2',N'MXI - DTI',N'DTI'),(N'MC2',N'MXI - Feeder 1 y 2',N'FEEDER1Y2'),(N'MC2',N'MXI - Head',N'HEAD'),(N'MC2',N'MXI - Stacker',N'STACKER'),
-- MX6000 / MX60651 / DC2
(N'DC2',N'MX - Input',N'INPUT'),(N'DC2',N'MX - Cleaning',N'CLEANING'),(N'DC2',N'MX - MagStripe',N'MAGSTRIPE'),(N'DC2',N'MX - Smart Card',N'SMARTCARD'),(N'DC2',N'MX - Laser Gen2',N'LASERGEN2'),(N'DC2',N'MX - Grafix',N'GRAFIX'),(N'DC2',N'MX - CardGad',N'CARDGAD'),(N'DC2',N'MX - Emboser (1)',N'EMBOSER1'),(N'DC2',N'MX - Emboser (2)',N'EMBOSER2'),(N'DC2',N'MX - Topper',N'TOPPER'),(N'DC2',N'MX - Output',N'OUTPUT'),
-- MX1100 / MX110294 / DC4
(N'DC4',N'MX - Metal Input',N'METALINPUT'),(N'DC4',N'MX - Input',N'INPUT'),(N'DC4',N'MX - MagStripe',N'MAGSTRIPE'),(N'DC4',N'MX - Smart Card',N'SMARTCARD'),(N'DC4',N'MX - Laser Gen 325',N'LASERGEN325'),(N'DC4',N'MX - HC Output (1)',N'HCOUTPUT1'),(N'DC4',N'MX - Emboser',N'EMBOSER'),(N'DC4',N'MX - Topper',N'TOPPER'),(N'DC4',N'MX - HC Output (2)',N'HCOUTPUT2'),
-- MX2100 / MX210525 / DC5
(N'DC5',N'MX - Input',N'INPUT'),(N'DC5',N'MX - MagStripe',N'MAGSTRIPE'),(N'DC5',N'MX - Smart Card',N'SMARTCARD'),(N'DC5',N'MX - Laser Gen 4',N'LASERGEN4'),(N'DC5',N'MX - Emboser',N'EMBOSER'),(N'DC5',N'MX - Topper',N'TOPPER'),(N'DC5',N'MX - Output',N'OUTPUT'),
-- MX6000 / MX61168 / MC3
(N'MC3',N'MX - Input',N'INPUT'),(N'MC3',N'MX - MagStripe',N'MAGSTRIPE'),(N'MC3',N'MX - Label',N'LABEL'),(N'MC3',N'MX - Multicard Buffer',N'MULTICARDBUFFER'),(N'MC3',N'MX - Output',N'OUTPUT'),(N'MC3',N'MXD - HPM806',N'HPM806'),(N'MC3',N'MXD - Form Buffer',N'FORMBUFFER'),(N'MC3',N'MXD - Sticker',N'STICKER'),(N'MC3',N'MXD - Card Affixer',N'CARDAFFIXER'),(N'MC3',N'MXD - Folder',N'FOLDER'),(N'MC3',N'MXI - DTI',N'DTI'),(N'MC3',N'MXI - Feeder 1, 2 y 3',N'FEEDER12Y3'),(N'MC3',N'MXI - Head',N'HEAD'),(N'MC3',N'MXI - Stacker',N'STACKER'),
-- MX6100 / MX610372 / MC4
(N'MC4',N'MX - Input',N'INPUT'),(N'MC4',N'MX - MagStripe',N'MAGSTRIPE'),(N'MC4',N'MX - MulticardBuffer',N'MULTICARDBUFFER'),(N'MC4',N'MX - Output',N'OUTPUT'),(N'MC4',N'MXD - HPM806',N'HPM806'),(N'MC4',N'MXD - FormBuffer',N'FORMBUFFER'),(N'MC4',N'MXD - Sticker',N'STICKER'),(N'MC4',N'MXD - CardAffixer',N'CARDAFFIXER'),(N'MC4',N'MXD - Folder',N'FOLDER'),(N'MC4',N'MXD - Flipper',N'FLIPPER'),(N'MC4',N'MXI - DCI',N'DCI'),(N'MC4',N'MXI - Feeder 1, station blank y 3',N'FEEDER1STATIONBLANKY3'),(N'MC4',N'MXI - Head',N'HEAD'),(N'MC4',N'MXI - Stacker',N'STACKER');
-- Keep the existing ModuloId values and history, but update display names to the full PDF labels.
UPDATE currentModule
SET Nombre = wanted.Nombre
FROM @Modules wanted
JOIN @Machines asset ON asset.MachineKey = wanted.MachineKey
JOIN core.Maquina machine ON UPPER(LTRIM(RTRIM(machine.Nombre))) = asset.MachineKey
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = asset.MachineKey
    OR UPPER(LTRIM(RTRIM(COALESCE(machine.Serie, N'')))) = asset.Serie
JOIN maintenance.Modulo currentModule ON currentModule.MaquinaId = machine.MaquinaId
CROSS APPLY
(
    SELECT UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(currentModule.Nombre)), N'MXD', N''), N'MXI', N''), N'MX', N''),
        N' ', N''), N'-', N''), N'–', N''), N'—', N''), N',', N''), N'(', N''), N')', N'')) AS ModuleKey
) currentKey
WHERE currentKey.ModuleKey = wanted.ModuleKey
   OR (wanted.MachineKey = N'DC2' AND wanted.ModuleKey = N'CARDGAD' AND currentKey.ModuleKey = N'CARDGARD');

-- Only add a row if this machine does not already have the full official label.
INSERT maintenance.Modulo(MaquinaId, Codigo, Nombre, Activo)
SELECT machine.MaquinaId, NULL, wanted.Nombre, 1
FROM @Modules wanted
JOIN @Machines asset ON asset.MachineKey = wanted.MachineKey
JOIN core.Maquina machine ON UPPER(LTRIM(RTRIM(machine.Nombre))) = asset.MachineKey
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = asset.MachineKey
    OR UPPER(LTRIM(RTRIM(COALESCE(machine.Serie, N'')))) = asset.Serie
WHERE NOT EXISTS (
    SELECT 1 FROM maintenance.Modulo currentModule
    WHERE currentModule.MaquinaId = machine.MaquinaId
      AND UPPER(LTRIM(RTRIM(currentModule.Nombre))) = UPPER(LTRIM(RTRIM(wanted.Nombre)))
);

-- Replace the earlier short-name canonical flags with the complete PDF names.
UPDATE oldAlias
SET EsCanonico = 0
FROM maintenance.ModuloAlias oldAlias
JOIN core.Maquina machine ON machine.MaquinaId = oldAlias.MaquinaId
JOIN @Machines asset ON UPPER(LTRIM(RTRIM(machine.Nombre))) = asset.MachineKey
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = asset.MachineKey
    OR UPPER(LTRIM(RTRIM(COALESCE(machine.Serie, N'')))) = asset.Serie
WHERE oldAlias.Fuente LIKE N'PDF Modulos_MX.pdf%';
-- Keep the global list unique for the existing catalog screen.
INSERT maintenance.CatalogoModulo(Codigo, Nombre, Activo)
SELECT NULL, wanted.Nombre, 1
FROM (SELECT DISTINCT Nombre FROM @Modules) wanted
WHERE NOT EXISTS (
    SELECT 1 FROM maintenance.CatalogoModulo c
    WHERE UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(LTRIM(RTRIM(c.Nombre)), N' ', N''), N'-', N''), N'–', N''), N'—', N''), N'(', N''))
        = UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(wanted.Nombre, N' ', N''), N'-', N''), N'–', N''), N'—', N''), N'(', N''))
);

-- Every canonical spelling is also a trusted alias. Add observed common variants.
DECLARE @Aliases TABLE (MachineKey nvarchar(20), CanonicalName nvarchar(120), Alias nvarchar(160));
INSERT @Aliases(MachineKey, CanonicalName, Alias)
SELECT MachineKey, Nombre, Nombre FROM @Modules;
INSERT @Aliases(MachineKey, CanonicalName, Alias) VALUES
(N'DC1',N'MX - MagStripe',N'MX - Mag Stripe'),(N'DC2',N'MX - MagStripe',N'MX - Mag Stripe'),(N'DC4',N'MX - MagStripe',N'MX - Mag Stripe'),(N'DC5',N'MX - MagStripe',N'MX - Mag Stripe'),(N'MC2',N'MX - MagStripe',N'MX - Mag Stripe'),(N'MC3',N'MX - MagStripe',N'MX - Mag Stripe'),(N'MC4',N'MX - MagStripe',N'MX - Mag Stripe'),
(N'DC1',N'MX - SmartCard',N'MX - Smart Card'),(N'DC2',N'MX - Smart Card',N'MX - SmartCard'),(N'DC4',N'MX - Smart Card',N'MX - SmartCard'),(N'DC5',N'MX - Smart Card',N'MX - SmartCard'),
(N'DC2',N'MX - CardGad',N'MX - CardGard'),
(N'MC2',N'MX - MulticardBuffer',N'MX - Multicard Buffer'),(N'MC3',N'MX - Multicard Buffer',N'MX - MulticardBuffer'),(N'MC4',N'MX - MulticardBuffer',N'MX - Multicard Buffer'),
(N'MC2',N'MXD - FormBuffer',N'MXD - Form Buffer'),(N'MC3',N'MXD - Form Buffer',N'MXD - FormBuffer'),(N'MC4',N'MXD - FormBuffer',N'MXD - Form Buffer'),
(N'MC2',N'MXD - CardAffixer',N'MXD - Card Affixer'),(N'MC3',N'MXD - Card Affixer',N'MXD - CardAffixer'),(N'MC4',N'MXD - CardAffixer',N'MXD - Card Affixer'),
(N'DC1',N'MX - Emboser (1)',N'MX - Embosser (1)'),(N'DC1',N'MX - Emboser (2)',N'MX - Embosser (2)'),(N'DC2',N'MX - Emboser (1)',N'MX - Embosser (1)'),(N'DC2',N'MX - Emboser (2)',N'MX - Embosser (2)'),(N'DC4',N'MX - Emboser',N'MX - Embosser'),(N'DC5',N'MX - Emboser',N'MX - Embosser'),
(N'DC1',N'MX - Laser Gen350',N'MX - Laser Gen 350'),(N'DC2',N'MX - Laser Gen2',N'MX - Laser Gen 2'),(N'DC4',N'MX - Laser Gen 325',N'MX - Laser Gen325'),(N'DC5',N'MX - Laser Gen 4',N'MX - Laser Gen4'),
(N'DC1',N'MX - Emboser (2)',N'MX - Emboser 02'),(N'DC1',N'MX - Emboser (2)',N'MX - Emboser 2'),(N'DC1',N'MX - Emboser (2)',N'MX - Embosser 02'),
(N'DC2',N'MX - Emboser (2)',N'MX - Emboser 02'),(N'DC2',N'MX - Emboser (2)',N'MX - Emboser 2'),(N'DC2',N'MX - Emboser (2)',N'MX - Embosser 02'),
(N'DC1',N'MX - Emboser (1)',N'MX - Embosser #1'),(N'DC1',N'MX - Emboser (1)',N'MX - Embosser (#1)'),(N'DC2',N'MX - Emboser (1)',N'MX - Embosser #1'),(N'DC2',N'MX - Emboser (1)',N'MX - Embosser (#1)'),
(N'DC1',N'MX - Grafix',N'MX - Graphic'),(N'DC1',N'MX - Grafix',N'MX - Graphics'),(N'DC2',N'MX - Grafix',N'MX - Graphic'),(N'DC2',N'MX - Grafix',N'MX - Graphics'),
(N'DC1',N'MX - Laser Gen350',N'MX - Laser'),(N'DC2',N'MX - Laser Gen2',N'MX - Laser'),(N'DC4',N'MX - Laser Gen 325',N'MX - Laser'),(N'DC5',N'MX - Laser Gen 4',N'MX - Laser'),
(N'MC2',N'MXI - Feeder 1 y 2',N'MXI - Feeder 1 & 2'),(N'MC3',N'MXI - Feeder 1, 2 y 3',N'MXI - Feeder 1, 2, 3'),(N'MC4',N'MXI - Feeder 1, station blank y 3',N'MXI - Feeder 1, Station Blank, 3');
INSERT maintenance.ModuloAlias(MaquinaId, ModuloId, Alias, EsCanonico, Fuente)
SELECT machine.MaquinaId, canonical.ModuloId, aliases.Alias,
       CASE WHEN UPPER(REPLACE(REPLACE(REPLACE(REPLACE(aliases.Alias, N' ', N''), N'-', N''), N'(', N''), N')', N''))
                  = UPPER(REPLACE(REPLACE(REPLACE(REPLACE(aliases.CanonicalName, N' ', N''), N'-', N''), N'(', N''), N')', N''))
            THEN 1 ELSE 0 END,
       N'PDF Modulos_MX.pdf / variante normalizada'
FROM @Aliases aliases
JOIN @Machines asset ON asset.MachineKey = aliases.MachineKey
JOIN core.Maquina machine ON UPPER(LTRIM(RTRIM(machine.Nombre))) = asset.MachineKey
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = asset.MachineKey
    OR UPPER(LTRIM(RTRIM(COALESCE(machine.Serie, N'')))) = asset.Serie
JOIN maintenance.Modulo canonical ON canonical.MaquinaId = machine.MaquinaId
    AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(LTRIM(RTRIM(canonical.Nombre)), N' ', N''), N'-', N''), N'(', N''), N')', N''))
      = UPPER(REPLACE(REPLACE(REPLACE(REPLACE(aliases.CanonicalName, N' ', N''), N'-', N''), N'(', N''), N')', N''))
WHERE NOT EXISTS (
    SELECT 1 FROM maintenance.ModuloAlias existing
    WHERE existing.MaquinaId = machine.MaquinaId AND UPPER(LTRIM(RTRIM(existing.Alias))) = UPPER(LTRIM(RTRIM(aliases.Alias)))
);

-- Mark the PDF's canonical names also when the migration had been run before this flag existed.
UPDATE alias
SET EsCanonico = 1
FROM maintenance.ModuloAlias alias
JOIN core.Maquina machine ON machine.MaquinaId = alias.MaquinaId
JOIN @Machines asset ON UPPER(LTRIM(RTRIM(machine.Nombre))) = asset.MachineKey
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = asset.MachineKey
    OR UPPER(LTRIM(RTRIM(COALESCE(machine.Serie, N'')))) = asset.Serie
JOIN @Modules wanted ON wanted.MachineKey = asset.MachineKey
JOIN maintenance.Modulo catalogModule ON catalogModule.ModuloId = alias.ModuloId
    AND catalogModule.MaquinaId = alias.MaquinaId
    AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(LTRIM(RTRIM(catalogModule.Nombre)), N' ', N''), N'-', N''), N'(', N''), N')', N''))
      = UPPER(REPLACE(REPLACE(REPLACE(REPLACE(wanted.Nombre, N' ', N''), N'-', N''), N'(', N''), N')', N''))
WHERE alias.MaquinaId = catalogModule.MaquinaId
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(alias.Alias, N' ', N''), N'-', N''), N'(', N''), N')', N''))
    = UPPER(REPLACE(REPLACE(REPLACE(REPLACE(wanted.Nombre, N' ', N''), N'-', N''), N'(', N''), N')', N''));

-- DC1 must contain only the 11 modules shown in the supplied PDF as active.
-- Extra rows are deactivated instead of deleted so any historical FK references remain intact.
UPDATE officialModule
SET Activo = 1
FROM maintenance.Modulo officialModule
JOIN core.Maquina machine ON machine.MaquinaId = officialModule.MaquinaId
JOIN @Machines asset ON asset.MachineKey = N'DC1'
    AND (UPPER(LTRIM(RTRIM(machine.Nombre))) = asset.MachineKey
      OR UPPER(LTRIM(RTRIM(machine.Codigo))) = asset.MachineKey
      OR UPPER(LTRIM(RTRIM(COALESCE(machine.Serie, N'')))) = asset.Serie)
JOIN @Modules wanted ON wanted.MachineKey = N'DC1'
    AND UPPER(LTRIM(RTRIM(wanted.Nombre))) = UPPER(LTRIM(RTRIM(officialModule.Nombre)));

UPDATE extraModule
SET Activo = 0
FROM maintenance.Modulo extraModule
JOIN core.Maquina machine ON machine.MaquinaId = extraModule.MaquinaId
JOIN @Machines asset ON asset.MachineKey = N'DC1'
    AND (UPPER(LTRIM(RTRIM(machine.Nombre))) = asset.MachineKey
      OR UPPER(LTRIM(RTRIM(machine.Codigo))) = asset.MachineKey
      OR UPPER(LTRIM(RTRIM(COALESCE(machine.Serie, N'')))) = asset.Serie)
WHERE NOT EXISTS (
    SELECT 1 FROM @Modules wanted
    WHERE wanted.MachineKey = N'DC1'
      AND UPPER(LTRIM(RTRIM(wanted.Nombre))) = UPPER(LTRIM(RTRIM(extraModule.Nombre)))
);

UPDATE alias
SET Activo = module.Activo
FROM maintenance.ModuloAlias alias
JOIN maintenance.Modulo module ON module.ModuloId = alias.ModuloId
WHERE alias.MaquinaId = module.MaquinaId
  AND module.MaquinaId IN (
      SELECT machine.MaquinaId
      FROM core.Maquina machine
      WHERE UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC1'
         OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC1'
         OR UPPER(LTRIM(RTRIM(COALESCE(machine.Serie, N'')))) = N'MX60420'
  );

-- Enrich details that have no module FK when their saved spelling matches a trusted alias.
UPDATE detail
SET ModuloId = alias.ModuloId
FROM maintenance.DetalleModulo detail
JOIN maintenance.OrdenMantenimiento orderRow ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
JOIN maintenance.ModuloAlias alias ON alias.MaquinaId = orderRow.MaquinaId
    AND UPPER(LTRIM(RTRIM(alias.Alias))) = UPPER(LTRIM(RTRIM(detail.NombreModulo)))
WHERE detail.ModuloId IS NULL AND alias.Activo = 1;

COMMIT TRANSACTION;

-- Return the PDF catalog in the SSMS results grid so the applied data is visible.
SELECT
    (SELECT COUNT(*) FROM @Modules) AS ModulosDefinidosEnPdf,
    (SELECT COUNT(*)
     FROM @Modules wanted
     JOIN @Machines asset ON asset.MachineKey = wanted.MachineKey
     JOIN core.Maquina machine
         ON UPPER(LTRIM(RTRIM(machine.Nombre))) = asset.MachineKey
         OR UPPER(LTRIM(RTRIM(machine.Codigo))) = asset.MachineKey
         OR UPPER(LTRIM(RTRIM(COALESCE(machine.Serie, N'')))) = asset.Serie
     JOIN maintenance.Modulo module
         ON module.MaquinaId = machine.MaquinaId
        AND UPPER(LTRIM(RTRIM(module.Nombre))) = UPPER(LTRIM(RTRIM(wanted.Nombre)))
        AND module.Activo = 1) AS ModulosVinculados;

SELECT
    machine.Nombre AS Maquina,
    asset.Modelo,
    asset.Serie,
    module.Nombre AS Modulo,
    module.Activo
FROM @Modules wanted
JOIN @Machines asset ON asset.MachineKey = wanted.MachineKey
JOIN core.Maquina machine
    ON UPPER(LTRIM(RTRIM(machine.Nombre))) = asset.MachineKey
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = asset.MachineKey
    OR UPPER(LTRIM(RTRIM(COALESCE(machine.Serie, N'')))) = asset.Serie
JOIN maintenance.Modulo module
    ON module.MaquinaId = machine.MaquinaId
   AND UPPER(LTRIM(RTRIM(module.Nombre))) = UPPER(LTRIM(RTRIM(wanted.Nombre)))
   AND module.Activo = 1
ORDER BY machine.Nombre, module.Nombre;
