/* Feriados nacionales del Perú 2026-2027.
   Incluye únicamente feriados nacionales legales; excluye días no laborables
   compensables y feriados regionales. Ejecutable más de una vez sin duplicar fechas.
*/
IF DB_NAME() NOT IN (N'UBA_SEGRES_V2', N'SEGRES_DEMO_ANONIMIZADA')
    THROW 51800, 'Los feriados solo pueden instalarse en UBA_SEGRES_V2 o SEGRES_DEMO_ANONIMIZADA.', 1;
GO

SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @Feriados TABLE
(
    Fecha date NOT NULL PRIMARY KEY,
    Nombre nvarchar(150) NOT NULL
);

INSERT INTO @Feriados (Fecha, Nombre)
VALUES
    ('20260101', N'Año Nuevo'),
    ('20260402', N'Jueves Santo'),
    ('20260403', N'Viernes Santo'),
    ('20260501', N'Día del Trabajo'),
    ('20260607', N'Batalla de Arica y Día de la Bandera'),
    ('20260629', N'San Pedro y San Pablo'),
    ('20260723', N'Día de la Fuerza Aérea del Perú'),
    ('20260728', N'Fiestas Patrias'),
    ('20260729', N'Fiestas Patrias'),
    ('20260806', N'Batalla de Junín'),
    ('20260830', N'Santa Rosa de Lima'),
    ('20261008', N'Combate de Angamos'),
    ('20261101', N'Día de Todos los Santos'),
    ('20261208', N'Inmaculada Concepción'),
    ('20261209', N'Batalla de Ayacucho'),
    ('20261225', N'Navidad'),
    ('20270101', N'Año Nuevo'),
    ('20270325', N'Jueves Santo'),
    ('20270326', N'Viernes Santo'),
    ('20270501', N'Día del Trabajo'),
    ('20270607', N'Batalla de Arica y Día de la Bandera'),
    ('20270629', N'San Pedro y San Pablo'),
    ('20270723', N'Día de la Fuerza Aérea del Perú'),
    ('20270728', N'Fiestas Patrias'),
    ('20270729', N'Fiestas Patrias'),
    ('20270806', N'Batalla de Junín'),
    ('20270830', N'Santa Rosa de Lima'),
    ('20271008', N'Combate de Angamos'),
    ('20271101', N'Día de Todos los Santos'),
    ('20271208', N'Inmaculada Concepción'),
    ('20271209', N'Batalla de Ayacucho'),
    ('20271225', N'Navidad');

BEGIN TRANSACTION;

INSERT INTO core.Feriado (Fecha, Nombre)
SELECT f.Fecha, f.Nombre
FROM @Feriados f
WHERE NOT EXISTS
(
    SELECT 1
    FROM core.Feriado existente WITH (UPDLOCK, HOLDLOCK)
    WHERE existente.Fecha = f.Fecha
);

DECLARE @Insertados int = @@ROWCOUNT;
COMMIT TRANSACTION;

SELECT @Insertados AS FeriadosAgregados,
       COUNT(*) AS Feriados2026_2027
FROM core.Feriado
WHERE Fecha >= '20260101' AND Fecha < '20280101';
GO
