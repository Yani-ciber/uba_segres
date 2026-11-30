/* Register the requested sites, then assign the existing machines by their
   visible machine code/name. Safe to rerun: no site rows are duplicated. */
IF DB_NAME() NOT IN (N'UBA_SEGRES_V2', N'SEGRES_DEMO_ANONIMIZADA')
    THROW 51900, 'Las sedes solo pueden instalarse en UBA_SEGRES_V2 o SEGRES_DEMO_ANONIMIZADA.', 1;
GO

SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @Sedes TABLE (Codigo nvarchar(30) NOT NULL PRIMARY KEY, Nombre nvarchar(120) NOT NULL);
INSERT INTO @Sedes (Codigo, Nombre)
VALUES
    (N'MIRAFLORES', N'MIRAFLORES'),
    (N'INDEPENDENCIA', N'INDEPENDENCIA'),
    (N'AMBAS', N'AMBAS');

DECLARE @Asignaciones TABLE (MaquinaKey nvarchar(50) NOT NULL, SedeCodigo nvarchar(30) NOT NULL);
INSERT INTO @Asignaciones (MaquinaKey, SedeCodigo)
VALUES
    (N'DC1', N'MIRAFLORES'),
    (N'MC2', N'MIRAFLORES'),
    (N'DC2', N'INDEPENDENCIA'),
    (N'DC4', N'INDEPENDENCIA'),
    (N'DC5', N'INDEPENDENCIA'),
    (N'MC3', N'INDEPENDENCIA'),
    (N'MC4', N'INDEPENDENCIA'),
    (N'STANDBY', N'AMBAS');

BEGIN TRANSACTION;

UPDATE s
SET Nombre = catalogo.Nombre
FROM core.Sede s
INNER JOIN @Sedes catalogo
    ON UPPER(LTRIM(RTRIM(s.Codigo))) = catalogo.Codigo
    OR UPPER(LTRIM(RTRIM(s.Nombre))) = catalogo.Nombre;

INSERT INTO core.Sede (Codigo, Nombre)
SELECT catalogo.Codigo, catalogo.Nombre
FROM @Sedes catalogo
WHERE NOT EXISTS
(
    SELECT 1
    FROM core.Sede s WITH (UPDLOCK, HOLDLOCK)
    WHERE UPPER(LTRIM(RTRIM(s.Codigo))) = catalogo.Codigo
       OR UPPER(LTRIM(RTRIM(s.Nombre))) = catalogo.Nombre
);

DECLARE @MaquinasActualizadas int = 0;

UPDATE m
SET SedeId = s.SedeId
FROM core.Maquina m
CROSS APPLY
(
    SELECT UPPER(REPLACE(REPLACE(LTRIM(RTRIM(m.Nombre)), N' ', N''), N'-', N'')) AS NombreKey,
           UPPER(REPLACE(REPLACE(LTRIM(RTRIM(m.Codigo)), N' ', N''), N'-', N'')) AS CodigoKey
) keys
INNER JOIN @Asignaciones a
    ON a.MaquinaKey = keys.NombreKey OR a.MaquinaKey = keys.CodigoKey
INNER JOIN core.Sede s
    ON s.Codigo = a.SedeCodigo OR UPPER(LTRIM(RTRIM(s.Nombre))) = a.SedeCodigo
WHERE m.SedeId IS NULL OR m.SedeId <> s.SedeId;
SET @MaquinasActualizadas = @@ROWCOUNT;
COMMIT TRANSACTION;

SELECT @MaquinasActualizadas AS MaquinasRelacionadas;

SELECT m.Nombre AS Maquina, m.Serie, s.Nombre AS Sede
FROM core.Maquina m
LEFT JOIN core.Sede s ON s.SedeId = m.SedeId
CROSS APPLY
(
    SELECT UPPER(REPLACE(REPLACE(LTRIM(RTRIM(m.Nombre)), N' ', N''), N'-', N'')) AS NombreKey,
           UPPER(REPLACE(REPLACE(LTRIM(RTRIM(m.Codigo)), N' ', N''), N'-', N'')) AS CodigoKey
) keys
WHERE EXISTS
(
    SELECT 1 FROM @Asignaciones a
    WHERE a.MaquinaKey = keys.NombreKey OR a.MaquinaKey = keys.CodigoKey
)
ORDER BY m.Nombre, m.MaquinaId;

SELECT a.MaquinaKey AS MaquinaNoEncontrada
FROM @Asignaciones a
WHERE NOT EXISTS
(
    SELECT 1
    FROM core.Maquina m
    CROSS APPLY
    (
        SELECT UPPER(REPLACE(REPLACE(LTRIM(RTRIM(m.Nombre)), N' ', N''), N'-', N'')) AS NombreKey,
               UPPER(REPLACE(REPLACE(LTRIM(RTRIM(m.Codigo)), N' ', N''), N'-', N'')) AS CodigoKey
    ) keys
    WHERE a.MaquinaKey = keys.NombreKey OR a.MaquinaKey = keys.CodigoKey
);
GO
